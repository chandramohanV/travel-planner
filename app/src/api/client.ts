// The one place that talks to the server. Expected failures come back as results, never as exceptions.
export type ApiError = { code: string; message: string; field?: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const NOT_SIGNED_IN = 'not_signed_in';
const UNREACHABLE: ApiError = {
  code: 'unreachable',
  message: 'Could not reach the server. Check your connection and try again.',
};
const UNEXPECTED: ApiError = { code: 'unexpected', message: 'Something went wrong. Please try again.' };

const signedOutListeners = new Set<() => void>();

export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

function isErrorBody(body: unknown): body is { error: ApiError } {
  return typeof body === 'object' && body !== null && 'error' in body;
}

export async function request<T>(method: Method, path: string, body?: unknown): Promise<Result<T>> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    payload = text ? JSON.parse(text) : undefined;
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
  // The server is trusted to answer in the shapes of docs/architecture.md.
  if (response.ok) return { ok: true, data: payload as T };
  const error = isErrorBody(payload) ? payload.error : UNEXPECTED;
  if (error.code === NOT_SIGNED_IN) signedOutListeners.forEach((listener) => listener());
  return { ok: false, error };
}
