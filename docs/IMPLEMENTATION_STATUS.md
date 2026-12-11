# Plentywise implementation status

Updated: 2026-12-09  
Baseline: `docs/IMPLEMENTATION_MASTER.md` v3.1  
Live tracker: `docs/FUNCTIONALITY_TRACKER.md`  
Evidence: `docs/COMPLETION_REPORT.md`

| Requirement ID | Phase | Status | Dependencies | Files | Test evidence | Open decisions |
|---|---|---|---|---|---|---|
| PHASE0-TOOLING | 0 | done | — | root `package.json`, pnpm workspace, apps/*, packages/* | lint/test/build | — |
| PHASE0-INFRA | 0 | done | — | `infra/docker-compose.yml`, Dockerfiles | postgres/redis up | MinIO/Mail optional |
| PHASE0-CI | 0 | done | PHASE0-TOOLING | `.github/workflows/ci.yml` | workflow present | — |
| ADR-0001..0003 | 0 | done | — | `docs/ADR/*` | review | — |
| INV-01 / R01 / RESTORE | 1 | done | PHASE0 | provisioning + isolation | PASS dual-tenant + restore | — |
| INV-02 / R02 | 1 | done | INV-01 | host middleware / registry | PASS unknown host denied | — |
| AUTH-01 / AUTH-03 | 2 | done | INV-02 | platform + staff auth | Smoke login | MFA deferred |
| INV-03 / AUTH-02 | 2 | done for shipped | AUTH-01 | authz grants + guards | PASS grant + regression | — |
| LAND-01..03 | 2 | done | AUTH-02 | lifecycle, entitlements, domains/SSL, impersonation | Unit + smoke | ACME needs public DNS |
| INV-05 / SET-01/02 | 2 | partial | AUTH-02 | platform + tenant settings | Smoke | Deep inheritance UI later |
| INV-04 / ORG-01 | 3 | done for shipped | LAND-03 | branches + scoped ops | Isolation tests | — |
| ACAD-01 | 3 | partial | ORG-01 | V003+V008 academics/terms | Unit + builds | Result periods later |
| STU-01 / HR-01 | 3 | partial | ACAD-01 | V004 students/HR | Isolation + smoke | Transfers/recruitment later |
| ATT-01 | 4 | partial | RPT-01 | V008 geofence + Operations | Geofence unit | Policy polish |
| ISL-01 | 4 | done | INV-07 | V009 hifz + Learning UI | Gate regression | — |
| EXAM-01 / CBT-01 | 4/6 | done | INV-09 | V009 papers/sessions/attempts | Answer isolation + server deadline | Autosave polish later |
| LMS-01 | 6 | done | EXAM-01 | V009 courses/assignments | API + Learning UI | External ERP later |
| FEE-01 / EXP-01 | 5 | done | INV-11 | structures + claims + Paystack checkout | Maker-checker expense | — |
| ACC-01 / PAY-01 / OPS-01 | 5–7 | partial | RPT-01 | journals/payroll payouts/inventory | Approve + live payout | Broader ops later |
| FAM-01 | 6 | done | STU-01 | family portal fees/exams/attendance | Smoke + verify | — |
| COM-01 | 7 | done | INV-15 | branded outbox | API + Learning UI | Live SMTP later |
| GOV-01 / NGO-01 | 8 | done | INV-13 | Platform `/gov` `/ngo` + oversight reports | Landlord build | Actor↔org polish |
| INT-01 | 8 | partial | GOV/NGO | privacy-preserving aggregates | Oversight reports | — |
| RPT-01 / LAND-RPT | 9 | done | LAND-03 | V006 reporting engine | Unit + UIs | — |
| OFF-01 | 10 | done | INV-10 | offline sync API | Finance rejection test | PWA client later |
| DEP-01 | 10 | done | PHASE0 | API/worker/web Dockerfiles | Image defs present | Compose optional |
| SEC-AUDIT | 10 | partial | RPT-01 | regression suite; unbacked payout path remains hard-deny | PASS security.regression | Redis rate limits |
| WORK-01 | 2 | partial | P01 | retry-due + reports/run-due | Manual/poll | SSL/mail jobs later |
| INV-06 | 0/2 | done | — | three portals (Platform/school/family) | Angular builds | — |
| INV-07..INV-16 | 4–10 | done for cores | — | See COMPLETION_REPORT | Regression + domain APIs | Provider integrations |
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
- Platform (Zamfara): `moe@zamfara.edu.ng` / `ChangeMeNow!` (also Federal MoE, UBEC, ZSUBEB, LGEA emails; admin@plentywise.local for tenancy)  
- School: hostname of provisioned tenant + `admin@{slug}.school.local` / `ChangeMeNow!`

## Phase gate notes

- **Phase 0–1 gates:** met.
- **Phase 2–3:** shipped for foundation domains; MFA/SSL/deep settings remain polish.
- **Phase 4–8 cores:** Islamiyyah, exams/CBT/LMS, fees/expenses, gov/NGO, COM shipped E2E.
- **Phase 9:** reporting done.
- **Phase 10 cores:** offline sync validation + Dockerfiles; live providers/MFA remain.
- Do not claim completion without re-running tests after significant changes.
- Approximate master-domain coverage: **~75–80%** (foundation + domain cores; provider/polish gaps remain).
