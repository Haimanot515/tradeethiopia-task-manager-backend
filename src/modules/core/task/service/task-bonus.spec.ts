import { Recurrence } from '../../../../common/enums/recurrence.enum';
import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { TaskService } from './task.service';

const USER_ID = '65f000000000000000000001';
const TASK_ID = '65f0000000000000000000aa';
const DAY = 86_400_000;

function makeTask(over: Record<string, unknown> = {}) {
  return {
    id: TASK_ID,
    _id: TASK_ID,
    userId: USER_ID,
    title: 'Water plants',
    description: '',
    priority: 'medium',
    priorityRank: 2,
    status: TaskStatus.PENDING,
    deadline: new Date(Date.now() + 2 * DAY),
    categoryId: null,
    recurrence: Recurrence.WEEKLY,
    reminderHoursBefore: 3,
    reminderSentAt: null,
    subtasks: [{ _id: { toString: () => 's1' }, title: 'Step', completed: true }],
    save: jest.fn().mockResolvedValue(undefined),
    ...over,
  };
}

function build(task: unknown, claim: unknown = { _id: TASK_ID }) {
  const taskModel = {
    findOne: jest.fn().mockResolvedValue(task),
    findOneAndUpdate: jest.fn().mockResolvedValue(claim),
    updateOne: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({ id: 'new', title: 'Water plants' }),
  };
  const service = new TaskService(taskModel as any, {} as any, { emit: jest.fn() } as any);
  return { service, taskModel };
}

describe('Recurring tasks', () => {
  it('creates the next weekly task with subtasks reset when completed', async () => {
    const task = makeTask();
    const { service, taskModel } = build(task);

    await service.complete(USER_ID, TASK_ID);

    const created = taskModel.create.mock.calls[0][0];
    expect(created.deadline.getTime()).toBe(task.deadline.getTime() + 7 * DAY);
    expect(created.status).toBe(TaskStatus.PENDING);
    expect(created.subtasks).toEqual([{ title: 'Step', completed: false }]);
    expect(created.recurrence).toBe(Recurrence.WEEKLY);
    expect(created.reminderHoursBefore).toBe(3);
  });

  it('never creates the next task twice', async () => {
    const { service, taskModel } = build(makeTask(), null); // claim already taken
    await service.complete(USER_ID, TASK_ID);
    expect(taskModel.create).not.toHaveBeenCalled();
  });

  it('does nothing for non-recurring tasks', async () => {
    const { service, taskModel } = build(makeTask({ recurrence: Recurrence.NONE }));
    await service.complete(USER_ID, TASK_ID);
    expect(taskModel.create).not.toHaveBeenCalled();
  });

  it('also repeats when completed through PATCH /tasks/:id', async () => {
    const { service, taskModel } = build(makeTask());
    await service.update(USER_ID, TASK_ID, { status: TaskStatus.COMPLETED });
    expect(taskModel.create).toHaveBeenCalledTimes(1);
  });
});

describe('Custom reminders', () => {
  it('allows a new reminder when the reminder interval changes', async () => {
    const task = makeTask({ reminderSentAt: new Date(), reminderHoursBefore: null });
    const { service } = build(task);

    await service.update(USER_ID, TASK_ID, { reminderHoursBefore: 6 });

    expect(task.reminderHoursBefore).toBe(6);
    expect(task.reminderSentAt).toBeNull();
  });
});
