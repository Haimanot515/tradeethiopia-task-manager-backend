import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { NotificationEvent } from '../../../../common/enums/shared/notification-events.enum';
import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { timeZoneLabel } from '../../../../common/utils/date-range.util';
import { Task, TaskDocument } from '../../../../database/schemas/task.schema';
import { User, UserDocument } from '../../../../database/schemas/user.schema';
import { SmtpMailService } from '../../../../infrastructure/email/smtp-mail.service';
import { emitAudit } from '../../audit-log/events/audit.events';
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


  onModuleInit() {
    if (String(this.config.get('REMINDER_ENABLED') ?? 'true') === 'false') {
      this.logger.warn('Reminder job is disabled (REMINDER_ENABLED=false)');
      return;
    }

    const seconds = this.intervalSeconds;
    this.timer = setInterval(() => void this.tick(), seconds * 1000);
    this.logger.log(`Reminder job started: every ${seconds}s, window ${this.windowHours}h`);
    void this.tick();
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


  private formatDeadline(deadline: Date): string {
    const raw = this.config.get<string>('APP_UTC_OFFSET_MINUTES');
    const n = Number(raw);
    const offset = raw !== undefined && raw !== '' && Number.isFinite(n) ? n : 180;
    const iso = new Date(deadline.getTime() + offset * 60_000).toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)} (${timeZoneLabel()})`;
  }

  async sendDueReminders(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const HOUR = 60 * 60 * 1000;

      const until = new Date(now.getTime() + Math.max(this.windowHours, MAX_REMINDER_HOURS) * HOUR);


      const due = {
        status: { $ne: TaskStatus.COMPLETED },
        reminderSentAt: null,
        deadline: { $gt: now, $lte: until },

        $expr: {
          $lte: [
            '$deadline',
            { $add: [now, { $multiply: [{ $ifNull: ['$reminderHoursBefore', this.windowHours] }, HOUR] }] },
          ],
        },
      };

      const tasks = await this.taskModel.find(due).sort({ deadline: 1 }).limit(BATCH_SIZE).lean();
      if (tasks.length === 0) return await this.sendDueSubtaskReminders(now);

      const users = await this.userModel
        .find({ _id: { $in: tasks.map((t) => t.userId) } })
        .select('name email emailNotifications')
        .lean();
      const userById = new Map(users.map((u) => [String(u._id), u]));

      let sent = 0;
      for (const task of tasks) {
        const user = userById.get(String(task.userId));
        if (!user) continue;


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
          emitAudit(this.events, {
            action: AuditEvent.REMINDER_SENT,
            userId: String(task.userId),
            entity: 'Task',
            entityId: String(task._id),
            entityLabel: task.title,
            metadata: { deadline: this.formatDeadline(task.deadline), emailed: user.emailNotifications !== false },
          });
          this.events?.emit(NotificationEvent.TASK_DUE_SOON, {
            userId: String(task.userId),
            taskId: String(task._id),
            taskTitle: task.title,
            deadlineText: this.formatDeadline(task.deadline),
          });
        } catch (err) {
          emitAudit(this.events, {
            action: AuditEvent.REMINDER_FAILED,
            userId: String(task.userId),
            entity: 'Task',
            entityId: String(task._id),
            entityLabel: task.title,
            outcome: 'FAILURE',
            severity: 'WARNING',
            metadata: { error: String((err as Error).message).replace(/[^\s@]+@[^\s@]+/g, '[redacted]').slice(0, 200) },
          });

          await this.taskModel.updateOne({ _id: task._id, reminderSentAt: now }, { reminderSentAt: null });
          this.logger.error(`Reminder email failed for task ${String(task._id)}: ${(err as Error).message}`);
        }
      }
      return sent + (await this.sendDueSubtaskReminders(now));
    } finally {
      this.running = false;
    }
  }

  // Subtask reminders use the same claim-then-send pattern, so a subtask is never emailed twice.
  private async sendDueSubtaskReminders(now: Date): Promise<number> {
    const HOUR = 60 * 60 * 1000;
    const until = new Date(now.getTime() + Math.max(this.windowHours, MAX_REMINDER_HOURS) * HOUR);

    const tasks = await this.taskModel
      .find({
        status: { $ne: TaskStatus.COMPLETED },
        subtasks: { $elemMatch: { completed: false, reminderSentAt: null, deadline: { $gt: now, $lte: until } } },
      })
      .sort({ deadline: 1 })
      .limit(BATCH_SIZE)
      .lean();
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

      for (const sub of (task.subtasks ?? []) as any[]) {
        if (sub.completed || sub.reminderSentAt || !sub.deadline) continue;
        const windowMs = (sub.reminderHoursBefore ?? this.windowHours) * HOUR;
        if (sub.deadline.getTime() <= now.getTime() || sub.deadline.getTime() > now.getTime() + windowMs) continue;

        const claimed = await this.taskModel.updateOne(
          { _id: task._id, subtasks: { $elemMatch: { _id: sub._id, reminderSentAt: null, completed: false } } },
          { $set: { 'subtasks.$.reminderSentAt': now } },
        );
        if (claimed.modifiedCount !== 1) continue;

        const label = `${sub.title} (subtask of ${task.title})`;
        try {
          if (user.emailNotifications !== false) {
            await this.mail.sendReminder(user.email, user.name, label, this.formatDeadline(sub.deadline));
          }
          sent++;
          emitAudit(this.events, {
            action: AuditEvent.REMINDER_SENT,
            userId: String(task.userId),
            entity: 'Subtask',
            entityId: String(sub._id),
            entityLabel: sub.title,
            metadata: { taskId: String(task._id), taskTitle: task.title, deadline: this.formatDeadline(sub.deadline), emailed: user.emailNotifications !== false },
          });
          this.events?.emit(NotificationEvent.TASK_DUE_SOON, {
            userId: String(task.userId),
            taskId: String(task._id),
            taskTitle: label,
            deadlineText: this.formatDeadline(sub.deadline),
          });
        } catch (err) {
          emitAudit(this.events, {
            action: AuditEvent.REMINDER_FAILED,
            userId: String(task.userId),
            entity: 'Subtask',
            entityId: String(sub._id),
            entityLabel: sub.title,
            outcome: 'FAILURE',
            severity: 'WARNING',
            metadata: { taskId: String(task._id), error: String((err as Error).message).replace(/[^\s@]+@[^\s@]+/g, '[redacted]').slice(0, 200) },
          });
          await this.taskModel.updateOne(
            { _id: task._id, subtasks: { $elemMatch: { _id: sub._id, reminderSentAt: now } } },
            { $set: { 'subtasks.$.reminderSentAt': null } },
          );
          this.logger.error(`Subtask reminder email failed for task ${String(task._id)}: ${(err as Error).message}`);
        }
      }
    }
    return sent;
  }
}
