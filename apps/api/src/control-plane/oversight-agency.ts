/**
 * Jurisdiction agency kinds and parent→child create rules (INV-17).
 * Labels are generic; Zamfara/ZSUBEB naming is seed data only.
 */

export type OversightAgencyKind =
  | 'federal_moe'
  | 'state_moe'
  | 'ubec'
  | 'subeb'
  | 'lgea'
  | 'ngo'
  | 'other';

export interface OversightChildKindOption {
  agencyKind: Exclude<OversightAgencyKind, 'federal_moe' | 'ngo' | 'other'>;
  label: string;
  hierarchyRank: number;
  codeHint: string;
  jurisdictionHint: string;
}

const CHILD_KINDS: Record<OversightAgencyKind, OversightChildKindOption[]> = {
  federal_moe: [
    {
      agencyKind: 'state_moe',
      label: 'State Ministry of Education',
      hierarchyRank: 20,
      codeHint: 'moe-{state}',
      jurisdictionHint: 'NG-XX',
    },
  ],
  state_moe: [
    {
      agencyKind: 'ubec',
      label: 'UBEC State Desk',
      hierarchyRank: 30,
      codeHint: 'ubec-{state}',
      jurisdictionHint: 'Same as state (e.g. NG-XX)',
    },
  ],
  ubec: [
    {
      agencyKind: 'subeb',
      label: 'State Universal Basic Education Board',
      hierarchyRank: 40,
      codeHint: '{state}subeb',
      jurisdictionHint: 'Same as state (e.g. NG-XX)',
    },
  ],
  subeb: [
    {
      agencyKind: 'lgea',
      label: 'Local Government Education Authority',
      hierarchyRank: 50,
      codeHint: 'lgea-{lga}',
      jurisdictionHint: 'NG-XX-LGA',
    },
  ],
  lgea: [],
  ngo: [],
  other: [],
};

export function childKindsFor(parentKind: OversightAgencyKind): OversightChildKindOption[] {
  return CHILD_KINDS[parentKind] ?? [];
}

export function isAllowedChildKind(
  parentKind: OversightAgencyKind,
  childKind: string,
): childKind is OversightChildKindOption['agencyKind'] {
  return childKindsFor(parentKind).some((row) => row.agencyKind === childKind);
}

export function rankForAgencyKind(kind: OversightAgencyKind): number {
  switch (kind) {
    case 'federal_moe':
      return 10;
    case 'state_moe':
      return 20;
    case 'ubec':
      return 30;
    case 'subeb':
      return 40;
    case 'lgea':
      return 50;
    case 'ngo':
      return 90;
    default:
      return 100;
  }
}

export function normalizeAgencyKind(raw: unknown, hierarchyRank?: number): OversightAgencyKind {
  const value = String(raw ?? '').trim().toLowerCase();
  const allowed: OversightAgencyKind[] = [
    'federal_moe',
    'state_moe',
    'ubec',
    'subeb',
    'lgea',
    'ngo',
    'other',
  ];
  if (allowed.includes(value as OversightAgencyKind)) {
    return value as OversightAgencyKind;
  }
  switch (hierarchyRank) {
    case 10:
      return 'federal_moe';
    case 20:
      return 'state_moe';
    case 30:
      return 'ubec';
    case 40:
      return 'subeb';
    case 50:
      return 'lgea';
    case 90:
      return 'ngo';
    default:
      return 'other';
  }
}

export function agencyKindLabel(kind: OversightAgencyKind): string {
  switch (kind) {
    case 'federal_moe':
      return 'Federal MoE';
    case 'state_moe':
      return 'State MoE';
    case 'ubec':
      return 'UBEC';
    case 'subeb':
      return 'SUBEB';
    case 'lgea':
      return 'LGEA';
    case 'ngo':
      return 'NGO';
    default:
      return 'Agency';
  }
}
