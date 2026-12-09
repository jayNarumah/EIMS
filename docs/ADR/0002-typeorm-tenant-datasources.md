# ADR 0002 — TypeORM for isolated tenant DataSources

- Status: Accepted (proof: `apps/api` `orm-isolation.spec.ts` + `provisioning.isolation.spec.ts` PASS 2026-12-09)
- Date: 2026-12-09

## Context

INV-01 requires a dedicated PostgreSQL database and credentials per tenant. The ORM must support:

- a landlord/control DataSource
- many short-lived or pooled tenant DataSources
- independent SQL migration chains
- never reusing one tenant connection for another

## Decision

Use **TypeORM** as the single ORM, with SQL file migrations applied via a small runner (not TypeORM JS migration classes) so control and tenant planes stay explicit.

## Alternatives considered

- **Prisma** — excellent DX for a single database; dynamic multi-database client lifecycle and migration-per-tenant orchestration is weaker for INV-01.
- **Knex/Slonik only** — viable but would push more structure onto Nest modules without entity metadata when we need it later.

## Consequences

- Prove dual-DataSource isolation with automated tests before claiming Phase 0 complete.
- Keep `synchronize: false` outside experiments.
- Connection registry enforces bounded pools and tenant-keyed lookup only.
