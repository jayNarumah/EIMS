# ADR 0001 — NestJS API for multi-portal TypeScript contracts

- Status: Accepted
- Date: 2026-12-09

## Context

Plentywise delivers **three separate authenticated portals** (Platform with landlord + jurisdiction/programme oversight surfaces, school, family) plus a worker, all needing identical permission keys, tenant-resolution types, money/DTO schemas and OpenAPI-aligned contracts. The sibling `erp/` project uses Spring Boot successfully for higher-ed tenancy, but this greenfield monorepo must not copy that stack by habit.

## Decision

Use **NestJS (TypeScript) modular monolith** + TypeScript worker for the Plentywise control plane and tenant API.

## Portal-driven rationale (not sibling-driven)

1. **Shared contracts across portals** — `@plentywise/contracts`, `@plentywise/authz` and `@plentywise/tenant-context` are imported by Angular apps and the API without a Java/TS dual model or codegen round-trip for every permission key.
2. **INV-03 grant tuples** — the same `GrantTuple` type and `grantAllows()` evaluator can run in portal route guards and server policy checks.
3. **INV-02 tenant binding** — host-resolution helpers live once in `tenant-context` and are reused by middleware, workers and future offline sync clients.
4. **BullMQ tenant-scoped jobs** — Node-native queues fit provision/mail/report workers without a second language runtime for Phase 1+.
5. **Angular monorepo cohesion** — one language, one CI graph, one package version policy for three portals.

Spring Boot remains a **reference** for isolation patterns only (`erp/` hostname → registry → routed DataSource). It is not the runtime for Plentywise.

## Consequences

- Team must maintain NestJS/TypeORM expertise for dynamic per-tenant pools.
- JVM ecosystem libraries from `erp/` are not reused directly; patterns are re-implemented in TypeScript.
- Reversible: if portal contract sharing proves insufficient vs operational needs, revisit with a documented ADR — do not run dual APIs by default.
