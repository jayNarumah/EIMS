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
      SELECT
        id,
        org_type,
        code,
        name,
        jurisdiction_code,
        programme_code,
        active,
        parent_organisation_id,
        hierarchy_rank
      FROM oversight_organisations
      WHERE ($1::text IS NULL OR org_type = $1)
      ORDER BY hierarchy_rank ASC, name ASC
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
      parentOrganisationId: row.parent_organisation_id ?? null,
      hierarchyRank: Number(row.hierarchy_rank ?? 100),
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
    // Membership org plus every descendant (State manages UBEC → ZSUBEB → LGEA).
    const rows = await ds.query(
      `
      WITH RECURSIVE bound AS (
        SELECT o.id
        FROM oversight_organisations o
        INNER JOIN oversight_org_members m ON m.organisation_id = o.id
        WHERE m.platform_user_id = $1 AND o.active
      ),
      tree AS (
        SELECT
          o.id,
          o.org_type,
          o.code,
          o.name,
          o.jurisdiction_code,
          o.programme_code,
          o.parent_organisation_id,
          o.hierarchy_rank,
          TRUE AS direct_member
        FROM oversight_organisations o
        INNER JOIN bound b ON b.id = o.id
        UNION
        SELECT
          child.id,
          child.org_type,
          child.code,
          child.name,
          child.jurisdiction_code,
          child.programme_code,
          child.parent_organisation_id,
          child.hierarchy_rank,
          FALSE AS direct_member
        FROM oversight_organisations child
        INNER JOIN tree parent ON child.parent_organisation_id = parent.id
        WHERE child.active
      )
      SELECT DISTINCT ON (id)
        id,
        org_type,
        code,
        name,
        jurisdiction_code,
        programme_code,
        parent_organisation_id,
        hierarchy_rank,
        direct_member
      FROM tree
      ORDER BY id, direct_member DESC
      `,
      [actorId],
    );
    return rows
      .map((row: Record<string, unknown>) => ({
        id: row.id,
        orgType: row.org_type,
        code: row.code,
        name: row.name,
        jurisdictionCode: row.jurisdiction_code,
        programmeCode: row.programme_code,
        parentOrganisationId: row.parent_organisation_id ?? null,
        hierarchyRank: Number(row.hierarchy_rank ?? 100),
        directMember: Boolean(row.direct_member),
      }))
      .sort(
        (a: { hierarchyRank: number; name: string }, b: { hierarchyRank: number; name: string }) =>
          a.hierarchyRank - b.hierarchyRank || a.name.localeCompare(b.name),
      );
  }

  /** Organisation ids the actor belongs to, plus all descendants. */
  async resolveManagedOrganisationIds(actorId: string, orgType?: 'government' | 'ngo') {
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      WITH RECURSIVE bound AS (
        SELECT o.id
        FROM oversight_organisations o
        INNER JOIN oversight_org_members m ON m.organisation_id = o.id
        WHERE m.platform_user_id = $1
          AND o.active
          AND ($2::text IS NULL OR o.org_type = $2)
      ),
      tree AS (
        SELECT id FROM bound
        UNION
        SELECT child.id
        FROM oversight_organisations child
        INNER JOIN tree parent ON child.parent_organisation_id = parent.id
        WHERE child.active
          AND ($2::text IS NULL OR child.org_type = $2)
      )
      SELECT id FROM tree
      `,
      [actorId, orgType ?? null],
    );
    return rows.map((row: { id: string }) => String(row.id));
  }
}
