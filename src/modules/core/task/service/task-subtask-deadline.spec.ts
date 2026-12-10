import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { TaskService } from './task.service';

const USER_ID = '65f000000000000000000001';
const TASK_ID = '65f0000000000000000000aa';
const DAY = 86_400_000;

function makeTask(over: Record<string, unknown> = {}) {
  const deadline = new Date(Date.now() + 5 * DAY);
  const subtasks: any[] = [
    { _id: { toString: () => 's1' }, title: 'Draft', completed: false, deadline: new Date(Date.now() + 3 * DAY), reminderHoursBefore: 2 },
  ];
  return {
    id: TASK_ID,
    _id: TASK_ID,
    userId: USER_ID,
    title: 'Report',
    description: '',
    priority: 'medium',
    priorityRank: 2,
    status: TaskStatus.PENDING,
    deadline,
    categoryId: null,
    recurrence: 'none',
    reminderHoursBefore: null,
    reminderSentAt: null,
    subtasks,
    save: jest.fn().mockResolvedValue(undefined),
    ...over,
  };
}

function build(task: any) {
  const taskModel = {
    findOne: jest.fn().mockResolvedValue(task),
    create: jest.fn().mockImplementation((doc) => Promise.resolve({ id: 'new', ...doc, deadline: doc.deadline, subtasks: [] })),
  };
  const service = new TaskService(taskModel as any, {} as any, { emit: jest.fn() } as any);
  return { service, taskModel };
}

describe('Subtask deadlines', () => {
  it('rejects a subtask deadline later than the task deadline when adding', async () => {
    const task = makeTask();
    const { service } = build(task);
    const late = new Date(task.deadline.getTime() + DAY).toISOString();
    await expect(service.addSubtask(USER_ID, TASK_ID, { title: 'Late', deadline: late })).rejects.toThrow('subtask_deadline_after_task_deadline');
  });

  it('accepts a subtask deadline equal to the task deadline', async () => {
    const task = makeTask();
    const push = task.subtasks.push.bind(task.subtasks);
    task.subtasks.push = (s: any) => push({ _id: { toString: () => 's2' }, ...s });
    const { service } = build(task);
    await service.addSubtask(USER_ID, TASK_ID, { title: 'Same day', deadline: task.deadline.toISOString() });
    expect(task.subtasks).toHaveLength(2);
    expect(task.subtasks[1].deadline.getTime()).toBe(task.deadline.getTime());
  });

  it('rejects a reminder on a subtask that has no deadline', async () => {
    const { service } = build(makeTask());
    await expect(service.addSubtask(USER_ID, TASK_ID, { title: 'No date', reminderHoursBefore: 3 })).rejects.toThrow('subtask_reminder_requires_deadline');
  });

  it('rejects moving a subtask deadline past the task deadline', async () => {
    const task = makeTask();
    const { service } = build(task);
    const late = new Date(task.deadline.getTime() + DAY).toISOString();
    await expect(service.updateSubtask(USER_ID, TASK_ID, 's1', { deadline: late })).rejects.toThrow('subtask_deadline_after_task_deadline');
  });

  it('resets the sent flag when the subtask deadline changes', async () => {
    const task = makeTask();
    task.subtasks[0].reminderSentAt = new Date();
    const { service } = build(task);
    await service.updateSubtask(USER_ID, TASK_ID, 's1', { deadline: new Date(Date.now() + 4 * DAY).toISOString() });
    expect(task.subtasks[0].reminderSentAt).toBeNull();
  });

  it('clears the reminder when the subtask deadline is cleared', async () => {
    const task = makeTask();
    const { service } = build(task);
    await service.updateSubtask(USER_ID, TASK_ID, 's1', { deadline: null });
    expect(task.subtasks[0].deadline).toBeNull();
    expect(task.subtasks[0].reminderHoursBefore).toBeNull();
  });

  it('rejects shortening the task deadline below a subtask deadline', async () => {
    const task = makeTask();
    const { service } = build(task);
    const early = new Date(Date.now() + 1 * DAY).toISOString();
    await expect(service.update(USER_ID, TASK_ID, { deadline: early })).rejects.toThrow('task_deadline_before_subtask_deadline');
  });

  it('allows extending the task deadline', async () => {
    const task = makeTask();
    const { service } = build(task);
    const later = new Date(Date.now() + 9 * DAY).toISOString();
    await service.update(USER_ID, TASK_ID, { deadline: later });
    expect(task.deadline.toISOString()).toBe(later);
  });

  it('rejects a late subtask when creating a task', async () => {
    const { service } = build(makeTask());
    const deadline = new Date(Date.now() + 2 * DAY).toISOString();
    const late = new Date(Date.now() + 3 * DAY).toISOString();
    await expect(service.create(USER_ID, { title: 'New', deadline, subtasks: [{ title: 'Late', deadline: late }] })).rejects.toThrow('subtask_deadline_after_task_deadline');
  });
});
