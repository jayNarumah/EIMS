import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { hashPassword } from '../auth/password.util';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { ProvisioningService } from '../control-plane/provisioning.service';
import { studentPortalEmail } from '../family/family-login.util';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';
import {
  DEMO_BRANCHES,
  DEMO_CLASSES,
  DEMO_CLASS_GROUPS,
  DEMO_FAMILY_USERS,
  DEMO_FEE_STRUCTURES,
  DEMO_INVENTORY,
  DEMO_INVOICES,
  DEMO_OVERSIGHT_ORGS,
  agencyKindForDemoOrg,
  DEMO_SECTIONS,
  DEMO_SESSION,
  DEMO_STAFF,
  DEMO_STUDENTS,
  DEMO_SUBJECTS,
  DEMO_TENANT,
  DEMO_TERMS,
} from './demo-fixture';
import { shouldRunDemoSeed } from './seed-gate';

@Injectable()
export class DevDemoSeedService implements OnModuleInit {
  private readonly logger = new Logger(DevDemoSeedService.name);

  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly provisioning: ProvisioningService,
    private readonly tenantRuntime: TenantRuntimeService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!shouldRunDemoSeed()) {
      return;
    }
    try {
      await this.seed();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Demo seed failed: ${message}`);
    }
  }

  async seed(): Promise<void> {
    this.logger.log('Seeding realistic local demo data…');
    await this.seedOversightOrgs();
    const tenant = await this.ensureDemoTenant();
    await this.linkOversightScopes(tenant.id);
    await this.seedTenant(tenant.id);
    this.logger.log(
      `Demo ready: open http://${DEMO_TENANT.slug}.localhost:4301 (host ${DEMO_TENANT.primaryHostname}); admin@${DEMO_TENANT.slug}.school.local (tenant bootstrap password)`,
    );
  }

  private async seedOversightOrgs(): Promise<void> {
    const ds = await this.controlDb.getDataSource();
    for (const org of DEMO_OVERSIGHT_ORGS) {
      for (const legacy of org.legacyCodes) {
        // Rename legacy codes only when the target code is free (idempotent re-seed).
        await ds.query(
          `
          UPDATE oversight_organisations
          SET code = $2,
              name = $3,
              jurisdiction_code = $4,
              programme_code = $5,
              org_type = $6,
              hierarchy_rank = $7,
              active = TRUE
          WHERE code = $1
            AND NOT EXISTS (
              SELECT 1 FROM oversight_organisations existing WHERE existing.code = $2
            )
          `,
          [
            legacy,
            org.code,
            org.name,
            org.jurisdictionCode,
            org.programmeCode,
            org.orgType,
            org.hierarchyRank,
          ],
        );
      }
      await ds.query(
        `
        INSERT INTO oversight_organisations (
          org_type, code, name, jurisdiction_code, programme_code, active, hierarchy_rank, agency_kind
        )
        VALUES ($1::text, $2::text, $3::text, $4::text, $5::text, TRUE, $6::int, $7::text)
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name,
          jurisdiction_code = EXCLUDED.jurisdiction_code,
          programme_code = EXCLUDED.programme_code,
          org_type = EXCLUDED.org_type,
          hierarchy_rank = EXCLUDED.hierarchy_rank,
          agency_kind = EXCLUDED.agency_kind,
          active = TRUE
        `,
        [
          org.orgType,
          org.code,
          org.name,
          org.jurisdictionCode,
          org.programmeCode,
          org.hierarchyRank,
          agencyKindForDemoOrg(org),
        ],
      );
    }

    for (const org of DEMO_OVERSIGHT_ORGS) {
      if (!org.parentCode) {
        await ds.query(
          `UPDATE oversight_organisations SET parent_organisation_id = NULL WHERE code = $1`,
          [org.code],
        );
        continue;
      }
      await ds.query(
        `
        UPDATE oversight_organisations child
        SET parent_organisation_id = parent.id
        FROM oversight_organisations parent
        WHERE child.code = $1 AND parent.code = $2
        `,
        [org.code, org.parentCode],
      );
    }
  }

  private async linkOversightScopes(tenantId: string): Promise<void> {
    const ds = await this.controlDb.getDataSource();
    // Demo school sits in Gusau — bind at LGEA (+ NGO). Parents inherit via hierarchy.
    const codes = DEMO_OVERSIGHT_ORGS.filter((org) => org.scopesSchools)
      .map((org) => org.code)
      .filter((code) => code === 'lgea-gusau' || code === 'educate-zamfara');
    for (const code of codes) {
      await ds.query(
        `
        INSERT INTO oversight_org_tenant_scopes (organisation_id, tenant_id)
        SELECT o.id, $2::uuid
        FROM oversight_organisations o
        WHERE o.code = $1
        ON CONFLICT DO NOTHING
        `,
        [code, tenantId],
      );
    }
    await ds.query(
      `
      DELETE FROM oversight_org_tenant_scopes s
      USING oversight_organisations o
      WHERE s.organisation_id = o.id
        AND s.tenant_id = $1::uuid
        AND o.code IN ('fmoe', 'moe-zamfara', 'ubec-zamfara', 'zsubeb')
      `,
      [tenantId],
    );
  }

  private async ensureDemoTenant(): Promise<{ id: string; slug: string }> {
    const ds = await this.controlDb.getDataSource();
    const existing: Array<{ id: string; slug: string; status: string }> = await ds.query(
      `SELECT id::text AS id, slug, status FROM tenants WHERE slug = $1`,
      [DEMO_TENANT.slug],
    );
    if (existing[0]) {
      if (existing[0].status !== 'active') {
        this.logger.warn(
          `Demo tenant ${DEMO_TENANT.slug} exists with status ${existing[0].status}; retrying provision`,
        );
        const recovered = await this.provisioning.retryTenant(existing[0].id);
        return { id: recovered.id, slug: recovered.slug };
      }
      const registry: Array<{ id: string }> = await ds.query(
        `SELECT tenant_id::text AS id FROM tenant_database_registry WHERE tenant_id = $1::uuid`,
        [existing[0].id],
      );
      if (!registry[0]) {
        this.logger.warn(
          `Demo tenant ${DEMO_TENANT.slug} is active without a DB registry; retrying provision`,
        );
        const recovered = await this.provisioning.retryTenant(existing[0].id);
        return { id: recovered.id, slug: recovered.slug };
      }
      return { id: existing[0].id, slug: existing[0].slug };
    }

    const created = await this.provisioning.createTenant({
      adminEmail: `admin@${DEMO_TENANT.slug}.school.local`,
      adminDisplayName: 'School Administrator',
      adminPassword:
        process.env.TENANT_BOOTSTRAP_PASSWORD ||
        process.env.PLATFORM_BOOTSTRAP_PASSWORD ||
        'ChangeMeNow!',
      jurisdictionCode: DEMO_TENANT.jurisdictionCode,
      city: 'Gusau',
      slug: DEMO_TENANT.slug,
      displayName: DEMO_TENANT.displayName,
      planCode: DEMO_TENANT.planCode,
      schoolType: DEMO_TENANT.schoolType,
    });
    return { id: created.id, slug: created.slug };
  }

  private async seedTenant(tenantId: string): Promise<void> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    await this.ensureJurisdictionSetting(ds);
    await this.ensureSchoolTypeSetting(ds);
    await this.ensureBrandingSettings(ds);
    await this.ensureAdmissionNumberSettings(ds);
    await this.ensureControlSchoolType(tenantId);
    const branchIds = await this.ensureBranches(ds);
    const sessionId = await this.ensureSession(ds);
    await this.ensureTerms(ds, sessionId);
    const sectionIds = await this.ensureSections(ds);
    const groupIds = await this.ensureClassGroups(ds, sectionIds);
    const subjectIds = await this.ensureSubjects(ds);
    const classIds = await this.ensureClasses(
      ds,
      branchIds,
      sectionIds,
      groupIds,
      subjectIds,
      sessionId,
    );
    await this.ensureStaff(ds, branchIds);
    const students = await this.ensureStudents(ds, branchIds, classIds, sessionId);
    await this.ensureFamilyUser(ds, students);
    await this.ensureFeeStructures(ds, branchIds);
    await this.ensureInvoices(ds, branchIds, students);
    await this.ensureGeofences(ds, branchIds);
    await this.ensureInventory(ds, branchIds);
  }

  private async ensureControlSchoolType(tenantId: string): Promise<void> {
    const control = await this.controlDb.getDataSource();
    try {
      await control.query(
        `
        UPDATE tenants
        SET school_type = $2, updated_at = NOW()
        WHERE id = $1::uuid
          AND (school_type IS DISTINCT FROM $2)
        `,
        [tenantId, DEMO_TENANT.schoolType],
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/school_type/.test(text)) {
        throw error;
      }
      // Control migration V013 not applied yet.
    }
  }

  private async ensureSchoolTypeSetting(ds: DataSource): Promise<void> {
    try {
      await ds.query(
        `
        INSERT INTO settings (key, scope_type, value_json, value_type)
        SELECT 'organization.school_type', 'tenant', to_jsonb($1::text), 'string'
        WHERE NOT EXISTS (
          SELECT 1 FROM settings
          WHERE key = 'organization.school_type' AND scope_type = 'tenant' AND is_active
        )
        `,
        [DEMO_TENANT.schoolType],
      );
      await ds.query(
        `
        UPDATE settings
        SET value_json = to_jsonb($1::text), updated_at = NOW()
        WHERE key = 'organization.school_type'
          AND scope_type = 'tenant'
          AND is_active
        `,
        [DEMO_TENANT.schoolType],
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/organization\.school_type|settings/.test(text)) {
        throw error;
      }
    }
  }

  private async ensureBrandingSettings(ds: DataSource): Promise<void> {
    const upsert = async (key: string, valueJson: string, valueType: string) => {
      await ds.query(
        `
        INSERT INTO settings (key, scope_type, value_json, value_type)
        SELECT $1::text, 'tenant', $2::jsonb, $3::text
        WHERE NOT EXISTS (
          SELECT 1 FROM settings
          WHERE key = $1::text AND scope_type = 'tenant' AND is_active
        )
        `,
        [key, valueJson, valueType],
      );
      await ds.query(
        `
        UPDATE settings
        SET value_json = $2::jsonb, value_type = $3::text, updated_at = NOW()
        WHERE key = $1::text AND scope_type = 'tenant' AND is_active
        `,
        [key, valueJson, valueType],
      );
    };
    try {
      await upsert('branding.display_name', JSON.stringify(DEMO_TENANT.displayName), 'string');
      await upsert('branding.short_name', '"MPSG"', 'string');
      await upsert('branding.logo_mark_url', '"/brand/school-mark.svg"', 'string');
      await upsert('branding.logo_url', '"/brand/school-logo.svg"', 'string');
      await upsert(
        'branding.theme',
        JSON.stringify({
          deepGreen: '#0B3A5B',
          green: '#0F5C8C',
          gold: '#E8B84A',
          light: '#F4F7FA',
        }),
        'object',
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/branding\.|settings/.test(text)) {
        throw error;
      }
    }
  }

  private async ensureAdmissionNumberSettings(ds: DataSource): Promise<void> {
    const upsert = async (key: string, valueJson: string, valueType: string) => {
      await ds.query(
        `
        INSERT INTO settings (key, scope_type, value_json, value_type)
        SELECT $1::text, 'tenant', $2::jsonb, $3::text
        WHERE NOT EXISTS (
          SELECT 1 FROM settings
          WHERE key = $1::text AND scope_type = 'tenant' AND is_active
        )
        `,
        [key, valueJson, valueType],
      );
      await ds.query(
        `
        UPDATE settings
        SET value_json = $2::jsonb, value_type = $3::text, updated_at = NOW()
        WHERE key = $1::text AND scope_type = 'tenant' AND is_active
        `,
        [key, valueJson, valueType],
      );
    };
    try {
      await upsert('admissions.auto_admission_number', 'true', 'boolean');
      await upsert('admissions.allow_manual_admission_number', 'true', 'boolean');
      await upsert('admissions.number_prefix', '"MPSG"', 'string');
      await upsert('admissions.number_pattern', '"{PREFIX}/{YYYY}/{SEQ:4}"', 'string');
      await upsert('admissions.number_sequence_scope', '"year"', 'string');
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/admissions\.|settings|number_sequences/.test(text)) {
        throw error;
      }
    }
  }

  private async ensureJurisdictionSetting(ds: DataSource): Promise<void> {
    await ds.query(
      `
      INSERT INTO settings (key, scope_type, value_json, value_type)
      SELECT 'organization.jurisdiction_code', 'tenant', to_jsonb($1::text), 'string'
      WHERE NOT EXISTS (
        SELECT 1 FROM settings
        WHERE key = 'organization.jurisdiction_code' AND scope_type = 'tenant' AND is_active
      )
      `,
      [DEMO_TENANT.jurisdictionCode],
    );
    await ds.query(
      `
      UPDATE settings
      SET value_json = to_jsonb($1::text), updated_at = NOW()
      WHERE key = 'organization.jurisdiction_code'
        AND scope_type = 'tenant'
        AND is_active
        AND (value_json = '""'::jsonb OR value_json IS NULL)
      `,
      [DEMO_TENANT.jurisdictionCode],
    );
  }

  private async ensureBranches(ds: DataSource): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const branch of DEMO_BRANCHES) {
      for (const legacy of 'legacyCodes' in branch ? branch.legacyCodes : []) {
        await ds.query(
          `
          UPDATE branches
          SET code = $2,
              name = $3,
              address_line = $4,
              city = $5,
              state_code = $6,
              updated_at = NOW()
          WHERE code = $1
            AND NOT EXISTS (SELECT 1 FROM branches WHERE code = $2)
          `,
          [
            legacy,
            branch.code,
            branch.name,
            branch.addressLine,
            branch.city,
            branch.stateCode,
          ],
        );
      }
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM branches WHERE code = $1`,
        [branch.code],
      );
      if (existing[0]) {
        await ds.query(
          `
          UPDATE branches
          SET name = $2,
              address_line = $3,
              city = $4,
              state_code = $5,
              updated_at = NOW()
          WHERE id = $1
          `,
          [
            existing[0].id,
            branch.name,
            branch.addressLine,
            branch.city,
            branch.stateCode,
          ],
        );
        map.set(branch.code, existing[0].id);
        continue;
      }
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO branches (code, name, address_line, city, state_code, status)
        VALUES ($1, $2, $3, $4, $5, 'active')
        RETURNING id::text AS id
        `,
        [branch.code, branch.name, branch.addressLine, branch.city, branch.stateCode],
      );
      map.set(branch.code, inserted[0].id);
    }
    return map;
  }

  private async ensureSession(ds: DataSource): Promise<string> {
    const existing: Array<{ id: string }> = await ds.query(
      `SELECT id::text AS id FROM academic_sessions WHERE code = $1`,
      [DEMO_SESSION.code],
    );
    if (existing[0]) {
      await ds.query(
        `UPDATE academic_sessions SET status = 'active', updated_at = NOW() WHERE id = $1`,
        [existing[0].id],
      );
      return existing[0].id;
    }
    const inserted: Array<{ id: string }> = await ds.query(
      `
      INSERT INTO academic_sessions (code, name, starts_on, ends_on, status)
      VALUES ($1, $2, $3::date, $4::date, 'active')
      RETURNING id::text AS id
      `,
      [DEMO_SESSION.code, DEMO_SESSION.name, DEMO_SESSION.startsOn, DEMO_SESSION.endsOn],
    );
    return inserted[0].id;
  }

  private async ensureTerms(ds: DataSource, sessionId: string): Promise<void> {
    for (const term of DEMO_TERMS) {
      await ds.query(
        `
        INSERT INTO academic_terms (session_id, code, name, starts_on, ends_on, status)
        VALUES ($1, $2, $3, $4::date, $5::date, $6)
        ON CONFLICT (session_id, code) DO UPDATE SET
          name = EXCLUDED.name,
          starts_on = EXCLUDED.starts_on,
          ends_on = EXCLUDED.ends_on,
          status = EXCLUDED.status
        `,
        [sessionId, term.code, term.name, term.startsOn, term.endsOn, term.status],
      );
    }
  }

  private async ensureSections(ds: DataSource): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const section of DEMO_SECTIONS) {
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM academic_sections WHERE code = $1`,
        [section.code],
      );
      if (existing[0]) {
        map.set(section.code, existing[0].id);
        continue;
      }
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO academic_sections (code, name, sort_order, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id::text AS id
        `,
        [section.code, section.name, section.sortOrder],
      );
      map.set(section.code, inserted[0].id);
    }
    return map;
  }

  private async ensureClassGroups(
    ds: DataSource,
    sectionIds: Map<string, string>,
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const group of DEMO_CLASS_GROUPS) {
      const sectionId = sectionIds.get(group.sectionCode);
      if (!sectionId) {
        continue;
      }
      const key = `${group.sectionCode}:${group.code}`;
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM academic_class_groups WHERE section_id = $1 AND code = $2`,
        [sectionId, group.code],
      );
      if (existing[0]) {
        map.set(key, existing[0].id);
        continue;
      }
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO academic_class_groups (section_id, code, name, sort_order, status)
        VALUES ($1, $2, $3, $4, 'active')
        RETURNING id::text AS id
        `,
        [sectionId, group.code, group.name, group.sortOrder],
      );
      map.set(key, inserted[0].id);
    }
    for (const group of DEMO_CLASS_GROUPS) {
      if (!group.successorCode) {
        continue;
      }
      const fromKey = `${group.sectionCode}:${group.code}`;
      const toKey = `${group.sectionCode}:${group.successorCode}`;
      const fromId = map.get(fromKey);
      const toId = map.get(toKey);
      if (!fromId || !toId) {
        continue;
      }
      try {
        await ds.query(
          `
          UPDATE academic_class_groups
          SET successor_group_id = $2::uuid, updated_at = NOW()
          WHERE id = $1::uuid
            AND (successor_group_id IS DISTINCT FROM $2::uuid)
          `,
          [fromId, toId],
        );
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        if (!/successor_group_id/.test(text)) {
          throw error;
        }
        // Tenant migration V013 not applied yet — skip successor wiring.
      }
    }
    return map;
  }

  private async ensureSubjects(ds: DataSource): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const subject of DEMO_SUBJECTS) {
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM academic_subjects WHERE code = $1`,
        [subject.code],
      );
      if (existing[0]) {
        map.set(subject.code, existing[0].id);
        continue;
      }
      const inserted: Array<{ id: string }> = await ds.query(
        `
        INSERT INTO academic_subjects (code, name, status)
        VALUES ($1, $2, 'active')
        RETURNING id::text AS id
        `,
        [subject.code, subject.name],
      );
      map.set(subject.code, inserted[0].id);
    }
    return map;
  }

  private async ensureClasses(
    ds: DataSource,
    branchIds: Map<string, string>,
    sectionIds: Map<string, string>,
    groupIds: Map<string, string>,
    subjectIds: Map<string, string>,
    sessionId: string,
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const klass of DEMO_CLASSES) {
      const branchId = branchIds.get(klass.branchCode);
      const sectionId = sectionIds.get(klass.sectionCode);
      const groupId = groupIds.get(`${klass.sectionCode}:${klass.classGroupCode}`);
      if (!branchId || !sectionId) {
        continue;
      }
      const existing: Array<{ id: string }> = await ds.query(
        `
        SELECT id::text AS id FROM academic_classes
        WHERE branch_id = $1 AND session_id = $2 AND code = $3
        `,
        [branchId, sessionId, klass.code],
      );
      let classId = existing[0]?.id;
      if (!classId) {
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO academic_classes (
            branch_id, section_id, class_group_id, session_id, code, name, capacity, status
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
          RETURNING id::text AS id
          `,
          [branchId, sectionId, groupId ?? null, sessionId, klass.code, klass.name, klass.capacity],
        );
        classId = inserted[0].id;
      }
      map.set(klass.code, classId);
      for (const subjectCode of klass.subjectCodes) {
        const subjectId = subjectIds.get(subjectCode);
        if (!subjectId) {
          continue;
        }
        await ds.query(
          `
          INSERT INTO academic_class_subjects (class_id, subject_id)
          VALUES ($1, $2)
          ON CONFLICT DO NOTHING
          `,
          [classId, subjectId],
        );
      }
    }
    return map;
  }

  private demoPassword(): string {
    return (
      process.env.TENANT_BOOTSTRAP_PASSWORD ??
      process.env.PLATFORM_BOOTSTRAP_PASSWORD ??
      'ChangeMeNow!'
    );
  }

  private async ensureStaff(ds: DataSource, branchIds: Map<string, string>): Promise<void> {
    const passwordHash = hashPassword(this.demoPassword());
    for (const staff of DEMO_STAFF) {
      const homeBranchId = branchIds.get(staff.homeBranchCode) ?? null;
      for (const legacy of staff.legacyEmails ?? []) {
        await ds.query(
          `
          UPDATE staff_users
          SET email = $2,
              display_name = $3,
              employee_code = $4,
              phone = COALESCE(phone, $5),
              home_branch_id = COALESCE(home_branch_id, $6),
              updated_at = NOW()
          WHERE lower(email) = lower($1)
            AND NOT EXISTS (
              SELECT 1 FROM staff_users WHERE lower(email) = lower($2)
            )
          `,
          [
            legacy,
            staff.email.toLowerCase(),
            staff.displayName,
            staff.employeeCode,
            staff.phone,
            homeBranchId,
          ],
        );
      }
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM staff_users WHERE lower(email) = lower($1)`,
        [staff.email],
      );
      let userId = existing[0]?.id;
      if (!userId) {
        const isTeacher = /teacher/i.test(staff.title);
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO staff_users (
            email, display_name, password_hash, status, employee_code, phone, hire_date,
            gender, staff_category, job_title,
            employment_status, home_branch_id
          )
          VALUES ($1, $2, $3, 'active', $4, $5, $6::date, $7, $8, $9, 'active', $10)
          RETURNING id::text AS id
          `,
          [
            staff.email.toLowerCase(),
            staff.displayName,
            passwordHash,
            staff.employeeCode,
            staff.phone,
            staff.hireDate,
            /Hajiya|Mrs|Amina|Aisha/i.test(staff.displayName) ? 'female' : 'male',
            isTeacher ? 'teaching' : 'non_teaching',
            staff.title,
            homeBranchId,
          ],
        );
        userId = inserted[0].id;
      } else {
        await ds.query(
          `
          UPDATE staff_users
          SET display_name = $2,
              employee_code = COALESCE(employee_code, $3),
              phone = COALESCE(phone, $4),
              home_branch_id = COALESCE(home_branch_id, $5),
              password_hash = $6,
              job_title = COALESCE(job_title, $7),
              staff_category = $8,
              gender = CASE WHEN gender = 'unspecified' THEN $9 ELSE gender END,
              updated_at = NOW()
          WHERE id = $1
          `,
          [
            userId,
            staff.displayName,
            staff.employeeCode,
            staff.phone,
            homeBranchId,
            passwordHash,
            staff.title,
            /teacher/i.test(staff.title) ? 'teaching' : 'non_teaching',
            /Hajiya|Mrs|Amina|Aisha/i.test(staff.displayName) ? 'female' : 'male',
          ],
        );
      }

      const roles: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM roles WHERE code = $1`,
        [staff.roleCode],
      );
      if (!roles[0] || !userId) {
        continue;
      }
      const scopeId = staff.scope === 'branch' ? homeBranchId : null;
      await ds.query(
        `
        INSERT INTO staff_user_roles (user_id, role_id, scope_type, scope_id)
        SELECT $1::uuid, $2::uuid, $3::text, $4::uuid
        WHERE NOT EXISTS (
          SELECT 1 FROM staff_user_roles
          WHERE user_id = $1::uuid
            AND role_id = $2::uuid
            AND scope_type = $3::text
            AND COALESCE(scope_id, '00000000-0000-0000-0000-000000000000') =
                COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000')
        )
        `,
        [userId, roles[0].id, staff.scope === 'branch' ? 'branch' : 'institution', scopeId],
      );
    }
  }

  private async ensureStudents(
    ds: DataSource,
    branchIds: Map<string, string>,
    classIds: Map<string, string>,
    sessionId: string,
  ): Promise<Map<string, { id: string; guardianId: string | null }>> {
    const map = new Map<string, { id: string; guardianId: string | null }>();
    await ds.query(
      `
      UPDATE students
      SET admission_number = replace(admission_number, 'AHC/', 'MPSG/'),
          updated_at = NOW()
      WHERE admission_number LIKE 'AHC/%'
        AND NOT EXISTS (
          SELECT 1 FROM students s2
          WHERE s2.admission_number = replace(students.admission_number, 'AHC/', 'MPSG/')
        )
      `,
    );
    for (const student of DEMO_STUDENTS) {
      const branchId = branchIds.get(student.homeBranchCode);
      const classId = classIds.get(student.classCode);
      if (!branchId) {
        continue;
      }
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM students WHERE admission_number = $1`,
        [student.admissionNumber],
      );
      let studentId = existing[0]?.id;
      if (!studentId) {
        const hasDisability = student.admissionNumber.endsWith('0142');
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO students (
            admission_number, first_name, last_name, other_names, date_of_birth, gender,
            home_branch_id, status, programme_code,
            nationality, state_of_origin_code, lga_of_origin, address_line, religion,
            has_disability, disability_category, disability_notes
          )
          VALUES (
            $1, $2, $3, $4, $5::date, $6, $7, 'active', 'conventional',
            'Nigerian', 'NG-ZA', 'Gusau', $8, 'Islam',
            $9, $10, $11
          )
          RETURNING id::text AS id
          `,
          [
            student.admissionNumber,
            student.firstName,
            student.lastName,
            student.otherNames,
            student.dateOfBirth,
            student.gender,
            branchId,
            `${student.firstName} family residence, Gusau`,
            hasDisability,
            hasDisability ? 'hearing' : null,
            hasDisability ? 'Uses classroom preferential seating' : null,
          ],
        );
        studentId = inserted[0].id;
      } else {
        await ds.query(
          `
          UPDATE students SET
            nationality = COALESCE(nationality, 'Nigerian'),
            state_of_origin_code = COALESCE(state_of_origin_code, 'NG-ZA'),
            lga_of_origin = COALESCE(lga_of_origin, 'Gusau'),
            address_line = COALESCE(address_line, $2),
            has_disability = CASE WHEN admission_number LIKE '%0142' THEN TRUE ELSE has_disability END,
            disability_category = CASE
              WHEN admission_number LIKE '%0142' THEN COALESCE(disability_category, 'hearing')
              ELSE disability_category
            END,
            disability_notes = CASE
              WHEN admission_number LIKE '%0142'
                THEN COALESCE(disability_notes, 'Uses classroom preferential seating')
              ELSE disability_notes
            END,
            updated_at = NOW()
          WHERE id = $1::uuid
          `,
          [studentId, `${student.firstName} family residence, Gusau`],
        );
      }

      let guardianId: string | null = null;
      const linked: Array<{ guardian_id: string }> = await ds.query(
        `
        SELECT sg.guardian_id::text AS guardian_id
        FROM student_guardians sg
        WHERE sg.student_id = $1 AND sg.is_primary = TRUE
        LIMIT 1
        `,
        [studentId],
      );
      if (linked[0]) {
        guardianId = linked[0].guardian_id;
      } else {
        const byEmail: Array<{ id: string }> = student.guardian.email
          ? await ds.query(`SELECT id::text AS id FROM guardians WHERE lower(email) = lower($1)`, [
              student.guardian.email,
            ])
          : [];
        if (byEmail[0]) {
          guardianId = byEmail[0].id;
        } else {
          const guardians: Array<{ id: string }> = await ds.query(
            `
            INSERT INTO guardians (full_name, email, phone)
            VALUES ($1, $2, $3)
            RETURNING id::text AS id
            `,
            [student.guardian.fullName, student.guardian.email, student.guardian.phone],
          );
          guardianId = guardians[0].id;
        }
        await ds.query(
          `
          INSERT INTO student_guardians (student_id, guardian_id, relationship, is_primary)
          VALUES ($1, $2, $3, TRUE)
          ON CONFLICT DO NOTHING
          `,
          [studentId, guardianId, student.guardian.relationship],
        );
      }

      if (classId) {
        await ds.query(
          `
          INSERT INTO student_enrollments (
            student_id, class_id, session_id, branch_id, status, programme_code
          )
          SELECT $1, $2, $3, $4, 'active', 'conventional'
          WHERE NOT EXISTS (
            SELECT 1 FROM student_enrollments
            WHERE student_id = $1 AND session_id = $3 AND status = 'active'
          )
          `,
          [studentId, classId, sessionId, branchId],
        );
      }

      map.set(student.admissionNumber, { id: studentId, guardianId });
    }
    return map;
  }

  private async ensureFamilyUser(
    ds: DataSource,
    students: Map<string, { id: string; guardianId: string | null }>,
  ): Promise<void> {
    const passwordHash = hashPassword(this.demoPassword());
    for (const family of DEMO_FAMILY_USERS) {
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM family_users WHERE lower(email) = lower($1)`,
        [family.email],
      );
      let familyUserId = existing[0]?.id;
      if (!familyUserId) {
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO family_users (email, display_name, password_hash, status, account_kind)
          VALUES ($1, $2, $3, 'active', 'guardian')
          RETURNING id::text AS id
          `,
          [family.email.toLowerCase(), family.displayName, passwordHash],
        );
        familyUserId = inserted[0].id;
      } else {
        await ds.query(
          `
          UPDATE family_users
          SET display_name = $2, password_hash = $3, account_kind = 'guardian', updated_at = NOW()
          WHERE id = $1
          `,
          [familyUserId, family.displayName, passwordHash],
        );
      }

      for (const admission of family.linkedAdmissionNumbers) {
        const student = students.get(admission);
        if (!student) {
          continue;
        }
        await ds.query(
          `
          INSERT INTO family_student_links (
            family_user_id, student_id, guardian_id, relationship, verified_at
          )
          VALUES ($1, $2, $3, $4, NOW())
          ON CONFLICT (family_user_id, student_id) DO NOTHING
          `,
          [familyUserId, student.id, student.guardianId, family.relationship],
        );
      }
    }

    // Student self-service accounts: admission number + shared demo password.
    for (const [admission, student] of students.entries()) {
      const portalEmail = studentPortalEmail(admission);
      const nameRows: Array<{ first_name: string; last_name: string }> = await ds.query(
        `SELECT first_name, last_name FROM students WHERE id = $1::uuid`,
        [student.id],
      );
      const displayName = nameRows[0]
        ? `${nameRows[0].first_name} ${nameRows[0].last_name}`.trim()
        : admission;
      const existing: Array<{ id: string }> = await ds.query(
        `
        SELECT id::text AS id FROM family_users
        WHERE linked_student_id = $1::uuid OR lower(email) = lower($2)
        LIMIT 1
        `,
        [student.id, portalEmail],
      );
      let studentUserId = existing[0]?.id;
      if (!studentUserId) {
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO family_users (
            email, display_name, password_hash, status, account_kind, linked_student_id
          )
          VALUES ($1, $2, $3, 'active', 'student', $4::uuid)
          RETURNING id::text AS id
          `,
          [portalEmail, displayName, passwordHash, student.id],
        );
        studentUserId = inserted[0].id;
      } else {
        await ds.query(
          `
          UPDATE family_users
          SET display_name = $2,
              password_hash = $3,
              email = $4,
              account_kind = 'student',
              linked_student_id = $5::uuid,
              updated_at = NOW()
          WHERE id = $1
          `,
          [studentUserId, displayName, passwordHash, portalEmail, student.id],
        );
      }
      await ds.query(
        `
        INSERT INTO family_student_links (
          family_user_id, student_id, guardian_id, relationship, verified_at
        )
        VALUES ($1, $2, $3, 'self', NOW())
        ON CONFLICT (family_user_id, student_id) DO NOTHING
        `,
        [studentUserId, student.id, student.guardianId],
      );
    }
  }

  private async ensureFeeStructures(
    ds: DataSource,
    branchIds: Map<string, string>,
  ): Promise<void> {
    for (const fee of DEMO_FEE_STRUCTURES) {
      const branchId = branchIds.get(fee.branchCode);
      if (!branchId) {
        continue;
      }
      await ds.query(
        `
        INSERT INTO fee_structures (branch_id, code, name, amount_minor, currency, frequency, active)
        VALUES ($1, $2, $3, $4, 'NGN', $5, TRUE)
        ON CONFLICT (branch_id, code) DO UPDATE SET
          name = EXCLUDED.name,
          amount_minor = EXCLUDED.amount_minor,
          frequency = EXCLUDED.frequency,
          active = TRUE
        `,
        [branchId, fee.code, fee.name, fee.amountMinor, fee.frequency],
      );
    }
  }

  private async ensureInvoices(
    ds: DataSource,
    branchIds: Map<string, string>,
    students: Map<string, { id: string; guardianId: string | null }>,
  ): Promise<void> {
    for (const invoice of DEMO_INVOICES) {
      const branchId = branchIds.get(invoice.branchCode);
      const student = students.get(invoice.admissionNumber);
      if (!branchId || !student) {
        continue;
      }
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM fee_invoices WHERE invoice_number = $1`,
        [invoice.invoiceNumber],
      );
      let invoiceId = existing[0]?.id;
      if (!invoiceId) {
        const inserted: Array<{ id: string }> = await ds.query(
          `
          INSERT INTO fee_invoices (
            branch_id, student_id, invoice_number, description, amount_minor, currency, status, issued_on, due_on
          )
          VALUES ($1, $2, $3, $4, $5, 'NGN', $6, CURRENT_DATE, CURRENT_DATE + INTERVAL '21 days')
          RETURNING id::text AS id
          `,
          [
            branchId,
            student.id,
            invoice.invoiceNumber,
            invoice.description,
            invoice.amountMinor,
            invoice.status,
          ],
        );
        invoiceId = inserted[0].id;
      }

      if (invoice.paymentMinor && invoice.paymentMinor > 0) {
        const payments: Array<{ count: string }> = await ds.query(
          `SELECT COUNT(*)::text AS count FROM fee_payments WHERE invoice_id = $1`,
          [invoiceId],
        );
        if (Number(payments[0]?.count ?? 0) === 0) {
          await ds.query(
            `
            INSERT INTO fee_payments (invoice_id, branch_id, amount_minor, currency, method)
            VALUES ($1, $2, $3, 'NGN', 'cash')
            `,
            [invoiceId, branchId, invoice.paymentMinor],
          );
        }
      }
    }
  }

  private async ensureGeofences(ds: DataSource, branchIds: Map<string, string>): Promise<void> {
    for (const branch of DEMO_BRANCHES) {
      const branchId = branchIds.get(branch.code);
      if (!branchId) {
        continue;
      }
      const existing: Array<{ id: string }> = await ds.query(
        `SELECT id::text AS id FROM attendance_geofence_zones WHERE branch_id = $1 AND name = $2`,
        [branchId, branch.geofence.name],
      );
      if (existing[0]) {
        continue;
      }
      await ds.query(
        `
        INSERT INTO attendance_geofence_zones (
          branch_id, name, latitude, longitude, radius_meters, active
        )
        VALUES ($1, $2, $3, $4, $5, TRUE)
        `,
        [
          branchId,
          branch.geofence.name,
          branch.geofence.latitude,
          branch.geofence.longitude,
          branch.geofence.radiusMeters,
        ],
      );
    }
  }

  private async ensureInventory(ds: DataSource, branchIds: Map<string, string>): Promise<void> {
    for (const item of DEMO_INVENTORY) {
      const branchId = branchIds.get(item.branchCode);
      if (!branchId) {
        continue;
      }
      await ds.query(
        `
        INSERT INTO ops_inventory_items (branch_id, sku, name, quantity_on_hand)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (branch_id, sku) DO UPDATE SET
          name = EXCLUDED.name,
          quantity_on_hand = EXCLUDED.quantity_on_hand
        `,
        [branchId, item.sku, item.name, item.quantity],
      );
    }
  }
}
