// Owner sessions: the cookie holds a random token, D1 holds only its HMAC keyed with the passcode, so that
// changing the passcode revokes every session.
import type { D1Database } from '@cloudflare/workers-types/index';
import { hmacHex, randomToken } from './crypto';

export const SESSION_COOKIE = 'session';
export const SESSION_SECONDS = 180 * 24 * 60 * 60;

export async function createSession(db: D1Database, passcode: string, now: Date): Promise<string> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now.toISOString()),
    db
      .prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)')
      .bind(await hmacHex(passcode, token), expiresAt),
  ]);
  return token;
}

export async function isSessionValid(
  db: D1Database,
  passcode: string | undefined,
  token: string,
  now: Date,
): Promise<boolean> {
  if (!passcode) return false;
  const row = await db
    .prepare('SELECT 1 AS found FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await hmacHex(passcode, token), now.toISOString())
    .first();
  return row !== null;
}

export async function deleteSession(
  db: D1Database,
  passcode: string | undefined,
  token: string,
): Promise<void> {
  // Without a passcode no stored session can be used, so there is nothing to revoke.
  if (!passcode) return;
  await db
    .prepare('DELETE FROM sessions WHERE token_hash = ?')
    .bind(await hmacHex(passcode, token))
    .run();
}
