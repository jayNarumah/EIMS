# Plentywise

Education Intelligence & Management System — greenfield monorepo (v3.2 implementation baseline).

**Stack rationale:** NestJS + Angular share TypeScript contracts/authz/tenant-context across landlord, school and family portals. This is driven by multi-portal needs, not by the sibling `erp/` Spring Boot stack (kept as isolation-pattern reference only).

## Layout

```text
apps/api          NestJS control plane + tenant API
apps/worker       BullMQ worker shell
apps/landlord     Platform portal (tenancy + gov/NGO oversight)
apps/school       School staff portal
apps/family       Family portal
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

| Service      | URL / port                                                           |
| ------------ | -------------------------------------------------------------------- |
| API          | http://localhost:3100                                                |
| Worker       | http://localhost:3101                                                |
| Platform     | http://localhost:4300                                                |
| School       | http://localhost:4301                                                |
| Family       | http://localhost:4302                                                |
| Postgres     | localhost:5435                                                       |
| Redis        | localhost:6381                                                       |
| MinIO / Mail | Optional — compose comments note erp/ ports when registry pulls fail |

## Local login credentials

Defaults from `.env.example` (`PLATFORM_BOOTSTRAP_*` / `TENANT_BOOTSTRAP_PASSWORD`). Change them in `.env` for anything beyond local use.

| Portal             | URL                   | How to sign in             | Email                                     | Password          |
| ------------------ | --------------------- | -------------------------- | ----------------------------------------- | ----------------- |
| Platform (Zamfara) | http://localhost:4300 | Agency login → `/gov`      | see table below                           | `ChangeMeNow!`    |
| School             | http://{slug}.localhost:4301 | Subdomain auto-binds tenant   | `admin@{slug}.school.local`               | `ChangeMeNow!`    |
| Family             | http://{slug}.localhost:4302 | Same subdomain as the school  | Granted by school (`family.access.grant`) | Set at grant time |

**Education agency logins** (Platform portal · hierarchy: Federal MoE → State MoE → UBEC → ZSUBEB → LGEA → Schools)

| Agency                              | Email                        | Password                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal Ministry of Education       | `fmoe@education.gov.ng`      | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Zamfara State Ministry of Education | `moe@zamfara.edu.ng`         | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| UBEC — Zamfara Desk                 | `ubec@zamfara.edu.ng`        | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| ZSUBEB                              | `zsubeb@zamfara.edu.ng`      | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Gusau LGEA                          | `gusau.lgea@zamfara.edu.ng`  | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Kaura Namoda LGEA                   | `kaura.lgea@zamfara.edu.ng`  | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Talata Mafara LGEA                  | `talata.lgea@zamfara.edu.ng` | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Educate Zamfara (NGO)               | `educate@zamfara.edu.ng`     | `ChangeMeNow!`                                                                                                                                                                                                                                                                        |
| Platform admin (schools)            | `admin@plentywise.local`     | `                                                                                                                                                                                                                                                                                   ` |

**Passkeys (WebAuthn)**

1. Open the portal on `http://localhost:…` (not `127.0.0.1` — RP ID is `WEBAUTHN_RP_ID=localhost`).
2. Sign in with password, go to **Settings**, click **Add passkey**.
3. Next visit, use **Sign in with passkey** from the school subdomain (RP ID is `localhost`, which covers `*.localhost`).

**School notes**

- After you provision a tenant with slug `acme`, open **http://acme.localhost:4301** (family: **http://acme.localhost:4302**) and sign in as `admin@acme.school.local`.
- Custom domains are optional verified aliases on the same SPA; add them under landlord → tenant → Domains.
- Login has no hostname field — open the school subdomain or custom domain so the portal can bind the tenant.
- Portals send `X-Plentywise-Tenant-Host` when the API is on a platform host (`localhost:3100`).

**Demo dataset (optional)**

Set `SEED_DEMO_DATA=true` in `.env`, restart the API, then open School at `http://gusau-model.localhost:4301` and Family at `http://gusau-model.localhost:4302`. Password for all rows below is `ChangeMeNow!` (`TENANT_BOOTSTRAP_PASSWORD` / `PLATFORM_BOOTSTRAP_PASSWORD`).

**School staff logins** (School portal · `http://gusau-model.localhost:4301`)

| Role                      | Email                                   | Campus scope        |
| ------------------------- | --------------------------------------- | ------------------- |
| Bootstrap admin           | `admin@gusau-model.school.local`        | Institution         |
| Principal                 | `principal@gusau-model.school.local`    | Institution         |
| Gusau campus admin        | `gusau.admin@gusau-model.school.local`  | Gusau Main Campus   |
| Kaura Namoda campus admin | `kaura.admin@gusau-model.school.local`  | Kaura Namoda Campus |
| Mathematics teacher       | `teacher.math@gusau-model.school.local` | Gusau Main Campus   |

**Family logins** (Family portal · same tenant host · password `ChangeMeNow!`)

| Mode    | Identifier                  | Linked students          |
| ------- | --------------------------- | ------------------------ |
| Parent  | `musa.abdullahi@example.ng` | Fatima & Yusuf Abdullahi |
| Parent  | `ngozi.okonkwo@example.ng`  | Blessing Okonkwo         |
| Student | Admission `MPSG/2024/0142`  | Fatima Abdullahi (self)  |
| Student | Admission `MPSG/2024/0143`  | Yusuf Abdullahi (self)   |
| Student | Admission `MPSG/2023/0088`  | Blessing Okonkwo (self)  |

Students sign in with **admission number + password** (Student tab). Parents keep email login.

The seeder is idempotent and refused when `NODE_ENV=production`.

## Scripts

| Command                                                                                                         | Purpose                     |
| --------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `pnpm lint`                                                                                                     | Typecheck / lint workspaces |
| `pnpm test`                                                                                                     | Unit + isolation tests      |
| `pnpm build`                                                                                                    | Build packages and apps     |
| `pnpm infra:up` / `infra:down`                                                                                  | Local infrastructure        |
| `pnpm start:api` / `start:worker` / `start:platform` (alias `start:landlord`) / `start:school` / `start:family` | Run services                |

## Tenant hostnames

Each school gets a platform subdomain automatically: `{slug}.{TENANT_BASE_DOMAIN}` (local default `localhost` → `http://{slug}.localhost:4301`).  
Custom domains can be added on the landlord tenant page, verified via DNS TXT, issued SSL (`DOMAIN_SSL_MODE=local|acme`), then optionally set as primary. Point the custom domain at the same school SPA; the platform subdomain remains a valid alternative host.  
Set `TENANT_BASE_DOMAIN` to your production base (e.g. `schools.example.com`) and `TRUST_PROXY=true` when the API sits behind a reverse proxy that forwards `X-Forwarded-Host`.

## Payments & support access

- **Paystack** keys default to the ECMS tenant branding test keys (override via `PAYSTACK_*` in `.env`). Fee checkout and payroll payouts call the live Paystack API; success is never simulated.
- School and family portals open **Paystack Inline** (`@paystack/inline-js`) with a server-issued access code; channels are configurable under Fees → Payment Settings.
- Point the Paystack dashboard webhook to `POST /api/v1/webhooks/paystack` (HMAC SHA512 of the raw body with the secret key via `x-paystack-signature`). Charge and transfer events settle intents/payouts without mocking.
- Fee payments post Cash→Fee Income journals when chart accounts exist; `provider_reference` prevents double settlement.
- Redis (`REDIS_HOST`, compose on `6381`) backs login rate limits, tenant host/entitlement/branding caches, BullMQ worker jobs; memory fallback when unset or down.
- Communications: branded **email** only. SMS/WhatsApp/push are rejected honestly until adapters exist.
- **Impersonation:** landlord users with `platform.tenants.impersonate` can open a time-limited school staff session from the tenant detail page (audited).

## Tenant restore

```bash
./infra/scripts/restore-tenant-db.sh ./backup.sql pw_tenant_alhikmah_quarantine
```

## Status

See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) and [docs/COMPLETION_REPORT.md](docs/COMPLETION_REPORT.md).
