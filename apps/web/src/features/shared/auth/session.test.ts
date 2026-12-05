import { mock } from 'bun:test';

let hookState: {
  data: { user: { role: string } } | null;
  isPending: boolean;
} = { data: null, isPending: false };

const getSessionMock = mock((_options?: unknown) =>
  Promise.resolve({ data: null }),
);

void mock.module('./client', () => ({
  authClient: {
    useSession: () => hookState,
    getSession: getSessionMock,
  },
}));

import { describe, expect, it } from 'bun:test';

import { renderHook } from '@testing-library/react';

import { getSession, useSessionRole } from './session';

describe('UseSessionRole', () => {
  it('returns undefined while loading', () => {
    hookState = { data: null, isPending: true };

    const { result } = renderHook(() => useSessionRole());
    expect(result.current).toBeUndefined();
  });

  it('returns null when anonymous', () => {
    hookState = { data: null, isPending: false };

    const { result } = renderHook(() => useSessionRole());
    expect(result.current).toBeNull();
  });

  it('returns the validated role', () => {
    hookState = { data: { user: { role: 'CURATOR' } }, isPending: false };

    const { result } = renderHook(() => useSessionRole());
    expect(result.current).toBe('CURATOR');
  });

  it('returns null for an unknown role', () => {
    hookState = { data: { user: { role: 'SUPERADMIN' } }, isPending: false };

    const { result } = renderHook(() => useSessionRole());
    expect(result.current).toBeNull();
  });
});

describe('getSession', () => {
  it('forwards the cookie header when present', async () => {
    getSessionMock.mockClear();

    await getSession(() => 'better-auth.session_token=abc');
    expect(getSessionMock).toHaveBeenCalledWith({
      fetchOptions: { headers: { cookie: 'better-auth.session_token=abc' } },
    });
  });

  it('calls authClient.getSession without fetchOptions when no cookie is present', async () => {
    getSessionMock.mockClear();

    await getSession(() => undefined);
    expect(getSessionMock).toHaveBeenCalledWith();
  });

  it('falls back cleanly outside a TanStack Start request', async () => {
    getSessionMock.mockClear();

    await getSession();
    expect(getSessionMock).toHaveBeenCalledWith();
  });
});
