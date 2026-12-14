import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SettingValue } from '@plentywise/contracts';
import { CacheService } from '../redis/cache.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

interface SettingRow {
  id: string;
  key: string;
  scope_type: string;
  scope_id: string | null;
  value_json: unknown;
  value_type: string;
  revision: number;
  schema_version: number;
  is_locked: boolean;
  updated_at: Date;
}

const SCOPE_PRIORITY = [
  'tenant',
  'branch',
  'section',
  'class_group',
  'class',
  'programme',
  'user',
] as const;

@Injectable()
export class TenantSettingsService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly cache: CacheService,
  ) {}

  async list(tenantId: string): Promise<SettingValue[]> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: SettingRow[] = await ds.query(
      `
      SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
      FROM settings
      WHERE is_active = TRUE
      ORDER BY key ASC, scope_type ASC
      `,
    );
    return rows.map((row) => this.toValue(row));
  }

  /**
   * Resolve effective value with inheritance (INV-05 / SET-01b):
   * tenant → branch → section → class_group → class → programme → user.
   * More specific matching scope wins; ancestors fall back in priority order.
   */
  async resolve(
    tenantId: string,
    key: string,
    scopeType: string = 'tenant',
    scopeId: string | null = null,
  ): Promise<SettingValue> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const candidates: SettingRow[] = await ds.query(
      `
      SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
      FROM settings
      WHERE key = $1 AND is_active = TRUE
        AND (
          (scope_type = 'tenant' AND scope_id IS NULL)
          OR (scope_id = $3::uuid)
          OR (scope_type = $2 AND scope_id IS NULL)
        )
      `,
      [key, scopeType, scopeId],
    );

    if (!candidates.length) {
      throw new NotFoundException(`Setting not found: ${key}`);
    }

    const targetIdx = SCOPE_PRIORITY.indexOf(scopeType as (typeof SCOPE_PRIORITY)[number]);
    const ranked = candidates
      .map((row) => {
        const idx = SCOPE_PRIORITY.indexOf(row.scope_type as (typeof SCOPE_PRIORITY)[number]);
        const exact = scopeId && row.scope_id === scopeId && row.scope_type === scopeType ? 100 : 0;
        const allowed = targetIdx < 0 || idx <= targetIdx;
        return { row, score: allowed ? exact + idx : -1 };
      })
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score);

    if (!ranked.length) {
      throw new NotFoundException(`Setting not found: ${key}`);
    }
    return this.toValue(ranked[0].row);
  }

  /** Return the inheritance chain for a key (least → most specific). */
  async resolveChain(
    tenantId: string,
    key: string,
    scopeType: string = 'tenant',
    scopeId: string | null = null,
  ): Promise<SettingValue[]> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const candidates: SettingRow[] = await ds.query(
      `
      SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
      FROM settings
      WHERE key = $1 AND is_active = TRUE
        AND (
          (scope_type = 'tenant' AND scope_id IS NULL)
          OR (scope_id = $3::uuid)
          OR (scope_type = $2)
        )
      ORDER BY
        CASE scope_type
          WHEN 'tenant' THEN 0
          WHEN 'branch' THEN 1
          WHEN 'section' THEN 2
          WHEN 'class_group' THEN 3
          WHEN 'class' THEN 4
          WHEN 'programme' THEN 5
          WHEN 'user' THEN 6
          ELSE 7
        END
      `,
      [key, scopeType, scopeId],
    );
    return candidates.map((row) => this.toValue(row));
  }

  async update(
    tenantId: string,
    key: string,
    value: unknown,
    actorId: string | null,
    options?: { valueType?: string; scopeType?: string; scopeId?: string | null },
  ): Promise<SettingValue> {
    const scopeType = options?.scopeType ?? 'tenant';
    const scopeId = options?.scopeId ?? null;
    if (scopeType !== 'tenant' && !scopeId) {
      throw new BadRequestException('scopeId is required for non-tenant settings');
    }

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    return ds.transaction(async (manager) => {
      const rows: SettingRow[] = await manager.query(
        `
        SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
        FROM settings
        WHERE key = $1
          AND scope_type = $2
          AND (($3::uuid IS NULL AND scope_id IS NULL) OR scope_id = $3::uuid)
          AND is_active = TRUE
        LIMIT 1
        FOR UPDATE
        `,
        [key, scopeType, scopeId],
      );

      let current = rows[0];
      if (!current) {
        const inserted: SettingRow[] = await manager.query(
          `
          INSERT INTO settings (key, scope_type, scope_id, value_json, value_type, created_by, updated_by)
          VALUES ($1, $2, $3, $4::jsonb, $5, $6, $6)
          RETURNING id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
          `,
          [key, scopeType, scopeId, JSON.stringify(value), options?.valueType ?? 'object', actorId],
        );
        current = inserted[0];
        await manager.query(
          `
          INSERT INTO settings_history (setting_id, revision, old_value_json, new_value_json, actor_id)
          VALUES ($1, $2, NULL, $3::jsonb, $4)
          `,
          [current.id, current.revision, JSON.stringify(value), actorId],
        );
        const created = this.toValue(current);
        await this.cache.invalidateEntitlements(tenantId);
        if (key.startsWith('branding.')) {
          await this.cache.invalidateBranding(tenantId);
        }
        return created;
      }

      if (current.is_locked) {
        throw new BadRequestException(`Setting is locked: ${key}`);
      }

      const nextRevision = current.revision + 1;
      const nextType = options?.valueType ?? current.value_type;
      const updated: SettingRow[] = await manager.query(
        `
        UPDATE settings
        SET value_json = $2::jsonb,
            value_type = $3,
            revision = $4,
            updated_at = NOW(),
            updated_by = $5
        WHERE id = $1
        RETURNING id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
        `,
        [current.id, JSON.stringify(value), nextType, nextRevision, actorId],
      );

      await manager.query(
        `
        INSERT INTO settings_history (setting_id, revision, old_value_json, new_value_json, actor_id)
        VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
        `,
        [current.id, nextRevision, JSON.stringify(current.value_json), JSON.stringify(value), actorId],
      );

      const result = this.toValue(updated[0]);
      await this.cache.invalidateEntitlements(tenantId);
      if (key.startsWith('branding.')) {
        await this.cache.invalidateBranding(tenantId);
      }
      return result;
    });
  }

  private toValue(row: SettingRow): SettingValue {
    return {
      id: row.id,
      key: row.key,
      scopeType: row.scope_type,
      scopeId: row.scope_id,
      value: row.value_json,
      valueType: row.value_type,
      revision: row.revision,
      schemaVersion: row.schema_version,
      isLocked: row.is_locked,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }
}
