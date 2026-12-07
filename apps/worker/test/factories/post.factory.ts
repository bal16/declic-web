import { type Db, exhibitions, photoItems, posts, user } from '@declic/db';
import { createId } from '@paralleldrive/cuid2';

import type { SanitizedExif } from '@/image-processing/exif.service';
import type {
  DerivativeInput,
  FrameRepository,
} from '@/image-processing/frame.repository';

import type { PgTestDb } from '../helpers/db';

export async function givenUser(
  db: PgTestDb | Db,
  overrides?: { id?: string; name?: string; email?: string },
): Promise<string> {
  const id = overrides?.id ?? createId();
  const row = {
    id,
    name: overrides?.name ?? 'Test User',
    email: overrides?.email ?? `${id}@example.com`,
  };
  await ('insert' in db ? db.insert(user).values(row) : Promise.resolve());
  return id;
}

export async function givenProcessingPost(
  db: PgTestDb,
  overrides?: { id?: string },
): Promise<string> {
  const userId = await givenUser(db);

  const exhibitionId = createId();
  await db.insert(exhibitions).values({
    id: exhibitionId,
    title: 'Test Exhibition',
    slug: `test-${exhibitionId}`,
    phase: 'LIVE',
    startDate: new Date(),
    endDate: new Date(Date.now() + 86400000),
    createdBy: userId,
  });

  const postId = overrides?.id ?? `test-${createId()}`;
  await db.insert(posts).values({
    id: postId,
    exhibitionId,
    photographerId: userId,
    title: 'test',
    type: 'SINGLE',
    status: 'PROCESSING',
  });
  return postId;
}

export async function givenPhotoItem(
  db: PgTestDb,
  postId: string,
  overrides?: { id?: string; s3Key?: string; itemOrder?: number },
): Promise<string> {
  const id = overrides?.id ?? `test-${createId()}`;
  await db.insert(photoItems).values({
    id,
    postId,
    itemOrder: overrides?.itemOrder ?? 0,
    originalS3Key: overrides?.s3Key ?? `raw-uploads/${id}.jpg`,
  });
  return id;
}

export function defaultDerivativesFor(itemId: string): DerivativeInput[] {
  return [
    {
      variant: 'thumbnail',
      s3Key: `derivatives/${itemId}/thumb.webp`,
      url: `http://x/derivatives/${itemId}/thumb.webp`,
      width: 400,
      height: 300,
      sizeBytes: 10,
    },
    {
      variant: 'web',
      s3Key: `derivatives/${itemId}/web.webp`,
      url: `http://x/derivatives/${itemId}/web.webp`,
      width: 1200,
      height: 900,
      sizeBytes: 20,
    },
    {
      variant: 'lightbox',
      s3Key: `derivatives/${itemId}/lightbox.webp`,
      url: `http://x/derivatives/${itemId}/lightbox.webp`,
      width: 2048,
      height: 1536,
      sizeBytes: 30,
    },
  ];
}

export async function givenReadyFrame(
  repo: FrameRepository,
  itemId: string,
  overrides?: {
    blurhash?: string;
    exifMetadata?: SanitizedExif | null;
    derivatives?: DerivativeInput[];
  },
): Promise<void> {
  await repo.markFrameReady({
    photoItemId: itemId,
    blurhash: overrides?.blurhash ?? 'LEHV6nWB2yk8pyo0adR*',
    exifMetadata: overrides?.exifMetadata ?? null,
    derivatives: overrides?.derivatives ?? defaultDerivativesFor(itemId),
  });
}
