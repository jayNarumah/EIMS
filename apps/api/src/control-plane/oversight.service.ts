import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  PermissionKeys,
  hasPermissionGrant,
  type GrantTuple,
} from '@plentywise/authz';
import type {
  BindOversightMemberRequest,
  CreateOversightOfficerRequest,
  CreateOversightOrganisationRequest,
  UpdateOversightOrganisationRequest,
} from '@plentywise/contracts';
import { hashPassword } from '../auth/password.util';
import { PlatformAuditService } from '../auth/platform-audit.service';
import { ControlDataSourceService } from './control-data-source.service';
import {
  agencyKindLabel,
  childKindsFor,
  isAllowedChildKind,
  normalizeAgencyKind,
  rankForAgencyKind,
} from './oversight-agency';

type Queryable = {
  query: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;
};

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

  async listMembers(organisationId: string, actorId: string, grants: GrantTuple[]) {
    await this.assertCanAdministerOrganisation(actorId, grants, organisationId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT m.platform_user_id, u.email, u.display_name, u.status, m.created_at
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
      status: row.status,
      createdAt: new Date(row.created_at as Date).toISOString(),
    }));
  }

  async bindMember(
    actorId: string,
    grants: GrantTuple[],
    input: BindOversightMemberRequest,
  ) {
    await this.assertCanAdministerOrganisation(actorId, grants, input.organisationId);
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

  async createOfficer(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
    input: CreateOversightOfficerRequest,
  ) {
    await this.assertCanAdministerOrganisation(actorId, grants, organisationId);
    const ds = await this.controlDb.getDataSource();
    const orgs = await ds.query(
      `SELECT id, code, name, active FROM oversight_organisations WHERE id = $1`,
      [organisationId],
    );
    if (!orgs.length) {
      throw new NotFoundException('Organisation not found');
    }
    if (!Boolean(orgs[0].active)) {
      throw new BadRequestException('Cannot add officers to an inactive organisation');
    }

    const roles = await ds.query(`SELECT id FROM platform_roles WHERE code = 'oversight_officer'`);
    if (!roles.length) {
      throw new BadRequestException('Oversight officer role is not configured');
    }

    const email = input.email.trim().toLowerCase();
    const temporaryPassword =
      input.temporaryPassword?.trim() || `Pw-${randomBytes(6).toString('base64url')}`;
    const existing = await ds.query(
      `SELECT id, status FROM platform_users WHERE lower(email) = lower($1)`,
      [email],
    );

    let userId: string;
    let created = false;
    if (existing.length) {
      userId = String(existing[0].id);
      await ds.query(
        `
        UPDATE platform_users
        SET display_name = $2, status = 'active'
        WHERE id = $1
        `,
        [userId, input.displayName.trim()],
      );
    } else {
      const inserted = await ds.query(
        `
        INSERT INTO platform_users (email, display_name, password_hash, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id
        `,
        [email, input.displayName.trim(), hashPassword(temporaryPassword)],
      );
      userId = String(inserted[0].id);
      created = true;
    }

    await ds.query(
      `
      INSERT INTO platform_user_roles (user_id, role_id, scope_type, scope_id)
      SELECT $1, $2, 'institution', NULL
      WHERE NOT EXISTS (
        SELECT 1
        FROM platform_user_roles
        WHERE user_id = $1
          AND role_id = $2
          AND scope_type = 'institution'
          AND scope_id IS NULL
      )
      `,
      [userId, roles[0].id],
    );
    await ds.query(
      `
      INSERT INTO oversight_org_members (organisation_id, platform_user_id)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      `,
      [organisationId, userId],
    );

    if (!created && input.temporaryPassword?.trim()) {
      await ds.query(`UPDATE platform_users SET password_hash = $2 WHERE id = $1`, [
        userId,
        hashPassword(temporaryPassword),
      ]);
    }

    await this.audit.record({
      actorId,
      action: 'oversight.officer.create',
      resourceType: 'oversight_organisation',
      resourceId: organisationId,
      payload: { platformUserId: userId, email, created },
    });

    return {
      platformUserId: userId,
      email,
      displayName: input.displayName.trim(),
      organisationId,
      created,
      temporaryPassword: created || input.temporaryPassword ? temporaryPassword : undefined,
    };
  }

  async setOfficerStatus(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
    platformUserId: string,
    status: 'active' | 'disabled',
  ) {
    await this.assertCanAdministerOrganisation(actorId, grants, organisationId);
    const ds = await this.controlDb.getDataSource();
    const members = await ds.query(
      `
      SELECT 1
      FROM oversight_org_members
      WHERE organisation_id = $1 AND platform_user_id = $2
      `,
      [organisationId, platformUserId],
    );
    if (!members.length) {
      throw new NotFoundException('Officer is not a member of this organisation');
    }
    await ds.query(`UPDATE platform_users SET status = $2 WHERE id = $1`, [
      platformUserId,
      status,
    ]);
    await this.audit.record({
      actorId,
      action: 'oversight.officer.status',
      resourceType: 'platform_user',
      resourceId: platformUserId,
      payload: { organisationId, status },
    });
    return { ok: true, status };
  }

  async myOrganisations(actorId: string) {
    const ds = await this.controlDb.getDataSource();
    // Membership + descendants for reporting scope; creatable only on direct membership.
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
          o.active,
          TRUE AS direct_member,
          FALSE AS immediate_child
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
          child.active,
          FALSE AS direct_member,
          parent.direct_member AS immediate_child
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
        active,
        direct_member,
        immediate_child
      FROM tree
      ORDER BY id, direct_member DESC, immediate_child DESC
      `,
      [actorId],
    );
    return rows
      .map((row: Record<string, unknown>) =>
        this.mapOrganisation(row, {
          includeCreatable: Boolean(row.direct_member),
        }),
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
    const ds = await this.controlDb.getDataSource();
    const isNgo = input.agencyKind === 'ngo';
    const parentId = input.parentOrganisationId ?? null;
    let hierarchyRank = rankForAgencyKind(input.agencyKind);
    let orgType: 'government' | 'ngo' = isNgo ? 'ngo' : 'government';

    if (isNgo) {
      this.assertHasOrgAdminPermission(grants);
      if (!hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE) && !parentId) {
        throw new ForbiddenException('Platform manage permission is required to onboard an NGO programme');
      }
      if (parentId) {
        await this.assertDirectMemberOrPlatformManage(actorId, grants, parentId);
      }
      if (!input.programmeCode?.trim()) {
        throw new BadRequestException('NGO programmes require a programme code');
      }
    } else {
      if (!parentId) {
        throw new BadRequestException('Parent organisation is required for government agencies');
      }
      await this.assertDirectMemberOrPlatformManage(actorId, grants, parentId);

      const parents = await ds.query(
        `
        SELECT id, org_type, code, name, jurisdiction_code, agency_kind, hierarchy_rank, active
        FROM oversight_organisations
        WHERE id = $1
        `,
        [parentId],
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
      hierarchyRank = childOption.hierarchyRank || rankForAgencyKind(input.agencyKind);
    }

    const code = input.code.trim().toLowerCase();
    const jurisdictionCode = input.jurisdictionCode.trim().toUpperCase();
    const existing = await ds.query(`SELECT id FROM oversight_organisations WHERE code = $1`, [code]);
    if (existing.length) {
      throw new ConflictException(`Organisation code ${code} already exists`);
    }
    if (input.agencyKind === 'state_moe') {
      const stateTaken = await ds.query(
        `
        SELECT id, name FROM oversight_organisations
        WHERE agency_kind = 'state_moe'
          AND upper(jurisdiction_code) = $1
          AND active
        LIMIT 1
        `,
        [jurisdictionCode],
      );
      if (stateTaken.length) {
        throw new ConflictException(
          `A State MoE already exists for ${jurisdictionCode} (${stateTaken[0].name})`,
        );
      }
    }
    if (input.agencyKind === 'lgea') {
      const lgeaTaken = await ds.query(
        `
        SELECT id, name FROM oversight_organisations
        WHERE agency_kind = 'lgea'
          AND upper(jurisdiction_code) = $1
          AND active
        LIMIT 1
        `,
        [jurisdictionCode],
      );
      if (lgeaTaken.length) {
        throw new ConflictException(
          `An LGEA already exists for ${jurisdictionCode} (${lgeaTaken[0].name})`,
        );
      }
    }

    const contactEmail = input.contactEmail?.trim().toLowerCase() || null;
    const contactPhone = input.contactPhone?.trim() || null;
    const rows = await ds.query(
      `
      INSERT INTO oversight_organisations (
        org_type, code, name, jurisdiction_code, programme_code, active,
        parent_organisation_id, hierarchy_rank, agency_kind,
        contact_email, contact_phone
      )
      VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8, $9, $10)
      RETURNING
        id, org_type, code, name, jurisdiction_code, programme_code, active,
        parent_organisation_id, hierarchy_rank, agency_kind,
        contact_email, contact_phone
      `,
      [
        orgType,
        code,
        input.name.trim(),
        jurisdictionCode,
        input.programmeCode?.trim() || null,
        parentId,
        hierarchyRank,
        input.agencyKind,
        contactEmail,
        contactPhone,
      ],
    );

    const organisationId = String(rows[0].id);
    const officer = await this.createOfficer(actorId, grants, organisationId, {
      email: input.adminEmail,
      displayName: input.adminDisplayName,
      temporaryPassword: input.adminPassword,
    });

    await this.audit.record({
      actorId,
      action: 'oversight.organisation.create',
      resourceType: 'oversight_organisation',
      resourceId: organisationId,
      payload: {
        parentOrganisationId: parentId,
        agencyKind: input.agencyKind,
        code,
        jurisdictionCode,
        adminEmail: officer.email,
        contactEmail,
        contactPhone,
      },
    });

    return {
      ...this.mapOrganisation(rows[0], { includeCreatable: false }),
      admin: {
        email: officer.email,
        displayName: officer.displayName,
        created: officer.created,
      },
    };
  }

  async updateOrganisation(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
    input: UpdateOversightOrganisationRequest,
  ) {
    // Update only immediate children (not deeper descendants, not your own via this path).
    await this.assertImmediateChildOrPlatformManage(actorId, grants, organisationId);
    const ds = await this.controlDb.getDataSource();
    const rows = await ds.query(
      `
      SELECT id, org_type, code, name, jurisdiction_code, programme_code, active,
             parent_organisation_id, hierarchy_rank, agency_kind
      FROM oversight_organisations
      WHERE id = $1
      `,
      [organisationId],
    );
    if (!rows.length) {
      throw new NotFoundException('Organisation not found');
    }
    const current = rows[0];
    const nextName = input.name?.trim() ?? String(current.name);
    const nextActive = input.active ?? Boolean(current.active);
    const nextJurisdiction =
      input.jurisdictionCode?.trim().toUpperCase() ??
      (current.jurisdiction_code ? String(current.jurisdiction_code).toUpperCase() : null);

    if (input.jurisdictionCode && current.parent_organisation_id) {
      const parents = await ds.query(
        `SELECT jurisdiction_code FROM oversight_organisations WHERE id = $1`,
        [current.parent_organisation_id],
      );
      const parentJurisdiction = parents[0]?.jurisdiction_code
        ? String(parents[0].jurisdiction_code).toUpperCase()
        : null;
      if (parentJurisdiction && nextJurisdiction && !nextJurisdiction.startsWith(parentJurisdiction)) {
        throw new BadRequestException(
          `Jurisdiction code must extend parent scope ${parentJurisdiction}`,
        );
      }
    }

    const updated = await ds.query(
      `
      UPDATE oversight_organisations
      SET name = $2, active = $3, jurisdiction_code = $4
      WHERE id = $1
      RETURNING
        id, org_type, code, name, jurisdiction_code, programme_code, active,
        parent_organisation_id, hierarchy_rank, agency_kind
      `,
      [organisationId, nextName, nextActive, nextJurisdiction],
    );

    await this.audit.record({
      actorId,
      action: 'oversight.organisation.update',
      resourceType: 'oversight_organisation',
      resourceId: organisationId,
      payload: {
        name: nextName,
        active: nextActive,
        jurisdictionCode: nextJurisdiction,
      },
    });

    return this.mapOrganisation(updated[0], { includeCreatable: false });
  }

  /** Organisation ids the actor belongs to, plus all descendants (reporting). */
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

  /** Create children under your own agency, or platform-wide manage. */
  private async assertDirectMemberOrPlatformManage(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
  ) {
    this.assertHasOrgAdminPermission(grants);
    if (hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE)) {
      return;
    }
    const ds = await this.controlDb.getDataSource();
    if (!(await this.isDirectMember(ds, actorId, organisationId))) {
      throw new ForbiddenException(
        'You may only create child organisations under an agency you belong to',
      );
    }
  }

  /**
   * Administer immediate children only: update org, manage officer accounts.
   * Platform owners with oversight.orgs.manage may administer any org.
   */
  private async assertCanAdministerOrganisation(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
  ) {
    this.assertHasOrgAdminPermission(grants);
    if (hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE)) {
      return;
    }
    const ds = await this.controlDb.getDataSource();
    const own = await this.isDirectMember(ds, actorId, organisationId);
    const child = await this.isImmediateChildOfMembership(ds, actorId, organisationId);
    if (!own && !child) {
      throw new ForbiddenException(
        'You may only manage your agency or its immediate child organisations',
      );
    }
  }

  private async assertImmediateChildOrPlatformManage(
    actorId: string,
    grants: GrantTuple[],
    organisationId: string,
  ) {
    this.assertHasOrgAdminPermission(grants);
    if (hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE)) {
      return;
    }
    const ds = await this.controlDb.getDataSource();
    if (!(await this.isImmediateChildOfMembership(ds, actorId, organisationId))) {
      throw new ForbiddenException(
        'You may only update immediate child organisations under your agency',
      );
    }
  }

  private assertHasOrgAdminPermission(grants: GrantTuple[]) {
    const canManage = hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_MANAGE);
    const canCreate = hasPermissionGrant(grants, PermissionKeys.OVERSIGHT_ORGS_CREATE);
    if (!canManage && !canCreate) {
      throw new ForbiddenException('Insufficient permissions');
    }
  }

  private async isDirectMember(
    ds: Queryable,
    actorId: string,
    organisationId: string,
  ): Promise<boolean> {
    const rows = await ds.query(
      `
      SELECT 1
      FROM oversight_org_members
      WHERE organisation_id = $1 AND platform_user_id = $2
      LIMIT 1
      `,
      [organisationId, actorId],
    );
    return rows.length > 0;
  }

  private async isImmediateChildOfMembership(
    ds: Queryable,
    actorId: string,
    organisationId: string,
  ): Promise<boolean> {
    const rows = await ds.query(
      `
      SELECT 1
      FROM oversight_organisations child
      INNER JOIN oversight_org_members m
        ON m.organisation_id = child.parent_organisation_id
       AND m.platform_user_id = $1
      WHERE child.id = $2 AND child.active
      LIMIT 1
      `,
      [actorId, organisationId],
    );
    return rows.length > 0;
  }

  private mapOrganisation(
    row: Record<string, unknown>,
    options?: { includeCreatable?: boolean },
  ) {
    const agencyKind = normalizeAgencyKind(row.agency_kind, Number(row.hierarchy_rank ?? 100));
    const directMember =
      row.direct_member == null ? undefined : Boolean(row.direct_member);
    const immediateChild =
      row.immediate_child == null ? undefined : Boolean(row.immediate_child);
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
      ...(immediateChild === undefined ? {} : { immediateChild }),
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
