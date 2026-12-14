/** NAV-01: grant- and predicate-driven platform shell menu. */

export type LandlordNavIcon = 'building' | 'chart' | 'people' | 'bubble' | 'book';

export type LandlordNavGate =
  | { kind: 'permission'; permission: string }
  | { kind: 'government' }
  | { kind: 'ngo' };

export interface LandlordNavItem {
  path: string;
  label: string;
  icon: LandlordNavIcon;
  gate: LandlordNavGate;
  exact?: boolean;
}

export const LANDLORD_NAV_CATALOG: LandlordNavItem[] = [
  {
    path: '/schools',
    label: 'Schools',
    icon: 'building',
    gate: { kind: 'permission', permission: 'platform.tenants.view' },
  },
  {
    path: '/reports',
    label: 'Reports',
    icon: 'chart',
    gate: { kind: 'permission', permission: 'platform.reports.view' },
  },
  {
    path: '/gov',
    label: 'Government',
    icon: 'building',
    gate: { kind: 'government' },
    exact: true,
  },
  {
    path: '/gov/reports',
    label: 'Generate',
    icon: 'chart',
    gate: { kind: 'government' },
  },
  {
    path: '/ngo',
    label: 'NGO',
    icon: 'people',
    gate: { kind: 'ngo' },
    exact: true,
  },
  {
    path: '/ngo/reports',
    label: 'Generate',
    icon: 'chart',
    gate: { kind: 'ngo' },
  },
  {
    path: '/audit',
    label: 'Audit',
    icon: 'bubble',
    gate: { kind: 'permission', permission: 'platform.audit.view' },
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: 'book',
    gate: { kind: 'permission', permission: 'platform.settings.view' },
  },
];

export interface LandlordNavContext {
  hasPermission: (permission: string) => boolean;
  canOpenGovernment: () => boolean;
  canOpenNgo: () => boolean;
}

export function filterLandlordNav(ctx: LandlordNavContext): LandlordNavItem[] {
  return LANDLORD_NAV_CATALOG.filter((item) => {
    switch (item.gate.kind) {
      case 'permission':
        return ctx.hasPermission(item.gate.permission);
      case 'government':
        return ctx.canOpenGovernment();
      case 'ngo':
        return ctx.canOpenNgo();
      default:
        return false;
    }
  });
}