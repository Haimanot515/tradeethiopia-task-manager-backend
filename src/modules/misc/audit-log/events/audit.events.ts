import { EventEmitter2 } from '@nestjs/event-emitter';

import { currentRequest } from '../../../../common/context/request-context';
import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';

export interface AuditEventPayload {
  userId: string | null;
  action: AuditEvent;
  entity: string;
  entityId?: string | null;
  entityLabel?: string | null;
  outcome?: 'SUCCESS' | 'FAILURE';
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  route?: string | null;
  source?: 'API' | 'SYSTEM';
}

// Every audit entry gets the caller's IP, browser and request id automatically.
// Events raised outside a request (the reminder job) are marked SYSTEM.
export function emitAudit(events: EventEmitter2 | undefined, payload: AuditEventPayload): void {
  const ctx = currentRequest();
  events?.emit(payload.action, {
    ...payload,
    ipAddress: payload.ipAddress ?? ctx?.ipAddress ?? null,
    userAgent: payload.userAgent ?? ctx?.userAgent ?? null,
    requestId: ctx?.requestId ?? null,
    route: ctx?.route ?? null,
    source: ctx ? 'API' : 'SYSTEM',
  });
}
