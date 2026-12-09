import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { AuditEvent } from '../../../../common/enums/shared/audit-events.enum';
import { AuditEventPayload } from '../events/audit.events';
import { AuditLogService } from '../service/audit-log.service';

@Injectable()
export class AuditLogListener implements OnModuleInit {
  private readonly logger = new Logger(AuditLogListener.name);

  constructor(
    private readonly auditLogs: AuditLogService,
    private readonly events: EventEmitter2,
  ) {}

  onModuleInit(): void {
    for (const action of Object.values(AuditEvent)) {
      this.events.on(action, (payload: AuditEventPayload) => void this.handle(payload));
    }
  }

  // A failed audit write is logged and never breaks the request.
  private async handle(payload: AuditEventPayload): Promise<void> {
    try {
      await this.auditLogs.record(payload);
    } catch (error) {
      this.logger.error(`Audit write failed: ${payload.action} ${(error as Error).message}`);
    }
  }
}
