import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

import { NotificationType } from '../../common/enums/shared/notification-events.enum';

export type NotificationDocument = HydratedDocument<Notification>;
export type EmailDeliveryStatus = 'NOT_REQUESTED' | 'PENDING' | 'SENT' | 'FAILED';

@Schema({ collection: 'notifications', timestamps: true })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(NotificationType), required: true })
  type: NotificationType;

  @Prop({ type: String, required: true, maxlength: 200 })
  title: string;

  @Prop({ type: String, required: true, maxlength: 1000 })
  body: string;

  // What the notification is about, e.g. { entityType: 'task', entityId: <task id> }
  @Prop({ type: String, default: null })
  entityType: string | null;

  @Prop({ type: Types.ObjectId, default: null })
  entityId: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  @Prop({
    type: String,
    enum: ['NOT_REQUESTED', 'PENDING', 'SENT', 'FAILED'],
    default: 'NOT_REQUESTED',
  })
  emailStatus: EmailDeliveryStatus;

  @Prop({ type: Number, default: 0 })
  emailAttempts: number;

  @Prop({ type: Date, default: null })
  emailSentAt: Date | null;

  @Prop({ type: String, default: null })
  emailError: string | null;

  // MongoDB deletes the document automatically after this date (TTL index below).
  @Prop({ type: Date, required: true })
  expiresAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1 });
NotificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
