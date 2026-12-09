import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

import { OtpPurpose } from '../../common/enums/shared/otp-purpose.enum';

export type OtpDocument = HydratedDocument<Otp>;

@Schema({ collection: 'otps', timestamps: { createdAt: true, updatedAt: false } })
export class Otp {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(OtpPurpose), required: true })
  purpose: OtpPurpose;

  @Prop({ required: true })
  otpHash: string;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Number, default: 0 })
  attempts: number;

  @Prop({ type: Date, default: null })
  usedAt: Date | null;

  createdAt: Date;
}

export const OtpSchema = SchemaFactory.createForClass(Otp);
OtpSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
// Keep expired codes for an hour (for cooldown checks), then Mongo removes them.
OtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
