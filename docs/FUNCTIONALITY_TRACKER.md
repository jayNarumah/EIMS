# Plentywise Functionality Tracker

Updated: 2026-12-09  
Baseline: `docs/IMPLEMENTATION_MASTER.md` v3.1  
Status values: `not_started` · `partial` · `in_progress` · `blocked` · `done`

Legend for columns: BE = backend, FE = frontend, DB = database/migrations, Perm = permissions/authz, Test = automated tests.

---

## Phase 0–1 foundation

| Module | Req ID | Description | Status | BE | FE | DB | Perm | Test | Dependencies | Acceptance criteria | Outstanding issues |
|--------|--------|-------------|--------|----|----|----|------|------|--------------|---------------------|--------------------|
| Tooling | PHASE0-TOOLING | pnpm monorepo, packages, apps | done | done | done | n/a | n/a | done | — | Install/lint/test/build | — |
| Infra | PHASE0-INFRA | Postgres + Redis compose | done | done | n/a | done | n/a | partial | — | Local infra up | MinIO/Mail optional |
| CI | PHASE0-CI | GitHub Actions workflow | done | n/a | n/a | n/a | n/a | partial | PHASE0-TOOLING | Workflow present | Not verified on remote |
| Dual DataSource | ADR-0002 | TypeORM control + tenant DS | done | done | n/a | done | n/a | done | PHASE0-INFRA | Isolation proof | — |
| Tenant DB isolation | INV-01 / R01 | Dedicated DB per tenant | done | done | n/a | done | n/a | done | ADR-0002 | Distinct DB names; no share | — |
| Host resolution | INV-02 / R02 | Verified hostname → tenant | done | done | n/a | done | n/a | done | INV-01 | Unknown host denied | — |
| Provisioning | P01 | Create tenant + DB + migrations | done | done | done | done | done | done | INV-01 | Landlord can provision | Seeds school bootstrap admin |
| Restore | RESTORE | Independent tenant restore | done | done | n/a | done | n/a | done | INV-01 | Quarantine restore works | — |

## Phase 2 — Auth, RBAC, Settings, landlord ops

| Module | Req ID | Description | Status | BE | FE | DB | Perm | Test | Dependencies | Acceptance criteria | Outstanding issues |
|--------|--------|-------------|--------|----|----|----|------|------|--------------|---------------------|--------------------|
| Platform auth | AUTH-01 | Login, logout, session, `/me` | done | done | done | done | done | partial | INV-02 | 401 without session; bootstrap admin | MFA later; add HTTP auth e2e suite |
| Platform RBAC | INV-03 / AUTH-02 | Permission guards on platform APIs | partial | done | partial | done | done | partial | AUTH-01 | Deny by default; no role-name checks | Scope hierarchy; tenant RBAC APIs |
| Tenant lifecycle | LAND-01 | Suspend / restore / archive | done | done | done | done | done | done | AUTH-02 | Status transitions audited | Reactivation of archived TBD |
| Domains | LAND-02 | Subdomain per tenant + custom domain alternatives | done | done | done | done | done | done | AUTH-02 | Auto `{slug}.{TENANT_BASE_DOMAIN}`; custom DNS TXT; set primary | Public SSL issuance later |
| Entitlements | LAND-03 | Plan limits & module gates | done | done | done | done | done | done | AUTH-02 | Enforce limits on ops | Smoke: starter branches 1→403 |
| Platform settings | INV-05 / SET-01 | Typed settings API + history | partial | done | done | done | done | partial | AUTH-02 | Versioned updates + audit | Branch/section deep inheritance UI later |
| Tenant settings | SET-02 | Tenant DB settings + resolve/update | done | done | done | done | done | partial | SET-01 | School + landlord can manage | History covered; designer later |
| Staff auth | AUTH-03 | School staff login/session/RBAC | done | done | done | done | done | partial | INV-02 | Tenant host + grants | MFA later |
| Branches | INV-04 / ORG-01 | Multi-branch create/list + limit | partial | done | done | done | done | partial | LAND-03 | Create/list with plan limit; grant-scoped list | Broader record domains next |
| Navigation | NAV-01 | Permission-aware menus | partial | missing | partial | n/a | partial | missing | AUTH-02 | Menus from grants | Family still static |
| Portals shell | INV-06 | Landlord/school/family/gov/NGO shells | partial | n/a | partial | n/a | done | partial | AUTH-01 | Landlord/school/family auth live; gov/NGO oversight portals | Gov/NGO nav polish |
| Audit logging | AUDIT-01 | Write platform audit events | partial | done | done | done | done | partial | AUTH-01 | Platform + tenant audit write/read; landlord Audit page | Tenant audit UI polish |
| Worker jobs | WORK-01 | Async provisioning retries | partial | done | n/a | done | n/a | partial | P01 | Worker polls + API retry-due | SSL/mail jobs later |

## Phase 3 — Organization, academics, people

| Module | Req ID | Description | Status | BE | FE | DB | Perm | Test | Dependencies | Acceptance criteria | Outstanding issues |
|--------|--------|-------------|--------|----|----|----|------|------|--------------|---------------------|--------------------|
| Branches | INV-04 / ORG-01 | Multi-branch + isolation | partial | done | done | done | done | done | LAND-03 | Plan limit + grant-scoped list | Broader record domains continue |
| Academic structure | ACAD-01 | Sessions/sections/classes/subjects/terms | partial | done | done | done | done | done | ORG-01 | Dynamic names; class groups; terms (V008); branch classes | Result periods later |
| Admissions / Students | STU-01 | Admissions lifecycle + students | partial | done | done | done | done | done | ACAD-01 | Submit→enroll; guardians; report | Transfers / dual-programme polish |
| Staff / HR | HR-01 | Staff directory + scoped roles | partial | done | done | done | done | done | AUTH-03 | Multi-role assign/revoke; report | Recruitment/exit workflows |

## Phase 4+ (tracked for planning)

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Attendance + geofence | ATT-01 | partial | V008 zones + server haversine; Operations UI; daily report; offline attendance queued via OFF-01 |
| Islamiyyah | ISL-01 | done | Optional setting + entitlement; hifz API + Learning UI (INV-07) |
| Exams / Results | EXAM-01 | done | Papers/questions/results + lock; answers hidden on published papers (INV-09) |
| CBT | CBT-01 | done | Sessions + attempts with server deadline grading |
| LMS | LMS-01 | done | Courses + assignments APIs + Learning UI |
| Fees / Revenue | FEE-01 | done | Structures + invoices/payments + Operations UI + revenue report |
| Expenses | EXP-01 | done | Claims submit/list/approve (maker ≠ checker) |
| Accounting | ACC-01 | partial | Balanced journal + trial balance + ledger list UI; full GL polish later |
| Payroll | PAY-01 | partial | Draft/approve maker-checker + list UI + report; payouts denied |
| Ops modules | OPS-01 | partial | Inventory list/upsert/move + Operations UI + report; broader ops later |
| Family/Student portals | FAM-01 | done | Children + fees + attendance + notices (V010); grant access |
| Communications | COM-01 | done | Branded outbox + SMTP adapter (queued when unset) |
| Government | GOV-01 | done | Dedicated portal + jurisdiction-scoped oversight reports |
| NGO | NGO-01 | done | Dedicated portal + programme-scoped oversight reports |
| Education intelligence | INT-01 | partial | Privacy-preserving counts via oversight reports (no PII) |
| Reporting engine | RPT-01 | done | Shared catalog/run/export/schedule; branch scope; totals validation; worker delivery |
| Offline sync | OFF-01 | done | Sync API + school IndexedDB queue/SW; finance rejected (INV-10) |
| Staff MFA / rate limit | AUTH-04 | done | TOTP enroll/verify + login rate limit foundation |
| Landlord analytics | LAND-RPT | done | Tenant overview + provisioning health; charts/export in landlord UI |
| Academic terms | ACAD-01+ | partial | Terms table/API/UI added (V008); session-bound dates |
| Audit UI | AUDIT-01 | partial | Platform + tenant audit read APIs; landlord Audit page |
| Deploy containers | DEP-01 | done | API/worker/web Dockerfiles; compose hooks commented for optional use |
| Dev demo seed | DEV-SEED | done | Opt-in `SEED_DEMO_DATA` Al-Hikmah College + realistic oversight orgs; refused in production |

## External blockers

| Blocker | Impact | Mitigation |
|---------|--------|------------|
| MinIO/Mail registry pull auth | Local object storage / mail UI | Optional compose; reuse sibling erp services if available |
| Production secret vault | Tenant DB passwords | Dev AES-GCM file store only |
| Payment provider credentials | Live fees/payroll | Adapter boundary; no simulated success |
| Government EMIS access | Official interoperability | Configurable adapters; do not assume approval |

## Session changelog

| Date | Change |
|------|--------|
| 2026-12-09 | Tracker created from repository audit. Phase 0–1 marked done. |
| 2026-12-09 | Phase 2 slice shipped: platform auth sessions, permission guards, tenant lifecycle, platform settings API + landlord UI. |
| 2026-12-09 | Entitlements resolver/enforcement, tenant settings, staff auth, branches (V002), school portal login/branches/settings. |
| 2026-12-09 | Academic structure (V003): sessions/sections/class-groups/subjects/classes; branch isolation helpers; school Academics UI. |
| 2026-12-09 | STU-01 + HR-01 (V004): admissions lifecycle/enroll, students, staff directory, scoped role assign, reports, school People/Staff UI, tenant audit. |
| 2026-12-09 | Audit fix: removed family Soon placeholders; domains add/verify UI; worker provisioning retries; class-groups UI; live school home; FAM-01 V005. |
| 2026-12-09 | RPT-01 + LAND-RPT: V006 reporting/fact tables; school/landlord/gov/NGO reports; filters/compare/drill/CSV/schedules; ops write APIs; worker run-due; Reports UI. |
| 2026-12-09 | Security audit: fixed oversight all-tenant fallback, family password overwrite, fee branch mismatch, schedule scope elevation, export/role escalation, secrets/bootstrap defaults; V007 + regression tests (INV-03/04/07/09–14). |
| 2026-12-09 | Master gap-close: V008 terms/geofence; ops list APIs; school Operations UI; audit reads; `/health/ready`; evidence report in `docs/COMPLETION_REPORT.md`. |
| 2026-12-09 | Domain completion: V009/V005; learning/CBT/LMS/Islamiyyah; fee structures/expenses; COM outbox; offline sync; gov/NGO portals; Dockerfiles; Learning UI. |
| 2026-12-09 | Polish: family fees/attendance/notices; SMTP adapter; CBT autosave/take; ledger list; MFA+rate limit; settings chain; oversight members; PWA queue; compose apps profile. |
| 2026-12-09 | DEV-SEED: gated `SEED_DEMO_DATA` seeder for Al-Hikmah College (branches/academics/people/fees/ops) + realistic Kaduna SUBEB / Educate North oversight orgs; production refused. |
| 2026-12-09 | LAND-02: auto platform subdomain on provision (`TENANT_BASE_DOMAIN`); custom domains as verified alternatives; set-primary; V007 kind column. |
