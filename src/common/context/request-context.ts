import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

export interface RequestContext {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
  route: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const currentRequest = (): RequestContext | undefined => storage.getStore();

// Express middleware: everything that runs for this request can read the same context.
export function requestContext(req: Request, _res: Response, next: NextFunction): void {
  const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
  storage.run(
    {
      requestId: randomUUID(),
      ipAddress: req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
      route: `${req.method} ${path}`,
    },
    () => next(),
  );
}
