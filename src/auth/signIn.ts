import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { setCsrfToken } from '@/api/csrf';
import type { SignedIn } from '@/api/types';
import { syncLanguageAfterSignIn } from '@/i18n';
import { localPhone } from '@/screens/auth/phone';
import { landAfterSignIn } from './guards';
import { keepPhone, rememberSignedIn } from './keep';
import { meQuery } from './session';

export async function verifyCode(digits: string, code: string) {
  return (
    await api<{ data: SignedIn }>('/auth/otp/verify', {
      method: 'POST',
      body: { phone: localPhone(digits), code },
    })
  ).data;
}

export async function completeSignIn(client: QueryClient, digits: string, signedIn: SignedIn) {
  setCsrfToken(signedIn.csrf_token);
  keepPhone(digits);
  rememberSignedIn();
  const { user } = signedIn;
  landAfterSignIn(signedIn.is_new ? '/start' : user.missing.length > 0 ? '/first-run' : '/');
  await client.cancelQueries({ queryKey: meQuery.queryKey });
  client.setQueryData(meQuery.queryKey, user);
  void syncLanguageAfterSignIn(user).catch(() => undefined);
}
