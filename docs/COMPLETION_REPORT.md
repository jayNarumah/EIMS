# Plentywise completion report (evidence-based)

**Date:** 2026-12-12  
**Baseline (evidence):** v3.1 cores. Live master is `docs/IMPLEMENTATION_MASTER.md` v3.2.  
**Trackers:** `docs/FUNCTIONALITY_TRACKER.md`  
This report does **not** claim Phase 11–14 or Horizon A leftovers complete.

## Verdict

Core tenancy, authz, school/family/platform shells, fees (including Paystack Inline + webhooks), attendance (online + offline apply), learning depth (report cards, LMS submissions, family CBT), transport ops, PDF export, and oversight aggregates are working cores. Phase 4+ modules outside that path remain **partial** relative to master DoD (broader ops, Excel reports, SMS, production vault). Do not treat tracker “done” as full product completion.

## Evidence (current)

| Check | Result |
|-------|--------|
| Control schema | **V001–V014** (webhook events + payment reference index) |
| Tenant schema | **V001–V024** (learning depth + transport + payment recon) |
| Payment provider | Live Paystack initialize/verify/transfer; signed webhooks; no fake success |
| Fee reconciliation | `fee_payments.payment_intent_id` + unique `provider_reference`; GL cash/income receipt journals |
| Learning | Report cards generate/list; LMS submit/grade; family CBT start/autosave/submit |
| Ops transport | Vehicles/routes/student assignments API + school Operations UI |
| Reporting | Catalog/run/schedule + CSV/PDF (`pdfkit`) |
| Object storage | Optional S3/MinIO via env; unavailable honestly when unset |
| Offline | Finance rejected; attendance applied via same geofence path (INV-10/08) |
| Rate limits | Redis when `REDIS_HOST` set; in-process fallback |
| Communications | Email via SMTP adapter; SMS/WhatsApp/push fail honestly |

## Still external / incomplete

| Area | Notes |
|------|--------|
| Production secret vault | Dev AES-GCM file store |
| Broader ops | Hostel/clinic/library/website |
| Excel reports | PDF shipped; Excel later |
| EMIS adapters | Not started |
| Platform MFA | Staff TOTP only |
