---
aliases:
  - Seeds
  - Seed Data
tags:
  - declic
  - schema
  - seed
status: living
---

# Seeds

Initial data for a fresh database. Run `bun run db:seed` (idempotent,
`ON CONFLICT DO NOTHING`) — or `bun --env-file=.env docs/data/seed.ts`
(see [DEVELOPMENT](../guides/DEVELOPMENT.md) §5.2).

| Export | Table | Rows |
|---|---|---|
| `usersSeed` | `user` | 4 role accounts (`ADMIN`, `CURATOR`, `PHOTOGRAPHER`, `VIEWER`) |
| `featureFlagsSeed` | `feature_flags` | `series_enabled=true`, `threaded_comments_enabled=false`, `comments_enabled=true` |
| `siteSettingsSeed` | `site_settings` | `id=1`, `max_series_size=10` (+ title, maintenance off) |
| `buildExhibitionsSeed` | `exhibitions` | `declic-2026` (`LIVE`, Sep–Dec 2026) & `declic-2025` (`ARCHIVED`, Sep 2025) |

Contract: [db-schema](./db-schema.md) §1, flags/limits: [PRD-API](../specs/PRD-API.md) §2.9. Lowering
`max_series_size` later never invalidates existing SERIES (grandfathering).

> [!warning] Source of truth is `docs/data/seed.ts`, not this note.
> Edit that file, then run `bun scripts/sync-docs-mirrors.ts`.

<!-- sync:seed start -->
```ts
/**
 * Seed — Déclic (PRD 0.4-draft)
 * Source of truth for initial data referenced by PRD-API §2.9 and db-schema §1.
 * Run: `bun run db:seed` (or `bun --env-file=.env docs/data/seed.ts`).
 *
 * Idempotent (`ON CONFLICT DO NOTHING`) runner lives in `packages/db/src/seed.ts`.
 */

import {
  buildExhibitionsSeed,
  featureFlagsSeed,
  runSeedCli,
  seedDatabase,
  siteSettingsSeed,
  usersSeed,
} from '@declic/db';

export {
  buildExhibitionsSeed,
  featureFlagsSeed,
  runSeedCli,
  seedDatabase,
  siteSettingsSeed,
  usersSeed,
};

if (import.meta.main) {
  await runSeedCli();
}
```
<!-- sync:seed end -->
