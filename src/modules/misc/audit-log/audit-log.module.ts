import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuditLog, AuditLogSchema } from '../../../database/schemas/audit-log.schema';
import { AuthModule } from '../../auth/auth.module';
import { MyAuditController } from './controller/my-audit.controller';
import { AuditLogListener } from './listeners/audit-log.listener';
import { AuditLogService } from './service/audit-log.service';

@Module({
  imports: [AuthModule, MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }])],
  controllers: [MyAuditController],
  providers: [AuditLogService, AuditLogListener],
})
export class AuditLogModule {}
