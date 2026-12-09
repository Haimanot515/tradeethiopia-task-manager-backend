import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

import { Priority } from '../../common/enums/priority.enum';
import { Recurrence } from '../../common/enums/recurrence.enum';
import { TaskStatus } from '../../common/enums/task-status.enum';

@Schema({ _id: true })
export class Subtask {
  @Prop({ type: String, required: true, trim: true, maxlength: 200 })
  title: string;

  @Prop({ type: Boolean, default: false })
  completed: boolean; 
}
export const SubtaskSchema = SchemaFactory.createForClass(Subtask);

export type TaskDocument = HydratedDocument<Task>;

@Schema({ collection: 'tasks', timestamps: true })
export class Task {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, maxlength: 200 })
  title: string;

  @Prop({ type: String, default: '', trim: true, maxlength: 2000 })
  description: string;

  @Prop({ type: String, enum: Object.values(Priority), default: Priority.MEDIUM })
  priority: Priority;

  // 1 = low, 2 = medium, 3 = high. Lets us sort by priority correctly.
  @Prop({ type: Number, default: 2 })
  priorityRank: number;

  @Prop({ type: String, enum: Object.values(TaskStatus), default: TaskStatus.PENDING })
  status: TaskStatus;

  @Prop({ type: Date, required: true })
  deadline: Date;

  @Prop({ type: Types.ObjectId, ref: 'Category', default: null })
  categoryId: Types.ObjectId | null;

  @Prop({ type: [SubtaskSchema], default: [] })
  subtasks: Subtask[];

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  // Used by the reminder job (step 3). Reset to null whenever the deadline changes.
  @Prop({ type: Date, default: null })
  reminderSentAt: Date | null;

  // Bonus: repeat daily or weekly. Completing the task creates the next one.
  @Prop({ type: String, enum: Object.values(Recurrence), default: Recurrence.NONE })
  recurrence: Recurrence;

  // Bonus: remind this many hours before the deadline. null = use the global window (24h).
  @Prop({ type: Number, default: null, min: 1, max: 168 })
  reminderHoursBefore: number | null;

  // Set once the next occurrence has been created, so it can never be created twice.
  @Prop({ type: Date, default: null })
  nextOccurrenceCreatedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const TaskSchema = SchemaFactory.createForClass(Task);
TaskSchema.index({ userId: 1, deadline: 1 });
TaskSchema.index({ userId: 1, status: 1 });
TaskSchema.index({ userId: 1, categoryId: 1 });
TaskSchema.index({ status: 1, reminderSentAt: 1, deadline: 1 });
