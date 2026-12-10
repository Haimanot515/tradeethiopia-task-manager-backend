import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';

import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { NotificationType } from '../../../../common/enums/shared/notification-events.enum';
import {
  Notification,
  NotificationDocument,
} from '../../../../database/schemas/notification.schema';
import { User, UserDocument } from '../../../../database/schemas/user.schema';
import { emitAudit } from '../../audit-log/events/audit.events';
import { NotificationQueryDto } from '../dto/notification.dto';
import {
  NOTIFICATION_CHANNEL_PROVIDERS,
  NotificationChannelProvider,
} from './notification-channel.provider';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  entity?: { type: string; id: string };
  /** Also deliver this notification by email (in-app is always created). */
  email?: boolean;
}

const RETENTION_DAYS = 90;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  /** Wait before retry 1, retry 2, ... A failing email is attempted retryDelaysMs.length + 1 times. */
  retryDelaysMs: number[] = [1000, 3000];

  constructor(
    @InjectModel(Notification.name) private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @Inject(NOTIFICATION_CHANNEL_PROVIDERS) private readonly providers: NotificationChannelProvider[],
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  private audit(userId: string, action: AuditEvent, entityId: string | null, label: string | null, metadata?: Record<string, unknown>) {
    emitAudit(this.events, { action, userId, entity: 'Notification', entityId, entityLabel: label, metadata: metadata ?? null });
  }

  // ---------- helpers ----------

  private oid(id: string): Types.ObjectId {
    if (!isValidObjectId(id)) throw new NotFoundException('notification_not_found');
    return new Types.ObjectId(id);
  }

  private view(n: NotificationDocument) {
    return {
      id: n.id as string,
      type: n.type,
      title: n.title,
      body: n.body,
      entity: n.entityType && n.entityId ? { type: n.entityType, id: n.entityId.toString() } : null,
      isRead: !!n.readAt,
      readAt: n.readAt,
      emailStatus: n.emailStatus,
      createdAt: n.createdAt,
    };
  }

  private async findOwned(userId: string, id: string): Promise<NotificationDocument> {
    const n = await this.notificationModel.findOne({
      _id: this.oid(id),
      userId: new Types.ObjectId(userId),
    });
    if (!n) throw new NotFoundException('notification_not_found');
    return n;
  }

  // ---------- create + deliver (called by NotificationListener) ----------

  async createForUser(input: CreateNotificationInput) {
    const emailProvider = this.providers.find((p) => p.channel === 'EMAIL');
    const wantsEmail = !!input.email && !!emailProvider;

    const n = await this.notificationModel.create({
      userId: new Types.ObjectId(input.userId),
      type: input.type,
      title: input.title,
      body: input.body,
      entityType: input.entity?.type ?? null,
      entityId: input.entity ? new Types.ObjectId(input.entity.id) : null,
      emailStatus: wantsEmail ? 'PENDING' : 'NOT_REQUESTED',
      expiresAt: new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000),
    });

    if (wantsEmail && emailProvider) await this.deliverEmail(n, emailProvider);
    return this.view(n);
  }

  private async deliverEmail(n: NotificationDocument, provider: NotificationChannelProvider) {
    const id = n._id;
    const user = await this.userModel.findById(n.userId).select('name email').lean();

    if (!user?.email) {
      await this.notificationModel.updateOne(
        { _id: id },
        { emailStatus: 'FAILED', emailError: 'no_email_address' },
      );
      return;
    }

    const maxAttempts = this.retryDelaysMs.length + 1;
    let lastError = 'unknown_error';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await provider.send({
          notificationId: n.id as string,
          userId: n.userId.toString(),
          type: n.type,
          title: n.title,
          body: n.body,
          to: { email: user.email, name: user.name },
        });
        await this.notificationModel.updateOne(
          { _id: id },
          { emailStatus: 'SENT', emailAttempts: attempt, emailSentAt: new Date(), emailError: null },
        );
        return;
      } catch (err) {
        // Never store email addresses in error text.
        lastError = String((err as Error)?.message ?? err)
          .replace(/[^\s@]+@[^\s@]+/g, '[redacted]')
          .slice(0, 200);
        if (attempt < maxAttempts) await sleep(this.retryDelaysMs[attempt - 1]);
      }
    }

    await this.notificationModel.updateOne(
      { _id: id },
      { emailStatus: 'FAILED', emailAttempts: maxAttempts, emailError: lastError },
    );
    this.logger.error(`Email for notification ${n.id as string} failed after ${maxAttempts} attempts: ${lastError}`);
  }

  // ---------- the user's own inbox ----------

  async list(userId: string, q: NotificationQueryDto) {
    const uid = new Types.ObjectId(userId);
    const filter: Record<string, unknown> = { userId: uid };
    if (q.unreadOnly) filter.readAt = null;
    if (q.type) filter.type = q.type;

    const page = q.page ?? 1;
    const limit = q.limit ?? 20;

    const [items, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      this.notificationModel.countDocuments(filter),
      this.notificationModel.countDocuments({ userId: uid, readAt: null }),
    ]);

    return {
      items: items.map((n) => this.view(n)),
      total,
      unreadCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async unreadCount(userId: string) {
    const count = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      readAt: null,
    });
    return { count };
  }

  async markRead(userId: string, id: string) {
    const n = await this.findOwned(userId, id);
    if (!n.readAt) {
      n.readAt = new Date();
      await n.save();
      this.audit(userId, AuditEvent.NOTIFICATION_READ, n.id as string, n.title);
    }
    return this.view(n);
  }

  async markUnread(userId: string, id: string) {
    const n = await this.findOwned(userId, id);
    if (n.readAt) {
      n.readAt = null;
      await n.save();
      this.audit(userId, AuditEvent.NOTIFICATION_UNREAD, n.id as string, n.title);
    }
    return this.view(n);
  }

  async markAllRead(userId: string) {
    const res = await this.notificationModel.updateMany(
      { userId: new Types.ObjectId(userId), readAt: null },
      { readAt: new Date() },
    );
    if (res.modifiedCount > 0) this.audit(userId, AuditEvent.NOTIFICATION_READ_ALL, null, null, { count: res.modifiedCount });
    return { updated: res.modifiedCount };
  }

  async remove(userId: string, id: string) {
    const res = await this.notificationModel.findOneAndDelete({
      _id: this.oid(id),
      userId: new Types.ObjectId(userId),
    });
    if (!res) throw new NotFoundException('notification_not_found');
    this.audit(userId, AuditEvent.NOTIFICATION_DELETED, id, res.title);
    return { message: 'notification_deleted' };
  }

  async removeAllRead(userId: string) {
    const res = await this.notificationModel.deleteMany({
      userId: new Types.ObjectId(userId),
      readAt: { $ne: null },
    });
    if (res.deletedCount > 0) this.audit(userId, AuditEvent.NOTIFICATION_CLEARED, null, null, { count: res.deletedCount });
    return { deleted: res.deletedCount };
  }
}
