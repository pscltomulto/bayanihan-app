import type { QueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { renewCsrfToken } from '@/api/csrf';
import { isApiError } from '@/api/errors';
import { clearDrafts, discardDraft, discardOtherDrafts, loadDraft } from '@/post/draft';
import { forgetPosting, postingAs } from '@/post/sending';
import { forgetReports } from '@/trust/reported';
import { forgetUploads } from '@/post/uploads';
import { disconnectRealtime } from '@/realtime/connect';
import { forgetPosition } from '@/tasks/feed';
import { keepMoneyOf, moneyRecordsOf } from '@/wallet/attempts';
import { announceAccount } from './crossTab';
import { forgetDevice } from './keep';
import { leaveSignedOutNote } from './signedOutNote';
import { meQuery } from './session';
import { forgetVisit } from './visit';

// A post that may have gone through keeps its key until the sign-out is answered, so a failed
// sign-out never makes the poster send the same task again under a new key.
async function postInDoubt(user: string | undefined) {
  if (!user) return false;
  const draft = await loadDraft(user).catch(() => undefined);
  return draft?.attempt === 'sending' || draft?.attempt === 'unconfirmed';
}

// Everywhere ends every session and token of the account, this one too; what the phone forgets is the same.
export async function signOut(client: QueryClient, { everywhere = false } = {}) {
  const user = client.getQueryData(meQuery.queryKey)?.ulid;
  const keep = await postInDoubt(user);
  // The phone forgets first, so a sign-out that fails on the network still leaves nothing behind.
  forgetDevice();
  forgetVisit();
  // Nothing is recorded while the sign-out is on its way; the post itself is forgotten only once it is answered.
  postingAs(null);
  forgetUploads();
  forgetPosition();
  disconnectRealtime();
  // Money keys are never dropped here: Check again must still work after signing back in.
  await (keep ? discardOtherDrafts(user!) : clearDrafts(user && moneyRecordsOf(user))).catch(
    () => undefined,
  );
  await keepMoneyOf(user ?? null);
  let revoked = everywhere;
  try {
    await api(everywhere ? '/auth/tokens/revoke-all' : '/auth/token', {
      method: everywhere ? 'POST' : 'DELETE',
      signedOutIsAnswer: true,
    });
  } catch (error) {
    // A session that already ended is as signed out here as one ended now, but it could not end the others.
    if (!isApiError(error) || error.status !== 401) {
      postingAs(user ?? null);
      throw error;
    }
    revoked = false;
  }
  forgetPosting();
  forgetReports();
  if (keep) await discardDraft(user!).catch(() => undefined);
  await renewCsrfToken().catch(() => undefined);
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  leaveSignedOutNote(revoked ? 'everywhere' : everywhere ? 'onlyHere' : 'here');
  client.setQueryData(meQuery.queryKey, null);
  announceAccount(null);
}
