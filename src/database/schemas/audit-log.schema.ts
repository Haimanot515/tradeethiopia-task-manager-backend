import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AuditLogDocument = HydratedDocument<AuditLog>;

@Schema({ collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  userId: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: String, enum: ['SUCCESS', 'FAILURE'], default: 'SUCCESS' })
  outcome: string;

  @Prop({ type: String, enum: ['INFO', 'WARNING', 'CRITICAL'], default: 'INFO' })
  severity: string;

  @Prop({ type: String, required: true })
  entity: string;

  @Prop({ type: String, default: null })
  entityId: string | null;

  @Prop({ type: String, default: null, maxlength: 200 })
  entityLabel: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  metadata: Record<string, unknown> | null;

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  @Prop({ type: String, default: null })
  requestId: string | null;

  @Prop({ type: String, default: null })
  route: string | null;

  @Prop({ type: String, enum: ['API', 'SYSTEM'], default: 'API' })
  source: string;

  createdAt: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ userId: 1, createdAt: -1 });
AuditLogSchema.index({ userId: 1, action: 1, createdAt: -1 });
AuditLogSchema.index({ userId: 1, outcome: 1, createdAt: -1 });
AuditLogSchema.index({ requestId: 1 });
AuditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
