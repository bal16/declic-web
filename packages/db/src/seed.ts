import { createId } from '@paralleldrive/cuid2';
import { eq } from 'drizzle-orm';

import { createDb, type Db } from './db';
import { exhibitions, featureFlags, siteSettings, user } from './schema';

export const usersSeed = [
  {
    id: 'seed-user-admin',
    name: 'Admin CLIC',
    email: 'admin@clic.unnes.ac.id',
    emailVerified: true,
    role: 'ADMIN',
  },
  {
    id: 'seed-user-curator',
    name: 'Kurator CLIC',
    email: 'curator@clic.unnes.ac.id',
    emailVerified: true,
    role: 'CURATOR',
  },
  {
    id: 'seed-user-photographer',
    name: 'Fotografer CLIC',
    email: 'photographer@clic.unnes.ac.id',
    emailVerified: true,
    role: 'PHOTOGRAPHER',
  },
  {
    id: 'seed-user-viewer',
    name: 'Viewer CLIC',
    email: 'viewer@clic.unnes.ac.id',
    emailVerified: true,
    role: 'VIEWER',
  },
] as const;

export const featureFlagsSeed = [
  {
    key: 'series_enabled',
    enabled: true,
    description:
      'Kill-switch SERIES creation. When false, POST /api/posts type=SERIES → 403 FEATURE_DISABLED',
  },
  {
    key: 'threaded_comments_enabled',
    enabled: false,
    description:
      'When false, POST /api/posts/:id/comments with parentId → 400. UI flat',
  },
  {
    key: 'comments_enabled',
    enabled: true,
    description:
      'Kill-switch comment creation. When false, POST /api/posts/:id/comments → 403 FEATURE_DISABLED (spam emergency)',
  },
] as const;

export const siteSettingsSeed = {
  id: 1,
  siteTitle: 'Déclic — Pameran UKM CLIC UNNES',
  siteDescription: 'Momen yang diabadikan',
  maxSeriesSize: 10,
  maintenanceMode: false,
  contactEmail: null,
  instagramUrl: null,
} satisfies typeof siteSettings.$inferInsert;

export function buildExhibitionsSeed(
  createdBy: string,
): (typeof exhibitions.$inferInsert)[] {
  return [
    {
      id: createId(),
      title: 'Déclic 2026',
      slug: 'declic-2026',
      description: 'Pameran perdana Déclic — CLIC UNNES',
      phase: 'LIVE',
      location: 'Gedung CLIC UNNES',
      posterS3Key: null,
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2026-12-31T23:59:59Z'),
      createdBy,
    },
    {
      id: createId(),
      title: 'Déclic 2025',
      slug: 'declic-2025',
      description: 'Arsip pameran tahunan Déclic — CLIC UNNES',
      phase: 'ARCHIVED',
      location: 'Gedung CLIC UNNES',
      posterS3Key: null,
      startDate: new Date('2025-09-01T00:00:00Z'),
      endDate: new Date('2025-09-30T23:59:59Z'),
      createdBy,
    },
  ];
}

/**
 * Seeds default role users, feature flags, singleton site settings, and
 * initial LIVE/ARCHIVED exhibitions idempotently.
 */
export async function seedDatabase(db: Db): Promise<void> {
  await db
    .insert(user)
    .values([...usersSeed])
    .onConflictDoNothing();

  const [adminUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, 'admin@clic.unnes.ac.id'))
    .limit(1);

  if (!adminUser) {
    throw new Error('Failed to resolve seeded admin user');
  }

  await db
    .insert(featureFlags)
    .values([...featureFlagsSeed])
    .onConflictDoNothing({ target: featureFlags.key });

  await db
    .insert(siteSettings)
    .values(siteSettingsSeed)
    .onConflictDoNothing({ target: siteSettings.id });

  await db
    .insert(exhibitions)
    .values(buildExhibitionsSeed(adminUser.id))
    .onConflictDoNothing({ target: exhibitions.slug });
}

export async function runSeedCli(): Promise<void> {
  const db = createDb();
  try {
    await seedDatabase(db);
    console.log('Seed completed successfully.');
  } finally {
    await db.$client.end();
  }
}
