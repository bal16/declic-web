import { defineRelations } from 'drizzle-orm';

import * as schemas from './schema';

export const relations = defineRelations(schemas, (r) => ({
  user: {
    exhibitions: r.many.exhibitions(),
    posts: r.many.posts(),
    likes: r.many.likes(),
    comments: r.many.comments(),
  },
  exhibitions: {
    creator: r.one.user({
      from: r.exhibitions.createdBy,
      to: r.user.id,
    }),
    posts: r.many.posts(),
  },
  posts: {
    exhibition: r.one.exhibitions({
      from: r.posts.exhibitionId,
      to: r.exhibitions.id,
    }),
    photographer: r.one.user({
      from: r.posts.photographerId,
      to: r.user.id,
    }),
    photoItems: r.many.photoItems(),
    likes: r.many.likes(),
    comments: r.many.comments(),
  },
  photoItems: {
    post: r.one.posts({
      from: r.photoItems.postId,
      to: r.posts.id,
    }),
    photoDerivatives: r.many.photoDerivatives(),
    jobLogs: r.many.jobLogs(),
  },
  photoDerivatives: {
    photoItem: r.one.photoItems({
      from: r.photoDerivatives.photoItemId,
      to: r.photoItems.id,
    }),
  },
  jobLogs: {
    post: r.one.posts({
      from: r.jobLogs.postId,
      to: r.posts.id,
    }),
    photoItem: r.one.photoItems({
      from: r.jobLogs.photoItemId,
      to: r.photoItems.id,
    }),
  },
  likes: {
    user: r.one.user({
      from: r.likes.userId,
      to: r.user.id,
    }),
    post: r.one.posts({
      from: r.likes.postId,
      to: r.posts.id,
    }),
  },
  comments: {
    post: r.one.posts({
      from: r.comments.postId,
      to: r.posts.id,
    }),
    user: r.one.user({
      from: r.comments.userId,
      to: r.user.id,
    }),
    parent: r.one.comments({
      from: r.comments.parentId,
      to: r.comments.id,
    }),
  },
  featureFlags: {
    updatedByUser: r.one.user({
      from: r.featureFlags.updatedBy,
      to: r.user.id,
    }),
  },
  siteSettings: {
    updatedByUser: r.one.user({
      from: r.siteSettings.updatedBy,
      to: r.user.id,
    }),
  },
}));

// export const

// export const photoItemsRelations = defineRelations(photoItems, ({ one, many }) => ({
//   post: one(posts, {
//     fields: [photoItems.postId],
//     references: [posts.id],
//   }),
//   photoDerivatives: many(photoDerivatives),
// }));

// export const photoDerivativesRelations = defineRelations(
//   photoDerivatives,
//   ({ one }) => ({
//     photoItem: one(photoItems, {
//       fields: [photoDerivatives.photoItemId],
//       references: [photoItems.id],
//     }),
//   }),
// );

// export const postsContainsRelations = defineRelations(posts, ({ many }) => ({
//   photoItems: many(photoItems),
// }));
