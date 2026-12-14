/** NAV-01: single catalog for family shell rail and in-page tabs. */

export type FamilyNavIcon = 'home' | 'card' | 'book' | 'people' | 'building' | 'bell';

export type FamilyTabId =
  | 'home'
  | 'fees'
  | 'exams'
  | 'attendance'
  | 'transport'
  | 'notices'
  | 'admissions';

const FAMILY_TAB_IDS: FamilyTabId[] = [
  'home',
  'fees',
  'exams',
  'attendance',
  'transport',
  'notices',
  'admissions',
];

export function isFamilyTabId(value: string | null | undefined): value is FamilyTabId {
  return Boolean(value && FAMILY_TAB_IDS.includes(value as FamilyTabId));
}

export interface FamilyNavFlags {
  /** Parent admissions desk (hidden for student self-service). */
  admissions: boolean;
}

export interface FamilyNavItem {
  id: FamilyTabId;
  label: string;
  pageTitle: string;
  subtitle: string;
  icon: FamilyNavIcon;
  requireFlag?: keyof FamilyNavFlags;
}

export const FAMILY_NAV_CATALOG: FamilyNavItem[] = [
  {
    id: 'home',
    label: 'Home',
    pageTitle: '',
    subtitle: '',
    icon: 'home',
  },
  {
    id: 'fees',
    label: 'Fees',
    pageTitle: 'Fees',
    subtitle: 'Review invoices and pay online for linked children.',
    icon: 'card',
  },
  {
    id: 'exams',
    label: 'Exams',
    pageTitle: 'Exams & learning',
    subtitle: 'Results, report cards, assignments, and CBT for the selected profile.',
    icon: 'book',
  },
  {
    id: 'attendance',
    label: 'Attendance',
    pageTitle: 'Attendance',
    subtitle: 'Recent presence events for the selected profile.',
    icon: 'people',
  },
  {
    id: 'transport',
    label: 'Transport',
    pageTitle: 'Transport',
    subtitle: 'School bus route and pickup for the selected profile.',
    icon: 'building',
  },
  {
    id: 'notices',
    label: 'Notices',
    pageTitle: 'Notices',
    subtitle: 'Updates published by the school.',
    icon: 'bell',
  },
  {
    id: 'admissions',
    label: 'Admissions',
    pageTitle: 'Admissions',
    subtitle: 'Submit a new application or track your submissions.',
    icon: 'people',
    requireFlag: 'admissions',
  },
];

export function filterFamilyNav(flags: FamilyNavFlags): FamilyNavItem[] {
  return FAMILY_NAV_CATALOG.filter((item) => {
    if (item.requireFlag && !flags[item.requireFlag]) {
      return false;
    }
    return true;
  });
}

export function familyPageTitle(
  tab: FamilyTabId,
  item: FamilyNavItem | undefined,
  greeting: string,
): string {
  if (tab === 'home') {
    return greeting;
  }
  return item?.pageTitle ?? tab;
}

export function familyPageSubtitle(
  tab: FamilyTabId,
  item: FamilyNavItem | undefined,
  isStudent: boolean,
): string {
  if (tab === 'home') {
    return isStudent
      ? 'Your fees, attendance, transport, and school profile in one place.'
      : 'Stay close to school life for every linked child.';
  }
  return item?.subtitle ?? '';
}