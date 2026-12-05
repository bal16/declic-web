import * as z from 'zod';

export const auditActionSchema = z.enum([
  'post.moderate',
  'post.withdraw',
  'post.retry',
  'curation.reorder',
  'comment.hide',
  'exhibition.phase_change',
  'feature_flag.toggle',
  'site_settings.update',
  'user.role_change',
]);
