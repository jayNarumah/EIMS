import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SettingValue } from '@plentywise/contracts';
import { ControlDataSourceService } from '../control-plane/control-data-source.service';
import { PlatformAuditService } from '../auth/platform-audit.service';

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

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly audit: PlatformAuditService,
  ) {}

  async list(): Promise<SettingValue[]> {
    const ds = await this.controlDb.getDataSource();
    const rows: SettingRow[] = await ds.query(
      `
      SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
      FROM platform_settings
      WHERE is_active = TRUE AND scope_type = 'platform'
      ORDER BY key ASC
      `,
    );
    return rows.map((row) => this.toValue(row));
  }

  async get(key: string): Promise<SettingValue> {
    const ds = await this.controlDb.getDataSource();
    const rows: SettingRow[] = await ds.query(
      `
      SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
      FROM platform_settings
      WHERE key = $1 AND scope_type = 'platform' AND is_active = TRUE
      LIMIT 1
      `,
      [key],
    );
    if (!rows[0]) {
      throw new NotFoundException(`Setting not found: ${key}`);
    }
    return this.toValue(rows[0]);
  }

  async update(
    key: string,
    value: unknown,
    actorId: string,
    valueType?: string,
  ): Promise<SettingValue> {
    const ds = await this.controlDb.getDataSource();
    return ds.transaction(async (manager) => {
      const rows: SettingRow[] = await manager.query(
        `
        SELECT id, key, scope_type, scope_id, value_json, value_type, revision, schema_version, is_locked, updated_at
        FROM platform_settings
        WHERE key = $1 AND scope_type = 'platform' AND is_active = TRUE
        LIMIT 1
        FOR UPDATE
        `,
        [key],
      );
      const current = rows[0];
      if (!current) {
        throw new NotFoundException(`Setting not found: ${key}`);
      }
      if (current.is_locked) {
        throw new BadRequestException(`Setting is locked: ${key}`);
      }

      const nextRevision = current.revision + 1;
      const nextType = valueType ?? current.value_type;
      const updated: SettingRow[] = await manager.query(
        `
        UPDATE platform_settings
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
        INSERT INTO platform_settings_history (setting_id, revision, old_value_json, new_value_json, actor_id)
        VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
        `,
        [
          current.id,
          nextRevision,
          JSON.stringify(current.value_json),
          JSON.stringify(value),
          actorId,
        ],
      );

      await this.audit.record({
        actorId,
        action: 'platform.settings.update',
        resourceType: 'platform_setting',
        resourceId: key,
        payload: { revision: nextRevision },
      });

      return this.toValue(updated[0]);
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
