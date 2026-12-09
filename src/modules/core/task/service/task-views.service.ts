import { Injectable } from '@nestjs/common';

import {
  DateRange,
  dayRange,
  monthRange,
  timeZoneLabel,
  toLocalDate,
  weekRange,
  yearRange,
} from '../../../../common/utils/date-range.util';
import { BoardQueryDto, DayQueryDto, MonthQueryDto, WeekQueryDto, YearQueryDto } from '../dto/task-views.dto';
import { TaskQueryDto } from '../dto/task.dto';
import { TaskService } from './task.service';

@Injectable()
export class TaskViewsService {
  constructor(private readonly tasks: TaskService) {}

  private async run(userId: string, period: 'week' | 'year' | 'day', range: DateRange, q: TaskQueryDto) {
    const result = await this.tasks.list(userId, q, range);
    return {
      period,
      timeZone: timeZoneLabel(),
      from: range.fromDate,
      to: range.toDate,
      ...result,
    };
  }

  week(userId: string, q: WeekQueryDto) {
    return this.run(userId, 'week', weekRange(q.date), q);
  }

  year(userId: string, q: YearQueryDto) {
    return this.run(userId, 'year', yearRange(q.year), q);
  }

  day(userId: string, q: DayQueryDto) {
    return this.run(userId, 'day', dayRange(q.date), q);
  }

  board(userId: string, q: BoardQueryDto) {
    return this.tasks.board(userId, q);
  }

  /** Monthly calendar: every day of the month with its tasks and counts (by deadline, app time zone). */
  async month(userId: string, q: MonthQueryDto) {
    const range = monthRange(q.year, q.month);
    const tasks = await this.tasks.inRange(userId, range);

    const byDay = new Map<string, typeof tasks>();
    for (const t of tasks) {
      const key = toLocalDate(new Date(t.deadline));
      byDay.set(key, [...(byDay.get(key) ?? []), t]);
    }

    const days: { date: string; total: number; completed: number; overdue: number; tasks: typeof tasks }[] = [];
    const last = Number(range.toDate.slice(8, 10));
    const prefix = range.fromDate.slice(0, 8); // YYYY-MM-
    for (let d = 1; d <= last; d++) {
      const date = `${prefix}${String(d).padStart(2, '0')}`;
      const list = byDay.get(date) ?? [];
      days.push({
        date,
        total: list.length,
        completed: list.filter((t) => t.status === 'completed').length,
        overdue: list.filter((t) => t.isOverdue).length,
        tasks: list,
      });
    }

    return {
      period: 'month',
      timeZone: timeZoneLabel(),
      from: range.fromDate,
      to: range.toDate,
      total: tasks.length,
      days,
    };
  }
}
