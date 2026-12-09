import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import {
  NotificationEvent,
  NotificationType,
} from '../../../../common/enums/shared/notification-events.enum';
import type {
  PasswordChangedEvent,
  TaskCompletedEvent,
  TaskDueSoonEvent,
} from '../events/notification.events';
import { NotificationService } from '../service/notification.service';

// Turns events from other modules into notifications. A failure here must never
// break the request that emitted the event, so every handler is wrapped.
@Injectable()
export class NotificationListener {
  private readonly logger = new Logger(NotificationListener.name);

  constructor(private readonly notifications: NotificationService) {}

  private async safely(name: string, work: () => Promise<unknown>) {
    try {
      await work();
    } catch (err) {
      this.logger.error(`${name} failed: ${(err as Error).message}`);
    }
  }

  @OnEvent(NotificationEvent.TASK_DUE_SOON, { async: true })
  onTaskDueSoon(e: TaskDueSoonEvent) {
    // The reminder job already emails the owner, so this one is in-app only.
    return this.safely('task due soon', () =>
      this.notifications.createForUser({
        userId: e.userId,
        type: NotificationType.TASK_DUE_SOON,
        title: 'Task due soon',
        body: `"${e.taskTitle}" is due ${e.deadlineText}.`,
        entity: { type: 'task', id: e.taskId },
      }),
    );
  }

  @OnEvent(NotificationEvent.TASK_COMPLETED, { async: true })
  onTaskCompleted(e: TaskCompletedEvent) {
    return this.safely('task completed', () =>
      this.notifications.createForUser({
        userId: e.userId,
        type: NotificationType.TASK_COMPLETED,
        title: 'Task completed',
        body: `You completed "${e.taskTitle}". Nice work!`,
        entity: { type: 'task', id: e.taskId },
      }),
    );
  }

  @OnEvent(NotificationEvent.PASSWORD_CHANGED, { async: true })
  onPasswordChanged(e: PasswordChangedEvent) {
    // Security notice: in-app AND email.
    return this.safely('password changed', () =>
      this.notifications.createForUser({
        userId: e.userId,
        type: NotificationType.PASSWORD_CHANGED,
        title: 'Your password was changed',
        body: 'Your password was just reset and you were signed out everywhere. If this was not you, reset it again right away.',
        email: true,
      }),
    );
  }
}
