import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { setCsrfToken } from '@/api/csrf';
import type { SignedIn } from '@/api/types';
import { adoptShownLanguage, syncLanguageAfterSignIn } from '@/i18n';
import { discardOtherDrafts } from '@/post/draft';
import { keepMoneyOf } from '@/wallet/attempts';
import { forgetPosting, postingAs } from '@/post/sending';
import { forgetReports } from '@/trust/reported';
import { forgetUploads } from '@/post/uploads';
import { localPhone } from '@/screens/auth/phone';
import { announceAccount } from './crossTab';
import { landAfterSignIn, landingFor } from './guards';
import { keepPhone, keepSignInTime, rememberSignedIn } from './keep';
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
  keepSignInTime();
  const { user } = signedIn;
  if (signedIn.is_new) adoptShownLanguage();
  // A post or uploads still running belong to whoever was here before.
  forgetPosting();
  forgetUploads();
  forgetReports();
  postingAs(user.ulid);
  // A shared phone must not show one account's draft, photos or pin to the next.
  await discardOtherDrafts(user.ulid).catch(() => undefined);
  await keepMoneyOf(user.ulid);
  landAfterSignIn(landingFor(user));
  await client.cancelQueries({ queryKey: meQuery.queryKey });
  client.setQueryData(meQuery.queryKey, user);
  announceAccount(user.ulid);
  void syncLanguageAfterSignIn(user, client).catch(() => undefined);
}
