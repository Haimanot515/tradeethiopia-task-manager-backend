import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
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
  @ApiOperation({ summary: 'My account activity with date and time. Filter by event, entity, outcome, severity, dates and name' })
  mine(@CurrentUser() user: AuthUser, @Query() query: MyActivityQueryDto) {
    return this.auditLogs.findMine(user.id, query);
  }

  @Get('me/summary')
  @ApiOperation({ summary: 'Totals and counts per event for the same filters' })
  summary(@CurrentUser() user: AuthUser, @Query() query: MyActivityQueryDto) {
    return this.auditLogs.summary(user.id, query);
  }

  @Get('me/filters')
  @ApiOperation({ summary: 'Values to fill the filter dropdowns' })
  filters() {
    return this.auditLogs.filters();
  }

  @Get('me/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="activity-log.csv"')
  @ApiOperation({ summary: 'Download my activity as CSV (up to 5000 rows, same filters)' })
  export(@CurrentUser() user: AuthUser, @Query() query: MyActivityQueryDto) {
    return this.auditLogs.exportCsv(user.id, query);
  }
}
