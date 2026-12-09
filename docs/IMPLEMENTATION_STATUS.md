# Plentywise implementation status

Updated: 2026-12-09  
Baseline: `docs/IMPLEMENTATION_MASTER.md` v3.1  
Live tracker: `docs/FUNCTIONALITY_TRACKER.md`

| Requirement ID | Phase | Status | Dependencies | Files | Test evidence | Open decisions |
|---|---|---|---|---|---|---|
| PHASE0-TOOLING | 0 | done | — | root `package.json`, pnpm workspace, apps/*, packages/* | `pnpm lint`, `pnpm test`, `pnpm build` pass locally 2026-12-09 | — |
| PHASE0-INFRA | 0 | done | — | `infra/docker-compose.yml` (Postgres+Redis), `.env.example` | `plentywise-postgres` / `plentywise-redis` up | MinIO/Mail optional when registry auth blocks pulls |
| PHASE0-CI | 0 | done | PHASE0-TOOLING | `.github/workflows/ci.yml` | workflow present; not yet run on remote | basic secret scan only |
| ADR-0001 | 0 | done | — | `docs/ADR/0001-nestjs-over-spring.md` | review | NestJS justified by multi-portal shared TS contracts |
| ADR-0002 | 0 | done | PHASE0-INFRA | `docs/ADR/0002-typeorm-tenant-datasources.md`, `orm-isolation.spec.ts` | PASS `TypeORM dual DataSource isolation` | — |
| ADR-0003 | 0 | done | — | `docs/ADR/0003-monorepo-layout.md` | review | — |
| INV-01 | 1 | done | PHASE0 | control/tenant migrations, `TenantConnectionRegistry`, `ProvisioningService` | PASS provisioning isolation + distinct DB names | — |
| INV-02 | 1 | done | INV-01 | `packages/tenant-context`, `TenantHostMiddleware`, registry hostname resolve | PASS unknown-host → `TenantResolutionError` | — |
| AUTH-01 | 2 | done | INV-02 | `apps/api/src/auth/*`, control `V002`, landlord login | PASS password util; smoke login 200 / unauth 401 | MFA deferred |
| INV-03 / AUTH-02 | 2 | partial | AUTH-01 | `packages/authz`, `PermissionsGuard`, protected platform controllers | PASS grant validity tests; smoke permission list | Scope hierarchy / tenant RBAC APIs remaining |
| LAND-01 | 2 | done | AUTH-02 | `TenantLifecycleService`, `POST .../lifecycle`, landlord actions | PASS unit transitions; smoke suspend→restore | Archive reactivation TBD |
| INV-05 / SET-01 | 2 | partial | AUTH-02 | platform + tenant settings services/UI | Smoke list/update | Deep settings designer later |
| SET-02 | 2 | done | SET-01 | tenant settings resolve/update APIs | Smoke school settings | — |
| AUTH-03 | 2 | done | INV-02 | staff auth + school login (`X-Plentywise-Tenant-Host`) | Smoke school login | MFA later |
| LAND-02 | 2 | partial | AUTH-02 | domains add/list/verify + landlord UI | Unit local verify | Public DNS/SSL later |
| LAND-03 | 2 | done | AUTH-02 | `EntitlementService` + branch limit enforcement | Unit + smoke 2nd starter branch → 403 | Feature overrides table later |
| INV-04 / ORG-01 | 3 | partial | LAND-03 | tenant `V002` branches; grant-scoped list; class isolation | Unit isolation + smoke | Admissions/staff records next |
| ACAD-01 | 3 | partial | ORG-01 | tenant `V003` academics; school Academics page | Unit + API/school build | Class groups UI polish; terms later |
| STU-01 | 3 | partial | ACAD-01, ORG-01 | `V004` admissions/students/enrollments; reports; Students UI | Isolation unit + smoke | Transfers/dual-programme polish |
| HR-01 | 3 | partial | AUTH-03, ORG-01 | `V004` staff profile + scoped roles; Staff UI + report | Isolation unit + smoke | Recruitment/exit workflows later |
| FAM-01 | 6 | partial | STU-01 | `V005` family users/sessions/links; family portal login/children | Smoke grant→login→list | Notices/fees later |
| RPT-01 | 9 | done | LAND-03 | Shared reporting engine `V006`; catalog/run/export/schedule; school+landlord+oversight | Unit isolation + CSV; API/school/landlord build | Dedicated gov/NGO portals later |
| LAND-RPT | 9 | done | RPT-01 | Landlord tenant/provisioning reports + UI charts/export | Unit + landlord Reports page | Historical trends later |
| ATT-01 | 4 | partial | RPT-01 | Attendance event write + daily report | Unit report path | Full geofence enforcement later |
| FEE-01 / ACC-01 / PAY-01 / OPS-01 | 5–7 | partial | RPT-01 | Fact writes + revenue/trial-balance/payroll/inventory reports | Unit totals validation | Full domain UX later |
| GOV-01 / NGO-01 / INT-01 | 8 | partial | RPT-01 | Oversight orgs + privacy-preserving aggregates | Landlord oversight UI | Dedicated portals later |
| SEC-AUDIT | 10 | partial | RPT-01 | Hardened INV-03/04/07/09–14 paths; deny stubs for exams/offline/payouts; V007 | PASS security.regression + family/hr/entitlement specs | Full gov actor binding / geofence eval later |
| WORK-01 | 2 | partial | P01 | Worker calls retry-due + reports/run-due; timing-safe secret | Manual/poll | SSL/mail jobs later |
| INV-06 | 0/2 | partial | — | landlord + school + family auth | Angular builds pass | gov/NGO later |
| INV-07..INV-16 | 4–10 | partial | — | INV-14 reports scope with APIs | Reporting unit tests | Remaining invariants per tracker |
| R01 | 1 | done | INV-01 | provisioning | PASS dual-tenant provision | — |
| R02 | 1 | done | INV-02 | host middleware / registry | PASS unknown host denied | — |
| P01 | 1 | done | R01/R02 | landlord tenants UI + `POST/GET /platform/tenants` | API tests + landlord build; now auth-gated | — |
| RESTORE | 1 | done | INV-01 | quarantine restore scripts + isolation spec | PASS restore one tenant independently | — |

## Commands

```bash
pnpm install
pnpm infra:up
pnpm lint
pnpm test
pnpm build
pnpm start:api         # http://localhost:3100/api/v1/health
pnpm start:landlord    # http://localhost:4300  (login: PLATFORM_BOOTSTRAP_*)
pnpm start:school      # http://localhost:4301  (tenant host + admin@{slug}.school.local)
```

Default local bootstrap (from `.env.example`):  
- Landlord: `admin@plentywise.local` / `ChangeMeNow!`  
- School: hostname of provisioned tenant + `admin@{slug}.school.local` / `ChangeMeNow!`

## Phase gate notes

- **Phase 0 gate:** met (2026-12-09).
- **Phase 1 gate:** met in `provisioning.isolation.spec.ts`.
- **Phase 2 gate:** mostly met for landlord control plane + school staff auth foundation — entitlements enforced, tenant settings live, school login/branches working. Remaining Phase 2: domain verification/SSL, family auth, full settings designer.
- **Phase 3:** branches, academics, admissions/students, and staff HR (scoped roles) with branch isolation + reports; attendance next when Phase 4 opens.
- **Reporting (RPT-01 / LAND-RPT):** shared engine with authorized filters, comparison, drill-down, CSV export, scheduled delivery worker hook, and school/landlord UIs against live DB queries (tenant `V006`, control `V004`).
- Do not claim completion without re-running tests after significant changes.
