import { ReminderService } from './reminder.service';

const HOUR = 3_600_000;
const now = new Date('2026-12-09T09:00:00Z');
const user = { _id: 'u1', name: 'Abel', email: 'abel@example.com' };

function build(subtasks: unknown[], modified = 1, mailFails = false) {
  const task = { _id: 't1', userId: 'u1', title: 'Report', deadline: new Date(now.getTime() + 48 * HOUR), subtasks };
  const chain = (rows: unknown[]) => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve(rows) }) }) });
  const taskModel = {
    find: jest.fn().mockReturnValueOnce(chain([])).mockReturnValueOnce(chain([task])),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn().mockResolvedValue({ modifiedCount: modified }),
  };
  const userModel = { find: jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve([user]) }) }) };
  const mail = { sendReminder: mailFails ? jest.fn().mockRejectedValue(new Error('smtp down')) : jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const service = new ReminderService(taskModel as any, userModel as any, mail as any, config as any);
  return { service, taskModel, mail };
}

describe('Subtask reminders', () => {
  it('emails a subtask that is inside its reminder window', async () => {
    const sub = { _id: 's1', title: 'Draft', completed: false, reminderSentAt: null, reminderHoursBefore: 3, deadline: new Date(now.getTime() + 2 * HOUR) };
    const { service, mail, taskModel } = build([sub]);
    expect(await service.sendDueReminders(now)).toBe(1);
    expect(mail.sendReminder).toHaveBeenCalledWith('abel@example.com', 'Abel', 'Draft (subtask of Report)', expect.any(String));
    expect(taskModel.updateOne).toHaveBeenCalledTimes(1);
  });

  it('skips a subtask outside its custom reminder window', async () => {
    const sub = { _id: 's1', title: 'Draft', completed: false, reminderSentAt: null, reminderHoursBefore: 1, deadline: new Date(now.getTime() + 5 * HOUR) };
    const { service, mail } = build([sub]);
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('skips completed, already reminded and overdue subtasks', async () => {
    const base = { _id: 's', title: 'x', reminderHoursBefore: 3 };
    const subs = [
      { ...base, completed: true, reminderSentAt: null, deadline: new Date(now.getTime() + HOUR) },
      { ...base, completed: false, reminderSentAt: now, deadline: new Date(now.getTime() + HOUR) },
      { ...base, completed: false, reminderSentAt: null, deadline: new Date(now.getTime() - HOUR) },
    ];
    const { service, mail } = build(subs);
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('does not email when another run already claimed the subtask', async () => {
    const sub = { _id: 's1', title: 'Draft', completed: false, reminderSentAt: null, deadline: new Date(now.getTime() + HOUR) };
    const { service, mail } = build([sub], 0);
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(mail.sendReminder).not.toHaveBeenCalled();
  });

  it('releases the claim when the email fails', async () => {
    const sub = { _id: 's1', title: 'Draft', completed: false, reminderSentAt: null, deadline: new Date(now.getTime() + HOUR) };
    const { service, taskModel } = build([sub], 1, true);
    expect(await service.sendDueReminders(now)).toBe(0);
    expect(taskModel.updateOne).toHaveBeenCalledTimes(2);
  });
});
