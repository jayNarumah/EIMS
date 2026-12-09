import { Injectable } from '@nestjs/common';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Injectable()
export class TenantAuditService {
  constructor(private readonly tenantRuntime: TenantRuntimeService) {}

  async record(input: {
    tenantId: string;
    actorId: string | null;
    action: string;
    resource?: string;
    scope?: string;
    correlationId?: string;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    const ds = await this.tenantRuntime.getDataSource(input.tenantId);
    await ds.query(
      `
      INSERT INTO audit_logs (actor_id, scope, action, resource, correlation_id, payload_redacted)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `,
      [
        input.actorId,
        input.scope ?? null,
        input.action,
        input.resource ?? null,
        input.correlationId ?? null,
        JSON.stringify(input.payload ?? {}),
      ],
    );
  }
}
