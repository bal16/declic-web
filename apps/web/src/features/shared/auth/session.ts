import { roleSchema } from '@declic/contracts';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import * as z from 'zod';

import { authClient } from './client';

export type Role = z.infer<typeof roleSchema>;

const getRequestCookieHeader = createIsomorphicFn()
  .server(() => {
    try {
      return getRequestHeader('cookie');
    } catch {
      // Outside a TanStack Start request (e.g. unit tests), no StartEvent exists.
      return undefined;
    }
  })
  .client(() => undefined);

/** Fetches the current session, forwarding the SSR cookie header when present. */
export async function getSession(
  readCookieHeader: () => string | undefined = getRequestCookieHeader,
) {
  const cookie = readCookieHeader();
  return cookie
    ? authClient.getSession({ fetchOptions: { headers: { cookie } } })
    : authClient.getSession();
}

export function useSessionRole(): Role | null | undefined {
  const { data, isPending } = authClient.useSession();
  if (isPending) return undefined;
  if (!data?.user) return null;

  const parsed = roleSchema.safeParse((data.user as { role?: unknown }).role);
  return parsed.success ? parsed.data : null;
}
