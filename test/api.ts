// Helpers for calling the API in tests.
import { env } from 'cloudflare:test';
import type { Dependencies, Env } from '../worker/env';
import { createApp } from '../worker/index';
import type { NewStop, Trip } from '../shared/trip';

export const ORIGIN = 'https://planner.test';
export const PASSCODE = 'test-passcode-long-enough';
export const testEnv: Env = { DB: env.DB, FILES: env.FILES, OWNER_PASSCODE: PASSCODE };

export type CallOptions = {
  body?: unknown;
  rawBody?: string | Uint8Array<ArrayBuffer>;
  cookie?: string;
  headers?: Record<string, string>;
  env?: Env;
  dependencies?: Partial<Dependencies>;
};

export async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const app = createApp({
    fetch: () => Promise.reject(new Error('Tests must not use the network.')),
    now: () => new Date(),
    ...options.dependencies,
  });
  const headers = new Headers(options.headers);
  if (options.cookie) headers.set('Cookie', options.cookie);
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  return app.request(`${ORIGIN}${path}`, { method, headers, body }, options.env ?? testEnv);
}

export async function resetDatabase(): Promise<void> {
  const tables = [
    'trips',
    'sessions',
    'sign_in_attempts',
    'instruction_lists',
    'push_subscriptions',
    'job_state',
    'import_counts',
  ];
  await env.DB.batch(tables.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  const { objects } = await env.FILES.list();
  if (objects.length > 0) await env.FILES.delete(objects.map(({ key }) => key));
}

export async function signIn(): Promise<string> {
  const response = await call('POST', '/api/session', { body: { passcode: PASSCODE } });
  return response.headers.get('Set-Cookie')?.split(';')[0] ?? '';
}

export function stopInput(name: string, extra: Partial<NewStop> = {}): NewStop {
  return { name, nights: 2, timeZone: 'Europe/Rome', ...extra };
}

/** The response body as the shape the test expects. */
export async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

/** A signed-in client whose calls return the parsed trip. */
export async function signedInClient() {
  const cookie = await signIn();
  const send = (method: string, path: string, body?: unknown) => call(method, path, { cookie, body });
  const trip = async (method: string, path: string, body?: unknown) =>
    readJson<Trip>(await send(method, path, body));
  const newTrip = (...names: string[]) =>
    trip('POST', '/api/trips', { startDate: '2027-05-01', stops: names.map((name) => stopInput(name)) });
  return { send, trip, newTrip };
}

export async function errorOf(response: Response) {
  const { error } = await readJson<{ error: { code: string; message: string; field?: string } }>(response);
  return { status: response.status, ...error };
}

/** The smallest contents that are recognised as these types. */
export const PDF = new TextEncoder().encode('%PDF-1.7 test');
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
