import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { AuthGuard } from '../auth/auth.guard';
import { RequirePermission } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';

@Controller('platform/audit')
@UseGuards(AuthGuard, PermissionsGuard)
export class PlatformAuditController {
  constructor(private readonly controlDb: ControlDataSourceService) {}

  @Get()
  @RequirePermission(PermissionKeys.PLATFORM_AUDIT_VIEW)
  async list(@Query('limit') limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw ?? 50) || 50, 1), 200);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, actor_id, action, resource_type, resource_id, payload_redacted, created_at
      FROM platform_audit_logs
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [limit],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      actorId: row.actor_id,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      payload: row.payload_redacted,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }
}
