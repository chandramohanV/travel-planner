// Signing in and out.
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import {
  createSession,
  deleteSession,
  isSessionValid,
  SESSION_COOKIE,
  SESSION_SECONDS,
} from '../auth/sessions';
import { verifyPasscode } from '../auth/signIn';
import type { AppEnv, Dependencies } from '../env';
import { parseBody } from '../validate';

const signInSchema = z.object({ passcode: z.string().min(1, 'Enter your passcode.').max(500) });
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Strict', path: '/' } as const;

export function sessionRoutes({ now }: Dependencies) {
  return new Hono<AppEnv>()
    .get('/', async (c) => {
      const token = getCookie(c, SESSION_COOKIE);
      return c.json({
        signedIn: token ? await isSessionValid(c.env.DB, c.env.OWNER_PASSCODE, token, now()) : false,
      });
    })
    .post('/', async (c) => {
      const { passcode } = await parseBody(c, signInSchema);
      const verified = await verifyPasscode({
        db: c.env.DB,
        configured: c.env.OWNER_PASSCODE,
        given: passcode,
        address: c.req.header('CF-Connecting-IP') ?? 'unknown',
        now: now(),
      });
      const token = await createSession(c.env.DB, verified, now());
      setCookie(c, SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_SECONDS });
      return c.body(null, 204);
    })
    .delete('/', async (c) => {
      const token = getCookie(c, SESSION_COOKIE);
      if (token) await deleteSession(c.env.DB, c.env.OWNER_PASSCODE, token);
      deleteCookie(c, SESSION_COOKIE, COOKIE_OPTIONS);
      return c.body(null, 204);
    });
}
