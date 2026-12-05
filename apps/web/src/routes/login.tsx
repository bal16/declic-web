import { createFileRoute, redirect } from '@tanstack/react-router';

import { LoginForm } from '@/features/shared/auth/login-form';
import { getSession } from '@/features/shared/auth/session';

export const Route = createFileRoute('/login')({
  beforeLoad: async () => {
    try {
      const { data } = await getSession();
      if (data?.user) {
        throw redirect({ to: '/' });
      }
    } catch (err) {
      // Swallowing is intentional: redirect() throws a Response (rethrown
      // above); anything else means offline — render login instead of a 500.
      if (err instanceof Response) throw err;
    }
  },
  component: () => <LoginForm />,
});
