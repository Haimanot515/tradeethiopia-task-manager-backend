import { TaskStatus } from '../../../../common/enums/task-status.enum';
import { TaskService } from './task.service';

const USER_ID = '65f000000000000000000001';
const TASK_ID = '65f0000000000000000000aa';

function build(task: unknown = null) {
  const taskModel = {
    findOne: jest.fn().mockResolvedValue(task),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    findOneAndDelete: jest.fn().mockResolvedValue(null),
  };
  const events = { emit: jest.fn() };
  const service = new TaskService(taskModel as any, {} as any, events as any);
  return { service, taskModel, events };
}

const makeTask = () => ({
  id: TASK_ID,
  title: 'Report',
  status: TaskStatus.PENDING,
  deadline: new Date('2030-01-01T10:00:00Z'),
  reminderSentAt: new Date(),
  subtasks: [],
  save: jest.fn().mockResolvedValue(undefined),
});

describe('TaskService', () => {
  it('only looks up tasks owned by the caller', async () => {
    const { service, taskModel } = build();

    await expect(service.get(USER_ID, TASK_ID)).rejects.toThrow('task_not_found');
    const filter = taskModel.findOne.mock.calls[0][0];
    expect(String(filter.userId)).toBe(USER_ID);
  });

  it("cannot delete someone else's task", async () => {
    const { service } = build();

    await expect(service.remove(USER_ID, TASK_ID)).rejects.toThrow('task_not_found');
  });

  it('allows a new reminder when the deadline changes', async () => {
    const task = makeTask();
    const { service } = build(task);

    await service.update(USER_ID, TASK_ID, { deadline: '2030-02-01T10:00:00Z' });

    expect(task.reminderSentAt).toBeNull();
  });

  it('completes a task only once', async () => {
    const task = makeTask();
    const { service } = build(task);

    await service.complete(USER_ID, TASK_ID);
    await service.complete(USER_ID, TASK_ID);

    expect(task.save).toHaveBeenCalledTimes(1);
  });
});
