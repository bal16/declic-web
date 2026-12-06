# AGENTS.md — Déclic Repository Conventions

This file defines mandatory rules for AI coding agents working in this repository.
Authoritative deep-dive guides live in `docs/guides/` (`DEVELOPMENT.md`, `backend.md`, `frontend.md`, `testing.md`).

---

## 1. PR & Code Review Etiquette (Strict)

- **Never resolve reviewer threads yourself.** When addressing review feedback on a PR, push the fix and reply to each thread with a concise summary + commit SHA. Leave thread resolution to the reviewer after they verify the change.
- **Never approve or merge a PR** (yours or anyone else's) unless the human user explicitly instructs you to do so in the current turn.
- **Keep PR descriptions accurate.** If rebasing or follow-up commits change the diff, update the PR body so it matches the final diff.

---

## 2. Git, Branching & Commits

- **Branch per vertical slice:** `feat/<issue>-<slug>`, `fix/<issue>-<slug>`, `docs/...`, `chore/...`. Never commit or push directly to `main`.
- **Linear history only — always rebase, never merge.** Do not merge `origin/main` into feature branches and do not use GitHub's "Update branch" merge button. Refresh stale branches with:

  ```bash
  git fetch origin && git rebase origin/main && git push --force-with-lease
  ```

- **Conventional Commits (English):** `<type>(<optional-scope>): <description>` (e.g., `feat(posts):`, `fix(auth):`, `chore(db):`, `test(worker):`, `docs:`). Keep commits atomic and logically ordered.

---

## 3. Architecture & Module Boundaries (`bun run boundaries`)

- **Imports:**
  - Intra-app: `@/*` (= that app's `src/`, per `ADR-007`). Do not use `~/` or `src/`.
  - Inter-package: `@declic/*` via `workspace:*`. Never import across packages with relative paths (e.g., `../../packages/...`).
- **Naming:** Database columns use `snake_case`; TypeScript symbols and wire JSON use `camelCase`.
- **Backend (`apps/api`, `ADR-005`):**
  - Controllers are HTTP-only: DTO in → facade call → DTO out. Never touch Drizzle or another module's internals from a controller.
  - Cross-module imports go through `public-api.ts` only.
  - DTOs wrap `@declic/contracts` schemas via `createZodDto` (no hand-written `@ApiProperty`).
  - Mutations on `posts` must guard `WHERE deleted_at IS NULL`.
- **Worker (`apps/worker`):**
  - Enforce layering: `Processor → Service → Repository` (never inject repositories directly into processors).
  - No HTTP server and no imports from `apps/api`; share only `@declic/db`, `@declic/contracts`, and queue payloads.
- **Frontend (`apps/web`):**
  - One-way imports: `routes → features → {components/ui, lib, @declic/contracts}`. Feature-to-feature imports go through `index.ts` barrels; `components/ui` and `lib` never import from `features` or `routes`.
  - Route files stay thin (`≤ ~30 lines`): `beforeLoad`/`loader`, head/meta, and composing 1–2 feature components.
  - Never hand-edit generated files (`routeTree.gen.ts`, `.output/`).

---

## 4. Code Quality & TypeScript

- **Toolchain:** `oxlint` + `oxfmt` (root config only; do not add nested `.oxlintrc.json` files).
- **Casting convention:** Prefer factories, `Partial`, `satisfies`, or Drizzle `$inferInsert`. Type assertions (`as`) are allowed **only** in `*doubles.ts` and test factories — **never in `src/` or test bodies**.
- **Strictness:** No `!` non-null assertions, no loose `==`, no floating/misused promises (use `await` or explicit `void`), and no circular imports.

---

## 5. Testing (`docs/guides/testing.md`)

- **One test, one concept:** One `it(...)` per behavior/scenario. Multiple `expect` calls in one `it` are allowed only when asserting the effect of the same action.
- **Strict test isolation:** Factories and test helpers must generate unique IDs per test (`createId()`, `test-${createId()}`, `it-${createId()}`). Never hardcode shared static IDs (e.g., `'test-user'`, `'it-user'`).
- **Testing tiers:**
  - **Unit (`src/`, co-located `*.test.ts(x)`):** Must pass with Docker Compose **down** (in-process PGlite is allowed; no TCP connections).
  - **E2E (`test/`):** Boots the full module graph (`worker` e2e uses Compose services).
- **Coverage gate:** `bun run coverage` enforces `≥ 90%` line coverage per app (`src/` only).

---

## 6. Database, Docs & Secrets

- **Database (`packages/db`):**
  - Use `timestamp(..., { withTimezone: true })` (`timestamptz`) for all date/time columns.
  - Generate migrations via `bun run db:generate` after schema edits; never hand-edit Drizzle `snapshot.json`.
  - Seeders must be idempotent (`onConflictDoNothing()`) and always close the DB pool in `finally`.
- **Synced files:** Run `bun run sync:docs` after editing mirrored doc sources (`docs/data/seed.ts`, etc.) and `bun run sync:compose` after editing `docs/ops/docker-compose.yml`.
- **Secrets & Mirrors:** Never commit `.env`, `.env.prod`, or credentials. Never reference server secrets or `apps/api|worker` paths from `apps/web` (`leak-guard` protects public app mirrors).

---

## 7. Pre-Push Verification Gate

Run before pushing or claiming work is ready:

```bash
bun run format:check && bun run lint && bun run typecheck && bun run boundaries && bun run coverage
```
