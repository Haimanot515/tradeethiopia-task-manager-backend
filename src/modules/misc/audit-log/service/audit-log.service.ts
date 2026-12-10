import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { AuditEvent, BACKGROUND_EVENTS } from '../../../../common/enums/shared/audit-events.enum';
import { dayRange, formatLocalDateTime, timeZoneLabel } from '../../../../common/utils/date-range.util';
import { AuditLog, AuditLogDocument } from '../../../../database/schemas/audit-log.schema';
import { AUDIT_ENTITIES, MyActivityQueryDto } from '../dto/audit-log.dto';
import { AuditEventPayload, emitAudit } from '../events/audit.events';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A spreadsheet treats a cell starting with = + - or @ as a formula, so it is defused.
const csvCell = (value: unknown): string => {
  let text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

// "task.status_changed" becomes "Task status changed".
const labelOf = (action: string): string => {
  const [group, ...rest] = action.split('.');
  const text = `${group} ${rest.join(' ')}`.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const EXPORT_LIMIT = 5000;

@Injectable()
export class AuditLogService {
  constructor(
    @InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLogDocument>,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async record(payload: AuditEventPayload): Promise<void> {
    await this.auditModel.create({
      ...payload,
      userId: payload.userId ? new Types.ObjectId(payload.userId) : null,
      entityLabel: payload.entityLabel?.slice(0, 200) ?? null,
      userAgent: payload.userAgent?.slice(0, 255) ?? null,
    });
  }

  private buildFilter(userId: string, q: MyActivityQueryDto) {
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId) };

    const action: Record<string, unknown> = {};
    if (q.action?.length) action.$in = q.action;
    if (q.hideBackground) action.$nin = BACKGROUND_EVENTS;
    if (Object.keys(action).length) filter.action = action;

    if (q.entity) filter.entity = q.entity;
    if (q.outcome) filter.outcome = q.outcome;
    if (q.severity) filter.severity = q.severity;
    if (q.search?.trim()) filter.entityLabel = { $regex: escapeRegex(q.search.trim()), $options: 'i' };

    if (q.from && q.to && q.from > q.to) throw new BadRequestException('invalid_date_range');
    const createdAt: Record<string, Date> = {};
    if (q.from) createdAt.$gte = dayRange(q.from).start;
    if (q.to) createdAt.$lt = dayRange(q.to).end;
    if (Object.keys(createdAt).length) filter.createdAt = createdAt;

    return filter;
  }

  private view(a: any) {
    const when = formatLocalDateTime(a.createdAt);
    return { ...a, label: labelOf(a.action), date: when.date, time: when.time, dateTime: when.dateTime, timeZone: when.timeZone };
  }

  async findMine(userId: string, q: MyActivityQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const dir = q.order === 'asc' ? 1 : -1;
    const filter = this.buildFilter(userId, q);

    const [items, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .select('action outcome severity entity entityId entityLabel metadata ipAddress userAgent route source requestId createdAt')
        .sort({ createdAt: dir, _id: dir })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.auditModel.countDocuments(filter),
    ]);

    return {
      items: items.map((a) => this.view(a)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      timeZone: timeZoneLabel(),
    };
  }

  // Counts for the same filters, so the page can show totals above the list.
  async summary(userId: string, q: MyActivityQueryDto) {
    const match = this.buildFilter(userId, q);
    const [result] = await this.auditModel.aggregate([
      { $match: match },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                failures: { $sum: { $cond: [{ $eq: ['$outcome', 'FAILURE'] }, 1, 0] } },
                warnings: { $sum: { $cond: [{ $ne: ['$severity', 'INFO'] }, 1, 0] } },
                firstAt: { $min: '$createdAt' },
                lastAt: { $max: '$createdAt' },
              },
            },
          ],
          byAction: [{ $group: { _id: '$action', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
          byEntity: [{ $group: { _id: '$entity', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        },
      },
    ]);

    const t = result?.totals?.[0];
    return {
      total: t?.total ?? 0,
      failures: t?.failures ?? 0,
      warnings: t?.warnings ?? 0,
      firstAt: t?.firstAt ? formatLocalDateTime(t.firstAt).dateTime : null,
      lastAt: t?.lastAt ? formatLocalDateTime(t.lastAt).dateTime : null,
      timeZone: timeZoneLabel(),
      byAction: (result?.byAction ?? []).map((r: any) => ({ action: r._id, label: labelOf(r._id), count: r.count })),
      byEntity: (result?.byEntity ?? []).map((r: any) => ({ entity: r._id, count: r.count })),
    };
  }

  // Values for the filter dropdowns.
  filters() {
    return {
      actions: Object.values(AuditEvent).map((value) => ({ value, label: labelOf(value), group: value.split('.')[0] })),
      entities: AUDIT_ENTITIES,
      outcomes: ['SUCCESS', 'FAILURE'],
      severities: ['INFO', 'WARNING', 'CRITICAL'],
      timeZone: timeZoneLabel(),
    };
  }

  async exportCsv(userId: string, q: MyActivityQueryDto): Promise<string> {
    const filter = this.buildFilter(userId, q);
    const dir = q.order === 'asc' ? 1 : -1;
    const rows = await this.auditModel.find(filter).sort({ createdAt: dir, _id: dir }).limit(EXPORT_LIMIT).lean();

    emitAudit(this.events, {
      action: AuditEvent.AUDIT_EXPORTED,
      userId,
      entity: 'AuditLog',
      metadata: { rows: rows.length },
    });

    const head = ['Date', 'Time', 'Time zone', 'Event', 'Outcome', 'Severity', 'Entity', 'Name', 'IP address', 'Browser', 'Source', 'Details'];
    const lines = rows.map((a: any) => {
      const when = formatLocalDateTime(a.createdAt);
      return [when.date, when.time, when.timeZone, a.action, a.outcome, a.severity, a.entity, a.entityLabel, a.ipAddress, a.userAgent, a.source, a.metadata]
        .map(csvCell)
        .join(',');
    });
    return [head.map(csvCell).join(','), ...lines].join('\r\n');
  }
}
