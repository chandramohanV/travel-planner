// Limits how often one address may guess a secret.
import type { D1Database } from '@cloudflare/workers-types/index';
import { ApiError } from '../errors';
import { rateLimitKey } from './address';
import { sha256Hex } from './crypto';

const MAX_WRONG_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

type Guesser = {
  db: D1Database;
  /** Keeps the counts of different secrets apart and the stored hash from being reversed. */
  scope: string;
  address: string;
  now: Date;
};

function addressHash({ scope, address }: Guesser): Promise<string> {
  return sha256Hex(`${scope}:${rateLimitKey(address)}`);
}

function windowStart(now: Date): string {
  return new Date(now.getTime() - ATTEMPT_WINDOW_MS).toISOString();
}

function tooManyAttempts(): ApiError {
  return new ApiError('too_many_attempts', 'Too many attempts. Wait 15 minutes and try again.');
}

/** Turns a blocked address away by reading only, so that it cannot cause writes. */
export async function refuseBlocked(guesser: Guesser): Promise<void> {
  const row = await guesser.db
    .prepare('SELECT COUNT(*) AS count FROM sign_in_attempts WHERE address_hash = ? AND attempted_at > ?')
    .bind(await addressHash(guesser), windowStart(guesser.now))
    .first<{ count: number }>();
  if ((row?.count ?? 0) >= MAX_WRONG_ATTEMPTS) throw tooManyAttempts();
}

/**
 * Counts one attempt, in the same transaction as the limit check, so that parallel guesses cannot slip
 * past. Returns a function that takes the attempt back, for a guess that turns out to be right.
 */
export async function countAttempt(guesser: Guesser): Promise<() => Promise<void>> {
  const { db, now } = guesser;
  const id = crypto.randomUUID();
  const [, inserted] = await db.batch([
    db.prepare('DELETE FROM sign_in_attempts WHERE attempted_at <= ?').bind(windowStart(now)),
    db
      .prepare(
        `INSERT INTO sign_in_attempts (id, address_hash, attempted_at)
         SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM sign_in_attempts WHERE address_hash = ?2) < ?4`,
      )
      .bind(id, await addressHash(guesser), now.toISOString(), MAX_WRONG_ATTEMPTS),
  ]);
  if (!inserted?.meta.changes) throw tooManyAttempts();
  return async () => {
    await db.prepare('DELETE FROM sign_in_attempts WHERE id = ?').bind(id).run();
  };
}
