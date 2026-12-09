# Plentywise

Education Intelligence & Management System — greenfield monorepo (v3.1 implementation baseline).

**Stack rationale:** NestJS + Angular share TypeScript contracts/authz/tenant-context across landlord, school and family portals. This is driven by multi-portal needs, not by the sibling `erp/` Spring Boot stack (kept as isolation-pattern reference only).

## Layout

```text
apps/api          NestJS control plane + tenant API
apps/worker       BullMQ worker shell
apps/landlord     Platform administration portal
apps/school       School staff portal
apps/family       Family portal
apps/government   Jurisdiction oversight portal
apps/ngo          Programme M&E portal
packages/*        Shared contracts, authz, tenant-context, UI
infra/            Docker compose, Dockerfiles, restore script, secrets dir
docs/             ADRs + IMPLEMENTATION_STATUS.md
```

## Prerequisites

- Node.js 22+
- pnpm 9+
- Docker Desktop (for Postgres/Redis/MinIO/Mailhog)

## Quick start

```bash
cp .env.example .env
pnpm install
pnpm infra:up
pnpm build:packages
pnpm test
pnpm start:api          # http://localhost:3100/api/v1/health
pnpm start:landlord     # http://localhost:4300
```

| Service | URL / port |
|---------|------------|
| API | http://localhost:3100 |
| Worker | http://localhost:3101 |
| Landlord | http://localhost:4300 |
| School | http://localhost:4301 |
| Family | http://localhost:4302 |
| Government | http://localhost:4303 |
| NGO | http://localhost:4304 |
| Postgres | localhost:5435 |
| Redis | localhost:6381 |
| MinIO / Mail | Optional — compose comments note erp/ ports when registry pulls fail |

## Scripts

| Command | Purpose |
|---------|---------|
| `pnpm lint` | Typecheck / lint workspaces |
| `pnpm test` | Unit + isolation tests |
| `pnpm build` | Build packages and apps |
| `pnpm infra:up` / `infra:down` | Local infrastructure |

## Tenant hostnames

Each school gets a platform subdomain automatically: `{slug}.{TENANT_BASE_DOMAIN}` (default `school.plentywise.local`).  
Custom domains can be added on the landlord tenant page, verified via DNS TXT, then optionally set as primary. The subdomain remains a valid alternative host.

## Local demo data

Set `SEED_DEMO_DATA=true` in `.env` and restart the API to provision a fictional walkthrough tenant:

| Item | Value |
|------|-------|
| School | Al-Hikmah College |
| Host / subdomain | `alhikmah.school.plentywise.local` (`{slug}.{TENANT_BASE_DOMAIN}`) |
| Staff admin | `admin@alhikmah.school.local` (or `principal@alhikmah.school.local`) |
| Family portal | `musa.abdullahi@example.ng` |
| Password | `TENANT_BOOTSTRAP_PASSWORD` / `PLATFORM_BOOTSTRAP_PASSWORD` |

The seeder is idempotent and refused when `NODE_ENV=production`.

## Tenant restore

```bash
./infra/scripts/restore-tenant-db.sh ./backup.sql pw_tenant_alhikmah_quarantine
```

## Status

See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).
# EIMS
