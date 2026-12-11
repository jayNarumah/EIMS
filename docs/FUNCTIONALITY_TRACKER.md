# Plentywise Functionality Tracker

Updated: 2026-12-11 (oversight stats/export)  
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
| Platform auth | AUTH-01 | Login, logout, session, `/me` | done | done | done | done | done | partial | INV-02 | 401 without session; bootstrap admin | Add HTTP auth e2e suite |
| Platform passkeys | AUTH-05 | WebAuthn register/login | done | done | done | done | done | partial | AUTH-01 | Register from Settings; login on landlord | Multi-node challenge store later |
| Platform RBAC | INV-03 / AUTH-02 | Permission guards on platform APIs | partial | done | partial | done | done | partial | AUTH-01 | Deny by default; no role-name checks | Custom role editor; deeper scope hierarchy later |
| Tenant lifecycle | LAND-01 | Suspend / restore / archive | done | done | done | done | done | done | AUTH-02 | Status transitions audited; school_type on provision/update | Reactivation of archived TBD |
| Support impersonation | LAND-SUP | Impersonate tenant staff | done | done | done | done | done | done | AUTH-02 | Audited 30m staff session + school banner | Reason required |
| Domains | LAND-02 | Subdomain + custom domains + SSL | done | done | done | done | done | done | AUTH-02 | Auto subdomain; DNS TXT; set primary; openssl/acme SSL issue | ACME needs public DNS |
| Entitlements | LAND-03 | Plan limits & module gates | done | done | done | done | done | done | AUTH-02 | Enforce limits on ops | Smoke: starter branches 1→403 |
| Platform settings | INV-05 / SET-01 | Typed settings API + history | partial | done | done | done | done | partial | AUTH-02 | Versioned updates + audit | Branch/section deep inheritance UI later |
| Tenant settings | SET-02 | Tenant DB settings + resolve/update | done | done | done | done | done | partial | SET-01 | School + landlord can manage | History covered; designer later |
| Staff auth | AUTH-03 | School staff login/session/RBAC | done | done | done | done | done | partial | INV-02 | Tenant host + grants | — |
| Staff passkeys | AUTH-06 | WebAuthn register/login | done | done | done | done | done | partial | AUTH-03 | Register from Settings; login on school | Requires localhost RP ID locally |
| Branches | INV-04 / ORG-01 | Multi-branch create/list + limit | partial | done | done | done | done | partial | LAND-03 | Create/list with plan limit; grant-scoped list | Broader record domains next |
| Navigation | NAV-01 | Permission-aware menus | partial | missing | partial | n/a | partial | missing | AUTH-02 | Menus from grants | Family section nav; grant-driven menu generator later |
| Portals shell | INV-06 | Platform/school/family portals | done | n/a | done | n/a | done | partial | AUTH-01 | Platform hosts gov/NGO at `/gov` `/ngo`; school + family separate | — |
| Audit logging | AUDIT-01 | Write platform audit events | partial | done | done | done | done | partial | AUTH-01 | Platform + tenant audit write/read; landlord Audit page | Tenant audit UI polish |
| Worker jobs | WORK-01 | Async provisioning retries | partial | done | n/a | done | n/a | partial | P01 | Worker polls + API retry-due | SSL/mail jobs later |

## Phase 3 — Organization, academics, people

| Module | Req ID | Description | Status | BE | FE | DB | Perm | Test | Dependencies | Acceptance criteria | Outstanding issues |
|--------|--------|-------------|--------|----|----|----|------|------|--------------|---------------------|--------------------|
| Branches | INV-04 / ORG-01 | Multi-branch + isolation | partial | done | done | done | done | done | LAND-03 | Plan limit + grant-scoped list | Broader record domains continue |
| Academic structure | ACAD-01 | Sessions/sections/classes/subjects/terms | partial | done | done | done | done | done | ORG-01 | Dynamic names; class groups; terms (V008); branch classes; successors + session promote (V013) | Result periods / report cards later |
| Admissions / Students | STU-01 | Admissions lifecycle + students | partial | done | done | done | done | done | ACAD-01 | List/detail mockup UI; class+guardian detail API; CSV export | Transfers / dual-programme polish |
| Staff / HR | HR-01 | Staff directory + scoped roles | partial | done | done | done | done | done | AUTH-03 | Multi-role assign/revoke; role catalogue UI | Recruitment/exit workflows |

## Phase 4+ (tracked for planning)

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Attendance + geofence | ATT-01 | done | Geofenced attendance dashboard (metrics/insights/map plane); pickers + geolocation; offline via OFF-01 |
| Islamiyyah | ISL-01 | done | Optional setting + entitlement; hifz API + Learning UI (INV-07) |
| Exams / Results | EXAM-01 | done | Papers/questions/results + lock; Learning Enter Scores UI (INV-09) |
| CBT | CBT-01 | done | Session create + attempts with server deadline grading; Learning UI |
| LMS | LMS-01 | done | Courses + assignments APIs + Learning UI |
| Fees / Revenue | FEE-01 | done | Structures + invoices + cash record + Paystack checkout + Family UI + revenue report |
| Expenses | EXP-01 | done | Claims submit/list/approve (maker ≠ checker) |
| Accounting | ACC-01 | done | Balanced journal create + trial balance + ledger UI |
| Payroll | PAY-01 | done | Draft create/approve maker-checker + live Paystack payouts (INV-12) + Operations UI |
| Ops modules | OPS-01 | done | Inventory list/upsert/movement UI + report; broader ops later |
| Family/Student portals | FAM-01 | done | Children + fees checkout/verify + exams + attendance + notices; currency-aware money + section nav |
| Communications | COM-01 | done | Branded outbox + SMTP adapter (queued when unset) |
| Government | GOV-01 | done | Platform `/gov` dashboard + `/gov/reports` generate builder (metrics/filters/group-by/compare/CSV); school-type rollup |
| NGO | NGO-01 | done | Platform `/ngo` dashboard + `/ngo/reports` generate builder; programme catalog + composite reports |
| Education intelligence | INT-01 | partial | Privacy-preserving multi-metric aggregates via oversight dashboard + flexible generate reports (no PII) |
| Reporting engine | RPT-01 | done | Shared catalog/run/export/schedule; oversight composite metrics + jurisdiction/schoolType filters; branch scope; totals validation; worker delivery |
| Offline sync | OFF-01 | done | Sync API + school IndexedDB queue/SW; finance rejected (INV-10) |
| Staff MFA / rate limit | AUTH-04 | done | TOTP enroll/verify + login rate limit foundation |
| Landlord analytics | LAND-RPT | done | Tenant overview + provisioning health; charts/export in landlord UI |
| Academic terms | ACAD-01+ | partial | Terms table/API/UI added (V008); session-bound dates |
| Audit UI | AUDIT-01 | done | Platform + tenant audit read APIs; landlord + school Audit pages |
| Deploy containers | DEP-01 | done | API/worker/web Dockerfiles; compose hooks commented for optional use |
| Dev demo seed | DEV-SEED | done | Opt-in `SEED_DEMO_DATA` Gusau Model school + Zamfara oversight orgs; refused in production |

## External blockers

| Blocker | Impact | Mitigation |
|---------|--------|------------|
| MinIO/Mail registry pull auth | Local object storage / mail UI | Optional compose; reuse sibling erp services if available |
| Production secret vault | Tenant DB passwords | Dev AES-GCM file store only |
| Live Paystack keys beyond ECMS test defaults | Production charges/transfers | Env overrides; ECMS test keys for local |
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
| 2026-12-11 | Brand: recreated Plentywise mark + full logo (SVG + JPG); wired into sidebar, boot, preloader, login shell across portals. |
| 2026-12-09 | Live Paystack (ECMS defaults) fee checkout/payouts V011; SSL issuance V008; platform impersonation → school session; family payment verify polish. |
| 2026-12-10 | AUTH-05/06: WebAuthn passkeys for platform + staff (V009 control / V012 tenant); login + Settings enroll/remove; RP ID via env. |
| 2026-12-11 | GOV/NGO: expanded oversight catalog + dashboard API; richer UBE/NGO reporting workspace with school breakdowns and CSV export. |
| 2026-12-11 | UI polish + RBAC: page chrome cleanup; menus/routes gated by permissions + oversightSurfaces (ZSUBEB=Government only, NGO=NGO only, platform admin=Schools/Reports/Audit/Settings). |
| 2026-12-11 | UI craft pass: Bricolage + Source Sans 3; quieter olive chrome; full-bleed login; less pill/glow/gradient AI cues across shared styles. |
| 2026-12-11 | UI modern pass: dark forest sidebar, brighter accent green, elevated cards, floating login card, stronger hierarchy. |
| 2026-12-11 | ECMS-aligned chrome: Sora/Plus Jakarta Sans, #f8f8f8 canvas, soft dual card shadows, white active nav on dark green sidebar. |
| 2026-12-11 | Oversight dashboard mirrors ECMS court-order layout: KPI row, operations overview + pipeline, colored quick actions, secondary panels. |
| 2026-12-11 | UI polish pass: softer canvas, pill account chip, hover lifts, staggered section motion, richer empty/overview surfaces. |
| 2026-12-11 | Dark mode (`data-theme` + localStorage) with topbar/login toggles; redesigned login brand panel, orbs, numbered features. |
| 2026-12-11 | Boot preloader + route progress bar; shared skeleton presets wired into oversight, schools, reports, audit, family, branches. |
| 2026-12-11 | Dark sidebar polish; short menus (≤2 items) use a unified top brand/nav/account bar. |
| 2026-12-10 | INV-06: Merged five portal apps into three — Platform (landlord + `/gov` `/ngo`), school, family; removed apps/government and apps/ngo. |
| 2026-12-10 | Zamfara scope: Platform branded for Zamfara; UBEC/ZSUBEB/LGEA oversight logins + V010 orgs; demo school Gusau. |
| 2026-12-11 | School FE wire-up: exam scores, CBT sessions, attendance pickers/geo, cash fees, journals, payroll create, inventory moves, enrolments, audit page; README school/family login tables; demo staff → `@gusau-model.school.local`. |
| 2026-12-11 | Expansion: GET results/CBT/assignments/enrollments; people Academics/Attendance/Exams tabs; Learning lists + LMS assignments; Ops tabs; school search + audit bell; family currency/nav polish; settings policy presets; demo `gusau-main`/`kaura-namoda` + `MPSG/` admissions. Deferred: secrets vault, MinIO/SMTP infra, EMIS, HR recruitment, report cards, custom role editor, e2e auth suite. |
| 2026-12-11 | Mockup polish: Students list/detail (class+guardian API, CSV export, — for unset profile fields); Attendance geofenced dashboard with period insights. |
| 2026-12-11 | Inspiration pass: school Home KPI/enrolment/attendance/quick-action layout; Students metric strip + profile strip + add-student stepper; Attendance geofence/insights spacing; Settings tile labels. |
| 2026-12-11 | Shared `pw-modal` + school create/submit forms moved into modals (Students, Staff, Academics, Branches, Operations, Learning, Settings, Reports schedule). |
| 2026-12-11 | Forms: no typed IDs/UUIDs/codes — entity dropdowns; create codes auto-slugged (`form-helpers`); settings scope + CBT session selects; ledger account dropdowns. |
| 2026-12-11 | Shared page breadcrumbs on school (+ family home); detail/tab-aware crumbs (Students, Operations, Reports). |
| 2026-12-11 | Oversight hierarchy: Federal MoE → State MoE → UBEC / ZSUBEB → LGEA (V011 parent/rank); MoE logins + gov UI trail. |
| 2026-12-11 | Learning FE lists: exam results, CBT sessions (row→sessionId), LMS assignments create/list; routes/shell add `exams.results.view` + `cbt.sessions.view`. |
| 2026-12-11 | Dashboards: school Home 6 KPIs + status/fee health/alerts/audit activity; oversight 8 KPIs + insights grid + crumbs; family home summary metrics + greeting. |
| 2026-12-11 | Count maps: shared `pw-count-map`; oversight dashboard students-by-jurisdiction; school Home campus enrolment map; reporting `byJurisdiction` rollup. |
| 2026-12-11 | ACAD succession: class-group + session successors (V013); promote enrolments API with dry-run; Academics UI successor + Promote. |
| 2026-12-11 | Oversight hierarchy: Federal → State → UBEC → ZSUBEB → LGEA → Schools (V012); parents manage descendants; school scopes at LGEA cascade up. |
| 2026-12-11 | `/gov` jurisdiction map: stats strip + LGA pins with student counts; LGEA scope attribution; page-header rebuild fix. |
| 2026-12-11 | Zamfara map variant: georeferenced state outline + Gusau/Kaura Namoda/Talata Mafara pins from real lon/lat. |
| 2026-12-11 | School types: government / private / faith-based / community / other (V013 control + V014 tenant setting); provision + landlord edit; oversight `bySchoolType` rollup on `/gov`. |
| 2026-12-11 | Maps: oversight LGA choropleth + ranked Top LGAs; attendance `pw-geofence-map` street tiles with radius overlay. |
| 2026-12-11 | Map beautify: smoother Zamfara geometry + hinterland, marker chips/motion, legend share bars; geofence irregular zone, pulse, vignette. |
| 2026-12-11 | Zamfara map cut: real ADM1 outline + 14 ADM2 LGAs from geoBoundaries/GRID3 (CC BY 4.0), choropleth clipped to true state shape. |
| 2026-12-11 | Map LGA hover tooltips: name, enrolment count, school/staff detail + highlight; legend hover sync. |
| 2026-12-11 | Oversight dashboard: expanded metrics (late/absent, fees outstanding, LMS/exams, school types) + jurisdiction table + Export report CSV (`format=csv`, export permission). |
| 2026-12-11 | Oversight motion: wild staggered KPI/panel entrances, bounce hovers, map LGA cascade + outline draw + floating pins; reduced-motion safe. |
| 2026-12-11 | Campus/school location maps: shared `pw-locations-map`; school Home + Branches; landlord Schools directory + detail; `GET /platform/tenants/map-locations` (geofence + city fallback). |
| 2026-12-11 | Oversight Generate Report: `/gov/reports` + `/ngo/reports` builder (templates, metrics, jurisdiction/type filters, group-by, compare, CSV); summary + custom composite catalog keys. |
| 2026-12-11 | UI craft pass: list/detail/form screens matched to the Students mockup across school + landlord + family (directories as filter bars/tables, detail profile strips + kv panels, modal forms). |
| 2026-12-11 | Maps: free OSM raster tiles (no API key); locations/geofence maps responsive + auto-fit bounds/radius; count-map plane aspect fit. |
| 2026-12-11 | Card parity: metric/tile/KPI/panel/grid siblings stretch to equal row height; hints clamped so cards don’t grow unevenly. |
| 2026-12-11 | Oversight dashboard: removed Quick actions (catalog/run/inline CSV); reporting stays on Generate Report + dashboard Export report. |
| 2026-12-11 | Dashboard cleanup: oversight shows scope → 6 KPIs → map → attendance/fees/types → schools table; school Home drops nav-duplicate quick actions. |
| 2026-12-11 | Dashboard polish: quieter KPI/metric chrome, institutional scope/fees/table treatment, school Home tokenised visuals. |
