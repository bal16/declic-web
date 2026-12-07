import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import { photoDerivatives, photoItems, posts } from '@declic/db';
import { eq } from 'drizzle-orm';

import {
  givenPhotoItem,
  givenProcessingPost,
  givenReadyFrame,
} from '../../test/factories/post.factory';
import { newTestDb } from '../../test/helpers/db';

// Repository against in-memory PGlite (real PG engine, no TCP/compose):
// real migration + real SQL, CI-safe. S3 I/O stays in the compose-backed
// e2e tier (test/e2e/pipeline.e2e.test.ts).
describe('FrameRepository (pglite)', () => {
  let client: Awaited<ReturnType<typeof newTestDb>>['client'];
  let db: Awaited<ReturnType<typeof newTestDb>>['db'];
  let repo: Awaited<ReturnType<typeof newTestDb>>['frameRepo'];

  beforeAll(async () => {
    const ctx = await newTestDb();
    client = ctx.client;
    db = ctx.db;
    repo = ctx.frameRepo;
  });

  afterAll(async () => {
    await client.close();
  });

  it('markFrameReady stores blurhash, exifMetadata, and derivatives', async () => {
    const postId = await givenProcessingPost(db);
    const itemId = await givenPhotoItem(db, postId);
    await givenReadyFrame(repo, itemId, {
      exifMetadata: { Make: 'Fujifilm', Model: 'X-T5', ISO: 400 },
    });

    const items = await db
      .select({
        blurhash: photoItems.blurhash,
        exifMetadata: photoItems.exifMetadata,
      })
      .from(photoItems)
      .where(eq(photoItems.id, itemId));
    expect(items[0].blurhash).toBe('LEHV6nWB2yk8pyo0adR*');
    expect(items[0].exifMetadata).toEqual({
      Make: 'Fujifilm',
      Model: 'X-T5',
      ISO: 400,
    });

    const derivs = await db
      .select()
      .from(photoDerivatives)
      .where(eq(photoDerivatives.photoItemId, itemId));
    expect(derivs).toHaveLength(3);
  });

  it('markFrameReady is idempotent on retry and updates existing derivatives', async () => {
    const postId = await givenProcessingPost(db);
    const itemId = await givenPhotoItem(db, postId);
    await givenReadyFrame(repo, itemId);
    await givenReadyFrame(repo, itemId, {
      blurhash: 'UPDATED_HASH',
      derivatives: [
        {
          variant: 'thumbnail',
          s3Key: `derivatives/${itemId}/thumb.webp`,
          url: `http://cdn/derivatives/${itemId}/thumb.webp`,
          width: 300,
          height: 400,
          sizeBytes: 99,
        },
        {
          variant: 'web',
          s3Key: `derivatives/${itemId}/web.webp`,
          url: `http://cdn/derivatives/${itemId}/web.webp`,
          width: 900,
          height: 1200,
          sizeBytes: 199,
        },
        {
          variant: 'lightbox',
          s3Key: `derivatives/${itemId}/lightbox.webp`,
          url: `http://cdn/derivatives/${itemId}/lightbox.webp`,
          width: 1200,
          height: 1600,
          sizeBytes: 299,
        },
      ],
    });

    const derivs = await db
      .select()
      .from(photoDerivatives)
      .where(eq(photoDerivatives.photoItemId, itemId));
    expect(derivs).toHaveLength(3);
    const thumb = derivs.find((d) => d.variant === 'thumbnail');
    expect(thumb?.url).toBe(`http://cdn/derivatives/${itemId}/thumb.webp`);
    expect(thumb?.width).toBe(300);
    expect(thumb?.sizeBytes).toBe(99);
  });

  it('skips promotion when a frame has fewer than 3 derivatives', async () => {
    const postId = await givenProcessingPost(db);
    const itemId = await givenPhotoItem(db, postId);
    await givenReadyFrame(repo, itemId, {
      derivatives: [
        {
          variant: 'web',
          s3Key: `derivatives/${itemId}/web.webp`,
          url: `http://x/derivatives/${itemId}/web.webp`,
          width: 1200,
          height: 900,
          sizeBytes: 20,
        },
      ],
    });

    expect(await repo.tryPromoteToPending(postId)).toBe(false);
    const rows = await db
      .select({ status: posts.status })
      .from(posts)
      .where(eq(posts.id, postId));
    expect(rows[0].status).toBe('PROCESSING');
  });

  it('promotes when all frames have blurhash and all 3 derivatives', async () => {
    const postId = await givenProcessingPost(db);
    const itemId = await givenPhotoItem(db, postId);
    await givenReadyFrame(repo, itemId);

    expect(await repo.tryPromoteToPending(postId)).toBe(true);
    const rows = await db
      .select({ status: posts.status })
      .from(posts)
      .where(eq(posts.id, postId));
    expect(rows[0].status).toBe('PENDING');
  });

  it('skips promotion while a frame is still processing', async () => {
    const postId = await givenProcessingPost(db);
    await givenPhotoItem(db, postId);

    expect(await repo.tryPromoteToPending(postId)).toBe(false);
    const rows = await db
      .select({ status: posts.status })
      .from(posts)
      .where(eq(posts.id, postId));
    expect(rows[0].status).toBe('PROCESSING');
  });

  it('marks terminal failure', async () => {
    const postId = await givenProcessingPost(db);
    await givenPhotoItem(db, postId);

    await repo.markPostFailed(postId);
    const rows = await db
      .select({ status: posts.status })
      .from(posts)
      .where(eq(posts.id, postId));
    expect(rows[0].status).toBe('FAILED_PROCESSING');
  });

  it('isFrameActive returns true for active frames and false for missing or withdrawn posts', async () => {
    const postId = await givenProcessingPost(db);
    const itemId = await givenPhotoItem(db, postId);

    expect(await repo.isFrameActive(postId, itemId)).toBe(true);
    expect(await repo.isFrameActive(postId, 'missing-item')).toBe(false);

    await db
      .update(posts)
      .set({ deletedAt: new Date() })
      .where(eq(posts.id, postId));
    expect(await repo.isFrameActive(postId, itemId)).toBe(false);
  });
});
