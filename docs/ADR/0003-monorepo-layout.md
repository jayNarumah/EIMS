# ADR 0003 — Greenfield `plentywise/` monorepo layout

- Status: Accepted
- Date: 2026-12-09

## Context

User requirement: new sibling monorepo (not evolve `erp/` in place). Spec suggests `apps/*` + `packages/*`.

## Decision

Create `/Users/mac/Documents/projects/Personal/plentywise` with pnpm workspaces:

- `apps/api`, `apps/worker`, `apps/landlord` (Platform portal), `apps/school`, `apps/family`
- `packages/contracts`, `packages/authz`, `packages/tenant-context`, `packages/ui`
- `infra/` for compose/CI scripts; `docs/` for ADRs and IMPLEMENTATION_STATUS

Government and NGO are jurisdiction/programme-scoped surfaces inside the Platform portal (`/gov`, `/ngo`), not separate apps.

## Consequences

- Ports deliberately differ from `erp/` (API 3100, Postgres 5435, Redis 6381, MinIO 9010).
- `erp/` stays untouched as architectural reference.
