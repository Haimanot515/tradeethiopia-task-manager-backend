import { parseSender, SmtpMailService } from './smtp-mail.service';

const config = (values: Record<string, string>) => ({ get: (k: string) => values[k] }) as any;

describe('Brevo email', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('splits "Name <email>" into the parts Brevo needs', () => {
    expect(parseSender('Task App <hello@example.com>')).toEqual({ name: 'Task App', email: 'hello@example.com' });
    expect(parseSender('hello@example.com').email).toBe('hello@example.com');
  });

  it('sends through the Brevo HTTP API when BREVO_API_KEY is set', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock as any;
    const svc = new SmtpMailService(config({ BREVO_API_KEY: 'key123', MAIL_FROM: 'Task App <hello@example.com>' }));

    await svc.send({ to: 'abel@example.com', subject: 'Hi', text: 'Body' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('key123');
    const body = JSON.parse(init.body);
    expect(body.sender).toEqual({ name: 'Task App', email: 'hello@example.com' });
    expect(body.to).toEqual([{ email: 'abel@example.com' }]);
  });

  it('throws when Brevo rejects the request, so reminders are retried', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, text: () => Promise.resolve('unauthorized') }) as any;
    const svc = new SmtpMailService(config({ BREVO_API_KEY: 'bad' }));

    await expect(svc.send({ to: 'a@b.com', subject: 's', text: 't' })).rejects.toThrow('Brevo API error 401');
  });
});
