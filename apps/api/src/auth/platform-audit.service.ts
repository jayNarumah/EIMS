import { Injectable } from '@nestjs/common';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

@Injectable()
export class PlatformAuditService {
  constructor(private readonly controlDb: ControlDataSourceService) {}

  async record(input: {
    actorId: string | null;
    action: string;
    resourceType?: string;
    resourceId?: string;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    const ds = await this.controlDb.getDataSource();
    await ds.query(
      `
      INSERT INTO platform_audit_logs (actor_id, action, resource_type, resource_id, payload_redacted)
      VALUES ($1, $2, $3, $4, $5::jsonb)
      `,
      [
        input.actorId,
        input.action,
        input.resourceType ?? null,
        input.resourceId ?? null,
        JSON.stringify(input.payload ?? {}),
      ],
    );
  }
}
