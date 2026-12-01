export type ApiErrorKind = 'http' | 'server' | 'network';

export type FieldErrors = Record<string, unknown>;

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly code: string;
  readonly errors: FieldErrors;
  readonly retryAfter: number | null;

  constructor(init: {
    kind: ApiErrorKind;
    status: number;
    code: string;
    message: string;
    errors?: FieldErrors;
    retryAfter?: number | null;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.errors = init.errors ?? {};
    this.retryAfter = init.retryAfter ?? null;
  }
}

export function isApiError(value: unknown, code?: string): value is ApiError {
  return value instanceof ApiError && (code === undefined || value.code === code);
}

export function networkError() {
  return new ApiError({
    kind: 'network',
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'The request did not reach the server.',
  });
}

function seconds(value: unknown) {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number >= 0
    ? Math.ceil(number)
    : null;
}

export function errorFromResponse(status: number, body: unknown, retryAfterHeader: string | null) {
  const json = (typeof body === 'object' && body !== null ? body : {}) as {
    message?: unknown;
    code?: unknown;
    errors?: unknown;
  };
  const errors =
    typeof json.errors === 'object' && json.errors !== null ? (json.errors as FieldErrors) : {};
  return new ApiError({
    kind: status >= 500 ? 'server' : 'http',
    status,
    code: typeof json.code === 'string' ? json.code : status >= 500 ? 'SERVER_ERROR' : 'HTTP_ERROR',
    message: typeof json.message === 'string' ? json.message : `The server answered ${status}.`,
    errors,
    retryAfter: seconds(errors.retry_after) ?? seconds(retryAfterHeader),
  });
}
