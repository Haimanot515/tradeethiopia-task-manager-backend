import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { timeZoneLabel } from '../../../../common/utils/date-range.util';
import { Task, TaskDocument } from '../../../../database/schemas/task.schema';

@Injectable()
export class DashboardService {
  constructor(@InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>) {}

  async summary(userId: string) {
    const uid = new Types.ObjectId(userId);

    const [byStatus, overdue] = await Promise.all([
      this.taskModel.aggregate<{ _id: TaskStatus; count: number }>([
        { $match: { userId: uid } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      // Overdue = past deadline AND not completed
      this.taskModel.countDocuments({
        userId: uid,
        status: { $ne: TaskStatus.COMPLETED },
        deadline: { $lt: new Date() },
      }),
    ]);

    const count = (s: TaskStatus) => byStatus.find((r) => r._id === s)?.count ?? 0;
    const pending = count(TaskStatus.PENDING);
    const inProgress = count(TaskStatus.IN_PROGRESS);
    const completed = count(TaskStatus.COMPLETED);
    const total = pending + inProgress + completed;

    return {
      total,
      pending,
      inProgress,
      completed,
      overdue,
      completionPercentage: total === 0 ? 0 : Math.round((completed / total) * 1000) / 10,
      timeZone: timeZoneLabel(),
      generatedAt: new Date().toISOString(),
    };
  }
}
