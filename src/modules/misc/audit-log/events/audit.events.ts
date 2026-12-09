import { EventEmitter2 } from '@nestjs/event-emitter';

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
}

export function emitAudit(events: EventEmitter2 | undefined, payload: AuditEventPayload): void {
  events?.emit(payload.action, payload);
}
