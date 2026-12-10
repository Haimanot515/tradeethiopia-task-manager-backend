import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { QueryFilter, Model, Types, isValidObjectId } from 'mongoose';

import { Priority } from '../../../../common/enums/priority.enum';
import { Recurrence } from '../../../../common/enums/recurrence.enum';
import { NotificationEvent } from '../../../../common/enums/shared/notification-events.enum';
import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { emitAudit } from '../../../misc/audit-log/events/audit.events';
import { Category, CategoryDocument } from '../../../../database/schemas/category.schema';
import { Task, TaskDocument } from '../../../../database/schemas/task.schema';
import { DateRange } from '../../../../common/utils/date-range.util';
import {
  CreateSubtaskDto,
  CreateTaskDto,
  SubtaskInputDto,
  TaskQueryDto,
  UpdateSubtaskDto,
  UpdateTaskDto,
} from '../dto/task.dto';
import { BoardQueryDto } from '../dto/task-views.dto';

const PRIORITY_RANK: Record<Priority, number> = {
  [Priority.LOW]: 1,
  [Priority.MEDIUM]: 2,
  [Priority.HIGH]: 3,
};
const MAX_SUBTASKS = 50;
const DAY_MS = 86_400_000;
const BOARD_COLUMN_LIMIT = 100;
const CALENDAR_LIMIT = 1000;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class TaskService {
  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(Category.name) private readonly categoryModel: Model<CategoryDocument>,
    @Optional() private readonly events?: EventEmitter2,
  ) {}


  private oid(id: string, error = 'task_not_found'): Types.ObjectId {
    if (!isValidObjectId(id)) throw new NotFoundException(error);
    return new Types.ObjectId(id);
  }

  private buildSubtask(input: SubtaskInputDto | CreateSubtaskDto, taskDeadline: Date) {
    const deadline = input.deadline ? new Date(input.deadline) : null;
    const reminderHoursBefore = input.reminderHoursBefore ?? null;
    this.assertSubtaskSchedule(deadline, reminderHoursBefore, taskDeadline);
    return {
      title: input.title,
      completed: 'completed' in input ? !!input.completed : false,
      deadline,
      reminderHoursBefore,
      reminderSentAt: null,
    };
  }

  private assertSubtaskSchedule(deadline: Date | null, reminderHoursBefore: number | null, taskDeadline: Date) {
    if (reminderHoursBefore !== null && deadline === null) {
      throw new BadRequestException('subtask_reminder_requires_deadline');
    }
    // A subtask may never be due after its parent task.
    if (deadline && deadline.getTime() > taskDeadline.getTime()) {
      throw new BadRequestException('subtask_deadline_after_task_deadline');
    }
  }

  private view(t: TaskDocument) {
    const subtasks = (t.subtasks ?? []) as any[];
    return {
      id: t.id as string,
      title: t.title,
      description: t.description,
      priority: t.priority,
      status: t.status,
      deadline: t.deadline,
      categoryId: t.categoryId ? t.categoryId.toString() : null,
      subtasks: subtasks.map((s) => ({
        id: s._id.toString() as string,
        title: s.title as string,
        completed: !!s.completed,
        deadline: (s.deadline ?? null) as Date | null,
        reminderHoursBefore: (s.reminderHoursBefore ?? null) as number | null,
        isOverdue: !s.completed && !!s.deadline && s.deadline.getTime() < Date.now(),
      })),
      subtaskProgress: {
        completed: subtasks.filter((s) => s.completed).length,
        total: subtasks.length,
      },
      recurrence: t.recurrence ?? Recurrence.NONE,
      reminderHoursBefore: t.reminderHoursBefore ?? null,
      isOverdue: t.status !== TaskStatus.COMPLETED && t.deadline.getTime() < Date.now(),
      completedAt: t.completedAt,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }

  private async resolveCategory(userId: string, categoryId?: string | null) {
    if (categoryId === undefined) return undefined;
    if (categoryId === null) return null;

    const exists = await this.categoryModel.exists({
      _id: new Types.ObjectId(categoryId),
      userId: new Types.ObjectId(userId),
    });
    if (!exists) throw new BadRequestException('category_not_found');
    return new Types.ObjectId(categoryId);
  }

  // The fields worth showing in the audit log as "before and after".
  private snapshot(t: TaskDocument) {
    return {
      title: t.title,
      priority: t.priority,
      status: t.status,
      deadline: t.deadline ? t.deadline.toISOString() : null,
      categoryId: t.categoryId ? String(t.categoryId) : null,
      recurrence: t.recurrence ?? null,
      reminderHoursBefore: t.reminderHoursBefore ?? null,
      description: (t.description ?? '').slice(0, 80),
    };
  }

  private diff(before: Record<string, unknown>, after: Record<string, unknown>) {
    const out: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(after)) {
      if (before[key] !== after[key]) out[key] = { from: before[key], to: after[key] };
    }
    return out;
  }

  private async findOwned(userId: string, id: string): Promise<TaskDocument> {
    const task = await this.taskModel.findOne({
      _id: this.oid(id),
      userId: new Types.ObjectId(userId),
    });
    if (!task) throw new NotFoundException('task_not_found');
    return task;
  }

  private notifyCompleted(userId: string, task: TaskDocument) {
    emitAudit(this.events, { action: AuditEvent.TASK_COMPLETED, userId, entity: 'Task', entityId: task.id, entityLabel: task.title });
    this.events?.emit(NotificationEvent.TASK_COMPLETED, {
      userId,
      taskId: task.id as string,
      taskTitle: task.title,
    });
  }

  // The atomic claim on nextOccurrenceCreatedAt guarantees only one copy is ever created.
  private async spawnNextOccurrence(userId: string, task: TaskDocument) {
    if (!task.recurrence || task.recurrence === Recurrence.NONE) return;

    const claimed = await this.taskModel.findOneAndUpdate(
      { _id: task._id, nextOccurrenceCreatedAt: null },
      { nextOccurrenceCreatedAt: new Date() },
    );
    if (!claimed) return;

    try {
      const step = (task.recurrence === Recurrence.DAILY ? 1 : 7) * DAY_MS;
      let next = task.deadline.getTime() + step;
      while (next <= Date.now()) next += step;

      const created = await this.taskModel.create({
        userId: task.userId,
        title: task.title,
        description: task.description,
        priority: task.priority,
        priorityRank: task.priorityRank,
        status: TaskStatus.PENDING,
        deadline: new Date(next),
        categoryId: task.categoryId ?? null,
        subtasks: (task.subtasks as any[]).map((s) =>
          s.deadline
            ? {
                title: s.title,
                completed: false,
                deadline: new Date(s.deadline.getTime() + (next - task.deadline.getTime())),
                reminderHoursBefore: s.reminderHoursBefore ?? null,
              }
            : { title: s.title, completed: false },
        ),
        recurrence: task.recurrence,
        reminderHoursBefore: task.reminderHoursBefore ?? null,
      });
      emitAudit(this.events, { action: AuditEvent.TASK_CREATED, userId, entity: 'Task', entityId: created.id, entityLabel: created.title, metadata: { recurringFrom: task.id } });
    } catch (err) {
      await this.taskModel.updateOne({ _id: task._id }, { nextOccurrenceCreatedAt: null });
      throw err;
    }
  }


  async board(userId: string, q: BoardQueryDto) {
    const base: QueryFilter<TaskDocument> = { userId: new Types.ObjectId(userId) };
    if (q.search?.trim()) base.title = { $regex: escapeRegex(q.search.trim()), $options: 'i' };
    if (q.priority) base.priority = q.priority;
    if (q.categoryId) base.categoryId = new Types.ObjectId(q.categoryId);

    const column = async (status: TaskStatus) => {
      const filter = { ...base, status };
      const sort: Record<string, 1 | -1> =
        status === TaskStatus.COMPLETED ? { completedAt: -1 } : { priorityRank: -1, deadline: 1 };
      const [items, count] = await Promise.all([
        this.taskModel.find(filter).sort(sort).limit(BOARD_COLUMN_LIMIT),
        this.taskModel.countDocuments(filter),
      ]);
      return { status, count, items: items.map((t) => this.view(t)) };
    };

    const [pending, inProgress, completed] = await Promise.all([
      column(TaskStatus.PENDING),
      column(TaskStatus.IN_PROGRESS),
      column(TaskStatus.COMPLETED),
    ]);
    return { columns: { pending, in_progress: inProgress, completed } };
  }


  async inRange(userId: string, range: DateRange) {
    const items = await this.taskModel
      .find({ userId: new Types.ObjectId(userId), deadline: { $gte: range.start, $lt: range.end } })
      .sort({ deadline: 1 })
      .limit(CALENDAR_LIMIT);
    return items.map((t) => this.view(t));
  }


  async create(userId: string, dto: CreateTaskDto) {
    const categoryId = await this.resolveCategory(userId, dto.categoryId);
    const priority = dto.priority ?? Priority.MEDIUM;
    const status = dto.status ?? TaskStatus.PENDING;

    const task = await this.taskModel.create({
      userId: new Types.ObjectId(userId),
      title: dto.title,
      description: dto.description?.trim() ?? '',
      priority,
      priorityRank: PRIORITY_RANK[priority],
      status,
      deadline: new Date(dto.deadline),
      categoryId: categoryId ?? null,
      subtasks: (dto.subtasks ?? []).map((s) => this.buildSubtask(s, new Date(dto.deadline))),
      completedAt: status === TaskStatus.COMPLETED ? new Date() : null,
      recurrence: dto.recurrence ?? Recurrence.NONE,
      reminderHoursBefore: dto.reminderHoursBefore ?? null,
    });
    emitAudit(this.events, { action: AuditEvent.TASK_CREATED, userId, entity: 'Task', entityId: task.id, entityLabel: task.title });
    return this.view(task);
  }

  async list(userId: string, q: TaskQueryDto, range?: DateRange) {
    const filter: QueryFilter<TaskDocument> = { userId: new Types.ObjectId(userId) };

    if (q.search?.trim()) filter.title = { $regex: escapeRegex(q.search.trim()), $options: 'i' };
    if (q.status) filter.status = q.status;
    if (q.priority) filter.priority = q.priority;
    if (q.categoryId) filter.categoryId = new Types.ObjectId(q.categoryId);
    if (range) filter.deadline = { $gte: range.start, $lt: range.end };

    const dir = q.order === 'desc' ? -1 : 1;
    const sort: Record<string, 1 | -1> =
      q.sortBy === 'priority' ? { priorityRank: dir, deadline: 1 } : { deadline: dir, priorityRank: -1 };

    const page = q.page ?? 1;
    const limit = q.limit ?? 20;

    const [items, total] = await Promise.all([
      this.taskModel.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
      this.taskModel.countDocuments(filter),
    ]);

    return {
      items: items.map((t) => this.view(t)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async get(userId: string, id: string) {
    return this.view(await this.findOwned(userId, id));
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    const task = await this.findOwned(userId, id);
    const wasCompleted = task.status === TaskStatus.COMPLETED;
    const before = this.snapshot(task);

    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description.trim();

    if (dto.priority !== undefined) {
      task.priority = dto.priority;
      task.priorityRank = PRIORITY_RANK[dto.priority];
    }

    if (dto.status !== undefined && dto.status !== task.status) {
      task.status = dto.status;
      task.completedAt = dto.status === TaskStatus.COMPLETED ? new Date() : null;
    }

    if (dto.deadline !== undefined) {
      const newDeadline = new Date(dto.deadline);
      const latestSubtask = (task.subtasks as any[]).reduce((max, s) => (s.deadline ? Math.max(max, s.deadline.getTime()) : max), 0);
      if (latestSubtask > newDeadline.getTime()) throw new BadRequestException('task_deadline_before_subtask_deadline');
      if (newDeadline.getTime() !== task.deadline.getTime()) {
        task.deadline = newDeadline;
        task.reminderSentAt = null;
      }
    }

    const categoryId = await this.resolveCategory(userId, dto.categoryId);
    if (categoryId !== undefined) task.categoryId = categoryId;

    if (dto.recurrence !== undefined) task.recurrence = dto.recurrence;
    if (dto.reminderHoursBefore !== undefined && dto.reminderHoursBefore !== (task.reminderHoursBefore ?? null)) {
      task.reminderHoursBefore = dto.reminderHoursBefore;
      task.reminderSentAt = null;
    }

    await task.save();
    const fields = Object.entries(dto).filter(([, v]) => v !== undefined).map(([k]) => k);
    const changes = this.diff(before, this.snapshot(task));
    emitAudit(this.events, { action: AuditEvent.TASK_UPDATED, userId, entity: 'Task', entityId: task.id, entityLabel: task.title, metadata: { fields, changes } });
    if (before.status !== task.status) {
      emitAudit(this.events, { action: AuditEvent.TASK_STATUS_CHANGED, userId, entity: 'Task', entityId: task.id, entityLabel: task.title, metadata: { from: before.status, to: task.status } });
    }
    if (!wasCompleted && task.status === TaskStatus.COMPLETED) {
      this.notifyCompleted(userId, task);
      await this.spawnNextOccurrence(userId, task);
    }
    return this.view(task);
  }

  async complete(userId: string, id: string) {
    const task = await this.findOwned(userId, id);
    if (task.status !== TaskStatus.COMPLETED) {
      const from = task.status;
      task.status = TaskStatus.COMPLETED;
      task.completedAt = new Date();
      await task.save();
      emitAudit(this.events, { action: AuditEvent.TASK_STATUS_CHANGED, userId, entity: 'Task', entityId: task.id, entityLabel: task.title, metadata: { from, to: task.status } });
      this.notifyCompleted(userId, task);
      await this.spawnNextOccurrence(userId, task);
    }
    return this.view(task);
  }

  async remove(userId: string, id: string) {
    const deleted = await this.taskModel.findOneAndDelete({
      _id: this.oid(id),
      userId: new Types.ObjectId(userId),
    });
    if (!deleted) throw new NotFoundException('task_not_found');
    emitAudit(this.events, { action: AuditEvent.TASK_DELETED, userId, entity: 'Task', entityId: id, entityLabel: deleted.title, severity: 'WARNING', metadata: { status: deleted.status, subtasks: deleted.subtasks.length } });
    return { message: 'task_deleted' };
  }


  async addSubtask(userId: string, id: string, dto: CreateSubtaskDto) {
    const task = await this.findOwned(userId, id);
    if (task.subtasks.length >= MAX_SUBTASKS) throw new BadRequestException('too_many_subtasks');

    task.subtasks.push(this.buildSubtask(dto, task.deadline));
    await task.save();
    emitAudit(this.events, { action: AuditEvent.SUBTASK_ADDED, userId, entity: 'Subtask', entityId: null, entityLabel: dto.title, metadata: { taskId: id, taskTitle: task.title } });
    return this.view(task);
  }

  async updateSubtask(userId: string, id: string, subtaskId: string, dto: UpdateSubtaskDto) {
    const task = await this.findOwned(userId, id);
    const sub = (task.subtasks as any[]).find((s) => s._id.toString() === subtaskId);
    if (!sub) throw new NotFoundException('subtask_not_found');

    if (dto.title !== undefined) sub.title = dto.title;
    const wasDone = !!sub.completed;
    if (dto.completed !== undefined) sub.completed = dto.completed;

    const deadline = dto.deadline === undefined ? (sub.deadline ?? null) : dto.deadline === null ? null : new Date(dto.deadline);
    const keptHours = dto.deadline === null ? null : (sub.reminderHoursBefore ?? null);
    const hours = dto.reminderHoursBefore === undefined ? keptHours : dto.reminderHoursBefore;
    const scheduleChanged = dto.deadline !== undefined || dto.reminderHoursBefore !== undefined;
    if (scheduleChanged) {
      this.assertSubtaskSchedule(deadline, hours, task.deadline);
      sub.deadline = deadline;
      sub.reminderHoursBefore = hours;
      sub.reminderSentAt = null;
    }

    await task.save();
    emitAudit(this.events, { action: AuditEvent.SUBTASK_UPDATED, userId, entity: 'Subtask', entityId: subtaskId, entityLabel: sub.title, metadata: { taskId: id, taskTitle: task.title, ...(wasDone !== !!sub.completed ? { completed: !!sub.completed } : {}) } });
    return this.view(task);
  }

  async removeSubtask(userId: string, id: string, subtaskId: string) {
    const task = await this.findOwned(userId, id);
    const before = task.subtasks.length;
    const removed = (task.subtasks as any[]).find((s) => s._id.toString() === subtaskId);
    task.subtasks = (task.subtasks as any[]).filter((s) => s._id.toString() !== subtaskId) as any;
    if (task.subtasks.length === before) throw new NotFoundException('subtask_not_found');

    await task.save();
    emitAudit(this.events, { action: AuditEvent.SUBTASK_REMOVED, userId, entity: 'Subtask', entityId: subtaskId, entityLabel: removed?.title, metadata: { taskId: id, taskTitle: task.title } });
    return this.view(task);
  }
}
