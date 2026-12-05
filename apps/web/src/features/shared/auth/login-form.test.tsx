import { mock } from 'bun:test';

const socialCalls: Array<{ provider: string; callbackURL: string }> = [];

void mock.module('./client', () => ({
  authClient: {
    signIn: {
      social: (args: { provider: string; callbackURL: string }) => {
        socialCalls.push(args);
        return Promise.resolve();
      },
    },
  },
}));

import { beforeEach, describe, expect, it } from 'bun:test';

import { fireEvent, render } from '@testing-library/react';

import { LoginForm, getCallbackUrl } from './login-form';

describe('LoginForm', () => {
  beforeEach(() => {
    socialCalls.length = 0;
  });
  it('renders enabled provider buttons when client IDs are present', () => {
    const { getByRole, queryByText, unmount } = render(
      <LoginForm
        googleClientId="some-google-client-id"
        githubClientId="some-github-client-id"
      />,
    );
    try {
      const google = getByRole('button', { name: /Google/i });
      const github = getByRole('button', { name: /GitHub/i });
      expect(google).toBeDefined();
      expect(github).toBeDefined();
      expect(
        (google as HTMLButtonElement).disabled ||
          (github as HTMLButtonElement).disabled,
      ).toBe(false);
      expect(queryByText(/dinonaktifkan/i)).toBeNull();

      fireEvent.click(google);
      fireEvent.click(github);
      expect(socialCalls).toEqual([
        { provider: 'google', callbackURL: 'http://localhost:3000/' },
        { provider: 'github', callbackURL: 'http://localhost:3000/' },
      ]);
    } finally {
      unmount();
    }
  });

  it('renders disabled buttons and the banner when client IDs are empty', () => {
    const { getByRole, getByText, unmount } = render(
      <LoginForm googleClientId="" githubClientId="" />,
    );
    try {
      const google = getByRole('button', {
        name: /Google/i,
      }) as HTMLButtonElement;
      const github = getByRole('button', {
        name: /GitHub/i,
      }) as HTMLButtonElement;
      expect(google.disabled).toBe(true);
      expect(github.disabled).toBe(true);
      expect(google.title).not.toBe('');
      expect(github.title).not.toBe('');
      expect(getByText(/dinonaktifkan/i)).toBeDefined();
    } finally {
      unmount();
    }
  });
});

describe('getCallbackUrl', () => {
  it('resolves same-origin relative paths against window.location.origin', () => {
    expect(getCallbackUrl('/dashboard')).toBe(
      'http://localhost:3000/dashboard',
    );
  });

  it('falls back to same-origin root for external or protocol-relative paths', () => {
    expect(getCallbackUrl('//evil.com')).toBe('http://localhost:3000/');
    expect(getCallbackUrl('https://evil.com/steal')).toBe(
      'http://localhost:3000/',
    );
  });

  it('returns the raw path when origin is missing or non-HTTP', () => {
    expect(getCallbackUrl('/dashboard', null)).toBe('/dashboard');
    expect(getCallbackUrl('/dashboard', 'null')).toBe('/dashboard');
  });
});
