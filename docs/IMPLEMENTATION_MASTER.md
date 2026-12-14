# Plentywise Implementation Master (v3.2)

Authoritative requirements index for Plentywise Education Intelligence & Management System.  
This document is the master checklist referenced by workspace rules and `docs/FUNCTIONALITY_TRACKER.md`.

**Stack (approved):** NestJS API · Angular standalone portals · TypeScript · PostgreSQL (dedicated DB per tenant) · Redis · BullMQ · S3-compatible storage · REST · Docker · pnpm monorepo.

**Horizons**

| Horizon | Phases | Intent |
|---------|--------|--------|
| A — Close the core | 0–10 remainder | Finish v3.1 domains to full Definition of Done. Tracker `done` on a working slice is not DoD. |
| B — Distinctive expansion | 11–14 | Configurable multi-state jurisdiction platform, privacy-preserving intelligence, school-type policy packs, inspector field work and family depth. |

Do not start Horizon B product features (except **INV-17 groundwork**: Platform copy and APIs must resolve from jurisdiction records, not hardcoded “Zamfara”) until Horizon A leftovers that already have UI debt (ops, comms, people) are in progress or done.

## Non-negotiable invariants

| ID | Invariant |
|----|-----------|
| INV-01 | Every school tenant has a dedicated operational PostgreSQL database. Never share operational DBs across tenants. |
| INV-02 | Hostname-based tenant resolution; unknown/inactive hosts denied. |
| INV-03 | Permission-driven RBAC; staff may hold multiple scoped roles; never authorize by role name alone. |
| INV-04 | Branch isolation on every applicable operation; multi-branch only with explicit grants. |
| INV-05 | Configurable policies live in typed, versioned Settings (not hardcoded). |
| INV-06 | Separate portals: Platform (landlord + gov/NGO oversight surfaces), school, family. Never a fourth mixed portal. |
| INV-07 | Islamiyyah is optional; when disabled, hide UI and deny APIs; preserve history. |
| INV-08 | Attendance geofencing is configurable; capture location only for authorized attendance events. |
| INV-09 | Exam timers are server-authoritative; never expose correct answers during active exams. |
| INV-10 | Offline sync must re-validate authz and business rules; no irreversible finance offline. |
| INV-11 | Financial ops are transactional, auditable, reconciled; money as integer minor units. |
| INV-12 | Payroll/payouts require maker-checker and real provider distinction (no fake success). |
| INV-13 | Government/NGO access is jurisdiction- and programme-scoped; no unrestricted PII sale. |
| INV-14 | Reports enforce the same permissions and organizational scope as interactive APIs. |
| INV-15 | Tenant-facing email uses tenant branding. Other channels (SMS/WhatsApp/push) use tenant branding when adapters exist. |
| INV-16 | No mock data in production paths; no non-functional placeholder pages; E2E or not done. |
| INV-17 | Jurisdiction trees are data, not Zamfara hardcoding. Seed Zamfara as the reference dataset; Platform chrome, labels, maps and agency types come from the active jurisdiction. |
| INV-18 | Oversight never receives unrestricted pupil-level PII. Intelligence is aggregates, consented shares, or school-held detail only. |

## Portals

1. **Platform** (`apps/landlord`) — tenancy admin plus jurisdiction-scoped oversight (`/gov`) and programme NGO surfaces (`/ngo`). Federal / State MoE, UBEC / SUBEB / LGEA (and equivalents) are org types in a tree, not hardcoded product brands.
2. **School** — staff/admin operations for a single institution (multi-branch capable).
3. **Family** — parents and students (verified relationships only). Multi-school parents use platform identity + per-tenant grants; operational DBs stay separate.

## Functional domains (summary)

| Domain | Scope highlights |
|--------|------------------|
| Landlord | Tenant lifecycle, domains/SSL, plans, entitlements, invoices, partners, support, platform analytics |
| Tenancy | Control DB + dedicated tenant DBs, secrets/vault, pools, backups, tenant-aware jobs/cache/mail/storage |
| RBAC | Default role templates, custom roles, granular permissions, scopes, grant-driven navigation |
| Settings | Platform → tenant → branch → section → class → programme → user inheritance; school-type policy packs |
| Organization | Branches, transfers, consolidated HQ views |
| Academics | Dynamic sections/classes/subjects/sessions; no hardcoded class names |
| Admissions / Students | Full lifecycle, guardians, dual-programme identity, family-originated applications |
| HR / Staff | Recruitment through exit; multi-role multi-branch assignments |
| Attendance | Geofenced staff/student attendance, offline pending sync |
| Islamiyyah / Tahfiz | Optional module with RTL and memorization tracking |
| Exams / Results | Weightings, moderation, locking, report cards |
| CBT | Question bank, server deadline, autosave, offline packages |
| LMS | Courses, assignments, virtual class |
| Fees / Revenue | Structures, invoices, payments, reconciliation (school vs platform revenue separated) |
| Expenses / Accounting / Payroll | Branch expenses, double-entry GL, bank recon, maker-checker payroll, tax/payslips |
| Operations | Library, hostel, transport, inventory, procurement, clinic, website |
| Communications | Email/SMS/push/WhatsApp with tenant branding; honest deny until adapters exist |
| Gov / NGO / Intelligence | Configurable jurisdiction trees, UBE/UBEC packs, at-risk signals, programme vs attendance (not school GL) |
| Field inspection | LGEA/SUBEB visits with geofence + offline re-validation |
| Reporting | Shared engine: filter, group, chart, schedule, PDF/CSV/Excel |
| Offline | PWA/IndexedDB sync for approved workflows only |
| Integrations | Configurable EMIS adapters; no assumed government approval |
| Security | Auth, MFA, rate limits, isolation, audit, privacy-by-design |

## Out of v3.2

- Fourth portal or merging gov/NGO into school/family
- Shared operational databases across tenants
- National student registry dump or unrestricted PII to oversight
- Generic non-school ERP
- Marketplace / app store
- Cluster payroll bureau (shared payroll DB)
- Native mobile apps as separate products (PWA/offline on existing portals is in scope)
- TVET / non-formal programmes as a forked product (optional academic **structure** only under TYP-02 if it reuses dynamic academics)

## Phased delivery order

| Phase | Focus | Gate |
|-------|--------|------|
| 0 | Tooling, infra, CI, ADRs | Install/lint/test/build reproducible |
| 1 | Multi-tenancy, provisioning, host resolution, restore | Two isolated tenants; unknown host denied |
| 2 | Auth, RBAC, Settings, modules/navigation, landlord lifecycle/entitlements | Protected APIs; permission tests |
| 3 | Branches, academic structure, admissions, students, staff | Branch isolation tests |
| 4 | Attendance, academics, Islamiyyah, exams/results | Geofence + result lock tests |
| 5 | Fees, expenses, accounting, payroll | Reconciliation + payout boundary tests |
| 6 | LMS, CBT, family/student portals | Server timer + portal authz tests |
| 7 | Houses/activities + operational modules | Module entitlement gating |
| 8 | Government + NGO + education intelligence cores | Jurisdiction/programme scope tests |
| 9 | Landlord analytics + reporting engine | Scoped exports |
| 10 | Offline sync, integrations, hardening, production readiness | Sync validation + security review |
| 11 | Jurisdiction platform (multi-state trees, maps, branding) | Second state tree + Zamfara isolated; unknown jurisdiction denied |
| 12 | Education intelligence packs | INV-13/18: no PII in oversight exports |
| 13 | School-type policy packs | Entitlement + settings tests per type |
| 14 | Inspector field work + family depth | Offline re-validation; family authz tests |

## Definition of done

A requirement is **done** only when schema/migrations, backend logic, APIs, frontend wiring, validation, authz, isolation, workflows, audit (where required), reports (where required), error handling, automated tests, and docs are complete — not merely because a UI or table exists.

Track live status in `docs/FUNCTIONALITY_TRACKER.md` and phase evidence in `docs/IMPLEMENTATION_STATUS.md`.

---

## Horizon A — phases 0–10 requirement IDs

Cores that already exist as working slices keep their original IDs. Leftovers are split so the tracker cannot hide behind a single `partial`.

### Phase 0–1 (foundation) — shipped

| ID | Description | Acceptance |
|----|-------------|------------|
| PHASE0-TOOLING | pnpm monorepo, packages, apps | Install/lint/test/build |
| PHASE0-INFRA | Postgres + Redis compose | Local infra up |
| PHASE0-CI | GitHub Actions workflow | Workflow present |
| ADR-0001..0003 | Stack and tenancy ADRs | Reviewed |
| INV-01 / R01 | Dedicated DB per tenant | Distinct DB names; never share |
| INV-02 / R02 | Hostname → tenant | Unknown/inactive host denied |
| P01 | Provision tenant + DB + migrations | Landlord provision; bootstrap admin |
| RESTORE | Independent tenant restore | Quarantine restore works |

### Phase 2 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| AUTH-01 | Platform login/session/`/me` | Shipped core; HTTP e2e suite still required for DoD |
| AUTH-02 | Permission guards; no role-name authz | Deny by default |
| AUTH-03 | Staff login/session/RBAC | Tenant host + grants |
| AUTH-04 | Staff TOTP + Redis login rate limit | Shipped core |
| AUTH-04b | Platform MFA (TOTP and/or passkeys already exist; complete platform MFA policy) | Platform actors can enroll MFA; enforcement configurable |
| AUTH-05 / AUTH-06 | WebAuthn platform + staff | Register from Settings; login |
| LAND-01 | Suspend / restore / archive | Audited transitions; archived reactivation policy |
| LAND-02 | Subdomain + custom domains + SSL | Auto subdomain; DNS TXT; primary; openssl/acme |
| LAND-03 | Plan limits and module gates | Limits enforced on ops |
| LAND-SUP | Impersonate tenant staff | Audited time-limited session + banner |
| SET-01 | Typed platform settings + history | Versioned updates |
| SET-01b | Settings inheritance UI (branch → section → class → programme → user) | Resolve chain visible and editable with permission |
| SET-02 | Tenant settings resolve/update | School + landlord |
| NAV-01 | Grant-driven menus on all portals | Menus generated from grants; no hardcoded privileged items |
| AUDIT-01 | Platform + tenant audit write/read + UI | Scoped read |
| WORK-01 | Provisioning retries | Worker poll + retry-due |
| WORK-01b | SSL and mail jobs on worker | Issue/renew and branded send without blocking API |
| SEC-VAULT | Production secret vault for tenant DB credentials | Replace dev AES-GCM file store; no secrets in git |

### Phase 3 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| ORG-01 | Multi-branch + isolation | Plan limit + grant-scoped list |
| ACAD-01 | Sessions/sections/classes/subjects/terms + successors + promote | Dynamic names; no hardcoded class names |
| STU-01 | Admissions lifecycle + enrolment profile | Disability/demographics; reports |
| STU-02 | Student transfers (branch/class/session) | Audited; branch isolation |
| STU-03 | Dual-programme identity (secular + optional Islamiyyah) | One student; programme-scoped enrolments |
| HR-01 | Staff directory + scoped roles | Multi-role assign |
| HR-02 | Recruitment through onboarding | Vacancy → offer → staff record; permissions |
| HR-03 | Staff exit / offboarding | Access revoked; history preserved |

### Phase 4 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| ATT-01 | Geofenced attendance + dedicated workspace | Offline re-validate (INV-08/10) |
| ISL-01 | Optional hifz gate + CRUD | Hidden and APIs denied when off |
| ISL-02 | RTL UI + memorization depth | RTL when enabled; progress history |
| EXAM-01 | Papers, results, lock, periods, weightings, report cards | Lock + family view |
| EXAM-02 | Moderation workflow | Maker ≠ moderator where policy requires |
| CBT-01 | Server deadline, autosave, family take | INV-09 |
| CBT-02 | Offline CBT packages | Package + sync; answers never on client during live exam |
| LMS-01 | Courses, assignments, submit, grade | School + family |
| LMS-02 | Virtual class | Entitlement gated; no placeholder page |

### Phase 5 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| FEE-01 | Structures, groups, methods, Paystack Inline, webhooks, GL receipts | Idempotent settle; school vs platform revenue split |
| EXP-01 | Expense claims maker-checker | Maker ≠ checker |
| ACC-01 | Journals, trial balance, fee receipt journals | Integer minor units |
| ACC-02 | Bank reconciliation | Match statements to journals; audit |
| PAY-01 | Maker-checker payroll + live Paystack transfers | No fake success |
| PAY-02 | Tax and payslips | Tenant-branded payslip; tax settings |

### Phase 6 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| FAM-01 | Family fees/attendance/exams/report cards/assignments/CBT/notices | Verified relationships only |
| FAM-01b | Deeper student self-service (within family portal) | Admission-number login; no extra portal |

### Phase 7 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| OPS-01 | Inventory + transport vehicles/routes/assignments | Entitlement gated |
| OPS-02 | Hostel | Beds, allocation, branch isolation |
| OPS-03 | Clinic | Visits; health data school-scoped; not in oversight PII |
| OPS-04 | Library | Catalogue, loans |
| OPS-05 | Procurement | Requisitions + approvals |
| OPS-06 | School website | Public pages from tenant branding; not a mock |

### Phase 8 leftovers (cores exist; intelligence expansion is Phase 12)

| ID | Description | Acceptance |
|----|-------------|------------|
| GOV-01 | `/gov` dashboard + generate report | Jurisdiction-scoped; collection rate not absolute NGN to stakeholders |
| NGO-01 | `/ngo` dashboard + programme catalog | Programme-scoped |
| INT-01 | Privacy-preserving aggregates | No pupil PII in oversight APIs |
| COM-01 | Branded email (SMTP) | INV-15 |
| COM-02 | SMS adapter | Tenant branding; honest fail until live |
| COM-03 | WhatsApp adapter | Same |
| COM-04 | Push adapter | Same |

### Phase 9 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| RPT-01 | Catalog, run, schedule, CSV, PDF | Same authz as interactive APIs |
| RPT-02 | Excel export | Scoped; no PII leak to oversight |
| LAND-RPT | Landlord tenant overview + provisioning health | Permissioned |

### Phase 10 leftovers

| ID | Description | Acceptance |
|----|-------------|------------|
| OFF-01 | IndexedDB + sync; finance rejected; attendance applied with geofence | INV-10 |
| DEP-01 | API/worker/web Dockerfiles | Image defs |
| INTG-01 | Configurable EMIS adapters | Pluggable; refused honestly without credentials; no assumed MoE approval |
| AUTH-E2E | HTTP auth e2e suite | Login/session/MFA/passkey smoke against API |
| SEC-AUDIT | Security regression maintained | Isolation, authz, payout deny, oversight scope |

---

## Horizon B — phases 11–14

### Phase 11 — Jurisdiction platform

| ID | Description | Acceptance |
|----|-------------|------------|
| GEO-01 | Jurisdiction tree as data (parent, rank, org type) | Federal → State → UBEC/SUBEB → LGEA (or configured equivalents) |
| GEO-02 | Multi-state trees | Second state provisioned; Zamfara seed remains isolated |
| GEO-03 | Unknown / out-of-scope jurisdiction denied | INV-13 |
| GEO-04 | Maps and labels from jurisdiction records | No hardcoded state name in Platform chrome (INV-17) |
| GEO-05 | Federal actor sees descendant aggregates only | No cross-tree leakage |
| GEO-06 | Platform branding per active jurisdiction | Titles, agency chips, login lists from data |

### Phase 12 — Education intelligence

| ID | Description | Acceptance |
|----|-------------|------------|
| INT-02 | UBE / UBEC indicator packs | Enrolment, gender, disability, teacher category; aggregates only |
| INT-03 | At-risk signals | Attendance + fees + results composite; school-held detail; oversight sees counts/rates (INV-18) |
| INT-04 | NGO programme vs attendance | Programme reach vs attendance; never school GL amounts |
| INT-05 | LGA and school-type compare | Privacy-preserving; export uses same scope as UI |
| INT-06 | Oversight export PII tests | Automated: pupil names/IDs absent from gov/NGO CSV/PDF/Excel |

### Phase 13 — School-type policy packs

| ID | Description | Acceptance |
|----|-------------|------------|
| TYP-01 | Policy packs for government / private / faith-based / community | Settings presets (compliance, fee disclosure, inspection cadence); not new portals |
| TYP-02 | Optional TVET / non-formal academic structure | Reuses dynamic academics; no hardcoded class names; entitlement gated |
| TYP-03 | Pack entitlement + inheritance | Changing school_type applies pack without wiping history |

### Phase 14 — Field + family depth

| ID | Description | Acceptance |
|----|-------------|------------|
| FLD-01 | Inspector visits (LGEA/SUBEB) | Scores, notes, optional photos; jurisdiction scoped |
| FLD-02 | Visit geofence + offline | Same re-validation path as attendance (INV-08/10) |
| FAM-02 | Family-originated admissions | Application lands in school admissions; verified later |
| FAM-03 | Family transport vs assigned routes | Read against OPS-01 assignments |
| FAM-04 | Parent multi-school identity | Platform identity + per-tenant grants; never merged operational DBs (INV-01) |

---

## Changelog from v3.1

v3.1 (2026) established the three-portal architecture, dedicated tenant DBs, Zamfara-shaped oversight seed, and working cores for tenancy, authz, fees (Paystack), attendance (online + offline apply), learning (report cards, LMS, family CBT), transport, PDF reports, and gov/NGO aggregates.

**What v3.1 overstated:** Phase 4+ tracker `done` often meant a working slice, not full DoD (ops beyond transport, Excel, SMS/WhatsApp/push, production vault, EMIS, HR recruitment, exam moderation, platform MFA).

**What v3.2 adds:** INV-17 and INV-18; split leftover IDs for Horizon A; phases 11–14 for jurisdiction platform, intelligence packs, school-type policies, inspector and family depth; explicit out-of-scope list.

Zamfara remains the **reference seed**, not the product identity.
