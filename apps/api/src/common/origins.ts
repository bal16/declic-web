const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:3000';

/**
 * Parses comma-separated origins from APP_URL, stripping whitespace and
 * trailing slashes, and falls back to localhost when unset or blank.
 */
export function parseAllowedOrigins(
  raw: string | undefined = process.env.APP_URL,
): string[] {
  const origins = (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return origins.length > 0 ? origins : [DEFAULT_ALLOWED_ORIGIN];
}
