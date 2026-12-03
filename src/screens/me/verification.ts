import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';

export type RejectReason = 'blurry' | 'name_mismatch' | 'expired' | 'underage' | 'other';

export type Verification = {
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
  reject_reason: RejectReason | null;
  reviewed_at: string | null;
};

export const verificationQuery = queryOptions({
  queryKey: ['verification'],
  queryFn: async () => (await api<{ data: Verification | null }>('/me/verification')).data,
});
