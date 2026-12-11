# Plentywise Implementation Master (v3.1 baseline)

Authoritative requirements index for Plentywise Education Intelligence & Management System.  
This document is the master checklist referenced by workspace rules and `docs/FUNCTIONALITY_TRACKER.md`.

**Stack (approved):** NestJS API · Angular standalone portals · TypeScript · PostgreSQL (dedicated DB per tenant) · Redis · BullMQ · S3-compatible storage · REST · Docker · pnpm monorepo.

**Non-negotiable invariants**

| ID | Invariant |
|----|-----------|
| INV-01 | Every school tenant has a dedicated operational PostgreSQL database. Never share operational DBs across tenants. |
| INV-02 | Hostname-based tenant resolution; unknown/inactive hosts denied. |
| INV-03 | Permission-driven RBAC; staff may hold multiple scoped roles; never authorize by role name alone. |
| INV-04 | Branch isolation on every applicable operation; multi-branch only with explicit grants. |
| INV-05 | Configurable policies live in typed, versioned Settings (not hardcoded). |
| INV-06 | Separate portals: Platform (landlord + gov/NGO oversight surfaces), school, family. |
| INV-07 | Islamiyyah is optional; when disabled, hide UI and deny APIs; preserve history. |
| INV-08 | Attendance geofencing is configurable; capture location only for authorized attendance events. |
| INV-09 | Exam timers are server-authoritative; never expose correct answers during active exams. |
| INV-10 | Offline sync must re-validate authz and business rules; no irreversible finance offline. |
| INV-11 | Financial ops are transactional, auditable, reconciled; money as integer minor units. |
| INV-12 | Payroll/payouts require maker-checker and real provider distinction (no fake success). |
| INV-13 | Government/NGO access is jurisdiction- and programme-scoped; no unrestricted PII sale. |
| INV-14 | Reports enforce the same permissions and organizational scope as interactive APIs. |
| INV-15 | Tenant-facing email uses tenant branding. |
| INV-16 | No mock data in production paths; no non-functional placeholder pages; E2E or not done. |

## Portals

1. **Platform** (`apps/landlord`) — Zamfara education portal: tenancy admin plus jurisdiction-scoped oversight for Federal/State Ministry of Education, UBEC / ZSUBEB / LGEAs (`/gov`) and programme NGO surfaces (`/ngo`).
2. **School** — staff/admin operations for a single institution (multi-branch capable).
3. **Family** — parents and students (verified relationships only).

## Functional domains (summary)

| Domain | Scope highlights |
|--------|------------------|
| Landlord | Tenant lifecycle, domains/SSL, plans, entitlements, invoices, partners, support, platform analytics |
| Tenancy | Control DB + dedicated tenant DBs, secrets, pools, backups, tenant-aware jobs/cache/mail/storage |
| RBAC | Default role templates, custom roles, granular permissions, scopes, dynamic navigation |
| Settings | Platform → tenant → branch → section → class → programme → user inheritance |
| Organization | Branches, transfers, consolidated HQ views |
| Academics | Dynamic sections/classes/subjects/sessions; no hardcoded class names |
| Admissions / Students | Full lifecycle, guardians, dual-programme identity |
| HR / Staff | Recruitment through exit; multi-role multi-branch assignments |
| Attendance | Geofenced staff/student attendance, offline pending sync |
| Islamiyyah / Tahfiz | Optional module with RTL and memorization tracking |
| Exams / Results | Weightings, moderation, locking, report cards |
| CBT | Question bank, server deadline, autosave, offline packages |
| LMS | Courses, assignments, virtual class, external ERP APIs |
| Fees / Revenue | Structures, invoices, payments, reconciliation (school vs platform revenue separated) |
| Expenses / Accounting / Payroll | Branch expenses, double-entry GL, maker-checker payroll |
| Operations | Library, hostel, transport, inventory, procurement, clinic, website |
| Communications | Email/SMS/push/WhatsApp with tenant branding |
| Gov / NGO / Intelligence | Jurisdiction/programme reporting, privacy-preserving aggregates |
| Reporting | Shared engine: filter, group, chart, schedule, PDF/CSV/Excel |
| Offline | PWA/IndexedDB sync for approved workflows only |
| Security | Auth, MFA option, rate limits, isolation, audit, privacy-by-design |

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
| 8 | Government + NGO + education intelligence | Jurisdiction/programme scope tests |
| 9 | Landlord analytics + reporting engine | Scoped exports |
| 10 | Offline sync, integrations, hardening, production readiness | Sync validation + security review |

## Definition of done

A requirement is **done** only when schema/migrations, backend logic, APIs, frontend wiring, validation, authz, isolation, workflows, audit (where required), reports (where required), error handling, automated tests, and docs are complete — not merely because a UI or table exists.

Track live status in `docs/FUNCTIONALITY_TRACKER.md` and phase evidence in `docs/IMPLEMENTATION_STATUS.md`.
