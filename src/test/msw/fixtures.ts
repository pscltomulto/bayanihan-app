// Examples copied from ../bayanihan-api/docs/api/openapi.yaml; keep them in step with it.
import type { Barangay, Category, Me, OtpRequested } from '@/api/types';

export const csrfToken = 'Jx4Q0nV9mT2bR7wL5cY8eK1sH6uA3dF0gP9zN4oI';

export const meExample: Me = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6T',
  phone: '+639XXXXXXXXX',
  display_name: 'Maria Santos',
  photo_url:
    'http://localhost:8000/storage/users/01JB3X5V8Y2K4M6N8P0Q2R4S6T/k3J9xQ2mP7vR4tY8wZ1aB5cD6eF0gH2iJ4kL6mN8.jpg',
  bio: 'Laundry and house cleaning, Poblacion area.',
  language: 'fil',
  barangay: { key: 'poblacion-1', name: 'Poblacion 1' },
  tier: 1,
  status: 'active',
  suspended_reason: null,
  profile_complete: true,
  missing: [],
  skills: [{ key: 'laundry', label: 'Paglalaba' }],
  reverify_required: false,
  can_post: true,
  post_blocked_reason: null,
  verification: { status: 'pending' },
  stats: { rating_avg: '0.0', rating_count: 0, tasks_done: 0, tasks_posted: 0, standing: 100 },
  consent: {
    required: false,
    terms_version: '2026-12-01',
    privacy_version: '2026-12-01',
    accepted_at: '2026-10-23T05:13:00Z',
  },
  created_at: '2026-10-23T05:12:00Z',
};

export const newUserExample: Me = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6T',
  phone: '+639XXXXXXXXX',
  display_name: null,
  photo_url: null,
  bio: null,
  language: 'fil',
  barangay: null,
  tier: 0,
  status: 'active',
  suspended_reason: null,
  profile_complete: false,
  missing: ['display_name', 'photo', 'barangay', 'bio'],
  skills: [],
  reverify_required: false,
  can_post: false,
  post_blocked_reason: 'consent_required',
  verification: null,
  stats: { rating_avg: '0.0', rating_count: 0, tasks_done: 0, tasks_posted: 0, standing: 100 },
  consent: {
    required: true,
    terms_version: '2026-12-01',
    privacy_version: '2026-12-01',
    accepted_at: null,
  },
  created_at: '2026-10-23T05:12:00Z',
};

export const consentedNewUser: Me = {
  ...newUserExample,
  post_blocked_reason: 'tier_too_low',
  consent: { ...newUserExample.consent, required: false, accepted_at: '2026-12-03T01:14:00Z' },
};

export const barangaysExample: Barangay[] = [
  { key: 'bagacay', name: 'Bagacay' },
  { key: 'bajumpandan', name: 'Bajumpandan' },
  { key: 'calindagan', name: 'Calindagan' },
  { key: 'candau-ay', name: 'Candau-ay' },
  { key: 'piapi', name: 'Piapi' },
  { key: 'poblacion-1', name: 'Poblacion 1' },
];

export const categoriesExample: Category[] = [
  { key: 'house_cleaning', label: 'House cleaning', icon: 'cleaning_services' },
  { key: 'laundry', label: 'Laundry', icon: 'local_laundry_service' },
  { key: 'gardening', label: 'Gardening', icon: 'yard' },
  { key: 'car_wash', label: 'Car wash', icon: 'local_car_wash' },
  { key: 'plumbing', label: 'Plumbing', icon: 'plumbing' },
  { key: 'repairs', label: 'Repairs', icon: 'handyman' },
  { key: 'errands_delivery', label: 'Errands and delivery', icon: 'delivery_dining' },
  { key: 'tutoring', label: 'Tutoring', icon: 'school' },
  { key: 'others', label: 'Others', icon: 'more_horiz' },
];

export const otpRequested: OtpRequested = { expires_in: 300, resend_in: 60 };

export const verificationPending = {
  status: 'pending',
  submitted_at: '2026-10-23T05:12:00Z',
  reject_reason: null,
  reviewed_at: null,
};

export const verificationRejected = {
  status: 'rejected',
  submitted_at: '2026-10-22T05:12:00Z',
  reject_reason: 'blurry',
  reviewed_at: '2026-10-23T01:30:00Z',
};

export const skillsExample = [
  { key: 'laundry', label: 'Paglalaba' },
  { key: 'errands', label: 'Utos' },
];

export const errors = {
  unauthenticated: { message: 'Unauthenticated.', code: 'UNAUTHENTICATED', errors: {} },
  pageExpired: { message: 'Page expired.', code: 'PAGE_EXPIRED', errors: {} },
  notWebApp: {
    message: 'This request does not come from the web app.',
    code: 'NOT_A_WEB_APP_ORIGIN',
    errors: {},
  },
  tooMany: {
    message: 'Too many requests.',
    code: 'TOO_MANY_REQUESTS',
    errors: { retry_after: 60 },
  },
  phoneInvalid: {
    message: 'Enter a Philippine mobile number, e.g. 09XXXXXXXXX.',
    code: 'VALIDATION_FAILED',
    errors: { phone: ['Enter a Philippine mobile number, e.g. 09XXXXXXXXX.'] },
  },
  otpInvalid: {
    message: 'That code is not right.',
    code: 'OTP_INVALID',
    errors: { attempts_left: 3 },
  },
  otpExpired: {
    message: 'That code has expired. Request a new one.',
    code: 'OTP_EXPIRED',
    errors: {},
  },
  otpLocked: {
    message: 'Too many wrong codes. Request a new one.',
    code: 'OTP_LOCKED',
    errors: { retry_after: 240 },
  },
  accountClosed: { message: 'This account is closed.', code: 'ACCOUNT_CLOSED', errors: {} },
  accountSuspended: {
    message: 'This account is suspended.',
    code: 'ACCOUNT_SUSPENDED',
    errors: {},
  },
  nameTooShort: {
    message: 'The display name field must be at least 2 characters.',
    code: 'VALIDATION_FAILED',
    errors: { display_name: ['The display name field must be at least 2 characters.'] },
  },
  photoType: {
    message: 'The photo field must be a file of type: jpg, jpeg, png, webp.',
    code: 'VALIDATION_FAILED',
    errors: { photo: ['The photo field must be a file of type: jpg, jpeg, png, webp.'] },
  },
  tierTooLow: {
    message: 'Your account tier does not allow this yet.',
    code: 'TIER_TOO_LOW',
    errors: {},
  },
  consentRequired: {
    message: 'Accept the Terms of Service and Privacy notice to continue.',
    code: 'CONSENT_REQUIRED',
    errors: {},
  },
  termsOutdated: {
    message: 'These terms have been updated. Reload and read them again.',
    code: 'VALIDATION_FAILED',
    errors: { terms_version: ['These terms have been updated. Reload and read them again.'] },
  },
  idConsentMissing: {
    message: 'The ID consent is required.',
    code: 'VALIDATION_FAILED',
    errors: { id_consent_version: ['The ID consent is required.'] },
  },
  verificationPending: {
    message: 'Your ID is already waiting for review.',
    code: 'VERIFICATION_PENDING',
    errors: {},
  },
};
