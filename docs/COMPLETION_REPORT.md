# Plentywise completion report (evidence-based)

**Date:** 2026-12-14  
**Baseline (evidence):** v3.1 cores + Horizon A shipped slices. Live master is `docs/IMPLEMENTATION_MASTER.md` v3.2.  
**Trackers:** `docs/FUNCTIONALITY_TRACKER.md`  
This report does **not** claim Phase 11–14 or Horizon A leftovers complete.

## Verdict

Core tenancy, authz, school/family/platform shells, fees (including Paystack Inline + webhooks), attendance (self-sign + geofence + offline apply), learning depth (report cards, LMS submissions, family CBT), **school campus infrastructure** (hostel, clinic, library, transport, procurement, website), PDF export, Redis-backed cache/rate-limit/jobs, oversight aggregates, and security bridges (B01–B18 + KMS vault adapter) are working cores. Phase 4+ modules outside that path remain **partial** relative to master DoD (Excel polish, live SMS/WhatsApp/push, live AWS KMS account verify). Do not treat tracker “done” as full product completion.

## School infrastructure (campus ops)

School-facing facilities live under **Campus** (`/campus`) and **Operations** (`/operations`). Modules are entitlement- and **school-type policy pack** gated (TYP-01/03): unused campus features stay hidden until enabled in Settings. APIs enforce the same gates (INV-07 style deny when off). Clinic visits stay school-scoped and are **not** exposed as unrestricted pupil PII to oversight (INV-18).

| ID | Area | School UI | What works | Notes |
|----|------|-----------|------------|-------|
| OPS-01 | Inventory + transport | Operations → Inventory / Transport | Stock items/moves; vehicles, routes, student assignments (+ list) | Family transport (FAM-03) shipped |
| OPS-02 | Hostel | Campus → Hostel | Rooms, capacity, bed allocation | Branch isolation; capacity enforced |
| OPS-03 | Clinic | Campus → Clinic | Student visit records | School-held only; not in oversight PII dumps |
| OPS-04 | Library | Campus → Library | Catalogue + loans | Copies / on-loan enforced |
| OPS-05 | Procurement | Campus → Procurement | Requisitions + approve | Maker ≠ checker |
| OPS-06 | School website | Campus → Website + public `/site` | Staff publish pages; public site by tenant host | Tenant branding |
| ATT-01* | Campus geofence | Attendance + Operations | Geofence zones for attendance validation | Configurable; staff self-sign uses live GPS |

\*Geofence is attendance infrastructure on campus, not a separate OPS ID.

### Surfaces

| Portal route | Scope |
|--------------|--------|
| School `/campus` | Hostel, clinic, library, procurement, website (pack + permission gated) |
| School `/operations` | Attendance redirect, finance ops hooks, inventory, transport |
| School `/attendance` | Self check-in/out + geofence map |
| Public `/site` | Published website pages for the tenant hostname |
| Family | Fees/learning/notices/transport assignment read (FAM-03) |

### Policy packs (which campus modules show by default)

Packs apply on provision and school-type change; Settings can opt features back in.

| School type | Typical campus defaults |
|-------------|-------------------------|
| Government | Library on; hostel/clinic/website off until enabled |
| Private | Hostel, clinic, library, procurement, website available |
| Faith-based / community / other | Pack-defined; Islamiyyah and campus flags vary |

## Evidence (current)

| Check | Result |
|-------|--------|
| Control schema | **V001–V016** (platform MFA vault V016) |
| Tenant schema | **V001–V031** (campus V025, assessments V026, self attendance V027, fee grants V028, Horizon A V029, EMIS V030, custom roles V031) |
| School infrastructure | Hostel / clinic / library / procurement / website + inventory / transport; Campus + Operations UIs |
| Policy packs | TYP-01/03 hide unused campus modules by school type; APIs gated |
| Payment provider | Live Paystack initialize/verify/transfer; signed webhooks; no fake success |
| Fee reconciliation | `fee_payments.payment_intent_id` + unique `provider_reference`; GL cash/income receipt journals |
| Learning | Report cards; LMS submit/grade; family CBT |
| Attendance | Staff self check-in/out with live GPS; student record separate; geofence server-side |
| Reporting | Catalog/run/schedule + CSV/PDF (`pdfkit`) |
| Offline | Finance rejected; attendance applied via same geofence path (INV-10/08) |
| Communications | Email via SMTP; SMS/WhatsApp/push fail honestly |

## Runtime stack (platform)

Brief reference only — not school facilities.

| Component | Local default | Role |
|-----------|---------------|------|
| PostgreSQL 16 | `:5435` | Control DB + dedicated DB per tenant (INV-01) |
| Redis 7 | `:6381` | Rate limits, host/entitlement/branding cache, BullMQ |
| API / worker / portals | `:3100` / worker / `:4300–4302` | Nest + Angular; compose profile `apps` optional |
| MinIO / SMTP | optional | Object storage / branded email; honest deny when unset |

`GET /api/v1/health/ready` reports `controlDb` + `redis`. Bring stack up with `pnpm infra:up`.

## Still external / incomplete

| Area | Notes |
|------|--------|
| Live AWS KMS account | Adapter + boot gates shipped (`SECRET_VAULT_BACKEND=kms`); needs real AWS credentials to verify |
| Excel reports | SpreadsheetML partial; PDF shipped |
| Live SMS / WhatsApp / push | Adapters deny until providers are wired |
| ACME / public DNS | SSL issue path needs reachable DNS |
| Multi-state LGA polygons | Zamfara detailed; Kaduna silhouette anchors only (GEO-04) |
