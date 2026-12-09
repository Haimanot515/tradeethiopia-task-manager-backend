import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { NotificationEvent } from '../../../../common/enums/shared/notification-events.enum';
import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { timeZoneLabel } from '../../../../common/utils/date-range.util';
import { Task, TaskDocument } from '../../../../database/schemas/task.schema';
import { User, UserDocument } from '../../../../database/schemas/user.schema';
import { SmtpMailService } from '../../../../infrastructure/email/smtp-mail.service';
import { BATCH_SIZE, DEFAULT_INTERVAL_SECONDS, DEFAULT_WINDOW_HOURS, MAX_REMINDER_HOURS } from './reminder.constants';

@Injectable()
export class ReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly mail: SmtpMailService,
    private readonly config: ConfigService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // ---------- config ----------

  private num(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    const n = Number(raw);
    return raw !== undefined && raw !== '' && Number.isFinite(n) && n > 0 ? n : fallback;
  }

  private get intervalSeconds() {
    return this.num('REMINDER_INTERVAL_SECONDS', DEFAULT_INTERVAL_SECONDS);
  }

  private get windowHours() {
    return this.num('REMINDER_WINDOW_HOURS', DEFAULT_WINDOW_HOURS);
  }

  // ---------- scheduler ----------

  onModuleInit() {
    if (String(this.config.get('REMINDER_ENABLED') ?? 'true') === 'false') {
      this.logger.warn('Reminder job is disabled (REMINDER_ENABLED=false)');
      return;
    }

    const seconds = this.intervalSeconds;
    this.timer = setInterval(() => void this.tick(), seconds * 1000);
    this.logger.log(`Reminder job started: every ${seconds}s, window ${this.windowHours}h`);
    void this.tick(); // also run once at startup
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async tick() {
    try {
      const sent = await this.sendDueReminders();
      if (sent > 0) this.logger.log(`Sent ${sent} deadline reminder(s)`);
    } catch (err) {
      this.logger.error(`Reminder run failed: ${(err as Error).message}`);
    }
  }

  // ---------- the job ----------

  private formatDeadline(deadline: Date): string {
    const raw = this.config.get<string>('APP_UTC_OFFSET_MINUTES');
    const n = Number(raw);
    const offset = raw !== undefined && raw !== '' && Number.isFinite(n) ? n : 180;
    const iso = new Date(deadline.getTime() + offset * 60_000).toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)} (${timeZoneLabel()})`;
  }

  /** Emails the owner of every incomplete task due within the window. Returns how many were sent. */
  async sendDueReminders(now: Date = new Date()): Promise<number> {
    if (this.running) return 0; // never let two runs overlap
    this.running = true;

    try {
      const HOUR = 60 * 60 * 1000;
      // Upper bound for the index; each task's own window is checked precisely in $expr below.
      const until = new Date(now.getTime() + Math.max(this.windowHours, MAX_REMINDER_HOURS) * HOUR);

      // Not completed, not overdue (deadline still in the future), due soon, not reminded yet.
      const due = {
        status: { $ne: TaskStatus.COMPLETED },
        reminderSentAt: null,
        deadline: { $gt: now, $lte: until },
        // Custom reminders: use the task's own reminderHoursBefore, else the global window.
        $expr: {
          $lte: [
            '$deadline',
            { $add: [now, { $multiply: [{ $ifNull: ['$reminderHoursBefore', this.windowHours] }, HOUR] }] },
          ],
        },
      };

      const tasks = await this.taskModel.find(due).sort({ deadline: 1 }).limit(BATCH_SIZE).lean();
      if (tasks.length === 0) return 0;

      const users = await this.userModel
        .find({ _id: { $in: tasks.map((t) => t.userId) } })
        .select('name email emailNotifications')
        .lean();
      const userById = new Map(users.map((u) => [String(u._id), u]));

      let sent = 0;
      for (const task of tasks) {
        const user = userById.get(String(task.userId));
        if (!user) continue;

        // Claim the task first. If another run (or server) already claimed it, this returns null.
        const claimed = await this.taskModel.findOneAndUpdate(
          { _id: task._id, ...due },
          { reminderSentAt: now },
        );
        if (!claimed) continue;

        try {
          if (user.emailNotifications !== false) {
            await this.mail.sendReminder(user.email, user.name, task.title, this.formatDeadline(task.deadline));
          }
          sent++;
          this.events?.emit(NotificationEvent.TASK_DUE_SOON, {
            userId: String(task.userId),
            taskId: String(task._id),
            taskTitle: task.title,
            deadlineText: this.formatDeadline(task.deadline),
          });
        } catch (err) {
          // Release the claim so the next run retries this task.
          await this.taskModel.updateOne({ _id: task._id, reminderSentAt: now }, { reminderSentAt: null });
          this.logger.error(`Reminder email failed for task ${String(task._id)}: ${(err as Error).message}`);
        }
      }
      return sent;
    } finally {
      this.running = false;
    }
  }
}
