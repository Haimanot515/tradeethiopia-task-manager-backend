import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Category, CategorySchema } from '../../../database/schemas/category.schema';
import { Task, TaskSchema } from '../../../database/schemas/task.schema';
import { AuthModule } from '../../auth/auth.module';
import { TaskViewsController } from './controller/task-views.controller';
import { TaskController } from './controller/task.controller';
import { TaskViewsService } from './service/task-views.service';
import { TaskService } from './service/task.service';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Task.name, schema: TaskSchema },
      { name: Category.name, schema: CategorySchema },
    ]),
  ],
  controllers: [TaskViewsController, TaskController],
  providers: [TaskService, TaskViewsService],
  exports: [TaskService],
})
export class TaskModule {}
