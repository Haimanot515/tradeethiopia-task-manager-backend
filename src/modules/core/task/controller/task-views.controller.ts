import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { BoardQueryDto, DayQueryDto, MonthQueryDto, WeekQueryDto, YearQueryDto } from '../dto/task-views.dto';
import { TaskViewsService } from '../service/task-views.service';

@ApiTags('Task date views')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('tasks/views')
export class TaskViewsController {
  constructor(private readonly views: TaskViewsService) {}

  @Get('week')
  @ApiOperation({ summary: 'Tasks due in a week (Monday to Sunday). Defaults to the current week.' })
  week(@CurrentUser() user: AuthUser, @Query() query: WeekQueryDto) {
    return this.views.week(user.id, query);
  }

  @Get('year')
  @ApiOperation({ summary: 'Tasks due in a calendar year. Defaults to the current year.' })
  year(@CurrentUser() user: AuthUser, @Query() query: YearQueryDto) {
    return this.views.year(user.id, query);
  }

  @Get('month')
  @ApiOperation({ summary: 'Monthly calendar: tasks and counts for every day of a month. Defaults to the current month.' })
  month(@CurrentUser() user: AuthUser, @Query() query: MonthQueryDto) {
    return this.views.month(user.id, query);
  }

  @Get('board')
  @ApiOperation({ summary: 'Kanban board: my tasks grouped by status (pending, in_progress, completed).' })
  board(@CurrentUser() user: AuthUser, @Query() query: BoardQueryDto) {
    return this.views.board(user.id, query);
  }

  @Get('day')
  @ApiOperation({ summary: 'Tasks due on a specific date (date picker).' })
  day(@CurrentUser() user: AuthUser, @Query() query: DayQueryDto) {
    return this.views.day(user.id, query);
  }
}
