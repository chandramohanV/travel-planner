// Closes the API to everyone without a session and refuses changes sent from other sites.
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv, Dependencies } from '../env';
import { ApiError } from '../errors';
import { isSessionValid, SESSION_COOKIE } from './sessions';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const OPEN_PATH = '/api/session';

export const refuseOtherSites = createMiddleware<AppEnv>(async (c, next) => {
  const origin = c.req.header('Origin');
  if (!SAFE_METHODS.has(c.req.method) && origin && origin !== new URL(c.req.url).origin) {
    throw new ApiError('not_allowed', 'This request came from another site.');
  }
  await next();
});

export function requireSignIn({ now }: Dependencies) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.path !== OPEN_PATH) {
      const token = getCookie(c, SESSION_COOKIE);
      if (!token || !(await isSessionValid(c.env.DB, c.env.OWNER_PASSCODE, token, now()))) {
        throw new ApiError('not_signed_in', 'Sign in to continue.');
      }
      c.set('principal', { kind: 'owner' });
    }
    await next();
  });
}
