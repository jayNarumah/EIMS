# Decision log

| Date | Decision | Default | Reversible? | Notes |
|------|----------|---------|-------------|-------|
| 2026-12-09 | Backend runtime | NestJS | Yes (ADR) | Justified by multi-portal shared TS contracts — not by sibling stack |
| 2026-12-09 | ORM | TypeORM + SQL migrations | Yes (ADR) | Required for dynamic tenant DataSources (INV-01) |
| 2026-12-09 | Monorepo location | `plentywise/` sibling | No without migration | User chose 2B |
| 2026-12-09 | Package manager | pnpm | Yes | Lockfile pinned via packageManager field |
| 2026-12-09 | Secret vault (dev) | AES-GCM files under `infra/secrets` | Yes | Replace before production |
| 2026-12-09 | Phase 1 provisioning execution | In-process API job (idempotent) | Yes | Worker owns async retries next; BullMQ skeleton present |
| 2026-12-09 | Platform auth for landlord APIs | Opaque session tokens + scrypt passwords | Yes | Replaces Phase 1 stub; MFA deferred |
| 2026-12-09 | Platform authorization model | Permission grants (never role-name checks) | Yes | Nest AuthGuard + PermissionsGuard |
| 2026-12-09 | Tenant lifecycle transitions | suspend←active; restore←suspended; archive←suspended\|failed | Yes | Archive from active requires suspend first |
| 2026-12-09 | Local MinIO/Mail in compose | Optional / commented | Yes | Docker Hub/Quay pulls failed without login; Postgres+Redis required for Phase 0–1 |
