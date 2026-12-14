# Plentywise Functionality Tracker

Updated: 2026-12-14 (school-style KPI/panel parity across portals)  
Baseline: `docs/IMPLEMENTATION_MASTER.md` v3.2  
Status values: `not_started` · `partial` · `in_progress` · `blocked` · `done`  
Honesty note: Core-slice `done` is not full master DoD. Horizon B (11–14) is `not_started`. INV-17/18 apply to all new work.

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
| Platform RBAC | INV-03 / AUTH-02 | Permission guards on platform APIs | done | done | done | done | done | partial | AUTH-01 | Deny by default; custom roles via `hr.roles.manage` (subset of actor grants); school Staff UI | Deeper scope hierarchy later |
| Tenant lifecycle | LAND-01 | Suspend / restore / archive | done | done | done | done | done | done | AUTH-02 | Status transitions audited; school_type on provision/update | Reactivation of archived TBD |
| Support impersonation | LAND-SUP | Impersonate tenant staff | done | done | done | done | done | done | AUTH-02 | Audited 30m staff session + school banner | Reason required |
| Domains | LAND-02 | Subdomain + custom domains + SSL | done | done | done | done | done | done | AUTH-02 | Auto subdomain; DNS TXT; set primary; openssl/acme SSL issue | ACME needs public DNS |
| Entitlements | LAND-03 | Plan limits & module gates | done | done | done | done | done | done | AUTH-02 | Enforce limits on ops | Smoke: starter branches 1→403 |
| Platform settings | INV-05 / SET-01 | Typed settings API + history | partial | done | done | done | done | partial | AUTH-02 | Versioned updates + audit | Branch/section deep inheritance UI later |
| Tenant settings | SET-02 | Tenant DB settings + resolve/update | done | done | done | done | done | partial | SET-01 | School + landlord can manage | History covered; designer later |
| Staff auth | AUTH-03 | School staff login/session/RBAC | done | done | done | done | done | partial | INV-02 | Tenant host + grants | — |
| Staff passkeys | AUTH-06 | WebAuthn register/login | done | done | done | done | done | partial | AUTH-03 | Register from Settings; login on school | Requires localhost RP ID locally |
| Branches | INV-04 / ORG-01 | Multi-branch create/list + limit | partial | done | done | done | done | partial | LAND-03 | Create/list with plan limit; grant-scoped list | Broader record domains next |
| Navigation | NAV-01 | Permission-aware menus | partial | n/a | done | n/a | done | partial | AUTH-02 | School/family/landlord shells from `nav-catalog` + grants/predicates | — |
| Portals shell | INV-06 | Platform/school/family portals | done | n/a | done | n/a | done | partial | AUTH-01 | Platform hosts gov/NGO at `/gov` `/ngo`; school + family separate | — |
| Audit logging | AUDIT-01 | Write platform audit events | partial | done | done | done | done | partial | AUTH-01 | Platform + tenant audit write/read; landlord Audit page | Tenant audit UI polish |
| Worker jobs | WORK-01 | Async provisioning retries | partial | done | n/a | done | n/a | partial | P01 | Worker polls + API retry-due | SSL/mail jobs later |
| Platform MFA | AUTH-04b | Platform MFA policy/enforcement | done | done | done | done | done | done | AUTH-04 | Platform actors enroll; policy gated; Nest HTTP login/MFA e2e | Live multi-node challenge store later |
| Settings inheritance UI | SET-01b | Branch→user inheritance designer | partial | done | done | done | done | partial | SET-01 | Resolve chain tenant→branch→section→class→programme→user (UUID) | Deeper designer polish later |
| SSL/mail jobs | WORK-01b | Worker SSL issue/renew + branded mail | partial | done | n/a | done | n/a | partial | WORK-01 | Worker polls SSL renew + mail flush via shared secret | Broader ACME polish |
| Secret vault | SEC-VAULT | Production vault for tenant DB secrets | done | done | n/a | n/a | n/a | partial | P01 | `SECRET_VAULT_BACKEND` file/env/kms; AWS Secrets Manager adapter; boot refuses file + default key outside dev | Live AWS account verify later |
| Security bridges | SEC-B01..B18 | Trust-boundary remediations | done | done | done | done | done | partial | SEC-VAULT | Paystack/boot gates, MFA encrypt+QR, passkey+MFA, Redis rate limits, webhook index, impersonation exchange, CBT branch/deadline, oversight fee rates, signed media; B04 + KMS vault | Live KMS/HSM account verify |
| Tenant DB roles | SEC-B04 | Least-privilege app role + migrator | done | done | n/a | done | n/a | done | SEC-VAULT | `TENANT_MIGRATOR_*`; runtime uses per-tenant role; harden SQL after migrate; prod boot refuses file vault + shared migrator | — |

## Phase 3 — Organization, academics, people

| Module | Req ID | Description | Status | BE | FE | DB | Perm | Test | Dependencies | Acceptance criteria | Outstanding issues |
|--------|--------|-------------|--------|----|----|----|------|------|--------------|---------------------|--------------------|
| Branches | INV-04 / ORG-01 | Multi-branch + isolation | partial | done | done | done | done | done | LAND-03 | Plan limit + grant-scoped list | Broader record domains continue |
| Academic structure | ACAD-01 | Sessions/sections/classes/subjects/terms | partial | done | done | done | done | done | ORG-01 | Dynamic names; class groups; terms (V008); branch classes; successors + session promote (V013) | Result periods / report cards later |
| Admissions / Students | STU-01 | Admissions lifecycle + students | done | done | done | done | done | done | ACAD-01 | Full enrolment profile + disability; create/update; reports include disability series | Transfers / dual-programme polish |
| Staff / HR | HR-01 | Staff directory + scoped roles | partial | done | done | done | done | done | AUTH-03 | Profile+disability on create/update; reports include gender/category/disability; multi-role assign | Recruitment/exit workflows |
| Student transfers | STU-02 | Branch/class/session transfers | done | done | done | done | done | done | STU-01 | Audited; branch isolation on both campuses | — |
| Dual-programme identity | STU-03 | Secular + optional Islamiyyah enrolments | done | done | done | done | done | partial | STU-01 / ISL-01 | Unique per session+programme; Islamiyyah gated | HTTP e2e later |
| HR recruitment | HR-02 | Vacancy → offer → staff record | done | done | done | done | done | done | HR-01 | Staff recruitment tab + branch isolation specs | — |
| HR exit | HR-03 | Offboarding; access revoked | done | done | done | done | done | done | HR-01 | Sessions revoked; roles ended; history kept; `hr.exit.isolation.spec` | — |

## Phase 4+ (tracked for planning)

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Attendance + geofence | ATT-01 | done | Dedicated `/attendance` workspace; staff self-sign + first-login nudge; class register bulk mark; geofence map; offline re-validate on sync |
| Islamiyyah | ISL-01 | partial | Optional gate + hifz CRUD; RTL/depth later |
| Exams / Results | EXAM-01 | partial | Papers/results/lock; schemes + class/teacher assignment + bulk score entry + report cards generate/approve (school Assessments); family view; deeper Excel/PDF polish later |
| CBT | CBT-01 | partial | Server deadline + Learning UI; family start/autosave/submit; offline packages later |
| LMS | LMS-01 | partial | Courses/assignments CRUD; submissions + grade (school) + family submit; virtual class later |
| Fees / Revenue | FEE-01 | done | Structures catalog, payment groups, collections desk (cash/Paystack), invoices with outstanding balances, methods, settings; settle via verify or webhook + GL receipt post |
| Expenses | EXP-01 | done | Claims submit/list/approve (maker ≠ checker) |
| Accounting | ACC-01 | partial | Journals/TB + auto fee receipt journals; bank recon later |
| Payroll | PAY-01 | partial | Maker-checker + live Paystack transfers; tax/payslips later |
| Ops modules | OPS-01 | done for shipped | Inventory + transport vehicles/routes/assignments list (V024); campus OPS-02..06 on Campus |
| Family/Student portals | FAM-01 | partial | Fees/attendance/exams/report cards/assignments/CBT/transport/notices; deeper student portal later |
| Communications | COM-01 | partial | Branded email (SMTP); Twilio/Meta/FCM adapters when env creds complete |
| Government | GOV-01 | done | Platform `/gov` dashboard + cascade child-agency create + `/gov/reports` generate builder; school-type rollup |
| NGO | NGO-01 | done | Platform `/ngo` dashboard + `/ngo/reports`; programme catalog |
| Education intelligence | INT-01 | partial | Privacy-preserving aggregates; deeper intelligence later |
| Reporting engine | RPT-01 | partial | Catalog/run/schedule/CSV + PDF + Excel (SpreadsheetML) |
| Offline sync | OFF-01 | done | IndexedDB + sync; finance rejected; attendance applied with geofence (INV-10/08) |
| Staff MFA / rate limit | AUTH-04 | partial | Staff TOTP; Redis-backed login rate limit when REDIS_HOST set; platform MFA later |
| Landlord analytics | LAND-RPT | done | Tenant overview + provisioning health; charts/export in landlord UI |
| Academic terms | ACAD-01+ | partial | Terms table/API/UI added (V008); session-bound dates |
| Audit UI | AUDIT-01 | done | Platform + tenant audit read APIs; landlord + school Audit pages |
| Deploy containers | DEP-01 | done | API/worker/web Dockerfiles; compose hooks commented for optional use |
| Dev demo seed | DEV-SEED | done | Opt-in `SEED_DEMO_DATA` Gusau Model school + Zamfara oversight orgs; refused in production |
| Islamiyyah RTL/depth | ISL-02 | partial | RTL on school hifz section + family hifz history API; broader RTL polish open |
| Exam moderation | EXAM-02 | partial | Period close/publish API + assessments UI; score entry blocked when period closed |
| CBT offline packages | CBT-02 | partial | Package create/list + sync without correct answers (INV-09); Learning offline tab |
| Virtual class | LMS-02 | partial | Virtual sessions API + Learning tab; settings `modules.lms.virtual_class.enabled` for manage |
| Bank reconciliation | ACC-02 | done | Match statements to journals; school finance UI |
| Tax / payslips | PAY-02 | done | Tax from settings; payslip_json + PDF download |
| Student self-service | FAM-01b | partial | Student home KPIs: admission no., open fees, transport, attendance |
| Hostel | OPS-02 | done | Rooms + allocation; Campus page; capacity enforced |
| Clinic | OPS-03 | done | School-scoped visits; not in oversight APIs |
| Library | OPS-04 | done | Catalogue + loans; copies enforced |
| Procurement | OPS-05 | done | Submit + maker≠checker approve |
| School website | OPS-06 | done | Staff publish + public `/site` by tenant host |
| SMS | COM-02 | done | Adapter fails honestly without live provider |
| WhatsApp | COM-03 | done | Adapter fails honestly without live provider |
| Push | COM-04 | done | Adapter fails honestly without live provider |
| Excel reports | RPT-02 | partial | SpreadsheetML export wired; same export permissions as CSV/PDF |
| EMIS adapters | INTG-01 | done | Settings-gated aggregate export; honest 503 when disabled; no pupil PII |
| Auth HTTP e2e | AUTH-E2E | done | Smoke + Nest HTTP login/MFA suite (`auth-http.e2e.spec.ts`) |

## Horizon B — Phase 11 jurisdiction platform

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Jurisdiction tree | GEO-01 | partial | Typed `agency_kind` + cascade create (FMO→SMO→UBEC→SUBEB→LGEA); Zamfara remains reference seed; multi-state product still open |
| Multi-state trees | GEO-02 | partial | Kaduna MoE→KADSUBEB→LGEA seed in demo-fixture; isolation via jurisdiction filter |
| Unknown jurisdiction deny | GEO-03 | partial | Oversight report jurisdiction filter validated against actor org tree |
| Maps/labels from data | GEO-04 | partial | INV-17: public branding; login/workspace from orgs; Kaduna silhouette anchors + Zamfara LGA geometry seed. Full multi-state LGA polygons later. |
| Federal descendant aggregates | GEO-05 | done | Recursive membership trees; empty when no membership; geo05 spec |
| Jurisdiction branding | GEO-06 | done | Public branding from orgs; `?jurisdiction=` + PLATFORM_DEFAULT_JURISDICTION |

## Horizon B — Phase 12 education intelligence

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Aggregate cores | INT-01 | partial | Privacy-preserving rollups shipped; packs later |
| UBE/UBEC packs | INT-02 | partial | `government.ube.enrolment` report + gender/disability metrics |
| At-risk signals | INT-03 | partial | `government.at-risk-rates` school-rate proxy |
| NGO vs attendance | INT-04 | partial | `ngo.programme.vs-attendance` composite |
| LGA/type compare | INT-05 | partial | `government.lga-compare` jurisdiction group-by |
| Oversight PII tests | INT-06 | partial | `reporting.oversight-pii.spec.ts` CSV/PDF column guard |

## Horizon B — Phase 13 school-type policy packs

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Policy packs | TYP-01 | done | Packs hide hostel/clinic/website/Islamiyyah/payroll by school type; APIs + school nav gated; Settings can opt back in |
| TVET/non-formal structure | TYP-02 | partial | TVET section starters on Academics when `academics.tvet.enabled`; dynamic labels only |
| Pack inheritance | TYP-03 | done | Provision + school-type change upsert pack settings only; history tables untouched |

## Horizon B — Phase 14 field + family depth

| Module | Req ID | Status | Notes |
|--------|--------|--------|-------|
| Inspector visits | FLD-01 | partial | `field_inspection_visits` API + Campus Field tab |
| Visit geofence/offline | FLD-02 | partial | Geofence on record; `offlineSynced` accepted after server re-check |
| Family admissions | FAM-02 | partial | Family submit/list; school review → `admission_applications` |
| Family transport | FAM-03 | done | `GET /family/children/:id/transport` + Family Transport tab vs OPS assignments |
| Multi-school parent | FAM-04 | done | Register/login/link/list schools; proves tenant family password; INV-01 DBs stay separate |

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
| 2026-12-11 | Admission numbers: configurable pattern/prefix/sequence scope via Settings (`{PREFIX}/{YYYY}/{SEQ:4}`, branch/session tokens); atomic `number_sequences`; manual override policy. |
| 2026-12-12 | Oversight finance privacy: stakeholders see collection rate only (no absolute NGN amounts) on dashboard/reports/API; generate-report UI polish. |
| 2026-12-12 | School branding: public `GET /tenant/branding`; theme CSS vars + boot/preloader/sidebar/login; Settings branding keys; demo MPSG crest theme (V016). |
| 2026-12-12 | School Settings: Branding studio (names, logos, theme pickers + live preview); policies/security sections; inheritance scope labels; save refreshes tenant branding. |
| 2026-12-12 | Enrolment expansion (V017): student residence/demographics + disability; staff gender/category/disability; create/update APIs; school forms/detail; reports + oversight inclusion metrics. |
| 2026-12-12 | Auth pages: shared login shell redesign — split brand/form, quieter feature list, solid form panel, refined fields/agency chips. |
| 2026-12-12 | School staff profile: `/profile` route (auth only); account/access/security panels + HR employment when `hr.staff.view`; shell avatar links to profile. |
| 2026-12-12 | UX polish: breadcrumb trail + mobile layout; hide UUIDs (labels/names); school Home inclusion/gender/learning/quick reports; Reports featured cards + highlighted totals. |
| 2026-12-12 | Family portal: student login by admission number (V018); parent/student login modes; redesigned home hero + child cards. |
| 2026-12-12 | School dashboard/reports: Home KPI links, inclusion/gender/learning panels, catalog quick launches; Reports featured cards, highlighted totals strip, UUID-safe columns, `?report=` deep link. |
| 2026-12-12 | Portal polish: shared `pw-portal-hero` + richer metric/KPI cards; school/oversight/tenants/family heroes; login agency/mode chip parity; violet→teal tones. |
| 2026-12-12 | Fees workspace: dedicated `/fees` page (Structures, Invoices, Payment Methods, Payment Settings); V019 methods table + settings; Title Case UI; ops fees redirected. |
| 2026-12-12 | Fee payment groups: school Payment Groups tab (create/assign bundles, partial/min rules on invoices, cash amount modal); family Pay For Multiple Children group checkout; family login mode fix retained. |
| 2026-12-12 | Paystack InlineJS checkout (school/family), configurable channels (`fees.paystack_channels` V021), signed webhooks at `/api/v1/webhooks/paystack` (V014 control index + event log), access-code resume + verify. |
| 2026-12-12 | Brand palette tokens (primary/secondary/danger/hover) + Title Case buttons; Settings live brand + letter/receipt/invoice preview with QR; V022 school letters; dedicated Attendance page/nav. |
| 2026-12-12 | Holistic integrity: offline attendance apply + geofence; fee settle idempotency + payment↔intent + GL receipts (V023); family verify ownership; Documents UI; Redis rate-limit; honest SMS failure; tracker honesty pass. |
| 2026-12-12 | Learning/ops depth (V024): report cards + LMS submissions (school/family); family CBT take; transport vehicles/routes/assignments; PDF export; optional S3/MinIO env; shell/route perms. |
| 2026-12-13 | Master v3.2: leftover Horizon A IDs (ops, comms, people, vault, EMIS, etc.) + phases 11–14 (`not_started`); INV-17/18; no expansion marked done. |
| 2026-12-13 | Horizon A slice V025: transfers, HR vacancy/hire/exit, campus ops, website, COM adapters; INV-17 platform branding from oversight orgs. |
| 2026-12-13 | School-type policy packs (TYP-01/03): government/private/faith/community hide unused campus/Islamiyyah/payroll; APIs + nav gated; type change updates settings only. |
| 2026-12-14 | Academics sections manage UI: create/edit/status/sort; optional Nursery/Primary/JSS/SS starters; `PUT /tenant/academics/sections/:id`. |
| 2026-12-14 | Attendance self-sign: staff check-in/out with live GPS only; proxy staff recording blocked; redesigned `/attendance` board (V027). |
| 2026-12-14 | Shared Redis + cache: host resolution, entitlements, branding; rate-limit via RedisService; `/health/ready` reports Redis. |
| 2026-12-14 | Completion report: **school infrastructure** (campus ops OPS-01..06 + geofence); runtime stack kept brief. |
| 2026-12-14 | Assessments workspace (V026): class subjects + teacher assignment + student roster; schemes/grade bands; bulk CA/Exam score entry; submit/approve/reject; report-card generate/approve UI. |
| 2026-12-14 | Settings/profile/assessments polish; fees catalog + collections desk; class register bulk attendance; shell first-login attendance nudge. |
| 2026-12-14 | Branding logos: file upload (no URL fields); local disk fallback + optional S3; public `/media/public` serve. |
| 2026-12-14 | Shared `ConfirmService` / `pw-confirm-host` on school, landlord, family; confirms on destructive finance, HR, exams, lifecycle, security, and sign-out. |
| 2026-12-14 | Light mode uses full school brand (sidebar/bg/accents); dark mode is generic platform navy; UI copy says School not Tenant. |
| 2026-12-14 | Family portal: Home / Fees / Exams / Attendance / Notices as true tab panels (sidebar + in-page tabs, `?tab=`). |
| 2026-12-14 | Card/dashboard parity: family, landlord, and school module summaries use school-home `pw-kpi` / `pw-panel` (replaced `pw-metric` / custom fee panels). |
| 2026-12-14 | Fees payments fix: invoice DTOs expose paid/outstanding; cash defaults to balance due; verify allowed for checkout initiate; branch_admin checkout grants (V028); Paystack popup falls back to auth URL; verify retries pending. |
| 2026-12-14 | Oversight cascade create (GEO-01): `agency_kind` + parent→child rules (FMO→State MoE→UBEC→SUBEB→LGEA); `POST /platform/oversight/organisations`; `/gov` create UI; `oversight.orgs.create` for officers (V015). |
| 2026-12-14 | Oversight immediate-child manage: create only under your agency; update/deactivate + officer accounts only for immediate children (`POST …/officers`, enable/disable). Reporting still aggregates full subtree. |
| 2026-12-14 | FAM-03 family transport: child route/pickup read API + Family Transport tab; school ops assignment list; Campus forms inline (no modals). |
| 2026-12-14 | Modal/form polish: shared `pw-modal-content` / footer / context / section styles; oversight create + officers; school fees + attendance forms; fixed ops transport section markup. |
| 2026-12-14 | Modal a11y/position: focus trap + restore, stacked Escape, scroll-lock without shift, safe-area + mobile sheet, `dvh` height, alertdialog confirm + describedBy. |
| 2026-12-14 | Modal access fix: nested overflow/flex was collapsing body to 0 height; body now content-sized with max-height scroll; z-index above preloader. |
| 2026-12-14 | Tenant host DX: default `{slug}.localhost` subdomains; school/family auto-bind browser host; CORS/WebAuthn allow `*.localhost` + verified custom domains; impersonation opens subdomain URL. |
| 2026-12-14 | Form sheets: `pw-modal` defaults to scrollable in-viewport panel (no clipped body); confirms keep `variant="dialog"`. |
| 2026-12-14 | Professional onboarding: school provision collects contact + admin login; State MoE/LGEA/UBEC/SUBEB create includes admin credentials; NGO programme onboard API+UI (platform manage). |
| 2026-12-14 | State/LGA dropdowns on State MoE, LGEA, NGO, school onboard (exclude existing SMO/LGEA); FME Nigeria map vs state maps (Zamfara detailed; others silhouette). |
| 2026-12-14 | Oversight dashboard actorScope: FMO rolls up by state + Nigeria map; state agencies by LGA; unified Onboard labels (no separate Create). |
| 2026-12-14 | Horizon B slice: FAM-02 admissions, FAM-01b student home, FLD field visits, ISL-02 RTL/hifz, GEO-02 Kaduna seed + GEO-03 filter deny, INT-02..06 packs + INT-06 PII spec, TYP-02 TVET sections, SET-01b inheritance panel, FAM-04 identity schema + 501 link stub (V029/V017). |
| 2026-12-14 | SEC-B01..B18 remediations: Paystack/boot + control-DB gates; MFA envelope encrypt + QR-only enroll; passkey UV + MFA step-up; Redis fail-closed rate limits; webhook tenant via reference index; impersonation one-time exchange; CBT branch/deadline; oversight fee rates; signed public media; worker boot assert. |
| 2026-12-14 | Sprint: SEC-B04 migrator + DML-only app role + prod vault gate; AUTH-E2E rate-limit/invalid-password; HR-02 isolation specs; NAV-01 school nav-catalog; SET-01b multi-scope chain; GEO-05/06 jurisdiction branding; FAM-04 register/login/link/list; INTG-01 EMIS aggregates (V030). External KMS + Nest HTTP e2e still open. |
| 2026-12-14 | NAV-01 family + landlord nav catalogs; HR-03 `exitStaff` branch isolation spec; SET-01b user scope in inheritance + update modal. |
| 2026-12-14 | Close-out: KMS Secrets Manager vault (`SECRET_VAULT_BACKEND=kms`); AUTH-E2E Nest HTTP; AUTH-02 custom roles (V031 + Staff UI); SET user in resolve priority; GEO-04 Kaduna anchors; ISL hifz RTL label polish. |
