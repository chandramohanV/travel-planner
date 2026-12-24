// The errors of the API contract and the response each one becomes.
const STATUS_BY_CODE = {
  invalid: 400,
  not_signed_in: 401,
  wrong_passcode: 401,
  not_allowed: 403,
  not_found: 404,
  needs_confirmation: 409,
  link_closed: 410,
  too_many_attempts: 429,
  internal: 500,
  lookup_failed: 502,
  import_failed: 502,
} as const;

export type ErrorCode = keyof typeof STATUS_BY_CODE;

/** Thrown anywhere below a route; the message is shown to the person using the app. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

export function errorResponse({ code, message, field }: ApiError): Response {
  return Response.json({ error: { code, message, field } }, { status: STATUS_BY_CODE[code] });
}
