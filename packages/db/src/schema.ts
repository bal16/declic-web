import { createId } from '@paralleldrive/cuid2';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

export const postTypeEnum = pgEnum('post_type', ['SINGLE', 'SERIES']);
export const postStatusEnum = pgEnum('post_status', [
  'PROCESSING',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PUBLISHED',
  'UNPUBLISHED',
  'FAILED_PROCESSING',
]);
export const photoVariantEnum = pgEnum('photo_variant', [
  'thumbnail',
  'web',
  'lightbox',
]);
export const exhibitionPhaseEnum = pgEnum('exhibition_phase', [
  'PRE_EVENT',
  'LIVE',
  'ARCHIVED',
  'DRAFT',
]);
export const jobLogStatusEnum = pgEnum('job_log_status', [
  'running',
  'completed',
  'failed_retryable',
  'failed_terminal',
]);

export const exhibitions = pgTable(
  'exhibitions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).unique().notNull(),
    description: text('description'),
    phase: exhibitionPhaseEnum('phase').notNull().default('DRAFT'),
    posterS3Key: varchar('poster_s3_key', { length: 255 }),
    location: varchar('location', { length: 255 }),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('exhibitions_start_date_idx').on(t.startDate),
    index('exhibitions_end_date_idx').on(t.endDate),
    index('exhibitions_phase_idx').on(t.phase),
    index('exhibitions_slug_idx').on(t.slug),
    index('exhibitions_created_by_idx').on(t.createdBy),
    check(
      'exhibitions_end_after_start_check',
      sql`${t.endDate} > ${t.startDate}`,
    ),
  ],
);

export const posts = pgTable(
  'posts',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    exhibitionId: text('exhibition_id')
      .notNull()
      .references(() => exhibitions.id, { onDelete: 'restrict' }),
    photographerId: text('photographer_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    title: varchar('title', { length: 255 }).notNull(),
    caption: text('caption'),
    type: postTypeEnum('post_type').notNull(),
    status: postStatusEnum('post_status').notNull(),
    rejectionReason: text('rejection_reason'),
    displayOrder: varchar('display_order', { length: 255 }),
    likesCount: integer('likes_count').notNull().default(0),
    commentsCount: integer('comments_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('posts_exhibition_id_idx').on(t.exhibitionId),
    index('posts_status_idx').on(t.status),
    index('posts_gallery_idx').on(t.exhibitionId, t.status),
    index('posts_photographer_id_idx').on(t.photographerId),
    index('posts_created_at_idx').on(t.createdAt),
    index('posts_display_order_idx').on(t.displayOrder),
    index('posts_type_idx').on(t.type),
    index('posts_deleted_at_idx').on(t.deletedAt),
    index('posts_likes_count_idx').on(t.likesCount),
  ],
);

export const photoItems = pgTable(
  'photo_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    itemOrder: integer('item_order').notNull(),
    originalS3Key: varchar('original_s3_key', { length: 255 }).notNull(),
    blurhash: varchar('blurhash', { length: 255 }),
    exifMetadata: jsonb('exif_metadata'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex('photo_items_post_item_unique').on(t.postId, t.itemOrder),
    index('photo_items_post_id_idx').on(t.postId),
  ],
);

export const photoDerivatives = pgTable(
  'photo_derivatives',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    photoItemId: text('photo_item_id')
      .notNull()
      .references(() => photoItems.id, { onDelete: 'cascade' }),
    variant: photoVariantEnum('photo_variant').notNull(),
    s3Key: varchar('s3_key', { length: 255 }).notNull(),
    url: text('url').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  },
  (t) => [
    uniqueIndex('photo_derivatives_item_variant_unique').on(
      t.photoItemId,
      t.variant,
    ),
    index('photo_derivatives_photo_item_id_idx').on(t.photoItemId),
  ],
);

export const jobLogs = pgTable(
  'job_logs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    jobId: varchar('job_id', { length: 255 }).notNull(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    photoItemId: text('photo_item_id')
      .notNull()
      .references(() => photoItems.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    maxAttempts: integer('max_attempts').notNull(),
    status: jobLogStatusEnum('status').notNull(),
    errorName: varchar('error_name', { length: 255 }),
    errorMessage: text('error_message'),
    errorStack: text('error_stack'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('job_logs_job_id_idx').on(t.jobId),
    index('job_logs_post_id_idx').on(t.postId),
    index('job_logs_photo_item_id_idx').on(t.photoItemId),
    index('job_logs_status_idx').on(t.status),
    index('job_logs_created_at_idx').on(t.createdAt),
  ],
);

// export const photoItemsRelations = relations(photoItems, ({ one, many }) => ({
//   post: one(posts, {
//     fields: [photoItems.postId],
//     references: [posts.id],
//   }),
//   photoDerivatives: many(photoDerivatives),
// }));

// export const photoDerivativesRelations = relations(
//   photoDerivatives,
//   ({ one }) => ({
//     photoItem: one(photoItems, {
//       fields: [photoDerivatives.photoItemId],
//       references: [photoItems.id],
//     }),
//   }),
// );

// export const postsContainsRelations = relations(posts, ({ many }) => ({
//   photoItems: many(photoItems),
// }));

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: varchar('role', { length: 255 }).notNull().default('VIEWER'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  ipAddress: varchar('ip_address', { length: 255 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: varchar('provider_id', { length: 255 }).notNull(),
  idToken: text('id_token'),
  refreshToken: text('refresh_token'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
    withTimezone: true,
  }),
  scope: text('scope'),
  password: text('password'),
  accessToken: text('access_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', {
    withTimezone: true,
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: varchar('identifier', { length: 255 }).notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    adminId: text('admin_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: text('target_id'),
    payload: jsonb('payload'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('admin_audit_logs_action_created_at_idx').on(t.action, t.createdAt),
    index('admin_audit_logs_target_id_created_at_idx').on(
      t.targetId,
      t.createdAt,
    ),
  ],
);

export const likes = pgTable(
  'likes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.postId] }),
    index('likes_post_id_idx').on(t.postId),
  ],
);

export const comments = pgTable(
  'comments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => comments.id, {
      onDelete: 'set null',
    }),
    content: text('content').notNull(),
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('comments_post_id_idx').on(t.postId),
    index('comments_user_id_idx').on(t.userId),
    index('comments_parent_id_idx').on(t.parentId),
    index('comments_post_visible_idx').on(
      t.postId,
      t.isHidden,
      t.deletedAt,
      t.createdAt,
    ),
  ],
);

export const featureFlags = pgTable('feature_flags', {
  key: varchar('key', { length: 100 }).primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  updatedBy: text('updated_by').references(() => user.id, {
    onDelete: 'set null',
  }),
});

export const siteSettings = pgTable(
  'site_settings',
  {
    id: integer('id').primaryKey().default(1),
    siteTitle: varchar('site_title', { length: 255 })
      .notNull()
      .default('Déclic'),
    siteDescription: text('site_description'),
    maxSeriesSize: integer('max_series_size').notNull().default(10),
    maintenanceMode: boolean('maintenance_mode').notNull().default(false),
    contactEmail: varchar('contact_email', { length: 255 }),
    instagramUrl: varchar('instagram_url', { length: 255 }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    updatedBy: text('updated_by').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    check('site_settings_singleton_check', sql`${t.id} = 1`),
    check(
      'site_settings_max_series_size_check',
      sql`${t.maxSeriesSize} BETWEEN 1 AND 20`,
    ),
  ],
);
