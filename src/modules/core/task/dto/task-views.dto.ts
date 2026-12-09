import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

import { TaskQueryDto } from './task.dto';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'date must be in YYYY-MM-DD format';

export class WeekQueryDto extends TaskQueryDto {
  @ApiPropertyOptional({
    description: 'Any date inside the wanted week (YYYY-MM-DD). Defaults to the current week.',
    example: '2026-12-09',
  })
  @IsOptional()
  @Matches(DATE_ONLY, { message: DATE_MESSAGE })
  date?: string;
}

export class YearQueryDto extends TaskQueryDto {
  @ApiPropertyOptional({ description: 'Calendar year. Defaults to the current year.', example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1970)
  @Max(2100)
  year?: number;
}

export class DayQueryDto extends TaskQueryDto {
  @ApiProperty({ description: 'The day to show (YYYY-MM-DD).', example: '2026-12-10' })
  @Matches(DATE_ONLY, { message: DATE_MESSAGE })
  date: string;
}

export class BoardQueryDto extends OmitType(TaskQueryDto, ['status', 'sortBy', 'order', 'page', 'limit'] as const) {}

export class MonthQueryDto {
  @ApiPropertyOptional({ description: 'Calendar year. Defaults to the current year.', example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1970)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({ description: 'Month 1-12. Defaults to the current month.', example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;
}
