// The one place that talks to the server. Expected failures come back as results, never as exceptions.
import { GUEST_SCHEME } from '../../../shared/share';
export type ApiError = { code: string; message: string; field?: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const NOT_SIGNED_IN = 'not_signed_in';
const LINK_CLOSED = 'link_closed';
/** A weak signal can leave a request hanging; reading and ticking are safe to give up on and repeat. */
const PATIENCE_MS = 8000;
const UNREACHABLE: ApiError = {
  code: 'unreachable',
  message: 'This needs a connection. Check yours and try again.',
};
const UNEXPECTED: ApiError = { code: 'unexpected', message: 'Something went wrong. Please try again.' };

const signedOutListeners = new Set<() => void>();

export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

const linkClosedListeners = new Set<(error: ApiError) => void>();

export function onLinkClosed(listener: (error: ApiError) => void): () => void {
  linkClosedListeners.add(listener);
  return () => void linkClosedListeners.delete(listener);
}

/**
 * A tab is one person for as long as it is open: the owner, known by the session cookie, or the guest of
 * one link. A guest's requests carry the token and never the cookie.
 */
let guestToken: string | null = null;

export function actAsGuest(token: string): void {
  guestToken = token;
}

function headersFor(body: unknown): HeadersInit {
  return {
    ...(body !== undefined && { 'Content-Type': 'application/json' }),
    ...(guestToken && { Authorization: `${GUEST_SCHEME} ${guestToken}` }),
  };
}

function isErrorBody(body: unknown): body is { error: ApiError } {
  return typeof body === 'object' && body !== null && 'error' in body;
}

type RequestOptions = { isRepeatable?: boolean };

export async function request<T>(
  method: Method,
  path: string,
  body?: unknown,
  { isRepeatable = method === 'GET' }: RequestOptions = {},
): Promise<Result<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: headersFor(body),
      credentials: guestToken ? 'omit' : 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: isRepeatable ? AbortSignal.timeout(PATIENCE_MS) : undefined,
    });
    return outcome<T>(response.status, await response.text());
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}

/** Reads an answer of the server and lets the app know when the session or the link is over. */
function outcome<T>(status: number, text: string): Result<T> {
  const payload: unknown = text ? JSON.parse(text) : undefined;
  // The server is trusted to answer in the shapes of docs/architecture.md.
  if (status >= 200 && status < 300) return { ok: true, data: payload as T };
  const error = isErrorBody(payload) ? payload.error : UNEXPECTED;
  if (error.code === NOT_SIGNED_IN) signedOutListeners.forEach((listener) => listener());
  if (error.code === LINK_CLOSED) linkClosedListeners.forEach((listener) => listener(error));
  return { ok: false, error };
}

/** Sends a file as the body. XMLHttpRequest, because fetch cannot say how far an upload is. */
export function upload<T>(path: string, file: Blob, onProgress: (share: number) => void): Promise<Result<T>> {
  return new Promise((resolve) => {
    const sending = new XMLHttpRequest();
    sending.open('POST', path);
    for (const [name, value] of Object.entries(headersFor(undefined))) sending.setRequestHeader(name, value);
    sending.withCredentials = !guestToken;
    sending.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    const unreachable = () => resolve({ ok: false, error: UNREACHABLE });
    sending.onerror = unreachable;
    sending.onload = () => {
      try {
        resolve(outcome<T>(sending.status, sending.responseText));
      } catch {
        unreachable();
      }
    };
    sending.send(file);
  });
}

/** Sends a small picture as the body. Given up on after a while, as nothing depends on it. */
export async function putPicture<T>(path: string, picture: Blob): Promise<Result<T>> {
  try {
    const response = await fetch(path, {
      method: 'PUT',
      headers: { ...headersFor(undefined), 'Content-Type': picture.type },
      credentials: guestToken ? 'omit' : 'same-origin',
      body: picture,
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    return outcome<T>(response.status, await response.text());
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}

/** A file behind a guest link: a plain link cannot carry the token, so it is fetched first. */
export async function download(path: string): Promise<Result<Blob>> {
  try {
    const response = await fetch(path, { headers: headersFor(undefined), credentials: 'omit' });
    if (!response.ok) return outcome<Blob>(response.status, await response.text());
    return { ok: true, data: await response.blob() };
  } catch {
    return { ok: false, error: UNREACHABLE };
  }
}
