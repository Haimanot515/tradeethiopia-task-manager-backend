import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { AuditLog, AuditLogDocument } from '../../../../database/schemas/audit-log.schema';
import { MyActivityQueryDto } from '../dto/audit-log.dto';
import { AuditEventPayload } from '../events/audit.events';

@Injectable()
export class AuditLogService {
  constructor(@InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLogDocument>) {}

  async record(payload: AuditEventPayload): Promise<void> {
    await this.auditModel.create({
      ...payload,
      userId: payload.userId ? new Types.ObjectId(payload.userId) : null,
      entityLabel: payload.entityLabel?.slice(0, 200) ?? null,
      userAgent: payload.userAgent?.slice(0, 255) ?? null,
    });
  }

  async findMine(userId: string, q: MyActivityQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const filter = {
      userId: new Types.ObjectId(userId),
      ...(q.action ? { action: q.action as string } : {}),
    };

    const [items, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .select('action outcome severity entity entityId entityLabel metadata createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.auditModel.countDocuments(filter),
    ]);

    return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
}
