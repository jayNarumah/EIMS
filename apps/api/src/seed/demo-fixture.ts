/** Fictional-but-realistic local demo fixtures. Never used on production request paths. */

export const DEMO_TENANT = {
  slug: 'gusau-model',
  displayName: 'Model Primary & Secondary School Gusau',
  /** Informational; provision assigns `{slug}.{TENANT_BASE_DOMAIN}` (default `gusau-model.localhost`). */
  primaryHostname: 'gusau-model.localhost',
  planCode: 'professional',
  /** Gusau LGEA — drives jurisdiction map pins for the demo school. */
  jurisdictionCode: 'NG-ZA-GUS',
  schoolType: 'government' as const,
} as const;

/**
 * Education oversight hierarchy (government + one programme NGO).
 * Federal MoE → State MoE → UBEC → ZSUBEB → LGEA → Schools.
 * School tenant scopes attach at LGEA; parents inherit via the tree.
 */
export const DEMO_OVERSIGHT_ORGS = [
  {
    orgType: 'government' as const,
    code: 'fmoe',
    name: 'Federal Ministry of Education',
    jurisdictionCode: 'NG',
    programmeCode: null as string | null,
    hierarchyRank: 10,
    parentCode: null as string | null,
    /** Direct school links — only LGEA (and NGO) hold them. */
    scopesSchools: false,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'moe-zamfara',
    name: 'Zamfara State Ministry of Education',
    jurisdictionCode: 'NG-ZA',
    programmeCode: null as string | null,
    hierarchyRank: 20,
    parentCode: 'fmoe' as string | null,
    scopesSchools: false,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'ubec-zamfara',
    name: 'UBEC — Zamfara State Desk',
    jurisdictionCode: 'NG-ZA',
    programmeCode: null as string | null,
    hierarchyRank: 30,
    parentCode: 'moe-zamfara' as string | null,
    scopesSchools: false,
    legacyCodes: ['demo-subeb', 'kd-subeb'],
  },
  {
    orgType: 'government' as const,
    code: 'zsubeb',
    name: 'Zamfara State Universal Basic Education Board (ZSUBEB)',
    jurisdictionCode: 'NG-ZA',
    programmeCode: null as string | null,
    hierarchyRank: 40,
    parentCode: 'ubec-zamfara' as string | null,
    scopesSchools: false,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'lgea-gusau',
    name: 'Gusau Local Government Education Authority',
    jurisdictionCode: 'NG-ZA-GUS',
    programmeCode: null as string | null,
    hierarchyRank: 50,
    parentCode: 'zsubeb' as string | null,
    scopesSchools: true,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'lgea-kaura-namoda',
    name: 'Kaura Namoda Local Government Education Authority',
    jurisdictionCode: 'NG-ZA-KNM',
    programmeCode: null as string | null,
    hierarchyRank: 50,
    parentCode: 'zsubeb' as string | null,
    scopesSchools: true,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'lgea-talata-mafara',
    name: 'Talata Mafara Local Government Education Authority',
    jurisdictionCode: 'NG-ZA-TMF',
    programmeCode: null as string | null,
    hierarchyRank: 50,
    parentCode: 'zsubeb' as string | null,
    scopesSchools: true,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'ngo' as const,
    code: 'educate-zamfara',
    name: 'Educate Zamfara Initiative',
    jurisdictionCode: 'NG-ZA',
    programmeCode: 'PROG-ZA-LITERACY',
    hierarchyRank: 90,
    parentCode: null as string | null,
    scopesSchools: true,
    legacyCodes: ['demo-ngo', 'educate-north'],
  },
  // GEO-02: Kaduna tree isolated from Zamfara (INV-17).
  {
    orgType: 'government' as const,
    code: 'moe-kaduna',
    name: 'Kaduna State Ministry of Education',
    jurisdictionCode: 'NG-KD',
    programmeCode: null as string | null,
    hierarchyRank: 20,
    parentCode: 'fmoe' as string | null,
    scopesSchools: false,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'ubec-kaduna',
    name: 'UBEC — Kaduna State Desk',
    jurisdictionCode: 'NG-KD',
    programmeCode: null as string | null,
    hierarchyRank: 30,
    parentCode: 'moe-kaduna' as string | null,
    scopesSchools: false,
    legacyCodes: ['kd-subeb'],
  },
  {
    orgType: 'government' as const,
    code: 'kd-subeb',
    name: 'Kaduna State Universal Basic Education Board (KADSUBEB)',
    jurisdictionCode: 'NG-KD',
    programmeCode: null as string | null,
    hierarchyRank: 40,
    parentCode: 'ubec-kaduna' as string | null,
    scopesSchools: false,
    legacyCodes: [] as string[],
  },
  {
    orgType: 'government' as const,
    code: 'lgea-kaduna-metro',
    name: 'Kaduna Metropolitan Local Government Education Authority',
    jurisdictionCode: 'NG-KD-MET',
    programmeCode: null as string | null,
    hierarchyRank: 50,
    parentCode: 'kd-subeb' as string | null,
    scopesSchools: true,
    legacyCodes: [] as string[],
  },
] as const;

/** Map seeded ranks to typed agency kinds (INV-17). */
export function agencyKindForDemoOrg(org: {
  orgType: string;
  hierarchyRank: number;
}): string {
  if (org.orgType === 'ngo') {
    return 'ngo';
  }
  switch (org.hierarchyRank) {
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
    default:
      return 'other';
  }
}

/** Platform logins for education agencies (password = PLATFORM_BOOTSTRAP_PASSWORD). */
export const DEMO_OVERSIGHT_USERS = [
  {
    email: 'fmoe@education.gov.ng',
    displayName: 'Federal Ministry of Education Officer',
    orgCodes: ['fmoe'],
    agency: 'Federal MoE',
  },
  {
    email: 'moe@zamfara.edu.ng',
    displayName: 'Zamfara Ministry of Education Officer',
    orgCodes: ['moe-zamfara'],
    agency: 'State MoE',
  },
  {
    email: 'ubec@zamfara.edu.ng',
    displayName: 'UBEC Zamfara Desk',
    orgCodes: ['ubec-zamfara'],
    agency: 'UBEC',
  },
  {
    email: 'zsubeb@zamfara.edu.ng',
    displayName: 'ZSUBEB Officer',
    orgCodes: ['zsubeb'],
    agency: 'ZSUBEB',
  },
  {
    email: 'gusau.lgea@zamfara.edu.ng',
    displayName: 'Gusau LGEA Officer',
    orgCodes: ['lgea-gusau'],
    agency: 'Gusau LGEA',
  },
  {
    email: 'kaura.lgea@zamfara.edu.ng',
    displayName: 'Kaura Namoda LGEA Officer',
    orgCodes: ['lgea-kaura-namoda'],
    agency: 'Kaura Namoda LGEA',
  },
  {
    email: 'talata.lgea@zamfara.edu.ng',
    displayName: 'Talata Mafara LGEA Officer',
    orgCodes: ['lgea-talata-mafara'],
    agency: 'Talata Mafara LGEA',
  },
  {
    email: 'educate@zamfara.edu.ng',
    displayName: 'Educate Zamfara Programme Lead',
    orgCodes: ['educate-zamfara'],
    agency: 'Educate Zamfara',
  },
] as const;

export const DEMO_BRANCHES = [
  {
    code: 'gusau-main',
    legacyCodes: ['kd-main'] as const,
    name: 'Gusau Main Campus',
    addressLine: 'Along Sokoto Road, Tudun Wada',
    city: 'Gusau',
    stateCode: 'NG-ZA',
    geofence: {
      name: 'Gusau Main Gate',
      latitude: 12.1704,
      longitude: 6.6641,
      radiusMeters: 180,
    },
  },
  {
    code: 'kaura-namoda',
    legacyCodes: ['abuja-annex'] as const,
    name: 'Kaura Namoda Campus',
    addressLine: 'Near General Hospital Road',
    city: 'Kaura Namoda',
    stateCode: 'NG-ZA',
    geofence: {
      name: 'Kaura Namoda Entrance',
      latitude: 12.5904,
      longitude: 6.5792,
      radiusMeters: 150,
    },
  },
] as const;

export const DEMO_SESSION = {
  code: '2025-2026',
  name: '2025/2026 Academic Year',
  startsOn: '2025-09-08',
  endsOn: '2026-07-17',
} as const;

export const DEMO_TERMS = [
  { code: 'term-1', name: 'First Term', startsOn: '2025-09-08', endsOn: '2025-12-12', status: 'closed' },
  { code: 'term-2', name: 'Second Term', startsOn: '2026-01-12', endsOn: '2026-04-03', status: 'active' },
  { code: 'term-3', name: 'Third Term', startsOn: '2026-04-20', endsOn: '2026-07-17', status: 'planned' },
] as const;

export const DEMO_SECTIONS = [
  { code: 'nursery', name: 'Nursery', sortOrder: 1 },
  { code: 'primary', name: 'Primary', sortOrder: 2 },
  { code: 'jss', name: 'Junior Secondary', sortOrder: 3 },
  { code: 'sss', name: 'Senior Secondary', sortOrder: 4 },
] as const;

export const DEMO_CLASS_GROUPS = [
  {
    sectionCode: 'primary',
    code: 'p5',
    name: 'Primary 5',
    sortOrder: 5,
    successorCode: 'p6',
  },
  {
    sectionCode: 'primary',
    code: 'p6',
    name: 'Primary 6',
    sortOrder: 6,
    successorCode: null,
  },
  {
    sectionCode: 'jss',
    code: 'jss1',
    name: 'JSS 1',
    sortOrder: 1,
    successorCode: 'jss2',
  },
  {
    sectionCode: 'jss',
    code: 'jss2',
    name: 'JSS 2',
    sortOrder: 2,
    successorCode: null,
  },
  {
    sectionCode: 'sss',
    code: 'sss1',
    name: 'SSS 1',
    sortOrder: 1,
    successorCode: 'sss2',
  },
  {
    sectionCode: 'sss',
    code: 'sss2',
    name: 'SSS 2',
    sortOrder: 2,
    successorCode: null,
  },
] as const;

export const DEMO_SUBJECTS = [
  { code: 'math', name: 'Mathematics' },
  { code: 'eng', name: 'English Language' },
  { code: 'bsc', name: 'Basic Science' },
  { code: 'bst', name: 'Basic Technology' },
  { code: 'civic', name: 'Civic Education' },
  { code: 'crs', name: 'Christian Religious Studies' },
  { code: 'irs', name: 'Islamic Religious Studies' },
  { code: 'social', name: 'Social Studies' },
  { code: 'yoruba', name: 'Yoruba Language' },
  { code: 'hausa', name: 'Hausa Language' },
  { code: 'agric', name: 'Agricultural Science' },
  { code: 'phe', name: 'Physical and Health Education' },
] as const;

export const DEMO_CLASSES = [
  {
    branchCode: 'gusau-main',
    sectionCode: 'primary',
    classGroupCode: 'p5',
    code: 'p5-a',
    name: 'Primary 5 Diamond',
    capacity: 35,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'irs', 'hausa', 'phe'],
  },
  {
    branchCode: 'gusau-main',
    sectionCode: 'jss',
    classGroupCode: 'jss1',
    code: 'jss1-a',
    name: 'JSS 1 Emerald',
    capacity: 40,
    subjectCodes: ['math', 'eng', 'bsc', 'bst', 'civic', 'irs', 'social', 'agric'],
  },
  {
    branchCode: 'gusau-main',
    sectionCode: 'sss',
    classGroupCode: 'sss1',
    code: 'sss1-sci',
    name: 'SSS 1 Science',
    capacity: 38,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'irs', 'agric'],
  },
  {
    branchCode: 'kaura-namoda',
    sectionCode: 'primary',
    classGroupCode: 'p6',
    code: 'p6-b',
    name: 'Primary 6 Sapphire',
    capacity: 32,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'crs', 'yoruba', 'phe'],
  },
  {
    branchCode: 'kaura-namoda',
    sectionCode: 'jss',
    classGroupCode: 'jss2',
    code: 'jss2-a',
    name: 'JSS 2 Gold',
    capacity: 36,
    subjectCodes: ['math', 'eng', 'bsc', 'bst', 'civic', 'crs', 'social'],
  },
] as const;

export const DEMO_STAFF = [
  {
    email: 'principal@gusau-model.school.local',
    legacyEmails: ['principal@alhikmah.school.local'] as const,
    displayName: 'Hajiya Aisha Bello',
    employeeCode: 'STF-GUS-001',
    phone: '+2348032110045',
    hireDate: '2018-09-01',
    homeBranchCode: 'gusau-main',
    roleCode: 'school_super_admin' as const,
    scope: 'institution' as const,
    title: 'Principal',
  },
  {
    email: 'gusau.admin@gusau-model.school.local',
    legacyEmails: ['kaduna.admin@alhikmah.school.local'] as const,
    displayName: 'Mallam Ibrahim Yusuf',
    employeeCode: 'STF-GUS-014',
    phone: '+2348024456712',
    hireDate: '2020-01-15',
    homeBranchCode: 'gusau-main',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
    title: 'Gusau campus admin',
  },
  {
    email: 'kaura.admin@gusau-model.school.local',
    legacyEmails: ['abuja.admin@alhikmah.school.local'] as const,
    displayName: 'Mrs. Amina Lawal',
    employeeCode: 'STF-KNM-003',
    phone: '+2348097765432',
    hireDate: '2021-03-08',
    homeBranchCode: 'kaura-namoda',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
    title: 'Kaura Namoda campus admin',
  },
  {
    email: 'teacher.math@gusau-model.school.local',
    legacyEmails: ['teacher.math@alhikmah.school.local'] as const,
    displayName: 'Mr. Yusuf Garba',
    employeeCode: 'STF-GUS-028',
    phone: '+2347012233445',
    hireDate: '2022-09-05',
    homeBranchCode: 'gusau-main',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
    title: 'Mathematics teacher',
  },
] as const;

export const DEMO_STUDENTS = [
  {
    admissionNumber: 'MPSG/2024/0142',
    firstName: 'Fatima',
    lastName: 'Abdullahi',
    otherNames: 'Zainab',
    dateOfBirth: '2014-05-12',
    gender: 'female' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'p5-a',
    guardian: {
      fullName: 'Alhaji Musa Abdullahi',
      email: 'musa.abdullahi@example.ng',
      phone: '+2348056677889',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'MPSG/2024/0143',
    firstName: 'Yusuf',
    lastName: 'Abdullahi',
    otherNames: 'Sani',
    dateOfBirth: '2013-11-03',
    gender: 'male' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'jss1-a',
    guardian: {
      fullName: 'Alhaji Musa Abdullahi',
      email: 'musa.abdullahi@example.ng',
      phone: '+2348056677889',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'MPSG/2023/0088',
    firstName: 'Blessing',
    lastName: 'Okonkwo',
    otherNames: 'Chioma',
    dateOfBirth: '2012-02-19',
    gender: 'female' as const,
    homeBranchCode: 'kaura-namoda',
    classCode: 'jss2-a',
    guardian: {
      fullName: 'Ngozi Okonkwo',
      email: 'ngozi.okonkwo@example.ng',
      phone: '+2348091122334',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'MPSG/2025/0021',
    firstName: 'Ibrahim',
    lastName: 'Suleiman',
    otherNames: null as string | null,
    dateOfBirth: '2015-08-27',
    gender: 'male' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'p5-a',
    guardian: {
      fullName: 'Hauwa Suleiman',
      email: 'hauwa.suleiman@example.ng',
      phone: '+2348039988776',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'MPSG/2024/0201',
    firstName: 'Amaka',
    lastName: 'Eze',
    otherNames: 'Ada',
    dateOfBirth: '2011-06-14',
    gender: 'female' as const,
    homeBranchCode: 'kaura-namoda',
    classCode: 'p6-b',
    guardian: {
      fullName: 'Chukwudi Eze',
      email: 'chukwudi.eze@example.ng',
      phone: '+2348023344556',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'MPSG/2022/0044',
    firstName: 'Abdulrahman',
    lastName: 'Garba',
    otherNames: 'Umar',
    dateOfBirth: '2010-01-22',
    gender: 'male' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'sss1-sci',
    guardian: {
      fullName: 'Maryam Garba',
      email: 'maryam.garba@example.ng',
      phone: '+2347065544332',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'MPSG/2023/0155',
    firstName: 'Grace',
    lastName: 'Adeyemi',
    otherNames: 'Funmilayo',
    dateOfBirth: '2012-09-30',
    gender: 'female' as const,
    homeBranchCode: 'kaura-namoda',
    classCode: 'jss2-a',
    guardian: {
      fullName: 'Olumide Adeyemi',
      email: 'olumide.adeyemi@example.ng',
      phone: '+2348012233445',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'MPSG/2025/0033',
    firstName: 'Halima',
    lastName: 'Mohammed',
    otherNames: null as string | null,
    dateOfBirth: '2014-12-08',
    gender: 'female' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'jss1-a',
    guardian: {
      fullName: 'Aminu Mohammed',
      email: 'aminu.mohammed@example.ng',
      phone: '+2348087766554',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'MPSG/2024/0177',
    firstName: 'David',
    lastName: 'Bassey',
    otherNames: 'Ekong',
    dateOfBirth: '2013-04-16',
    gender: 'male' as const,
    homeBranchCode: 'kaura-namoda',
    classCode: 'p6-b',
    guardian: {
      fullName: 'Ekaette Bassey',
      email: 'ekaette.bassey@example.ng',
      phone: '+2348076655443',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'MPSG/2021/0012',
    firstName: 'Amina',
    lastName: 'Lawal',
    otherNames: 'Khadija',
    dateOfBirth: '2009-07-01',
    gender: 'female' as const,
    homeBranchCode: 'gusau-main',
    classCode: 'sss1-sci',
    guardian: {
      fullName: 'Salisu Lawal',
      email: 'salisu.lawal@example.ng',
      phone: '+2348032211009',
      relationship: 'father',
    },
  },
] as const;

export const DEMO_FAMILY_USER = {
  email: 'musa.abdullahi@example.ng',
  displayName: 'Alhaji Musa Abdullahi',
  linkedAdmissionNumbers: ['MPSG/2024/0142', 'MPSG/2024/0143'],
  relationship: 'father' as const,
} as const;

/** Additional family portal logins seeded alongside DEMO_FAMILY_USER. */
export const DEMO_FAMILY_USERS = [
  DEMO_FAMILY_USER,
  {
    email: 'ngozi.okonkwo@example.ng',
    displayName: 'Ngozi Okonkwo',
    linkedAdmissionNumbers: ['MPSG/2023/0088'],
    relationship: 'mother' as const,
  },
] as const;

export const DEMO_FEE_STRUCTURES = [
  {
    branchCode: 'gusau-main',
    code: 'tuition-term',
    name: 'Termly Tuition — Gusau',
    amountMinor: 85_000_00,
    frequency: 'term' as const,
  },
  {
    branchCode: 'kaura-namoda',
    code: 'tuition-term',
    name: 'Termly Tuition — Kaura Namoda',
    amountMinor: 95_000_00,
    frequency: 'term' as const,
  },
  {
    branchCode: 'gusau-main',
    code: 'pta-levy',
    name: 'PTA Development Levy',
    amountMinor: 5_000_00,
    frequency: 'session' as const,
  },
] as const;

export const DEMO_INVOICES = [
  {
    invoiceNumber: 'INV-2026-KD-0142',
    admissionNumber: 'MPSG/2024/0142',
    branchCode: 'gusau-main',
    description: 'Second Term 2025/2026 tuition — Fatima Abdullahi',
    amountMinor: 85_000_00,
    status: 'partial' as const,
    paymentMinor: 40_000_00,
  },
  {
    invoiceNumber: 'INV-2026-KD-0143',
    admissionNumber: 'MPSG/2024/0143',
    branchCode: 'gusau-main',
    description: 'Second Term 2025/2026 tuition — Yusuf Abdullahi',
    amountMinor: 85_000_00,
    status: 'open' as const,
    paymentMinor: null as number | null,
  },
  {
    invoiceNumber: 'INV-2026-ABJ-0088',
    admissionNumber: 'MPSG/2023/0088',
    branchCode: 'kaura-namoda',
    description: 'Second Term 2025/2026 tuition — Blessing Okonkwo',
    amountMinor: 95_000_00,
    status: 'paid' as const,
    paymentMinor: 95_000_00,
  },
] as const;

export const DEMO_INVENTORY = [
  { branchCode: 'gusau-main', sku: 'UNI-SHIRT-M', name: 'School shirt (medium)', quantity: 120 },
  { branchCode: 'gusau-main', sku: 'EX-BOOK-60', name: '60-leaf exercise book', quantity: 450 },
  { branchCode: 'kaura-namoda', sku: 'UNI-SHIRT-M', name: 'School shirt (medium)', quantity: 80 },
  { branchCode: 'kaura-namoda', sku: 'LAB-COAT-S', name: 'Science lab coat (small)', quantity: 35 },
] as const;
