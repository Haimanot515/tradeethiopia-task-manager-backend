import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, lowercase: true, trim: true, unique: true })
  email: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  // Set once the owner proves they can read this inbox (registration OTP). Null = unverified.
  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  @Prop({ type: Boolean, default: true })
  emailNotifications: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
