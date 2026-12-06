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
