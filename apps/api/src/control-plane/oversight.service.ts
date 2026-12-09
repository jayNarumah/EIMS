import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type { BindOversightMemberRequest } from '@plentywise/contracts';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { ControlDataSourceService } from './control-data-source.service';

@Injectable()
export class OversightService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
  ) {}

  async listOrganisations(orgType?: 'government' | 'ngo') {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, org_type, code, name, jurisdiction_code, programme_code, active
      FROM oversight_organisations
      WHERE ($1::text IS NULL OR org_type = $1)
      ORDER BY name
      `,
      [orgType ?? null],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      orgType: row.org_type,
      code: row.code,
      name: row.name,
      jurisdictionCode: row.jurisdiction_code,
      programmeCode: row.programme_code,
      active: Boolean(row.active),
    }));
  }

  async listMembers(organisationId: string, grants: GrantTuple[]) {
    if (
      !hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE) &&
      !hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_REPORTS_VIEW)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT m.platform_user_id, u.email, u.display_name, m.created_at
      FROM oversight_org_members m
      INNER JOIN platform_users u ON u.id = m.platform_user_id
      WHERE m.organisation_id = $1
      ORDER BY u.email
      `,
      [organisationId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      platformUserId: row.platform_user_id,
      email: row.email,
      displayName: row.display_name,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async bindMember(
    actorId: string,
    grants: GrantTuple[],
    input: BindOversightMemberRequest,
  ) {
    if (!hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const ds = await this.controlDb.getDataSource();
    const orgs = await ds.query(`SELECT id FROM oversight_organisations WHERE id = $1`, [
      input.organisationId,
    ]);
    if (!orgs.length) {
      throw new NotFoundException('Organisation not found');
    }
    const users = await ds.query(`SELECT id FROM platform_users WHERE id = $1`, [
      input.platformUserId,
    ]);
    if (!users.length) {
      throw new NotFoundException('Platform user not found');
    }
    await ds.query(
      `
      INSERT INTO oversight_org_members (organisation_id, platform_user_id)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      `,
      [input.organisationId, input.platformUserId],
    );
    await this.audit.record({
      actorId,
      action: 'oversight.member.bind',
      resourceType: 'oversight_organisation',
      resourceId: input.organisationId,
      payload: { platformUserId: input.platformUserId },
    });
    return { ok: true };
  }

  async myOrganisations(actorId: string) {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT o.id, o.org_type, o.code, o.name, o.jurisdiction_code, o.programme_code
      FROM oversight_organisations o
      INNER JOIN oversight_org_members m ON m.organisation_id = o.id
      WHERE m.platform_user_id = $1 AND o.active
      ORDER BY o.name
      `,
      [actorId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      id: row.id,
      orgType: row.org_type,
      code: row.code,
      name: row.name,
      jurisdictionCode: row.jurisdiction_code,
      programmeCode: row.programme_code,
    }));
  }
}
