import { Injectable } from '@nestjs/common';
import { CacheKeys, CacheService, CacheTtlMs } from '../redis/cache.service';
import { ControlDataSourceService } from './control-data-source.service';

export interface PlatformPublicBranding {
  workspaceLabel: string;
  tagline: string;
  mapTitle: string;
  jurisdictionCode: string | null;
  agencies: Array<{ agency: string; email: string }>;
}

@Injectable()
export class PlatformBrandingService {
  constructor(
    private readonly controlDb: ControlDataSourceService,
    private readonly cache: CacheService,
  ) {}

  /** GEO-06: optional jurisdiction scopes chrome to one tree (INV-17). */
  async getPublicBranding(jurisdictionCode?: string): Promise<PlatformPublicBranding> {
    const code = jurisdictionCode?.trim().toUpperCase() || null;
    if (!code) {
      return this.cache.getOrSet(CacheKeys.platformBranding(), CacheTtlMs.platformBranding, () =>
        this.loadPublicBranding(null),
      );
    }
    return this.loadPublicBranding(code);
  }

  private async loadPublicBranding(jurisdictionCode: string | null): Promise<PlatformPublicBranding> {
    const ds = await this.controlDb.getDataSource();
    const preferred =
      jurisdictionCode ||
      (process.env.PLATFORM_DEFAULT_JURISDICTION ?? '').trim().toUpperCase() ||
      null;

    const orgs = await ds.query(
      `
      SELECT id, name, jurisdiction_code, hierarchy_rank, org_type, agency_kind
      FROM oversight_organisations
      WHERE active AND org_type = 'government'
        AND (
          $1::text IS NULL
          OR jurisdiction_code = $1
          OR jurisdiction_code LIKE $1 || '-%'
          OR $1 LIKE jurisdiction_code || '-%'
        )
      ORDER BY hierarchy_rank ASC, name ASC
      `,
      [preferred],
    );

    // Prefer state MoE (rank ~20) within the filtered tree; else federal; else first.
    const stateOrg =
      orgs.find((row: { hierarchy_rank: number }) => Number(row.hierarchy_rank) === 20) ??
      orgs.find((row: { hierarchy_rank: number }) => Number(row.hierarchy_rank) === 10) ??
      orgs[0];

    const workspaceLabel = stateOrg
      ? String(stateOrg.name)
          .replace(/\s*Ministry of Education.*$/i, '')
          .replace(/\s*State\s*$/i, '')
          .trim() || String(stateOrg.name)
      : 'Education oversight';
    const mapTitle = stateOrg ? String(stateOrg.name) : 'Jurisdiction';
    const tagline =
      'Jurisdiction reporting for ministry, basic-education board and local education authority desks.';

    const members = await ds.query(
      `
      SELECT o.name, o.hierarchy_rank, u.email, o.jurisdiction_code
      FROM oversight_org_members m
      INNER JOIN oversight_organisations o ON o.id = m.organisation_id
      INNER JOIN platform_users u ON u.id = m.platform_user_id
      WHERE o.active AND o.org_type = 'government' AND u.status = 'active'
        AND (
          $1::text IS NULL
          OR o.jurisdiction_code = $1
          OR o.jurisdiction_code LIKE $1 || '-%'
          OR $1 LIKE o.jurisdiction_code || '-%'
        )
      ORDER BY o.hierarchy_rank ASC, o.name ASC, u.email ASC
      `,
      [preferred],
    );
    const agencies: Array<{ agency: string; email: string }> = [];
    const seen = new Set<string>();
    for (const row of members as Array<{ name: string; email: string }>) {
      const email = String(row.email).toLowerCase();
      if (seen.has(email)) {
        continue;
      }
      seen.add(email);
      agencies.push({ agency: this.shortAgency(String(row.name)), email });
    }

    return {
      workspaceLabel,
      tagline,
      mapTitle,
      jurisdictionCode: stateOrg?.jurisdiction_code
        ? String(stateOrg.jurisdiction_code)
        : preferred,
      agencies,
    };
  }

  private shortAgency(name: string): string {
    if (/federal ministry/i.test(name)) {
      return 'Federal MoE';
    }
    if (/ministry of education/i.test(name)) {
      return 'State MoE';
    }
    if (/^ubec/i.test(name)) {
      return 'UBEC';
    }
    if (/universal basic/i.test(name) || /subeb/i.test(name)) {
      // Prefer the organisation's own short name from data (INV-17).
      const match = name.match(/\b([A-Z]{1,4}SUBEB)\b/);
      return match?.[1] ?? 'SUBEB';
    }
    if (/local government education/i.test(name) || /\blgea\b/i.test(name)) {
      return name.replace(/Local Government Education Authority/i, 'LGEA').trim();
    }
    return name;
  }
}
