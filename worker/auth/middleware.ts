// Finds out who is asking, closes the API to everyone else and refuses changes sent from other sites.
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { GUEST_SCHEME } from '../../shared/share';
import type { AppEnv, Dependencies } from '../env';
import { ApiError } from '../errors';
import { checkGuestMayUse, limitGuestUse, resolveGuest } from './guest';
import { isSessionValid, SESSION_COOKIE } from './sessions';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const OPEN_PATH = '/api/session';
const GUEST_HEADER = new RegExp(`^${GUEST_SCHEME}(?:\\s+|$)`, 'i');

export const refuseOtherSites = createMiddleware<AppEnv>(async (c, next) => {
  const origin = c.req.header('Origin');
  if (!SAFE_METHODS.has(c.req.method) && origin && origin !== new URL(c.req.url).origin) {
    throw new ApiError('not_allowed', 'This request came from another site.');
  }
  await next();
});

/** The token if the request claims to be a guest's, however badly. */
function guestToken(c: Context<AppEnv>): string | undefined {
  const header = c.req.header('Authorization') ?? '';
  return GUEST_HEADER.test(header) ? header.replace(GUEST_HEADER, '') : undefined;
}

async function requireOwner(c: Context<AppEnv>, now: Date): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token || !(await isSessionValid(c.env.DB, c.env.OWNER_PASSCODE, token, now))) {
    throw new ApiError('not_signed_in', 'Sign in to continue.');
  }
  c.set('principal', { kind: 'owner' });
}

export function authenticate({ now }: Dependencies) {
  return createMiddleware<AppEnv>(async (c, next) => {
    // The clock itself, not one reading: reading the body can take long enough to pass a closing time.
    c.set('clock', now);
    const token = guestToken(c);
    // A guest header wins over an owner's cookie, so the owner trying a link sees what the guest sees.
    if (token !== undefined) {
      const guest = await resolveGuest(c, token, now());
      checkGuestMayUse(c, guest);
      await limitGuestUse(c, guest, now());
      c.set('principal', guest);
    } else if (c.req.path !== OPEN_PATH) {
      await requireOwner(c, now());
    }
    await next();
  });
}
