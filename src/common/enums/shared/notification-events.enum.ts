export enum NotificationType {
  TASK_DUE_SOON = 'task_due_soon',
  TASK_COMPLETED = 'task_completed',
  PASSWORD_CHANGED = 'password_changed',
}

// Event names other modules emit and NotificationListener handles.
export enum NotificationEvent {
  TASK_DUE_SOON = 'notification.task_due_soon',
  TASK_COMPLETED = 'notification.task_completed',
  PASSWORD_CHANGED = 'notification.password_changed',
}
