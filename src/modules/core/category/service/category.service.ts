import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Model, Types, isValidObjectId } from 'mongoose';

import { Category, CategoryDocument } from '../../../../database/schemas/category.schema';
import { Task, TaskDocument } from '../../../../database/schemas/task.schema';
import { CategoryDto } from '../dto/category.dto';
import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { emitAudit } from '../../../misc/audit-log/events/audit.events';

@Injectable()
export class CategoryService {
  constructor(
    @InjectModel(Category.name) private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  private view(c: CategoryDocument) {
    return { id: c.id as string, name: c.name, createdAt: c.createdAt, updatedAt: c.updatedAt };
  }

  private oid(id: string): Types.ObjectId {
    if (!isValidObjectId(id)) throw new NotFoundException('category_not_found');
    return new Types.ObjectId(id);
  }

  async list(userId: string) {
    const items = await this.categoryModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ nameKey: 1 });
    return items.map((c) => this.view(c));
  }

  async create(userId: string, dto: CategoryDto) {
    try {
      const c = await this.categoryModel.create({
        userId: new Types.ObjectId(userId),
        name: dto.name,
        nameKey: dto.name.toLowerCase(),
      });
      emitAudit(this.events, { action: AuditEvent.CATEGORY_CREATED, userId, entity: 'Category', entityId: c.id, entityLabel: c.name });
      return this.view(c);
    } catch (err: any) {
      if (err?.code === 11000) throw new ConflictException('category_already_exists');
      throw err;
    }
  }

  async rename(userId: string, id: string, dto: CategoryDto) {
    try {
      const c = await this.categoryModel.findOneAndUpdate(
        { _id: this.oid(id), userId: new Types.ObjectId(userId) },
        { name: dto.name, nameKey: dto.name.toLowerCase() },
        { new: true },
      );
      if (!c) throw new NotFoundException('category_not_found');
      emitAudit(this.events, { action: AuditEvent.CATEGORY_RENAMED, userId, entity: 'Category', entityId: c.id, entityLabel: c.name });
      return this.view(c);
    } catch (err: any) {
      if (err?.code === 11000) throw new ConflictException('category_already_exists');
      throw err;
    }
  }

  async remove(userId: string, id: string) {
    const _id = this.oid(id);
    const uid = new Types.ObjectId(userId);

    const deleted = await this.categoryModel.findOneAndDelete({ _id, userId: uid });
    if (!deleted) throw new NotFoundException('category_not_found');

    // Tasks keep existing, they just become uncategorised.
    const res = await this.taskModel.updateMany(
      { userId: uid, categoryId: _id },
      { categoryId: null },
    );
    emitAudit(this.events, { action: AuditEvent.CATEGORY_DELETED, userId, entity: 'Category', entityId: id, entityLabel: deleted.name, severity: 'WARNING', metadata: { tasksUnassigned: res.modifiedCount } });
    return { message: 'category_deleted', tasksUnassigned: res.modifiedCount };
  }
}
