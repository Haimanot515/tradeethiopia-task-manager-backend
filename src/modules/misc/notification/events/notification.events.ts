export interface TaskDueSoonEvent {
  userId: string;
  taskId: string;
  taskTitle: string;
  deadlineText: string;
}

export interface TaskCompletedEvent {
  userId: string;
  taskId: string;
  taskTitle: string;
}

export interface PasswordChangedEvent {
  userId: string;
}
