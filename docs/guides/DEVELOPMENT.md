---
aliases:
  - Dev Guide
  - Deployment Guide
tags:
  - declic
  - guide
  - devops
status: living
---
# Development & Deployment Guide (Monorepo + C1 Mirrors)

**Stack:** Bun 1.4 · TanStack Start (web) · NestJS (api, worker) · PostgreSQL · Redis (BullMQ) · Silo (S3-compatible MinIO fork)
**Repo decision:** [ADR-001](../adr/ADR-001-monorepo-mirror.md) (source of truth `bal16/declic`, read-only mirrors per app)
**Release decision:** [ADR-002](../adr/ADR-002-release-tagging.md) (single `vX.Y.Z` tag, rc-only, deploy deferred)
**Infra spec:** `docker-compose.yml`, `env.example` · **Schema:** [db-schema](../data/db-schema.md) · **Seeds:** `seed.ts`

---

## 1. Repository map

Four GitHub repos. You only ever push to the first one:

| Repo                  | Visibility | Purpose                                                                                                           |
| --------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------- |
| `bal16/declic`        | Private    | Monorepo source of truth. All development and PRs happen here.                                                    |
| `bal16/declic-web`    | Public     | Read-only mirror for the web app. Deploy target: TBD (Vercel explicitly out). Portfolio-safe (no server secrets). |
| `bal16/declic-api`    | Private    | Read-only mirror for the API. Deploy target: TBD (Docker image available).                                        |
| `bal16/declic-worker` | Private    | Read-only mirror for the worker. Deploy target: TBD (Docker image available).                                     |

Production images are published to GHCR on release tags (`ghcr.io/bal16/declic-<app>:vX.Y.Z`, see §8).

## 2. Directory tree (actual layout)

Generated from `git ls-files` — this tree describes what exists, not a plan.
Items marked `(next)` are the known remaining gaps.

```text
declic/                              # bal16/declic (private monorepo)
├── package.json                     # workspaces: ["apps/*", "packages/*"] + root scripts
├── bun.lock                         # single lockfile at root (frozen in CI)
├── bunfig.toml                      # shared Bun config
├── .gitignore / .dockerignore / .editorconfig
├── .env.example / .env.prod.example # local: copy to .env / .env.prod (never committed)
├── .oxlintrc.json                   # oxlint: correctness=error, web hooks override (§6)
├── .oxfmtrc.jsonc                   # oxfmt: width 80, single quotes, import+tailwind sort (§6)
├── lefthook.yml                     # pre-commit: oxfmt → oxlint --fix → boundaries (sequential)
├── README.md                        # root readme
├── apps/
│   ├── web/                         # TanStack Start (Vite) — @declic/web
│   │   ├── package.json / tsconfig.json / vite.config.ts
│   │   ├── Dockerfile               # two-stage, serves Nitro .output
│   │   ├── src/                     # router.tsx, routes/, routeTree.gen.ts (committed), styles.css, lib/env.ts
│   │   └── test/home.e2e.test.ts    # boots Nitro build, fetches / over HTTP
│   ├── api/                         # NestJS API + Better Auth — @declic/api
│   │   ├── package.json / tsconfig.json / Dockerfile  # no build step: Bun runs src/main.ts
│   │   ├── src/                     # main.ts, app.module.ts, docs.ts, logger.ts, modules/examples/ (living skeleton)
│   │   └── test/                    # unit-adjacent e2e (health, docs, examples)
│   │   # (next) feature modules per PRD-API.md §1.1 (auth, posts, queue, …)
│   └── worker/                      # BullMQ consumer + Bun.Image — @declic/worker
│       ├── package.json / tsconfig.json / Dockerfile (no EXPOSE, no build step)
│       ├── src/                     # main.ts, worker.module.ts, logger.ts +
│       │                           # image-processing/ (consumer, transform,
│       │                           # blurhash, variants, repository, storage),
│       │                           # common/ (config, job-options)
│       └── test/e2e/pipeline.e2e.test.ts # real Redis/S3/Postgres acceptance (T1-T4)
├── packages/
│   ├── contracts/                   # @declic/contracts — zod (src/index.ts, src/posts.ts)
│   ├── db/                          # @declic/db — (next) Drizzle schema + seed from docs/data/seed.ts
│   └── tsconfig/base.json           # shared strict TS config (decorator metadata on)
├── scripts/
│   ├── mirror.sh                    # builds C1 mirror branches (used by mirror.yml)
│   ├── check-coverage.ts            # coverage gate: ≥90% lines per app (used by release.yml)
│   ├── check-boundaries.ts          # module boundaries gate (used by hook + ci + release)
│   ├── sync-compose.ts              # materializes root docker-compose.yml from spec
│   └── sync-docs-mirrors.ts         # embeds sources into docs/*.md companions
├── .github/workflows/
│   ├── ci.yml                       # verify + leak-guard (push:main + PR + workflow_dispatch)
│   ├── mirror.yml                   # push to main → update 3 mirrors (automatic)
│   └── release.yml                  # push tags v* → gates + GHCR + GitHub Release (§8)
├── .vscode/
│   ├── settings.json                # oxc formatter/linter on save; eslint+prettier disabled
│   └── extensions.json              # recommends oxc, tailwind, markdownlint, editorconfig
└── docs/
    ├── adr/                         # ADR-001…ADR-010 (mirror, release, zod, pino, boundaries, branch protection, aliases, docs-reorg, nested-rbac, s3-backends)
    ├── guides/                      # DEVELOPMENT.md (this file), backend.md, frontend.md, testing.md, DESIGN.md
    ├── README.md                    # docs map of content
    ├── specs/                       # PRD.md / PRD-API.md / PRD-FE.md / PRD-UI.md / PRD-Worker.md / contracts.md
    ├── features/                    # 1 file per feature + README index (acceptance specs)
    ├── data/                        # db-schema.md / seeds.md / seed.ts
    ├── ops/                         # docker-compose.md / docker-compose.yml (spec) / env.md
├── docker-compose.yml               # root materialization of the docs/ spec (infra default, --profile apps for full stack)
├── docker-compose.prod.yml          # prod-like overrides (profiles: prod, GHCR images)
```

Each C1 mirror contains its app plus the `packages/*` slice it needs, plus the root build manifest, so a standalone clone builds without the monorepo. Example (`declic-api` mirror):

```text
declic-api/ (mirror content, generated)
├── apps/api/
├── packages/contracts/ packages/db/ packages/tsconfig/
├── package.json / bunfig.toml
└── apps/api/Dockerfile
```

## 3. Prerequisites

* Bun 1.4.2 (`bun --version`), Git, `gh` CLI (authed as repo owner for mirror/release ops).
* Container runtime: **Podman** (verified: all three images build + boot-test under podman 6). Plain `docker` works wherever Docker runs — Dockerfiles use the fully-qualified `docker.io/oven/bun:1.4.2` base for both.
* **Bun version rule:** one version everywhere — `packageManager`, `setup-bun` (ci + release), Dockerfile `FROM`s, and the compose spec all pin the same `1.4.2`. The runtime *is* the compiler here (api/worker run from source, no build step), so a floating tag would let CI-tested code run on an untested transpiler. Bump all five places together, then re-run both syncs.
* OAuth credentials for Google/GitHub (only needed to test login later; nothing needs them yet).
* No global Nest/Vite CLIs — everything runs through Bun. One install per clone: `bunx lefthook install` (git hooks; local-only).

## 4. Environment

Root `.env.example` is the single source of truth (mirrored into `docs/ops/env.md` for Obsidian). Copy it before first run:

```bash
cp .env.example .env
```

| Key | Used by | Notes |
|---|---|---|
| `POSTGRES_USER/PASSWORD/DB`, `DATABASE_URL` | postgres, api, worker | `DATABASE_URL` points at the `postgres` service name inside Compose |
| `REDIS_URL` | api, worker | Points at the `redis` service name inside Compose |
| `MINIO_ROOT_USER/PASSWORD`, `S3_BUCKET` | silo (MinIO-compatible) | Dev defaults `minioadmin/minioadmin`, bucket `declic` |
| `S3_ENDPOINT`, `S3_ACCESS_KEY/SECRET_KEY`, `S3_FORCE_PATH_STYLE` | api, worker | Path-style required for S3-compatible storage; endpoint is localhost outside Compose |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | api | URL is `http://localhost:3001` in dev |
| `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET` | api | Empty = OAuth login disabled, rest of app still runs |
| `VITE_API_URL`, `VITE_BETTER_AUTH_URL` | web | `http://localhost:3001` in dev (`VITE_` prefix = client-exposed) |
| `LOG_LEVEL` | api, worker | `debug` dev default (commented), `info` prod default |
| `PORT` | api (host runs) | `3001` (commented; Compose sets it per service) |

## 5. Development

### 5.1 First-time setup (monorepo)

```bash
git clone https://github.com/bal16/declic.git && cd declic
cp .env.example .env
bun install --frozen-lockfile
bunx lefthook install
bun run lint && bun run format:check && bun run --filter "@declic/*" typecheck
```

Notes: remote is HTTPS (via `gh auth`), not SSH. `bun run --filter "@declic/*" build` runs each workspace's `build` script and silently skips workspaces that do not define one (`contracts/db/tsconfig` have no build step).

Dependency convention: libraries use caret ranges (`^`, one range shared across workspaces so the lock resolves a single copy); only runtimes/toolchains pin exact (`bun`, `oxlint`, `oxfmt` — patch behavior can break). Determinism comes from `bun.lock` + frozen CI, never from pinning libraries.

### 5.2 Infra via Compose, apps on host (default) or full-stack in containers

The stack (postgres 5432, redis 6379, silo 9000+9001, api 3001, worker, web 3000) is specified in `docs/ops/docker-compose.yml` and materialized at root `docker-compose.yml` via `bun run sync:compose` (root keeps its own header; body must match the spec — enforced by `bun run sync:compose --check` in release verify; edit the spec, never the root body). Services `api`/`worker`/`web` carry `profiles: ["apps"]`, so the default is **infra only**:

```bash
cp .env.example .env          # once
docker compose up -d          # postgres + redis + silo (+ one-off minio-init)
bun run --filter @declic/api dev   # apps on host, ports free (§5.3)
```

Full-stack in containers (e.g. web e2e needing build output):

```bash
docker compose --profile apps up -d
```

Podman works as a drop-in (`podman-compose up -d`, `podman build -f …`);
the compose file is verified against podman-compose — keep image names
fully qualified (`docker.io/…`, see §9).

Image builds (when needed) use root context (`docker build -f apps/<app>/Dockerfile .`) or the `:latest`/release images from GHCR.

Seeding (after `packages/db` lands): `bun packages/db/src/seed.ts` for flags, site settings, and the demo exhibition. `docs/data/seed.ts` is the current source of truth.

### 5.3 Per-app commands (Bun workspaces)

```bash
bun run web:dev                   # TanStack Start (Vite) dev server (:3000)
bun run api:dev                   # NestJS API watch mode (PORT=3001)
bun run worker:dev                # worker watch mode
bun run --filter @declic/web dev  # same, via --filter
```

`dev` scripts load the workspace-root `.env` explicitly: api via
`bun --env-file ../../.env` (NestJS `ConfigModule` on its own only reads `.env` from the process
cwd, which is wrong when running inside `apps/*`), worker via root-level
`--env-file=.env` passed through `--filter`, web via Vite
`envDir: '../../'` in `vite.config.ts`
(Vite defaults to `apps/web/.env`). Only `VITE_*` vars reach the browser.
`start` scripts intentionally load nothing: production env comes from the
environment (Docker/host), never from a file.

```bash
bun run worker:test               # unit tests (src/)
bun run worker:test:e2e           # e2e tests (test/; needs services: docker compose up -d)
bun run worker:test:coverage      # unit tests with coverage
bun run worker:test:watch         # unit tests in watch mode
bun run worker:typecheck          # TypeScript check
bun run test                      # all apps (unit)
bun run test:e2e                  # all apps (e2e)
bun run coverage                  # coverage gate: >=90% lines per app (release-only, §8)
bun run lint / lint:fix / format / format:check   # oxlint + oxfmt, repo-wide
```

Cross-cutting changes (schema, DTO, flag keys) are a single PR touching `packages/*` plus the affected apps — no version bumps or pointer commits.

### 5.3.1 Testing tiers (all tiers run in CI)

> **Full conventions** (file layout, naming, Given-When-Then, helpers/factories, isolation rules): [testing.md](./testing.md).

* Unit (`src/`, `bun run test`): pure logic + DI compile with external
  clients stubbed (e.g. BullMQ queue token overridden, never a real
  connection). In-process engines are allowed: PGlite (WASM Postgres,
  no TCP) may back repository tests — real SQL semantics, still CI-safe.
* E2E (`test/`, `bun run test:e2e`): full module graph boot proving
  aggregate behavior. `api`/`web` stay service-free (in-memory HTTP
  round-trips; web needs build output first). `worker` uses real
   Redis/S3/Postgres — it runs in CI **with services** (postgres,
   redis, Silo + bucket bootstrap in `ci.yml`/`release.yml`; same
   pinned image as the dev stack per [ADR-010](../adr/ADR-010-s3-backends.md))
   after unit passes, and locally via `docker compose up -d`. Worker
  end-to-end acceptance (`test/e2e/pipeline.e2e.test.ts` T1-T4) lives
  here.
* Tests self-contain dummy env via the shared `setupTestEnv()` helper
  (single literal source — file execution order can never matter);
  e2e defaults match the compose dev stack and real env wins;
  app runs use `--env-file` (dev) or deploy env (prod).
* Enforcement ritual for unit: run it with compose **down** —
  green means compliant. Worker e2e needs compose **up** (or CI
  services). Coverage gate (`bun run coverage`, `src/` only)
  is satisfiable from unit tests alone by design.

### 5.4 Typical dev loop (target flow, wires landing incrementally)

1. Start apps (§5.3) and, once Compose lands, `docker compose up`, then
   `bun run db:migrate` (fresh volumes have no tables — seed and tests
   assume a migrated DB), then seed.
2. Log in via OAuth (or stub), upload a SINGLE or SERIES work from `/dashboard/upload` (presigned PUT straight to S3 Compatible Object Storage uploads, then `POST /api/posts` enqueues one job per frame).
3. Watch the worker generate thumbnail/web/lightbox derivatives + blurhash; the work flips `PROCESSING → PENDING`.
4. Approve in `/moderation`, check ordering in `/curate`, browse at `/`.

### 5.5 Branching (issues → branch → PR → squash)

* One branch per vertical slice: `feat/<issue>-<slug>`, `fix/…`,
  `docs/…`, `chore/…` (no-issue `chore/*` allowed only for <5-line
  non-behavior changes). Small PRs, squash-merge, delete the branch
  after merge. `mirror-*` is reserved for automation; `main` is the
  only long-lived branch.
* **Stale branch: always rebase, never merge.** Linear history rejects
  merge commits — the web "Update branch" button included. When GitHub
  marks a PR out-of-date:
  `git fetch origin && git rebase origin/main && git push --force-with-lease`.
  Rebase drops existing approvals (dismiss-stale, by design) — request
  review when the PR is final, and keep branches under ~3 days so
  staleness rarely bites.
* Direct-to-main ended when the contracts slice merged (see
  [ADR-006](../adr/ADR-006-branch-protection.md)). Every push to `main`
  runs mirror fan-out when it touches the C1 slice (§7).

## 6. Code quality (oxlint + oxfmt, pre-commit)

Single Rust toolchain, exact-pinned (`oxlint@1.81.0`, `oxfmt@0.66.0`):

* **Format** (`.oxfmtrc.jsonc`): width 80, single quotes, import sorting, Tailwind class sorting against `apps/web/src/styles.css`, including inside helpers (`sortTailwindcss.functions`: `cn`, `clsx`, `cva`) so class order is consistent in attributes and helper calls alike. Generated output (`.output/`, `dist/`, `routeTree.gen.ts`) and `docs/**` are ignored — Markdown prose stays under `markdownlint-cli2`. The pre-commit hook formats staged `yml`/`yaml`/`md` outside `docs/**` too (root `README.md`, compose files), so `format:check` stays green.
* **Lint** (`.oxlintrc.json`): `correctness` = error everywhere, `react/hooks` baseline, plus `import/no-cycle` (`maxDepth: 3`) and `import/no-self-import` as errors — circular imports silently defeat the [ADR-005](../adr/ADR-005-modular-monolith.md) module boundaries, so new cycles fail the gate instead of landing. Strictness extras (issue #36): `eqeqeq` and `typescript/no-non-null-assertion` as errors — nullable values are narrowed with explicit guards (`if (!x) throw`, `=== null/undefined` checks), never `!` or loose `==`; `noUnusedLocals` + `noUnusedParameters` in `packages/tsconfig/base.json` keep dead code out via `typecheck`. Generated `routeTree.gen.ts` is exempt from the two new lint rules via `overrides` (mirroring the oxfmt ignore). Plus an `apps/web/**` override block with stricter hooks rules (`react/rules-of-hooks`, `react/exhaustive-deps`) and test leniency (`no-explicit-any` off in tests).
* **Casting convention:** factories + `Partial` / `satisfies` first; `as` only in `*doubles.ts` / factories, never in `src/` or test bodies.
* **Type-aware lint** (issue #36 spike, `oxlint-tsgolint` exact-pinned dev dep, `options.typeAware` on): `typescript/no-floating-promises` + `typescript/no-misused-promises` as errors — fire-and-forget is marked explicit (`void` operator) or awaited; plus the type-aware `correctness` rules that activate automatically (`await-thenable`, `restrict-template-expressions`). Cost: full `bun run lint` ≈1.7s (was ≈0.2s) — far below any gate-splitting threshold, so this stays in the main gate, no separate script. `typescript/no-unsafe-type-assertion` was **evaluated and rejected**: it flags the repo's own legitimate patterns (`as React.CSSProperties` custom properties, `keyof` narrowings, `as unknown as X` test doubles) — 62 hits, all false positives for this codebase. Inline disable comments (`eslint-disable-next-line`) do not suppress in 1.81, so narrow exemptions live in root `overrides`: bun's `expect().rejects` chain is runtime-thenable but typed as plain `Matchers`, and awaiting it is required — the three worker test files using it are exempt from `await-thenable` (they have no other findings of that rule).
* **Known oxlint fact:** nested per-directory configs (e.g. `apps/web/.oxlintrc.json`) are silently ignored in 1.81 — per-app strictness lives in root `overrides`, verified empirically. Do not reintroduce nested configs without re-verifying. Same silence class: unknown rule names are ignored with exit 0, so every added rule must be verified positively (write a violating snippet, confirm it is flagged) — see issue #36.
* **Gates:** Lefthook pre-commit (staged-only, `stage_fixed` so fixes land in the same commit; install per clone) and the `lint` job in `ci.yml`. Boundary gate (`bun run boundaries`, full-tree scan ~0.05s, no re-stage) runs in pre-commit alongside oxlint/oxfmt, in `ci.yml` verify, and in `release.yml` verify (see [ADR-005](../adr/ADR-005-modular-monolith.md) §6). VS Code uses `oxc.oxc-vscode` for format+fix on save; ESLint/Prettier extensions are disabled via settings + `unwantedRecommendations`.
* **Imports:** intra-app `@/*` (= that app's `src`, per [ADR-007](../adr/ADR-007-path-aliases.md); `~/` and `src/` prefixes are not used), inter-package `@declic/*` via `workspace:*`. DB columns stay `snake_case`; wire JSON is `camelCase`.
* **JSON/YAML:** covered by oxfmt (it already normalizes `package.json` key order and workflow YAML). JSON *lint* (schemas) comes from `$schema` keys + editor support, not oxlint.

## 7. Mirrors (how the per-app repos stay updated)

You do not work in mirrors. The flow is:

```text
every push to bal16/declic:main touching the C1 slice (`mirror.yml`, `push` + `paths` filter)
  → scripts/mirror.sh builds C1 slices (app + packages slice + manifest)
  → force-push to
    bal16/declic-web:main, bal16/declic-api:main, bal16/declic-worker:main
```

Docs-only pushes skip the fan-out (see [ADR-001](../adr/ADR-001-monorepo-mirror.md) §6).

* `mirror.yml` also supports manual `workflow_dispatch` (all or one app).
  `ci.yml` runs automatically on `push:main` + PRs (dispatch stays as
  escape hatch).
* Tag pushes do **not** trigger mirrors (workflow listens to `main` only).
* Auth: one read-write deploy key per mirror (GitHub keys cannot be
  shared across repos), stored as `MIRROR_WEB/API/WORKER_KEY` secrets in
  `bal16/declic`. Checkout uses `GITHUB_TOKEN`; pushes use per-app keys
  via `GIT_SSH_COMMAND` (dynamic secret names are unsupported).
* Mirrors carry no branch protection by design: PR/check/push restrictions
  would block the automation's force-pushes. Trust comes from the
  read-only convention (generated README), sole-writer deploy keys, and
  full rebuilds from `main` on every run.
* Leak-guard (in `ci.yml`) fails the run if `apps/web` references server secrets or `apps/api|worker` paths (protects the public mirror).

Verifying a mirror standalone (example: web):

```bash
git clone https://github.com/bal16/declic-web.git /tmp/declic-web
cd /tmp/declic-web && bun install && bun run build
```

## 8. Release (tag-driven, deploy deferred)

Full scheme: [ADR-002](../adr/ADR-002-release-tagging.md). Summary:

* One tag `vX.Y.Z` releases all apps; pre-releases rc-only (`v0.3.0-rc.N`); no snapshot tags (registry-only `:main-<sha>` later); MAJOR `0` until the first exhibition. Tags always annotated, never moved.
* `release.yml` (trigger `push` on `tags: ['v*']` + manual dry-run): full gates on the tagged tree (typecheck, unit, build, e2e, **coverage ≥90% lines per app**, lint, format check, leak-guard) → GHCR images (`:vX.Y.Z`, plus `:latest` on finals only, never on rc) → GitHub Release (auto-prerelease on `-rc`).
* `deploy` job is a disabled stub — deploy targets are undecided.
* Trial `v0.0.0-rc.1` already validated the pipeline end-to-end (since deleted; its GHCR images await manual deletion — CLI token lacks `packages` scope, use web UI).

## 9. Deployment

Compose/dev (§5.2) is local. Production artifacts come from releases (§8):

### 9.1 Images (available today)

Built from the **monorepo root** (context must include `packages/*`):

```bash
docker build -f apps/api/Dockerfile -t declic-api:local .
docker build -f apps/worker/Dockerfile -t declic-worker:local .
docker build -f apps/web/Dockerfile -t declic-web:local .
```

All three have been built and boot-tested under podman 6 (api `/health` → ok, worker context ready, web serves SSR HTML with 200). Base image is `docker.io/oven/bun:1.4.2` (fully qualified — bare short-names fail podman resolution without `registries.conf`). Or pull release images from GHCR instead of building. Provide production `DATABASE_URL`, `REDIS_URL`, `S3_*`, `BETTER_AUTH_*`, and OAuth secrets via the host's secret manager, never baked into images.

### 9.1.1 Prod-like runs via compose (prebuilt apps)

`docker-compose.prod.yml` overrides the three apps for fully-built runs: `profiles: ["prod"]`, `build:` (root context) + `image:` (GHCR `:latest` default), dev bind-mounts and dev commands cleared via `!reset` (compose merge concatenates — verified against podman-compose), `NODE_ENV=production`, and no secret defaults (fail fast). Web `VITE_*` values bake at build time (`apps/web/Dockerfile` `ARG`, defaults suit localhost).

```bash
cp .env.prod.example .env.prod  # fill in, never commit
# pull GHCR (or local cache), no build:
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.prod --profile prod up -d
# build from source automatically, then run:
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.prod --profile prod up -d --build
```

`--profile apps` is the dev-container mode and must never be combined with the prod file (profiles union — the merge only happens when both files are passed, so keep invocations separate).

The worker needs no inbound ports; scale it horizontally (replicas, not per-instance concurrency) rather than raising concurrency for 10–50 MB uploads. Graceful shutdown (`enableShutdownHooks`) is a known follow-up — `podman stop` currently falls back to SIGKILL.

### 9.2 Per-app destinations (TBD)

Web (Vercel explicitly out), api, and worker destinations are undecided — the project is still in development. The `deploy` job in `release.yml` stays disabled until they are. Related constraint to settle first: §9.3.

### 9.3 Domain and cookie constraint (Better Auth)

From [PRD](../specs/PRD.md) §8.5: web and API must share one registrable domain (for example `app.<domain>` + `api.<domain>`) configured via Better Auth `trustedOrigins` plus API CORS, so the session cookie stays first-party. Fallback if that is impossible: reverse-proxy `/api/*` through the web domain. Native/mobile clients use the `bearer()` token plugin instead of cookies. Settle the production domains before configuring OAuth redirect URIs and CORS.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `bun install` in a mirror fails on `workspace:*` | Mirror built without its `packages/*` slice | Rebuild mirror via `scripts/mirror.sh` (C1); never hand-craft mirrors |
| Mirror did not update after push/dispatch | Deploy key expired/rotated, or workflow YAML invalid (fails fast, 0s runs) | Rotate the per-app key + secret, re-run `workflow_dispatch`; check logs |
| Release blocked on coverage | An app dropped below 90% lines | `bun run coverage` locally, add tests, re-tag (never move the old tag) |
| Cannot delete GHCR trial images via CLI | Token lacks `packages` scope | Delete via web UI (package → settings → delete version) |
| `vite build` fails: ESM-only plugin loaded by `require` | Web `package.json` lost `"type": "module"` | Restore it — Vite bundles config as CJS without it |
| `vite build` produces no `.output/` | Missing `nitro()` plugin in `vite.config.ts` | Current Start requires the separate `nitro/vite` plugin |
| `routeTree.gen.ts` type errors on fresh clone | Generated file missing | Run `bun run --filter @declic/web build` once (file is committed, regenerates deterministically) |
| Per-app oxlint config ignored | Nested `.oxlintrc.json` files are silently ignored (verified 1.81) | Express per-app rules in root `overrides`, never nested files |
| `podman build` fails resolving `oven/bun` | Short-name needs `registries.conf` | Dockerfiles already use fully-qualified `docker.io/oven/bun:1.4.2` |
| Web login loops / session missing in prod | Cross-domain cookie treated as third-party | Apply §9.3: same registrable domain + `trustedOrigins`, or `/api/*` proxy |
| Uploads stuck in `PROCESSING` | Worker down, Redis unreachable, or one frame failing | Check worker logs, BullMQ failed set (DLQ), S3 key exists; retry the failed frame job |
| Object Storage presign 403 | Wrong `S3_ENDPOINT` / credentials / bucket missing | Verify `.env`, `minio-init` bucket creation, `S3_FORCE_PATH_STYLE=true` |

---

## Cross references

* Repo decision and trade-offs: [ADR-001](../adr/ADR-001-monorepo-mirror.md)
* Release/tag decision, limits analysis: [ADR-002](../adr/ADR-002-release-tagging.md)
* Release workflow + coverage gate: `../../.github/workflows/release.yml`, `../../scripts/check-coverage.ts`
* Product vision and lifecycle: [PRD](../specs/PRD.md)
* API and worker specs: [PRD-API](../specs/PRD-API.md), [PRD-Worker](../specs/PRD-Worker.md), [PRD-FE](../specs/PRD-FE.md)
* Schema and seeds: [db-schema](../data/db-schema.md), `seed.ts`
