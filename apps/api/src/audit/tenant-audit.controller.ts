import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PermissionKeys } from '@plentywise/authz';
import { RequirePermission } from '../auth/permissions.decorator';
import { getRequestTenant } from '../tenancy/request-tenant.context';
import { CurrentStaff } from '../tenant-auth/current-staff.decorator';
import { StaffAuthGuard } from '../tenant-auth/staff-auth.guard';
import { StaffPermissionsGuard } from '../tenant-auth/staff-permissions.guard';
import type { StaffActor } from '../tenant-auth/staff-auth.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

@Controller('tenant/audit')
@UseGuards(StaffAuthGuard, StaffPermissionsGuard)
export class TenantAuditController {
  constructor(private readonly tenantRuntime: TenantRuntimeService) {}

  @Get()
  @RequirePermission(PermissionKeys.SETTINGS_VALUES_VIEW)
  async list(
    @CurrentStaff() _actor: StaffActor,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw ?? 50) || 50, 1), 200);
    const ds = await this.tenantRuntime.getDataSource(getRequestTenant()!.tenantId);
    const rows = await ds.query(
      `
      SELECT id, actor_id, scope, action, resource, correlation_id, payload_redacted, created_at
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [limit],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      actorId: row.actor_id,
      scope: row.scope,
      action: row.action,
      resource: row.resource,
      correlationId: row.correlation_id,
      payload: row.payload_redacted,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }
}
