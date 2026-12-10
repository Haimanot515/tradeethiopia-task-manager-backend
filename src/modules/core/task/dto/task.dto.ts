import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { Priority } from '../../../../common/enums/priority.enum';
import { Recurrence } from '../../../../common/enums/recurrence.enum';
import { TaskStatus } from '../../../../common/enums/task-status.enum';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SubtaskInputDto {
  @ApiProperty({ example: 'Write the introduction' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Subtask deadline, ISO 8601. Must not be later than the task deadline.', nullable: true, example: '2026-12-14T09:00:00+03:00' })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadline?: string | null;

  @ApiPropertyOptional({ type: Number, description: 'Remind this many hours before the subtask deadline (1-168). null = default 24h.', nullable: true, example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  reminderHoursBefore?: number | null;
}

export class CreateTaskDto {
  @ApiProperty({ example: 'Finish the report', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: Priority, default: Priority.MEDIUM })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ enum: TaskStatus, default: TaskStatus.PENDING })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiProperty({ description: 'ISO 8601 date and time', example: '2026-12-15T09:00:00+03:00' })
  @IsISO8601({ strict: true })
  deadline: string;

  @ApiPropertyOptional({ type: String, description: 'Category id, or null to remove the category', nullable: true })
  @IsOptional()
  @IsMongoId()
  categoryId?: string | null;

  @ApiPropertyOptional({ enum: Recurrence, default: Recurrence.NONE, description: 'Repeat daily or weekly' })
  @IsOptional()
  @IsEnum(Recurrence)
  recurrence?: Recurrence;

  @ApiPropertyOptional({
    type: Number,
    description: 'Custom reminder: hours before the deadline (1-168). null = default 24h.',
    nullable: true,
    example: 3,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  reminderHoursBefore?: number | null;

  @ApiPropertyOptional({ type: [SubtaskInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SubtaskInputDto)
  subtasks?: SubtaskInputDto[];
}

// Subtasks are managed through their own endpoints.
export class UpdateTaskDto extends PartialType(OmitType(CreateTaskDto, ['subtasks'] as const)) {}

export class CreateSubtaskDto {
  @ApiProperty({ example: 'Collect references' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ type: String, description: 'Subtask deadline, ISO 8601. Must not be later than the task deadline.', nullable: true, example: '2026-12-14T09:00:00+03:00' })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadline?: string | null;

  @ApiPropertyOptional({ type: Number, description: 'Remind this many hours before the subtask deadline (1-168). null = default 24h.', nullable: true, example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  reminderHoursBefore?: number | null;
}

export class UpdateSubtaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  completed?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Subtask deadline, ISO 8601. Must not be later than the task deadline. null clears it.', nullable: true, example: '2026-12-14T09:00:00+03:00' })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadline?: string | null;

  @ApiPropertyOptional({ type: Number, description: 'Remind this many hours before the subtask deadline (1-168). null = default 24h.', nullable: true, example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  reminderHoursBefore?: number | null;
}

export class TaskQueryDto {
  @ApiPropertyOptional({ description: 'Search in the title' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: TaskStatus })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @ApiPropertyOptional({ enum: ['deadline', 'priority'], default: 'deadline' })
  @IsOptional()
  @IsIn(['deadline', 'priority'])
  sortBy?: 'deadline' | 'priority' = 'deadline';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc', description: 'For priority, desc = high first' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'asc';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
