import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { User, UserDocument } from '../../../../database/schemas/user.schema';
import { emitAudit } from '../../../misc/audit-log/events/audit.events';
import { UpdateProfileDto } from '../dto/user.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  private view(u: UserDocument) {
    return {
      id: u.id as string,
      name: u.name,
      email: u.email,
      emailNotifications: u.emailNotifications !== false,
    };
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('user_not_found');
    return this.view(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const changes: UpdateProfileDto = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.emailNotifications !== undefined) changes.emailNotifications = dto.emailNotifications;

    const old = await this.userModel.findById(userId).select('name emailNotifications').lean();
    const user = await this.userModel.findByIdAndUpdate(userId, changes, { new: true });
    if (!user || !old) throw new NotFoundException('user_not_found');

    // Only fields whose value really changed are recorded, with the old and new value.
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    if (changes.name !== undefined && changes.name !== old.name) diff.name = { from: old.name, to: changes.name };
    const wasOn = old.emailNotifications !== false;
    if (changes.emailNotifications !== undefined && changes.emailNotifications !== wasOn) {
      diff.emailNotifications = { from: wasOn, to: changes.emailNotifications };
    }

    if (Object.keys(diff).length > 0) {
      emitAudit(this.events, {
        action: AuditEvent.PROFILE_UPDATED,
        userId,
        entity: 'User',
        entityId: userId,
        metadata: { fields: Object.keys(diff), changes: diff },
      });
    }
    return this.view(user);
  }
}
