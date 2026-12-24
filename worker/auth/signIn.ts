// Checks the owner's passcode.
import type { D1Database } from '@cloudflare/workers-types/index';
import { ApiError } from '../errors';
import { isSameSecret } from './crypto';
import { countAttempt, refuseBlocked } from './rateLimit';

const MIN_PASSCODE_LENGTH = 16;

type SignInRequest = {
  db: D1Database;
  configured: string | undefined;
  given: string;
  address: string;
  now: Date;
};

export async function verifyPasscode({ db, configured, given, address, now }: SignInRequest) {
  if (!configured || configured.length < MIN_PASSCODE_LENGTH) {
    throw new ApiError(
      'not_allowed',
      `Sign-in is not set up. Set the OWNER_PASSCODE secret to at least ${MIN_PASSCODE_LENGTH} characters.`,
    );
  }
  const guesser = { db, scope: configured, address, now };
  await refuseBlocked(guesser);
  // Counted before the passcode is checked; a correct passcode takes its own attempt back.
  const takeBack = await countAttempt(guesser);
  if (!(await isSameSecret(given, configured))) {
    throw new ApiError('wrong_passcode', 'That passcode is not right.', 'passcode');
  }
  await takeBack();
  return configured;
}
