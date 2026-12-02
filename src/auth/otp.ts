import { api } from '@/api/client';
import { deviceId } from '@/api/device';
import type { OtpRequested } from '@/api/types';
import { localPhone } from '@/screens/auth/phone';

export type CodeSent = { phone: string; expiresIn: number; resendIn: number; sentAt: number };

export async function requestCode(digits: string): Promise<CodeSent> {
  const { data } = await api<{ data: OtpRequested }>('/auth/otp/request', {
    method: 'POST',
    body: { phone: localPhone(digits) },
    headers: { 'X-Device-Id': deviceId() },
  });
  return {
    phone: digits,
    expiresIn: data.expires_in,
    resendIn: data.resend_in,
    sentAt: Date.now(),
  };
}
