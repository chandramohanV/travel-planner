// VAPID (RFC 8292): who we are to the push services, signed with WebCrypto.
import type { Env } from '../env';

export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;
const PUBLIC_KEY_BYTES = 65;
const PRIVATE_KEY_BYTES = 32;
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' };

function fromBase64Url(text: string): Uint8Array {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function hasLength(key: string, bytes: number): boolean {
  return /^[A-Za-z0-9_-]+$/.test(key) && key.length === Math.ceil((bytes * 4) / 3);
}

/** Null while reminders are not set up: a key is missing or malformed, or the subject is no https address. */
export function vapidKeys(env: Env): VapidKeys | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = env;
  if (!publicKey || !privateKey || !subject?.startsWith('https://')) return null;
  const isWellFormed = hasLength(publicKey, PUBLIC_KEY_BYTES) && hasLength(privateKey, PRIVATE_KEY_BYTES);
  return isWellFormed ? { publicKey, privateKey, subject } : null;
}

function importPrivateKey({ publicKey, privateKey }: VapidKeys) {
  // The public key is the uncompressed point: 0x04, x, y.
  const point = fromBase64Url(publicKey);
  const x = toBase64Url(point.slice(1, 33));
  const y = toBase64Url(point.slice(33));
  const jwk = { kty: 'EC', crv: ALGORITHM.namedCurve, x, y, d: privateKey };
  return crypto.subtle.importKey('jwk', jwk, ALGORITHM, false, ['sign']);
}

function encodeJson(value: object): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

/** The Authorization header for one push service, identified by the origin of its endpoints. */
export async function vapidAuthorization(keys: VapidKeys, audience: string, now: Date): Promise<string> {
  const expiry = Math.floor(now.getTime() / 1000) + TOKEN_LIFETIME_SECONDS;
  const header = encodeJson({ typ: 'JWT', alg: 'ES256' });
  const claims = encodeJson({ aud: audience, exp: expiry, sub: keys.subject });
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    { name: ALGORITHM.name, hash: 'SHA-256' },
    await importPrivateKey(keys),
    new TextEncoder().encode(unsigned),
  );
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}
