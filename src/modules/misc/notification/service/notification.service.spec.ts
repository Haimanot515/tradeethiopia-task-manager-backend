import { NotFoundException } from '@nestjs/common';

import { NotificationType } from '../../../../common/enums/shared/notification-events.enum';
import { NotificationService } from './notification.service';

const USER_ID = '65f000000000000000000001';
const TASK_ID = '65f0000000000000000000aa';

function build(opts: { sendResults?: Array<'ok' | 'fail'>; user?: unknown } = {}) {
  const results = [...(opts.sendResults ?? ['ok'])];
  const send = jest.fn().mockImplementation(() => {
    const next = results.length > 1 ? results.shift() : results[0];
    return next === 'fail' ? Promise.reject(new Error('smtp down for abel@example.com')) : Promise.resolve();
  });

  const created = (data: Record<string, unknown>) => ({
    id: 'n1',
    _id: 'n1',
    readAt: null,
    createdAt: new Date(),
    ...data,
  });

  const notificationModel = {
    create: jest.fn().mockImplementation((data) => Promise.resolve(created(data))),
    updateOne: jest.fn().mockResolvedValue({}),
    findOne: jest.fn().mockResolvedValue(null),
  };
  const userModel = {
    findById: jest.fn().mockReturnValue({
      select: () => ({
        lean: () =>
          Promise.resolve('user' in opts ? opts.user : { name: 'Abel', email: 'abel@example.com' }),
      }),
    }),
  };

  const service = new NotificationService(notificationModel as any, userModel as any, [
    { channel: 'EMAIL', send },
  ]);
  service.retryDelaysMs = [0, 0]; // no waiting in tests
  return { service, notificationModel, send };
}

const input = {
  userId: USER_ID,
  type: NotificationType.TASK_COMPLETED,
  title: 'Task completed',
  body: 'You completed "Report".',
  entity: { type: 'task', id: TASK_ID },
};

describe('NotificationService', () => {
  it('creates an in-app notification and does not email when email is not requested', async () => {
    const { service, notificationModel, send } = build();
    const n = await service.createForUser(input);

    expect(notificationModel.create).toHaveBeenCalledTimes(1);
    expect(n.isRead).toBe(false);
    expect(n.emailStatus).toBe('NOT_REQUESTED');
    expect(send).not.toHaveBeenCalled();
  });

  it('emails the user when requested and marks the delivery SENT', async () => {
    const { service, notificationModel, send } = build();
    await service.createForUser({ ...input, email: true });

    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: { email: 'abel@example.com', name: 'Abel' } }));
    expect(notificationModel.updateOne).toHaveBeenCalledWith(
      { _id: 'n1' },
      expect.objectContaining({ emailStatus: 'SENT', emailAttempts: 1 }),
    );
  });

  it('retries a failing email and succeeds on a later attempt', async () => {
    const { service, notificationModel, send } = build({ sendResults: ['fail', 'fail', 'ok'] });
    await service.createForUser({ ...input, email: true });

    expect(send).toHaveBeenCalledTimes(3);
    expect(notificationModel.updateOne).toHaveBeenCalledWith(
      { _id: 'n1' },
      expect.objectContaining({ emailStatus: 'SENT', emailAttempts: 3 }),
    );
  });

  it('marks the delivery FAILED after the last attempt, hides the address, and does not throw', async () => {
    const { service, notificationModel, send } = build({ sendResults: ['fail'] });
    await expect(service.createForUser({ ...input, email: true })).resolves.toBeDefined();

    expect(send).toHaveBeenCalledTimes(3);
    const failedCall = notificationModel.updateOne.mock.calls.find(([, update]) => update.emailStatus === 'FAILED');
    expect(failedCall?.[1].emailError).toBe('smtp down for [redacted]');
  });

  it('marks the delivery FAILED when the user has no email address', async () => {
    const { service, notificationModel, send } = build({ user: null });
    await service.createForUser({ ...input, email: true });

    expect(send).not.toHaveBeenCalled();
    expect(notificationModel.updateOne).toHaveBeenCalledWith(
      { _id: 'n1' },
      expect.objectContaining({ emailStatus: 'FAILED', emailError: 'no_email_address' }),
    );
  });

  it("does not let a user read another user's notification", async () => {
    const { service, notificationModel } = build(); // findOne returns null for a non-owner
    await expect(service.markRead(USER_ID, '65f00000000000000000ffff')).rejects.toBeInstanceOf(NotFoundException);
    expect(notificationModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ userId: expect.anything() }),
    );
  });

  it('rejects a malformed notification id with 404', async () => {
    const { service } = build();
    await expect(service.remove(USER_ID, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException);
  });
});
