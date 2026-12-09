import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { MyActivityQueryDto } from '../dto/audit-log.dto';
import { AuditLogService } from '../service/audit-log.service';

@ApiTags('Audit Logs')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('audit-logs')
export class MyAuditController {
  constructor(private readonly auditLogs: AuditLogService) {}

  @Get('me')
  @ApiOperation({ summary: 'My own account activity (newest first)' })
  mine(@CurrentUser() user: AuthUser, @Query() query: MyActivityQueryDto) {
    return this.auditLogs.findMine(user.id, query);
  }
}
