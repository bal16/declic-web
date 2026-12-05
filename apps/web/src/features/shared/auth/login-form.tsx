import { Button } from '@/components/ui/button';
import { getGoogleClientId, getGithubClientId } from '@/lib/env';
import { t } from '@/lib/i18n/id';

import { authClient } from './client';

interface LoginFormProps {
  // Injected by tests. Defaults to the build-time VITE_* values so call
  // sites stay unchanged; never mock '@/lib/env' (process-global in Bun).
  googleClientId?: string;
  githubClientId?: string;
}

/** Resolves a same-origin callback URL for Better Auth OAuth redirects. */
export function getCallbackUrl(
  path = '/',
  origin: string | null = typeof window !== 'undefined'
    ? (window.location?.origin ?? null)
    : null,
): string {
  if (typeof origin === 'string' && origin.startsWith('http')) {
    try {
      const url = new URL(path, origin);
      if (url.origin === origin) {
        return url.toString();
      }
    } catch {
      // Invalid URL syntax falls back to same-origin root below.
    }
    return new URL('/', origin).toString();
  }
  return path;
}

export function LoginForm({
  googleClientId,
  githubClientId,
}: LoginFormProps = {}) {
  const googleId = googleClientId ?? getGoogleClientId();
  const githubId = githubClientId ?? getGithubClientId();

  const isBothDisabled = !googleId && !githubId;
  const handleSocialLogin = (provider: 'google' | 'github') => {
    // Fire-and-forget: sign-in navigates away on success; surface
    // failures via a follow-up (login error UI is tracked separately).
    void authClient.signIn.social({
      provider,
      callbackURL: getCallbackUrl('/'),
    });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6 rounded-lg border p-6 shadow-sm">
        {/* Banner jika login dinonaktifkan (kedua client ID kosong) */}
        {isBothDisabled && (
          <div className="rounded bg-yellow-100 p-3 text-sm text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200">
            {t('login', 'disabledBanner')}
          </div>
        )}

        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">{t('login', 'title')}</h1>
          <p className="text-sm text-gray-500">{t('login', 'hint')}</p>
        </div>

        <div className="flex flex-col gap-4">
          {/* Tombol Google */}
          <Button
            onClick={() => handleSocialLogin('google')}
            disabled={!googleId}
            title={
              !googleId
                ? t('login', 'providerDisabled').replace('{provider}', 'Google')
                : undefined
            }
            className="w-full"
          >
            {t('login', 'google')}
          </Button>

          {/* Tombol GitHub */}
          <Button
            onClick={() => handleSocialLogin('github')}
            disabled={!githubId}
            title={
              !githubId
                ? t('login', 'providerDisabled').replace('{provider}', 'GitHub')
                : undefined
            }
            className="w-full"
          >
            {t('login', 'github')}
          </Button>
        </div>
      </div>
    </div>
  );
}
