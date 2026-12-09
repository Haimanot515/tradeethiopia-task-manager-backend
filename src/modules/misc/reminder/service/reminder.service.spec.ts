import { ReminderService } from './reminder.service';

const task = {
  _id: 't1',
  userId: 'u1',
  title: 'Finish the report',
  deadline: new Date('2026-12-10T09:00:00Z'),
};
const user = { _id: 'u1', name: 'Abel', email: 'abel@example.com' };

function build(opts: { tasks?: unknown[]; claim?: unknown; mailFails?: boolean } = {}) {
  const taskModel = {
    find: jest.fn().mockReturnValue({
      sort: () => ({ limit: () => ({ lean: () => Promise.resolve(opts.tasks ?? [task]) }) }),
    }),
    findOneAndUpdate: jest.fn().mockResolvedValue('claim' in opts ? opts.claim : task),
    updateOne: jest.fn().mockResolvedValue({}),
  };
  const userModel = {
    find: jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve([user]) }) }),
  };
  const mail = {
    sendReminder: opts.mailFails
      ? jest.fn().mockRejectedValue(new Error('smtp down'))
      : jest.fn().mockResolvedValue(undefined),
  };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const service = new ReminderService(taskModel as any, userModel as any, mail as any, config as any);
  return { service, taskModel, mail };
}

describe('ReminderService', () => {
  const now = new Date('2026-12-09T09:00:00Z');

  it('emails the owner and marks the task as reminded', async () => {
    const { service, taskModel, mail } = build();
    expect(await service.sendDueReminders(now)).toBe(1);
    expect(mail.sendReminder).toHaveBeenCalledWith(
      'abel@example.com',
      'Abel',
      'Finish the report',
      expect.stringContaining('2026-12-10 12:00'), // 09:00 UTC = 12:00 at UTC+3
    );
    expect(taskModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('does not send twice when another run already claimed the task', async () => {
    const { service, mail } = build({ claim: null });
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('releases the claim when the email fails so it is retried', async () => {
    const { service, taskModel } = build({ mailFails: true });
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(taskModel.updateOne).toHaveBeenCalledWith({ _id: 't1', reminderSentAt: now }, { reminderSentAt: null });
  });

  it('does nothing when no tasks are due', async () => {
    const { service, mail } = build({ tasks: [] });
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });
});
