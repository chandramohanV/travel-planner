// Who may call the API: sessions, rate limiting, other sites and request limits.
import { beforeEach, describe, expect, it } from 'vitest';
import { call, errorOf, ORIGIN, PASSCODE, readJson, resetDatabase, signIn, testEnv } from './api';

beforeEach(resetDatabase);

const PROTECTED_ROUTES = [
  ['GET', '/api/trips'],
  ['POST', '/api/trips'],
  ['GET', '/api/trips/t'],
  ['PATCH', '/api/trips/t'],
  ['DELETE', '/api/trips/t'],
  ['POST', '/api/trips/t/stops'],
  ['PATCH', '/api/trips/t/stops/s'],
  ['DELETE', '/api/trips/t/stops/s'],
  ['PUT', '/api/trips/t/stop-order'],
  ['PUT', '/api/trips/t/transports/a/b'],
  ['DELETE', '/api/trips/t/transports/a/b'],
  ['POST', '/api/trips/t/stops/s/instructions'],
  ['PATCH', '/api/trips/t/instructions/i'],
  ['DELETE', '/api/trips/t/instructions/i'],
  ['PUT', '/api/trips/t/instructions/i/done'],
  ['GET', '/api/places?q=rome'],
  ['GET', '/api/guest'],
  ['GET', '/api/trips/t/share-links'],
  ['POST', '/api/trips/t/share-links'],
  ['DELETE', '/api/trips/t/share-links/l'],
  ['GET', '/api/export?format=json'],
  ['POST', '/api/trips/t/copy'],
  ['POST', '/api/trips/t/stops/s/lists/l'],
  ['PUT', '/api/trips/t/instructions/i/reminder'],
  ['POST', '/api/trips/t/instructions/i/attachments'],
  ['GET', '/api/trips/t/attachments/a'],
  ['POST', '/api/trips/t/booking-suggestions'],
  ['DELETE', '/api/trips/t/attachments/a'],
  ['GET', '/api/lists'],
  ['POST', '/api/lists'],
  ['PUT', '/api/lists/l'],
  ['DELETE', '/api/lists/l'],
  ['GET', '/api/reminders/config'],
  ['GET', '/api/reminders/due'],
  ['POST', '/api/reminders/subscriptions'],
  ['DELETE', '/api/reminders/subscriptions'],
  ['GET', '/api/unknown'],
] as const;

const isSignedIn = async (cookie?: string) =>
  (await readJson<{ signedIn: boolean }>(await call('GET', '/api/session', { cookie }))).signedIn;

describe('without a session', () => {
  it.each(PROTECTED_ROUTES)('%s %s is refused', async (method, path) => {
    for (const cookie of [undefined, 'session=forged']) {
      const error = await errorOf(await call(method, path, { cookie }));
      expect(error).toMatchObject({ status: 401, code: 'not_signed_in' });
    }
  });
});

describe('signing in', () => {
  it('sets a locked-down cookie and stores only a hash of the token', async () => {
    const response = await call('POST', '/api/session', { body: { passcode: PASSCODE } });
    expect(response.status).toBe(204);
    const cookie = response.headers.get('Set-Cookie') ?? '';
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=15552000']) {
      expect(cookie).toContain(part);
    }
    const token = cookie.split(';')[0]?.split('=')[1] ?? '';
    const stored = await testEnv.DB.prepare('SELECT token_hash AS hash FROM sessions').first<{
      hash: string;
    }>();
    expect(token).toHaveLength(64);
    expect(stored?.hash).not.toBe(token);
    expect(await isSignedIn(cookie.split(';')[0])).toBe(true);
    expect(await isSignedIn()).toBe(false);
  });

  it('ends the session on sign out', async () => {
    const cookie = await signIn();
    expect((await call('DELETE', '/api/session', { cookie })).status).toBe(204);
    expect(await isSignedIn(cookie)).toBe(false);
  });

  it('ends every session when the passcode changes', async () => {
    const cookie = await signIn();
    const env = { ...testEnv, OWNER_PASSCODE: 'another-passcode-long-enough' };
    expect((await call('GET', '/api/trips', { cookie, env })).status).toBe(401);
    expect((await call('GET', '/api/trips', { cookie })).status).toBe(200);
  });

  it('writes nothing for an address that is already blocked', async () => {
    const attempt = () => call('POST', '/api/session', { body: { passcode: 'wrong' } });
    for (let i = 0; i < 10; i++) await attempt();
    await testEnv.DB.prepare("INSERT INTO sign_in_attempts VALUES ('stale', 'other', '2000-01-01')").run();
    const rows = async () => (await testEnv.DB.prepare('SELECT * FROM sign_in_attempts').all()).results;
    const before = await rows();
    expect((await attempt()).status).toBe(429);
    expect(await rows()).toEqual(before);
  });

  it('counts one IPv6 /64 as one address', async () => {
    const attempt = (address: string) =>
      call('POST', '/api/session', { body: { passcode: 'wrong' }, headers: { 'CF-Connecting-IP': address } });
    for (let i = 0; i < 10; i++) await attempt(`2001:db8:1:2::${i + 1}`);
    expect((await attempt('2001:db8:1:2:ffff::1')).status).toBe(429);
    expect((await attempt('2001:db8:1:3::1')).status).toBe(401);
  });

  it('expires the session after 180 days', async () => {
    const cookie = await signIn();
    const later = () => new Date(Date.now() + 181 * 86_400_000);
    const response = await call('GET', '/api/trips', { cookie, dependencies: { now: later } });
    expect(response.status).toBe(401);
  });

  it.each([undefined, 'fifteen-chars!!'])('refuses everyone when the passcode is %s', async (secret) => {
    const env = { ...testEnv, OWNER_PASSCODE: secret };
    const response = await call('POST', '/api/session', { env, body: { passcode: secret ?? 'x' } });
    const error = await errorOf(response);
    expect(error).toMatchObject({ status: 403, code: 'not_allowed' });
    expect(error.message).toContain('OWNER_PASSCODE');
  });

  it('refuses the eleventh wrong attempt from one address until 15 minutes have passed', async () => {
    const attempt = (passcode: string, address: string, minutesLater = 0) =>
      call('POST', '/api/session', {
        body: { passcode },
        headers: { 'CF-Connecting-IP': address },
        dependencies: { now: () => new Date(Date.now() + minutesLater * 60_000) },
      });
    for (let i = 0; i < 10; i++) {
      expect(await errorOf(await attempt('wrong', '1.1.1.1'))).toMatchObject({ code: 'wrong_passcode' });
    }
    expect(await errorOf(await attempt(PASSCODE, '1.1.1.1'))).toMatchObject({
      status: 429,
      code: 'too_many_attempts',
    });
    expect((await attempt(PASSCODE, '2.2.2.2')).status).toBe(204);
    expect((await attempt(PASSCODE, '1.1.1.1', 16)).status).toBe(204);
  });

  it('keeps no readable address', async () => {
    await call('POST', '/api/session', {
      body: { passcode: 'no' },
      headers: { 'CF-Connecting-IP': '1.2.3.4' },
    });
    const { results } = await testEnv.DB.prepare('SELECT * FROM sign_in_attempts').all();
    expect(results).toHaveLength(1);
    expect(JSON.stringify(results)).not.toContain('1.2.3.4');
  });
});

describe('request rules', () => {
  it('refuses changes sent from another site, also when signing in', async () => {
    const headers = { Origin: 'https://evil.test' };
    const cookie = await signIn();
    const calls = [
      call('POST', '/api/session', { headers, body: { passcode: PASSCODE } }),
      call('DELETE', '/api/trips/t', { headers, cookie }),
    ];
    for (const response of await Promise.all(calls)) {
      expect(await errorOf(response)).toMatchObject({ status: 403, code: 'not_allowed' });
    }
  });

  it('accepts its own origin', async () => {
    const response = await call('POST', '/api/session', {
      headers: { Origin: ORIGIN },
      body: { passcode: PASSCODE },
    });
    expect(response.status).toBe(204);
  });

  it('refuses bodies over 100 KB and bodies that are not JSON', async () => {
    const cookie = await signIn();
    for (const rawBody of ['x'.repeat(100 * 1024 + 1), '{']) {
      const response = await call('POST', '/api/trips', { cookie, rawBody });
      expect(await errorOf(response)).toMatchObject({ status: 400, code: 'invalid' });
    }
  });

  it('answers unknown routes with JSON and marks every response private', async () => {
    const cookie = await signIn();
    const response = await call('GET', '/api/unknown', { cookie });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await errorOf(response)).toMatchObject({ status: 404, code: 'not_found' });
    const refused = await call('GET', '/api/trips');
    expect(refused.headers.get('Cache-Control')).toBe('no-store');
  });
});
