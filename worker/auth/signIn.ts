// Checks the owner's passcode and limits how often one address may guess.
import type { D1Database } from '@cloudflare/workers-types/index';
import { ApiError } from '../errors';
import { rateLimitKey } from './address';
import { isSameSecret, sha256Hex } from './crypto';

const MIN_PASSCODE_LENGTH = 16;
const MAX_WRONG_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

type SignInRequest = {
  db: D1Database;
  configured: string | undefined;
  given: string;
  address: string;
  now: Date;
};

async function isBlocked(db: D1Database, addressHash: string, windowStart: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM sign_in_attempts WHERE address_hash = ? AND attempted_at > ?')
    .bind(addressHash, windowStart)
    .first<{ count: number }>();
  return (row?.count ?? 0) >= MAX_WRONG_ATTEMPTS;
}

function tooManyAttempts(): ApiError {
  return new ApiError('too_many_attempts', 'Too many attempts. Wait 15 minutes and try again.');
}

/**
 * The attempt is counted before the passcode is checked, in one transaction, so that parallel guesses
 * cannot slip past the limit. A correct passcode removes its own attempt again. An address that is
 * already blocked is turned away by reading only, so it cannot cause writes.
 */
async function reserveAttempt(db: D1Database, addressHash: string, now: Date): Promise<string> {
  const windowStart = new Date(now.getTime() - ATTEMPT_WINDOW_MS).toISOString();
  if (await isBlocked(db, addressHash, windowStart)) throw tooManyAttempts();
  const id = crypto.randomUUID();
  const [, inserted] = await db.batch([
    db.prepare('DELETE FROM sign_in_attempts WHERE attempted_at <= ?').bind(windowStart),
    db
      .prepare(
        `INSERT INTO sign_in_attempts (id, address_hash, attempted_at)
         SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM sign_in_attempts WHERE address_hash = ?2) < ?4`,
      )
      .bind(id, addressHash, now.toISOString(), MAX_WRONG_ATTEMPTS),
  ]);
  if (!inserted?.meta.changes) throw tooManyAttempts();
  return id;
}

export async function verifyPasscode({
  db,
  configured,
  given,
  address,
  now,
}: SignInRequest): Promise<string> {
  if (!configured || configured.length < MIN_PASSCODE_LENGTH) {
    throw new ApiError(
      'not_allowed',
      `Sign-in is not set up. Set the OWNER_PASSCODE secret to at least ${MIN_PASSCODE_LENGTH} characters.`,
    );
  }
  // Keyed with the passcode so the stored hash cannot be reversed by trying every address.
  const attemptId = await reserveAttempt(db, await sha256Hex(`${configured}:${rateLimitKey(address)}`), now);
  if (!(await isSameSecret(given, configured))) {
    throw new ApiError('wrong_passcode', 'That passcode is not right.', 'passcode');
  }
  await db.prepare('DELETE FROM sign_in_attempts WHERE id = ?').bind(attemptId).run();
  return configured;
}
