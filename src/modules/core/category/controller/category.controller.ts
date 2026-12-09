import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { CategoryDto } from '../dto/category.dto';
import { CategoryService } from '../service/category.service';

@ApiTags('Categories')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('categories')
export class CategoryController {
  constructor(private readonly categories: CategoryService) {}

  @Get()
  @ApiOperation({ summary: 'List my categories' })
  list(@CurrentUser() user: AuthUser) {
    return this.categories.list(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a category' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CategoryDto) {
    return this.categories.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a category' })
  rename(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CategoryDto) {
    return this.categories.rename(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a category (its tasks become uncategorised)' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.categories.remove(user.id, id);
  }
}
