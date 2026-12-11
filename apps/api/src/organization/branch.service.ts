import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PermissionKeys, resolveAccessibleScopeIds, type GrantTuple } from '@plentywise/authz';
import type { BranchSummary, CreateBranchRequest } from '@plentywise/contracts';
import { EntitlementService } from '../entitlements/entitlement.service';
import { TenantRuntimeService } from '../tenancy/tenant-runtime.service';

interface BranchRow {
  id: string;
  code: string;
  name: string;
  status: string;
  address_line: string | null;
  city: string | null;
  state_code: string | null;
  created_at: Date;
  latitude?: string | number | null;
  longitude?: string | number | null;
  geofence_radius_meters?: string | number | null;
}

@Injectable()
export class BranchService {
  constructor(
    private readonly tenantRuntime: TenantRuntimeService,
    private readonly entitlements: EntitlementService,
  ) {}

  async list(tenantId: string, grants?: GrantTuple[]): Promise<BranchSummary[]> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const ds = await this.tenantRuntime.getDataSource(tenantId);

    let accessible: 'all' | string[] = 'all';
    if (grants) {
      accessible = resolveAccessibleScopeIds(
        grants,
        PermissionKeys.ORGANIZATION_BRANCHES_VIEW,
        'branch',
      );
      if (accessible !== 'all' && accessible.length === 0) {
        return [];
      }
    }

    const withGeo = `
      SELECT b.id, b.code, b.name, b.status, b.address_line, b.city, b.state_code, b.created_at,
             g.latitude, g.longitude, g.radius_meters AS geofence_radius_meters
      FROM branches b
      LEFT JOIN LATERAL (
        SELECT latitude, longitude, radius_meters
        FROM attendance_geofence_zones z
        WHERE z.branch_id = b.id
        ORDER BY z.created_at ASC
        LIMIT 1
      ) g ON TRUE
    `;
    const plain = `
      SELECT id, code, name, status, address_line, city, state_code, created_at
      FROM branches
    `;

    let rows: BranchRow[];
    try {
      rows =
        accessible === 'all'
          ? await ds.query(`${withGeo} ORDER BY b.created_at ASC`)
          : await ds.query(`${withGeo} WHERE b.id = ANY($1::uuid[]) ORDER BY b.created_at ASC`, [
              accessible,
            ]);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!/attendance_geofence_zones|latitude|longitude|radius_meters/i.test(text)) {
        throw error;
      }
      rows =
        accessible === 'all'
          ? await ds.query(`${plain} ORDER BY created_at ASC`)
          : await ds.query(`${plain} WHERE id = ANY($1::uuid[]) ORDER BY created_at ASC`, [
              accessible,
            ]);
    }
    return rows.map((row) => this.toSummary(row));
  }

  async count(tenantId: string): Promise<number> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    const rows: Array<{ count: string }> = await ds.query(
      `SELECT COUNT(*)::text AS count FROM branches WHERE status <> 'archived'`,
    );
    return Number(rows[0]?.count ?? 0);
  }

  async create(tenantId: string, input: CreateBranchRequest): Promise<BranchSummary> {
    await this.entitlements.assertModuleEnabled(tenantId, 'modules.core');
    const current = await this.count(tenantId);
    await this.entitlements.assertWithinLimit(tenantId, 'limits.branches', current, 1);

    const ds = await this.tenantRuntime.getDataSource(tenantId);
    try {
      const rows: BranchRow[] = await ds.query(
        `
        INSERT INTO branches (code, name, address_line, city, state_code, status)
        VALUES ($1, $2, $3, $4, $5, 'active')
        RETURNING id, code, name, status, address_line, city, state_code, created_at
        `,
        [
          input.code,
          input.name,
          input.addressLine ?? null,
          input.city ?? null,
          input.stateCode ?? null,
        ],
      );
      return this.toSummary(rows[0]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('branches_code_unique') || message.includes('duplicate key')) {
        throw new ConflictException(`Branch code already exists: ${input.code}`);
      }
      throw error;
    }
  }

  async get(tenantId: string, branchId: string): Promise<BranchSummary> {
    const ds = await this.tenantRuntime.getDataSource(tenantId);
    let rows: BranchRow[];
    try {
      rows = await ds.query(
        `
        SELECT b.id, b.code, b.name, b.status, b.address_line, b.city, b.state_code, b.created_at,
               g.latitude, g.longitude, g.radius_meters AS geofence_radius_meters
        FROM branches b
        LEFT JOIN LATERAL (
          SELECT latitude, longitude, radius_meters
          FROM attendance_geofence_zones z
          WHERE z.branch_id = b.id
          ORDER BY z.created_at ASC
          LIMIT 1
        ) g ON TRUE
        WHERE b.id = $1
        `,
        [branchId],
      );
    } catch {
      rows = await ds.query(
        `
        SELECT id, code, name, status, address_line, city, state_code, created_at
        FROM branches
        WHERE id = $1
        `,
        [branchId],
      );
    }
    if (!rows[0]) {
      throw new NotFoundException('Branch not found');
    }
    return this.toSummary(rows[0]);
  }

  private toSummary(row: BranchRow): BranchSummary {
    const latitude = row.latitude == null || row.latitude === '' ? null : Number(row.latitude);
    const longitude = row.longitude == null || row.longitude === '' ? null : Number(row.longitude);
    const radius =
      row.geofence_radius_meters == null || row.geofence_radius_meters === ''
        ? null
        : Number(row.geofence_radius_meters);
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      status: row.status as BranchSummary['status'],
      addressLine: row.address_line,
      city: row.city,
      stateCode: row.state_code,
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      geofenceRadiusMeters: Number.isFinite(radius) ? radius : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}
