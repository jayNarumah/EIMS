# Plentywise implementation status

Updated: 2026-12-14 (school campus infrastructure documented in completion report)  
Baseline: `docs/IMPLEMENTATION_MASTER.md` v3.2  
Live tracker: `docs/FUNCTIONALITY_TRACKER.md`  
Evidence: `docs/COMPLETION_REPORT.md` (school campus ops + brief runtime stack; not Horizon B)

Do not mark Phase 11–14 or Horizon A leftovers `done`. Tracker slice `done` is not master DoD.

| Requirement ID | Phase | Status | Dependencies | Files | Test evidence | Open decisions |
|---|---|---|---|---|---|---|
| PHASE0-TOOLING | 0 | done | — | root `package.json`, pnpm workspace, apps/* | lint/test/build | — |
| PHASE0-INFRA | 0 | done | — | `infra/docker-compose.yml`, Dockerfiles; Redis cache/rate-limit/BullMQ | postgres/redis up; `/health/ready` | MinIO/Mail optional |
| PHASE0-CI | 0 | done | PHASE0-TOOLING | `.github/workflows/ci.yml` | workflow present | — |
| ADR-0001..0003 | 0 | done | — | `docs/ADR/*` | review | — |
| INV-01 / R01 / RESTORE | 1 | done | PHASE0 | provisioning + isolation | PASS dual-tenant + restore | — |
| INV-02 / R02 | 1 | done | INV-01 | host middleware / registry | PASS unknown host denied | — |
| AUTH-01 / AUTH-03 | 2 | done | INV-02 | platform + staff auth | Smoke login | AUTH-E2E later |
| INV-03 / AUTH-02 | 2 | done for shipped | AUTH-01 | authz grants + guards | PASS grant + regression | Custom role editor |
| LAND-01..03 | 2 | done | AUTH-02 | lifecycle, entitlements, domains/SSL, impersonation | Unit + smoke | ACME needs public DNS |
| INV-05 / SET-01/02 | 2 | partial | AUTH-02 | platform + tenant settings + SET-01b chain UI | Smoke | User-scope designer later |
| AUTH-04b / SEC-VAULT / WORK-01b / NAV-01 | 2/10 | partial | AUTH-04 / P01 | MFA + vault backends + school nav-catalog | Smoke + boot gates | External KMS; family/landlord nav catalogs |
| INV-04 / ORG-01 | 3 | done for shipped | LAND-03 | branches + scoped ops | Isolation tests | — |
| ACAD-01 | 3 | partial | ORG-01 | V003+V008 academics/terms | Unit + builds | — |
| STU-01 / HR-01 | 3 | partial | ACAD-01 | V004 students/HR | Isolation + smoke | — |
| STU-02 / STU-03 | 3 | done for shipped | STU-01 | transfers + dual programme enroll | Isolation + Islamiyyah gate | — |
| HR-02 | 3 | done for shipped | HR-01 | vacancy/application/hire APIs + Staff Recruitment UI | hr.recruitment.isolation.spec | Offer/shortlist workflow polish |
| HR-03 | 3 | done for shipped | HR-01 | exit + session revoke | — | Extra isolation spec later |
| ATT-01 | 4 | done for shipped | RPT-01 | geofence + Attendance workspace | Geofence + offline apply | — |
| ISL-01 | 4 | done for shipped | INV-07 | V009 hifz + Learning UI | Gate regression | ISL-02 RTL later |
| ISL-02 / EXAM-02 / CBT-02 / LMS-02 | 4/6 | not_started | ISL-01 / EXAM-01 / CBT-01 / LMS-01 | — | — | Depth leftovers |
| EXAM-01 / CBT-01 | 4/6 | done for shipped | INV-09 | papers/sessions + report cards + family CBT | Answer isolation + server deadline | — |
| LMS-01 | 6 | done for shipped | EXAM-01 | courses/assignments/submissions | API + family submit | — |
| FEE-01 / EXP-01 | 5 | done | INV-11 | structures + claims + Paystack | Maker-checker expense | — |
| ACC-01 / PAY-01 / OPS-01 | 5–7 | partial | RPT-01 | journals/payroll/inventory/transport | Approve + live payout | ACC-02 / PAY-02 |
| OPS-02..06 | 7 | done for shipped | OPS-01 | hostel/clinic/library/procurement/website V025 | Capacity/loan/maker-checker | — |
| FAM-01 | 6 | done for shipped | STU-01 | fees/exams/report cards/assignments/CBT | Smoke + verify | FAM-01b later |
| COM-01 | 7 | done for shipped | INV-15 | branded SMTP outbox | API | COM-02..04 adapters |
| COM-02..04 | 7 | done for shipped | COM-01 | channel adapters | Fail without live provider | Wire real SMS/WA/push later |
| GOV-01 / NGO-01 | 8 | done for shipped | INV-13 | Platform `/gov` `/ngo` + reports | Landlord build | Actor↔org polish |
| INT-01 | 8 | partial | GOV/NGO | privacy-preserving aggregates | Oversight reports | INT-02..06 Phase 12 |
| RPT-01 / LAND-RPT | 9 | done for shipped | LAND-03 | reporting engine + PDF | Unit + UIs | RPT-02 Excel |
| RPT-02 / INTG-01 | 9/10 | partial | RPT-01 | SpreadsheetML + EMIS aggregate export (V030) | emis.service.spec | Live government EMIS adapters |
| OFF-01 | 10 | done for shipped | INV-10 | offline sync API | Finance rejection test | — |
| DEP-01 | 10 | done | PHASE0 | API/worker/web Dockerfiles | Image defs present | Compose optional |
| SEC-AUDIT | 10 | partial | RPT-01 | regression suite | PASS security.regression | Maintain on new IDs |
| WORK-01 | 2 | partial | P01 | retry-due + reports/run-due | Manual/poll | WORK-01b |
| INV-06 | 0/2 | done | — | three portals (Platform/school/family) | Angular builds | — |
| INV-07..INV-16 | 4–10 | done for cores | — | See COMPLETION_REPORT | Regression + domain APIs | Provider integrations |
| INV-17 | 11 | partial | GOV-01 | `/platform/public/branding` | Unit | Maps still use Zamfara geometry seed |
| INV-18 | 12 | partial | INT-01 | Aggregate oversight exports; PII column spec | reporting.oversight-pii.spec | Full pack HTTP e2e |
| GEO-01 | 11 | partial | GOV-01 | Zamfara tree parent/rank | Seed | Multi-state GEO-02..06 |
| GEO-04 | 11 | partial | GEO-01 / INV-17 | branding + login chrome | Unit | Multi-state maps later |
| GEO-02, GEO-03 | 11 | partial | GEO-01 | Kaduna demo tree; jurisdiction filter validation | Demo fixture | GEO-05/06, second live tenant |
| GEO-05, GEO-06 | 11 | done for shipped | GEO-01 / INV-17 | descendant trees + `?jurisdiction=` branding | geo05 + branding specs | Multi-state map geometry later |
| INT-02..06 | 12 | partial | INT-01 / INV-18 | Oversight report keys + INT-06 jest | CSV/PDF PII spec | Staff-category metrics; full HTTP e2e |
| TYP-01 / TYP-03 | 13 | done | SET-01 / LAND-03 | pack apply on provision + type change | Unit | Settings opt-in remains |
| TYP-02 | 13 | partial | TYP-01 | tvet flag + Academics TVET section starters | — | Programme-specific workflows still out of scope |
| FLD-01..02 / FAM-02 / FAM-04 | 14 | done for shipped | ATT-01 / FAM-01 / V017 | Field visits; family admissions; platform family register/login/link/list | Unit + API | Per-tenant family host login remains (INV-01) |
| SET-01b | 2 | partial | SET-01 | Inheritance chain tenant→branch→section→class→programme | UI wired | User-scope designer later |
| ISL-02 / FAM-01b | 4 / 6 | partial | ISL-01 / FAM-01 | RTL hifz + student home depth | — | Full RTL portal |
| FAM-03 | 14 | done | OPS-01 | Family transport tab + API | — | — |
| P01 | 1 | done | R01/R02 | landlord tenants UI | API tests + build | — |

## Commands

```bash
pnpm install
pnpm infra:up
pnpm lint
pnpm test
pnpm build
pnpm start:api         # http://localhost:3100/api/v1/health
pnpm start:platform    # http://localhost:4300 (alias: start:landlord)
pnpm start:school      # http://localhost:4301
pnpm start:family      # http://localhost:4302
```

Default local bootstrap (from `.env.example`):  
- Platform: jurisdiction-seeded agency logins (Zamfara reference seed: `moe@zamfara.edu.ng` / `ChangeMeNow!`; also Federal MoE, UBEC, ZSUBEB, LGEA; `admin@plentywise.local` for tenancy)  
- School: hostname of provisioned tenant + `admin@{slug}.school.local` / `ChangeMeNow!`

## Phase gate notes

- **Phase 0–1 gates:** met.
- **Phase 2–10:** cores shipped; Horizon A leftovers are explicit `not_started` / `partial` IDs in the tracker.
- **Phase 11–14:** slices shipped (GEO/INT/TYP/FLD/FAM); not full multi-state product DoD.
- Do not claim completion without re-running tests after significant changes.
- Approximate v3.1 domain coverage remains **~75–80%** of cores. v3.2 expansion coverage is **partial** (tracker is source of truth).
