import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import {
  CreateSubtaskDto,
  CreateTaskDto,
  TaskQueryDto,
  UpdateSubtaskDto,
  UpdateTaskDto,
} from '../dto/task.dto';
import { TaskService } from '../service/task.service';

@ApiTags('Tasks')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TaskController {
  constructor(private readonly tasks: TaskService) {}

  @Post()
  @ApiOperation({ summary: 'Create a task' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List my tasks (search, filter, sort, paginate)' })
  list(@CurrentUser() user: AuthUser, @Query() query: TaskQueryDto) {
    return this.tasks.list(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one of my tasks' })
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tasks.get(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a task' })
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(user.id, id, dto);
  }

  @Patch(':id/complete')
  @ApiOperation({ summary: 'Mark a task as completed' })
  complete(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tasks.complete(user.id, id);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a task' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tasks.remove(user.id, id);
  }

  @Post(':id/subtasks')
  @ApiOperation({ summary: 'Add a subtask' })
  addSubtask(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateSubtaskDto) {
    return this.tasks.addSubtask(user.id, id, dto);
  }

  @Patch(':id/subtasks/:subtaskId')
  @ApiOperation({ summary: 'Rename or check off a subtask' })
  updateSubtask(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('subtaskId') subtaskId: string,
    @Body() dto: UpdateSubtaskDto,
  ) {
    return this.tasks.updateSubtask(user.id, id, subtaskId, dto);
  }

  @Delete(':id/subtasks/:subtaskId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a subtask' })
  removeSubtask(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('subtaskId') subtaskId: string,
  ) {
    return this.tasks.removeSubtask(user.id, id, subtaskId);
  }
}
