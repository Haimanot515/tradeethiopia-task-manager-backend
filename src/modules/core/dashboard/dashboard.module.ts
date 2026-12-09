import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Task, TaskSchema } from '../../../database/schemas/task.schema';
import { AuthModule } from '../../auth/auth.module';
import { DashboardController } from './controller/dashboard.controller';
import { DashboardService } from './service/dashboard.service';

@Module({
  imports: [AuthModule, MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
