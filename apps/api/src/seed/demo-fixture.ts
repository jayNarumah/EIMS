/** Fictional-but-realistic local demo fixtures. Never used on production request paths. */

export const DEMO_TENANT = {
  slug: 'alhikmah',
  displayName: 'Al-Hikmah College',
  /** Derived at provision time as `{slug}.{TENANT_BASE_DOMAIN}`. */
  primaryHostname: 'alhikmah.school.plentywise.local',
  planCode: 'professional',
  jurisdictionCode: 'NG-KD',
} as const;

export const DEMO_OVERSIGHT_ORGS = [
  {
    orgType: 'government' as const,
    code: 'kd-subeb',
    name: 'Kaduna State Universal Basic Education Board',
    jurisdictionCode: 'NG-KD',
    programmeCode: null as string | null,
    legacyCodes: ['demo-subeb'],
  },
  {
    orgType: 'ngo' as const,
    code: 'educate-north',
    name: 'Educate Northern Nigeria Initiative',
    jurisdictionCode: null as string | null,
    programmeCode: 'PROG-LITERACY',
    legacyCodes: ['demo-ngo'],
  },
] as const;

export const DEMO_BRANCHES = [
  {
    code: 'kd-main',
    name: 'Kaduna Main Campus',
    addressLine: '12 Independence Way, Ungwan Rimi',
    city: 'Kaduna',
    stateCode: 'NG-KD',
    geofence: {
      name: 'Kaduna Main Gate',
      latitude: 10.5222,
      longitude: 7.4383,
      radiusMeters: 180,
    },
  },
  {
    code: 'abuja-annex',
    name: 'Abuja Annex',
    addressLine: 'Plot 45, Gwarinpa Estate',
    city: 'Abuja',
    stateCode: 'NG-FC',
    geofence: {
      name: 'Abuja Annex Entrance',
      latitude: 9.1095,
      longitude: 7.4106,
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
  { code: 'primary', name: 'Primary', sortOrder: 1 },
  { code: 'jss', name: 'Junior Secondary', sortOrder: 2 },
  { code: 'sss', name: 'Senior Secondary', sortOrder: 3 },
] as const;

export const DEMO_CLASS_GROUPS = [
  { sectionCode: 'primary', code: 'p5', name: 'Primary 5', sortOrder: 5 },
  { sectionCode: 'primary', code: 'p6', name: 'Primary 6', sortOrder: 6 },
  { sectionCode: 'jss', code: 'jss1', name: 'JSS 1', sortOrder: 1 },
  { sectionCode: 'jss', code: 'jss2', name: 'JSS 2', sortOrder: 2 },
  { sectionCode: 'sss', code: 'sss1', name: 'SSS 1', sortOrder: 1 },
  { sectionCode: 'sss', code: 'sss2', name: 'SSS 2', sortOrder: 2 },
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
    branchCode: 'kd-main',
    sectionCode: 'primary',
    classGroupCode: 'p5',
    code: 'p5-a',
    name: 'Primary 5 Diamond',
    capacity: 35,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'irs', 'hausa', 'phe'],
  },
  {
    branchCode: 'kd-main',
    sectionCode: 'jss',
    classGroupCode: 'jss1',
    code: 'jss1-a',
    name: 'JSS 1 Emerald',
    capacity: 40,
    subjectCodes: ['math', 'eng', 'bsc', 'bst', 'civic', 'irs', 'social', 'agric'],
  },
  {
    branchCode: 'kd-main',
    sectionCode: 'sss',
    classGroupCode: 'sss1',
    code: 'sss1-sci',
    name: 'SSS 1 Science',
    capacity: 38,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'irs', 'agric'],
  },
  {
    branchCode: 'abuja-annex',
    sectionCode: 'primary',
    classGroupCode: 'p6',
    code: 'p6-b',
    name: 'Primary 6 Sapphire',
    capacity: 32,
    subjectCodes: ['math', 'eng', 'bsc', 'civic', 'crs', 'yoruba', 'phe'],
  },
  {
    branchCode: 'abuja-annex',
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
    email: 'principal@alhikmah.school.local',
    displayName: 'Hajiya Aisha Bello',
    employeeCode: 'STF-KD-001',
    phone: '+2348032110045',
    hireDate: '2018-09-01',
    homeBranchCode: 'kd-main',
    roleCode: 'school_super_admin' as const,
    scope: 'institution' as const,
  },
  {
    email: 'kaduna.admin@alhikmah.school.local',
    displayName: 'Mallam Ibrahim Yusuf',
    employeeCode: 'STF-KD-014',
    phone: '+2348024456712',
    hireDate: '2020-01-15',
    homeBranchCode: 'kd-main',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
  },
  {
    email: 'abuja.admin@alhikmah.school.local',
    displayName: 'Mrs. Chiamaka Okeke',
    employeeCode: 'STF-ABJ-003',
    phone: '+2348097765432',
    hireDate: '2021-03-08',
    homeBranchCode: 'abuja-annex',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
  },
  {
    email: 'teacher.math@alhikmah.school.local',
    displayName: 'Mr. Tunde Adebayo',
    employeeCode: 'STF-KD-028',
    phone: '+2347012233445',
    hireDate: '2022-09-05',
    homeBranchCode: 'kd-main',
    roleCode: 'branch_admin' as const,
    scope: 'branch' as const,
  },
] as const;

export const DEMO_STUDENTS = [
  {
    admissionNumber: 'AHC/2024/0142',
    firstName: 'Fatima',
    lastName: 'Abdullahi',
    otherNames: 'Zainab',
    dateOfBirth: '2014-05-12',
    gender: 'female' as const,
    homeBranchCode: 'kd-main',
    classCode: 'p5-a',
    guardian: {
      fullName: 'Alhaji Musa Abdullahi',
      email: 'musa.abdullahi@example.ng',
      phone: '+2348056677889',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'AHC/2024/0143',
    firstName: 'Yusuf',
    lastName: 'Abdullahi',
    otherNames: 'Sani',
    dateOfBirth: '2013-11-03',
    gender: 'male' as const,
    homeBranchCode: 'kd-main',
    classCode: 'jss1-a',
    guardian: {
      fullName: 'Alhaji Musa Abdullahi',
      email: 'musa.abdullahi@example.ng',
      phone: '+2348056677889',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'AHC/2023/0088',
    firstName: 'Blessing',
    lastName: 'Okonkwo',
    otherNames: 'Chioma',
    dateOfBirth: '2012-02-19',
    gender: 'female' as const,
    homeBranchCode: 'abuja-annex',
    classCode: 'jss2-a',
    guardian: {
      fullName: 'Ngozi Okonkwo',
      email: 'ngozi.okonkwo@example.ng',
      phone: '+2348091122334',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'AHC/2025/0021',
    firstName: 'Ibrahim',
    lastName: 'Suleiman',
    otherNames: null as string | null,
    dateOfBirth: '2015-08-27',
    gender: 'male' as const,
    homeBranchCode: 'kd-main',
    classCode: 'p5-a',
    guardian: {
      fullName: 'Hauwa Suleiman',
      email: 'hauwa.suleiman@example.ng',
      phone: '+2348039988776',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'AHC/2024/0201',
    firstName: 'Amaka',
    lastName: 'Eze',
    otherNames: 'Ada',
    dateOfBirth: '2011-06-14',
    gender: 'female' as const,
    homeBranchCode: 'abuja-annex',
    classCode: 'p6-b',
    guardian: {
      fullName: 'Chukwudi Eze',
      email: 'chukwudi.eze@example.ng',
      phone: '+2348023344556',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'AHC/2022/0044',
    firstName: 'Abdulrahman',
    lastName: 'Garba',
    otherNames: 'Umar',
    dateOfBirth: '2010-01-22',
    gender: 'male' as const,
    homeBranchCode: 'kd-main',
    classCode: 'sss1-sci',
    guardian: {
      fullName: 'Maryam Garba',
      email: 'maryam.garba@example.ng',
      phone: '+2347065544332',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'AHC/2023/0155',
    firstName: 'Grace',
    lastName: 'Adeyemi',
    otherNames: 'Funmilayo',
    dateOfBirth: '2012-09-30',
    gender: 'female' as const,
    homeBranchCode: 'abuja-annex',
    classCode: 'jss2-a',
    guardian: {
      fullName: 'Olumide Adeyemi',
      email: 'olumide.adeyemi@example.ng',
      phone: '+2348012233445',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'AHC/2025/0033',
    firstName: 'Halima',
    lastName: 'Mohammed',
    otherNames: null as string | null,
    dateOfBirth: '2014-12-08',
    gender: 'female' as const,
    homeBranchCode: 'kd-main',
    classCode: 'jss1-a',
    guardian: {
      fullName: 'Aminu Mohammed',
      email: 'aminu.mohammed@example.ng',
      phone: '+2348087766554',
      relationship: 'father',
    },
  },
  {
    admissionNumber: 'AHC/2024/0177',
    firstName: 'David',
    lastName: 'Bassey',
    otherNames: 'Ekong',
    dateOfBirth: '2013-04-16',
    gender: 'male' as const,
    homeBranchCode: 'abuja-annex',
    classCode: 'p6-b',
    guardian: {
      fullName: 'Ekaette Bassey',
      email: 'ekaette.bassey@example.ng',
      phone: '+2348076655443',
      relationship: 'mother',
    },
  },
  {
    admissionNumber: 'AHC/2021/0012',
    firstName: 'Amina',
    lastName: 'Lawal',
    otherNames: 'Khadija',
    dateOfBirth: '2009-07-01',
    gender: 'female' as const,
    homeBranchCode: 'kd-main',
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
  linkedAdmissionNumbers: ['AHC/2024/0142', 'AHC/2024/0143'],
} as const;

export const DEMO_FEE_STRUCTURES = [
  {
    branchCode: 'kd-main',
    code: 'tuition-term',
    name: 'Termly Tuition — Kaduna',
    amountMinor: 85_000_00,
    frequency: 'term' as const,
  },
  {
    branchCode: 'abuja-annex',
    code: 'tuition-term',
    name: 'Termly Tuition — Abuja',
    amountMinor: 95_000_00,
    frequency: 'term' as const,
  },
  {
    branchCode: 'kd-main',
    code: 'pta-levy',
    name: 'PTA Development Levy',
    amountMinor: 5_000_00,
    frequency: 'session' as const,
  },
] as const;

export const DEMO_INVOICES = [
  {
    invoiceNumber: 'INV-2026-KD-0142',
    admissionNumber: 'AHC/2024/0142',
    branchCode: 'kd-main',
    description: 'Second Term 2025/2026 tuition — Fatima Abdullahi',
    amountMinor: 85_000_00,
    status: 'partial' as const,
    paymentMinor: 40_000_00,
  },
  {
    invoiceNumber: 'INV-2026-KD-0143',
    admissionNumber: 'AHC/2024/0143',
    branchCode: 'kd-main',
    description: 'Second Term 2025/2026 tuition — Yusuf Abdullahi',
    amountMinor: 85_000_00,
    status: 'open' as const,
    paymentMinor: null as number | null,
  },
  {
    invoiceNumber: 'INV-2026-ABJ-0088',
    admissionNumber: 'AHC/2023/0088',
    branchCode: 'abuja-annex',
    description: 'Second Term 2025/2026 tuition — Blessing Okonkwo',
    amountMinor: 95_000_00,
    status: 'paid' as const,
    paymentMinor: 95_000_00,
  },
] as const;

export const DEMO_INVENTORY = [
  { branchCode: 'kd-main', sku: 'UNI-SHIRT-M', name: 'School shirt (medium)', quantity: 120 },
  { branchCode: 'kd-main', sku: 'EX-BOOK-60', name: '60-leaf exercise book', quantity: 450 },
  { branchCode: 'abuja-annex', sku: 'UNI-SHIRT-M', name: 'School shirt (medium)', quantity: 80 },
  { branchCode: 'abuja-annex', sku: 'LAB-COAT-S', name: 'Science lab coat (small)', quantity: 35 },
] as const;
