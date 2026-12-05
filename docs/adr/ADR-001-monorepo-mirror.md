---
aliases:
  - ADR-001
tags:
  - declic
  - adr
status: accepted
updated: 2026-09-04
---
# ADR-001: Monorepo Source of Truth + Per-App Read-Only Mirrors (C1)

**Status:** Accepted
**Date:** 2026-09-04
**Org:** bal16
**Deciders:** repo owner
**Related:** [PRD](../specs/PRD.md) §6/§8.5, [PRD-API](../specs/PRD-API.md) §1–§2/§4, [PRD-Worker](../specs/PRD-Worker.md) §1.2, [db-schema](../data/db-schema.md), `../data/seed.ts`, `../ops/docker-compose.yml`, [DEVELOPMENT](../guides/DEVELOPMENT.md)

---

## 1. Context

Déclic has three runtimes that look like three apps but share one contract surface:

* `apps/web` — TanStack Start public gallery + photographer dashboard + admin UI ([PRD-FE](../specs/PRD-FE.md) §2).
* `apps/api` — NestJS on Bun, owns Better Auth sessions, RBAC, presigned S3 Compatible Object Storage uploads, and enqueues one BullMQ job per `photo_items` row ([PRD-API](../specs/PRD-API.md) §1/§4).
* `apps/worker` — NestJS BullMQ consumer, regenerates `blurhash` + derivatives per frame with `Bun.Image` and promotes `posts.status` to `PENDING` ([PRD-Worker](../specs/PRD-Worker.md) §1–§3).

Shared surface (all must change together): `posts`/`photo_items` cuid2 ids, `exhibition_id` scoping, `feature_flags` row-per-flag kill-switches, `site_settings.max_series_size`, and the queue payload `{ postId, photoItemId, s3Key }` (full shape in [contracts](../specs/contracts.md) §3).

Requirements for repo layout:

1. Each app must have its own Git repo (mixed public/private visibility on GitHub, independent deploys).
2. Local development must share code and `node_modules` via Bun (single runtime, Bun 1.4).
3. `docker-compose.yml` stays the development stack; production may use Vercel and/or other platforms.

## 2. Decision

Use a **private monorepo as the single source of truth** plus **automatic read-only mirrors per app (model C1)**:

| Repo | Visibility | Content (mirror = C1 slice) | Deploy target |
|---|---|---|---|
| `bal16/declic` | Private | Full monorepo (dev happens here) | CI + mirror fan-out |
| `bal16/declic-web` | Public | `apps/web` + `packages/*` slice + build manifest | TBD (container / Nitro server; see §7) |
| `bal16/declic-api` | Private | `apps/api` + `packages/*` slice + build manifest | Docker / long-running host |
| `bal16/declic-worker` | Private | `apps/worker` + `packages/*` slice + build manifest | Docker / long-running host |

Rules:

* Push and PRs go to `bal16/declic` only. Mirrors are never edited by hand.
* One lockfile: root `bun.lock`. Subdirectories do not commit their own lockfiles.
* Cross-package deps use `workspace:*` inside the monorepo.
* Model C1 means each mirror carries the `packages/*` slice it needs, so a standalone clone of a mirror still runs `bun install && bun run build` with no access to the monorepo.
* Mirroring runs via `scripts/mirror.sh` per app slice (see `scripts/mirror.sh`), force-updating the mirror's `main`. Automation started as manual `workflow_dispatch` only; the push-to-`main` trigger (paths-filtered) is enabled since 2026-09-08 — see §6.

## 3. Alternatives considered

### A. Fully separate repos, no superproject — rejected

Each app fully independent; sharing via published `@declic/*` packages (GitHub Packages/npm).

* Pros: strongest isolation, per-app versioning.
* Cons: loses Bun workspace sharing; every schema/contract change needs coordinated PRs across 3+ repos plus a publish step; slowest iteration for a tightly coupled surface. Revisit only if each app gets its own team and release cadence.

### B. Superproject + git submodules — rejected

Root repo with `apps/web`, `apps/api`, `apps/worker` (and `packages/*`) as submodules, each its own repo.

* Pros: each app genuinely has its own Git history; mixed visibility works.
* Cons: daily submodule tax (detached HEAD, forgotten `submodule update`, pointer-bump commits per contract change), CI needs `recurse-submodules` + PAT for private submodules, and a standalone submodule clone cannot resolve `workspace:*` deps. Version drift across modules is likely at this team size.

### C. This ADR (monorepo + auto-mirror C1) — accepted

Keeps monorepo DX (one PR for a cross-cutting change, one lockfile, `bun --filter`) while still producing one Git repo per app for visibility and deployment.

## 4. Consequences

* Positive: single PR for schema/API/worker/web changes; `docker-compose.yml` dev layout (`./apps/*`) keeps working; public portfolio repo (`declic-web`) without leaking server code.
* Negative: `packages/*` is duplicated into mirrors (accepted — mirrors are generated artifacts, never edited).
* Guardrails required: branch protection + "read-only mirror" README on mirrors; CI leak-guard so no server secret reaches the public web mirror; deploy keys or a bot PAT scoped to the three mirrors.
* Deploy constraint is orthogonal but recorded here: Better Auth cookies require web + API under one registrable domain (`app.*` + `api.*` with `trustedOrigins`/CORS) or an `/api/*` reverse proxy through the web domain ([PRD](../specs/PRD.md) §8.5). Splitting repos does not split domains.

## 5. Verification

* `bun install --frozen-lockfile` clean at root; `bun run --filter "@declic/*"` builds pass.
* `docker compose up --build` brings up postgres, redis, minio, api, worker, web.
* A manual `mirror.yml` dispatch updates all three mirrors to the same content revision.
* A standalone clone of each mirror builds with `bun install && bun run build`.
* Leak-guard CI is green (no secret or `apps/api|worker` reference inside `apps/web`).

## 6. Addendum — paths-filtered fan-out (2026-09-08)

Push-to-`main` trigger is enabled (mirror repos + deploy keys exist),
but scoped with a `paths` filter: only changes to the C1 slice
(`apps/**`, `packages/**`, `package.json`, `bun.lock`, `bunfig.toml`,
`.gitignore`, `scripts/mirror.sh`) fan out. Docs/planning-only pushes
skip the mirrors — this saves private-repo Actions minutes and avoids
empty force-pushes during docs-heavy phases. `workflow_dispatch`
remains as the escape hatch for on-demand runs. The `paths` list and
the slice in `scripts/mirror.sh` are two sources of truth by
Github-Actions design (triggers must be static); they are kept in sync
via a comment cross-reference in `mirror.yml`.

## 7. Addendum — deploy targets undecided, mirrors unprotected (2026-09-08)

Two corrections to §2/§4, recorded without rewriting history:

* **Web deploy target is TBD — Vercel explicitly out**
  ([DEVELOPMENT](../guides/DEVELOPMENT.md) §9.2). The `Vercel` cell in the §2
  table is superseded; per-app destinations stay undecided until the
  `deploy` job in `release.yml` is filled in.
* **Mirror repos carry no branch protection by design.** §4's
  "branch protection on mirrors" guardrail is superseded: any PR/check/
  push restriction would block the automation's force-pushes. Trust
  comes from the read-only convention (generated README), sole-writer
  deploy keys, and full rebuilds from `main` (see
  [ADR-006](./ADR-006-branch-protection.md)).

---

## Cross references

* Repo layout, dev commands, and deploy flow: [DEVELOPMENT](../guides/DEVELOPMENT.md)
* Product vision and roles: [PRD](../specs/PRD.md)
* API schema and endpoints: [PRD-API](../specs/PRD-API.md)
* Worker pipeline: [PRD-Worker](../specs/PRD-Worker.md)
* Canonical schema diagram: [db-schema](../data/db-schema.md)
* Seeds: `../data/seed.ts` (moving to `packages/db/src/seed.ts`; see [DEVELOPMENT](../guides/DEVELOPMENT.md))
