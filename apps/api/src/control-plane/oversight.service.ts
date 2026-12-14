import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  BindOversightMemberRequest,
  CreateOversightOrganisationRequest,
} from '@plentywise/contracts';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { ControlDataSourceService } from './control-data-source.service';
import {
  agencyKindLabel,
  childKindsFor,
  isAllowedChildKind,
  normalizeAgencyKind,
  rankForAgencyKind,
} from './oversight-agency';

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
        hierarchy_rank,
        agency_kind
      FROM oversight_organisations
      WHERE ($1::text IS NULL OR org_type = $1)
      ORDER BY hierarchy_rank ASC, name ASC
      `,
      [orgType ?? null],
    );
    return rows.map((row: Record<string, unknown>) => this.mapOrganisation(row));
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
          o.agency_kind,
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
          child.agency_kind,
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
        agency_kind,
        direct_member
      FROM tree
      ORDER BY id, direct_member DESC
      `,
      [actorId],
    );
    return rows
      .map((row: Record<string, unknown>) =>
        this.mapOrganisation(row, { includeCreatable: Boolean(row.direct_member) }),
      )
      .sort(
        (a: { hierarchyRank: number; name: string }, b: { hierarchyRank: number; name: string }) =>
          a.hierarchyRank - b.hierarchyRank || a.name.localeCompare(b.name),
      );
  }

  async createOrganisation(
    actorId: string,
    grants: GrantTuple[],
    input: CreateOversightOrganisationRequest,
  ) {
    const canManage = hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE);
    const canCreate = hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_CREATE);
    if (!canManage && !canCreate) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const ds = await this.controlDb.getDataSource();
    const parents = await ds.query(
      `
      SELECT id, org_type, code, name, jurisdiction_code, agency_kind, hierarchy_rank, active
      FROM oversight_organisations
      WHERE id = $1
      `,
      [input.parentOrganisationId],
    );
    if (!parents.length) {
      throw new NotFoundException('Parent organisation not found');
    }
    const parent = parents[0];
    if (!Boolean(parent.active)) {
      throw new BadRequestException('Parent organisation is inactive');
    }
    if (String(parent.org_type) !== 'government') {
      throw new BadRequestException('Only government agencies create child ministries and boards');
    }

    const parentKind = normalizeAgencyKind(parent.agency_kind, Number(parent.hierarchy_rank));
    if (!isAllowedChildKind(parentKind, input.agencyKind)) {
      const allowed = childKindsFor(parentKind)
        .map((row) => row.label)
        .join(', ');
      throw new BadRequestException(
        allowed
          ? `${agencyKindLabel(parentKind)} may only create: ${allowed}`
          : `${agencyKindLabel(parentKind)} cannot create child organisations`,
      );
    }

    if (!canManage) {
      const membership = await ds.query(
        `
        SELECT 1
        FROM oversight_org_members
        WHERE organisation_id = $1 AND platform_user_id = $2
        `,
        [input.parentOrganisationId, actorId],
      );
      if (!membership.length) {
        throw new ForbiddenException(
          'You may only create child organisations under an agency you belong to',
        );
      }
    }

    const code = input.code.trim().toLowerCase();
    const jurisdictionCode = input.jurisdictionCode.trim().toUpperCase();
    const parentJurisdiction = parent.jurisdiction_code
      ? String(parent.jurisdiction_code).toUpperCase()
      : null;
    if (parentJurisdiction && !jurisdictionCode.startsWith(parentJurisdiction)) {
      throw new BadRequestException(
        `Jurisdiction code must extend parent scope ${parentJurisdiction}`,
      );
    }

    const childOption = childKindsFor(parentKind).find((row) => row.agencyKind === input.agencyKind)!;
    const hierarchyRank = childOption.hierarchyRank || rankForAgencyKind(input.agencyKind);

    const existing = await ds.query(`SELECT id FROM oversight_organisations WHERE code = $1`, [code]);
    if (existing.length) {
      throw new ConflictException(`Organisation code ${code} already exists`);
    }

    const rows = await ds.query(
      `
      INSERT INTO oversight_organisations (
        org_type, code, name, jurisdiction_code, programme_code, active,
        parent_organisation_id, hierarchy_rank, agency_kind
      )
      VALUES ('government', $1, $2, $3, $4, TRUE, $5, $6, $7)
      RETURNING
        id, org_type, code, name, jurisdiction_code, programme_code, active,
        parent_organisation_id, hierarchy_rank, agency_kind
      `,
      [
        code,
        input.name.trim(),
        jurisdictionCode,
        input.programmeCode?.trim() || null,
        input.parentOrganisationId,
        hierarchyRank,
        input.agencyKind,
      ],
    );

    await this.audit.record({
      actorId,
      action: 'oversight.organisation.create',
      resourceType: 'oversight_organisation',
      resourceId: String(rows[0].id),
      payload: {
        parentOrganisationId: input.parentOrganisationId,
        agencyKind: input.agencyKind,
        code,
        jurisdictionCode,
      },
    });

    return this.mapOrganisation(rows[0], { includeCreatable: false });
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

  private mapOrganisation(
    row: Record<string, unknown>,
    options?: { includeCreatable?: boolean },
  ) {
    const agencyKind = normalizeAgencyKind(row.agency_kind, Number(row.hierarchy_rank ?? 100));
    const directMember =
      row.direct_member == null ? undefined : Boolean(row.direct_member);
    const creatableChildKinds =
      options?.includeCreatable === true ? childKindsFor(agencyKind) : undefined;
    return {
      id: row.id,
      orgType: row.org_type,
      code: row.code,
      name: row.name,
      jurisdictionCode: row.jurisdiction_code,
      programmeCode: row.programme_code,
      parentOrganisationId: row.parent_organisation_id ?? null,
      hierarchyRank: Number(row.hierarchy_rank ?? 100),
      agencyKind,
      agencyKindLabel: agencyKindLabel(agencyKind),
      active: row.active == null ? true : Boolean(row.active),
      ...(directMember === undefined ? {} : { directMember }),
      ...(creatableChildKinds
        ? {
            creatableChildKinds: creatableChildKinds.map((item) => ({
              agencyKind: item.agencyKind,
              label: item.label,
              hierarchyRank: item.hierarchyRank,
              codeHint: item.codeHint,
              jurisdictionHint: item.jurisdictionHint,
            })),
          }
        : {}),
    };
  }
}
