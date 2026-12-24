// Reminders: when each one is due, that moving things moves them, and that each is sent once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reminderInstant, type DueReminder, type Reminder } from '../shared/reminders';
import type { Trip } from '../shared/trip';
import { CLAIM_DUE_SQL } from '../worker/db/reminders';
import type { Dependencies, Env } from '../worker/env';
import { isPushEndpoint } from '../worker/push/send';
import { vapidKeys } from '../worker/push/vapid';
import worker from '../worker/index';
import { sendDueReminders } from '../worker/scheduled';
import { call, errorOf, readJson, resetDatabase, signedInClient, signIn, stopInput, testEnv } from './api';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
const subscription = (endpoint: string) => ({ endpoint, keys: { p256dh: 'key', auth: 'secret' } });

function base64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function vapidEnv() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const { d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const env: Env = {
    ...testEnv,
    VAPID_PUBLIC_KEY: base64Url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer),
    VAPID_PRIVATE_KEY: d,
    VAPID_SUBJECT: 'https://planner.test',
  };
  return { env, publicKey: pair.publicKey };
}

let env: Env;
let publicKey: CryptoKey;
let cookie: string;
let client: Awaited<ReturnType<typeof signedInClient>>;
let base: string;
let rome: string;
let florence: string;
let noteId: string;
let note: string;

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await resetDatabase();
  ({ env, publicKey } = await vapidEnv());
  cookie = await signIn();
  await testEnv.DB.prepare("UPDATE sessions SET expires_at = '2100-01-01'").run();
  client = await signedInClient();
  // Rome 1-3 May, Florence 3-5 May; in May both are two hours ahead of UTC.
  const trip = await client.newTrip('Rome', 'Florence');
  base = `/api/trips/${trip.id}`;
  [rome = '', florence = ''] = trip.stops.map((stop) => stop.id);
  const added = await client.trip('POST', `${base}/stops/${florence}/instructions`, {
    text: 'Collect the key',
    detail: 'Box 12',
  });
  noteId = added.stops[1]?.instructions[0]?.id ?? '';
  note = `${base}/instructions/${noteId}`;
});

const remind = (reminder: Partial<Reminder>) => client.send('PUT', `${note}/reminder`, reminder);
const stored = async (id = noteId) =>
  (
    await testEnv.DB.prepare('SELECT remind_at_utc AS utc FROM instructions WHERE id = ?')
      .bind(id)
      .first<{ utc: string | null }>()
  )?.utc;

describe('when a reminder is due', () => {
  const target = (reminder: Reminder, extra: { arrival?: string; instructionAt?: string; zone?: string }) =>
    reminderInstant({
      reminder,
      instructionAt: extra.instructionAt ?? null,
      arrival: extra.arrival ?? '2027-05-03',
      timeZone: extra.zone ?? 'Europe/Rome',
    })?.toISOString() ?? null;

  it.each([
    ['09:00 on arrival, summer time', 'arrival', {}, '2027-05-03T07:00:00.000Z'],
    ['09:00 on arrival, winter time', 'arrival', { arrival: '2027-01-03' }, '2027-01-03T08:00:00.000Z'],
    ['in another zone', 'arrival', { zone: 'Asia/Kolkata' }, '2027-05-03T03:30:00.000Z'],
    ['18:00 the day before arrival', 'day_before', {}, '2027-05-02T16:00:00.000Z'],
    [
      'the day before its own time',
      'day_before',
      { instructionAt: '2027-05-05T10:00' },
      '2027-05-04T16:00:00.000Z',
    ],
    [
      'the evening before clocks go forward',
      'day_before',
      { arrival: '2027-03-28' },
      '2027-03-27T17:00:00.000Z',
    ],
    ['nothing', 'none', {}, null],
  ] as const)('%s', (_case, kind, extra, expected) => {
    expect(target({ kind, at: null }, extra)).toBe(expected);
  });

  it.each([
    ['2027-03-28T02:30', '2027-03-28T01:30:00.000Z'],
    ['2027-10-31T02:30', '2027-10-31T00:30:00.000Z'],
  ])('a set time %s around a clock change', (at, expected) => {
    expect(target({ kind: 'at', at }, {})).toBe(expected);
  });
});

describe('setting a reminder', () => {
  it('is returned to the owner and stored as an instant', async () => {
    const trip = await readJson<Trip>(await remind({ kind: 'arrival' }));
    expect(trip.stops[1]?.instructions[0]?.reminder).toEqual({ kind: 'arrival', at: null });
    expect(await stored()).toBe('2027-05-03T07:00:00.000Z');
    await remind({ kind: 'none' });
    expect(await stored()).toBeNull();
  });

  it.each([{ kind: 'at' }, { kind: 'arrival', at: '2027-05-01T10:00' }, { kind: 'weekly' }])(
    'refuses %o',
    async (reminder) => {
      expect((await remind(reminder as Partial<Reminder>)).status).toBe(400);
    },
  );

  it('is never sent to a guest', async () => {
    await remind({ kind: 'arrival' });
    const response = await client.send('POST', `${base}/share-links`, { guestName: 'A', role: 'edit' });
    const { token } = await readJson<{ token: string }>(response);
    const headers = { Authorization: `Guest ${token}` };
    for (const path of ['/api/guest', base]) {
      expect(await (await call('GET', path, { headers })).text()).not.toMatch(/remind/i);
    }
  });

  const moves: [string, () => [string, string, unknown?], string][] = [
    ['a later start date', () => ['PATCH', base, { startDate: '2027-06-01' }], '2027-06-03T07:00:00.000Z'],
    [
      'more nights before',
      () => ['PATCH', `${base}/stops/${rome}`, { nights: 5 }],
      '2027-05-06T07:00:00.000Z',
    ],
    [
      'another zone',
      () => ['PATCH', `${base}/stops/${florence}`, { timeZone: 'Asia/Tokyo' }],
      '2027-05-03T00:00:00.000Z',
    ],
    [
      'a new order',
      () => ['PUT', `${base}/stop-order`, { stopIds: [florence, rome] }],
      '2027-05-01T07:00:00.000Z',
    ],
    [
      'deleting the stop before',
      () => ['DELETE', `${base}/stops/${rome}?confirm=true`],
      '2027-05-01T07:00:00.000Z',
    ],
  ];
  it.each(moves)('moves with %s', async (_case, change, expected) => {
    await remind({ kind: 'arrival' });
    expect((await client.send(...change())).ok).toBe(true);
    expect(await stored()).toBe(expected);
  });

  it('follows the time of the instruction', async () => {
    await remind({ kind: 'day_before' });
    await client.send('PATCH', note, { at: '2027-05-05T10:00' });
    expect(await stored()).toBe('2027-05-04T16:00:00.000Z');
  });

  it('is calculated for a copied trip', async () => {
    await remind({ kind: 'arrival' });
    const copy = await client.trip('POST', `${base}/copy`, { startDate: '2027-11-01' });
    expect(await stored(copy.stops[1]?.instructions[0]?.id)).toBe('2027-11-03T08:00:00.000Z');
  });
});

describe('push subscriptions', () => {
  const send = (method: string, path: string, body?: unknown, environment = env) =>
    call(method, `/api/reminders${path}`, { cookie, body, env: environment });
  const count = async () =>
    (await testEnv.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first<{ n: number }>())?.n;

  it('start with the public key and are saved once per browser', async () => {
    expect(await (await send('GET', '/config')).json()).toEqual({
      enabled: true,
      publicKey: env.VAPID_PUBLIC_KEY,
    });
    for (let i = 0; i < 2; i += 1) {
      expect((await send('POST', '/subscriptions', subscription(ENDPOINT))).status).toBe(204);
    }
    expect(await count()).toBe(1);
    expect((await send('DELETE', '/subscriptions', { endpoint: ENDPOINT })).status).toBe(204);
    expect(await count()).toBe(0);
  });

  it('keep the newest twenty', async () => {
    for (let i = 0; i < 22; i += 1) await send('POST', '/subscriptions', subscription(`${ENDPOINT}${i}`));
    expect(await count()).toBe(20);
  });

  it('are off with a message while keys are missing, and the rest still works', async () => {
    const response = await send('GET', '/config', undefined, testEnv);
    expect(await response.json()).toMatchObject({
      enabled: false,
      publicKey: null,
      message: expect.stringContaining('not set up'),
    });
    const refused = await send('POST', '/subscriptions', subscription(ENDPOINT), testEnv);
    expect((await errorOf(refused)).code).toBe('not_allowed');
    expect((await remind({ kind: 'arrival' })).status).toBe(200);
  });

  it.each([
    { VAPID_SUBJECT: 'mailto:someone@example.com' },
    { VAPID_PRIVATE_KEY: 'short' },
    { VAPID_PUBLIC_KEY: undefined },
  ])('count %o as not set up', (change) => {
    expect(vapidKeys({ ...env, ...change })).toBeNull();
  });

  it.each([
    'https://fcm.googleapis.com/fcm/send/a',
    'https://updates.push.services.mozilla.com/wpush/v2/a',
    'https://db5p.notify.windows.com/w/?token=a',
    'https://web.push.apple.com/a',
    'https://api.push.apple.com/a',
  ])('accept %s', (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/a',
    'https://fcm.googleapis.com:8443/a',
    'https://user@fcm.googleapis.com/a',
    'https://evil.com/fcm.googleapis.com',
    'https://fcm.googleapis.com.evil.com/a',
    'https://evilnotify.windows.com.evil.com/a',
    'https://127.0.0.1/a',
    'not a url',
  ])('refuse %s', async (endpoint) => {
    expect((await send('POST', '/subscriptions', subscription(endpoint))).status).toBe(400);
  });
});

describe('sending', () => {
  const DUE = '2027-05-03T07:00:00Z';
  let pushes: { url: string; init: RequestInit }[];

  const at = (now: string, status: number | 'offline' = 201): Dependencies => ({
    now: () => new Date(now),
    fetch: (url, init) => {
      pushes.push({ url, init });
      return status === 'offline'
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(new Response(null, { status }));
    },
  });
  const run = (now = DUE, status?: number | 'offline') => sendDueReminders(env, at(now, status));
  const due = async (now = DUE, query = '') =>
    (
      await readJson<{ reminders: DueReminder[] }>(
        await call('GET', `/api/reminders/due${query}`, { cookie, env, dependencies: at(now) }),
      )
    ).reminders;
  const subscribe = (endpoint = ENDPOINT) =>
    call('POST', '/api/reminders/subscriptions', { cookie, env, body: subscription(endpoint) });

  beforeEach(async () => {
    pushes = [];
    await subscribe();
    await remind({ kind: 'arrival' });
  });

  it('sends one signed push without a payload at the right instant, and lists what is due', async () => {
    await run('2027-05-03T06:59:00Z');
    expect(pushes).toEqual([]);
    expect(await due()).toEqual([]);
    await run();
    expect(pushes).toHaveLength(1);
    const { url, init } = pushes[0] ?? { url: '', init: {} };
    expect(url).toBe(ENDPOINT);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual', headers: { TTL: '43200' } });
    expect(init.body).toBeUndefined();
    const authorization = new Headers(init.headers).get('Authorization') ?? '';
    const [, header, claims, signature, key] =
      /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(authorization) ?? [];
    expect(key).toBe(env.VAPID_PUBLIC_KEY);
    const decode = (part = '') =>
      Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    expect(JSON.parse(new TextDecoder().decode(decode(claims)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: Date.parse(DUE) / 1000 + 43200,
      sub: 'https://planner.test',
    });
    const isSigned = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      decode(signature),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(isSigned).toBe(true);
    expect(await due()).toEqual([
      {
        tripId: base.split('/').at(-1),
        tripName: 'Rome',
        stopId: florence,
        stopName: 'Florence',
        instructionId: noteId,
        text: 'Collect the key',
        detail: 'Box 12',
        dueAt: '2027-05-03T07:00:00.000Z',
        claimedAt: '2027-05-03T07:00:00.000Z',
      },
    ]);
  });

  it('sends once, also when runs overlap', async () => {
    await Promise.all([run(), run()]);
    await run('2027-05-03T07:01:00Z');
    expect(pushes).toHaveLength(1);
  });

  it('sends again after the reminder has moved', async () => {
    await run();
    await client.send('PATCH', base, { startDate: '2027-06-01' });
    expect(await due()).toEqual([]);
    await run('2027-06-03T07:00:00Z');
    expect(pushes).toHaveLength(2);
  });

  it('sends nothing for a ticked instruction, or one missed by more than 12 hours', async () => {
    await run('2027-05-03T19:00:00Z');
    await client.send('PUT', `${note}/done`, { done: true, changedAt: '2027-01-01T00:00:00Z' });
    await run();
    expect(pushes).toEqual([]);
  });

  it('claims nothing while no browser is subscribed or keys are missing', async () => {
    await sendDueReminders(testEnv, at(DUE));
    await testEnv.DB.prepare('DELETE FROM push_subscriptions').run();
    await run();
    await subscribe();
    await run('2027-05-03T18:00:00Z');
    expect(pushes).toHaveLength(1);
  });

  it.each([500, 503, 429, 400, 403, 'offline'] as const)(
    'tries again after %s, for 12 hours',
    async (status) => {
      await run(DUE, status);
      expect(await due()).toEqual([]);
      await run('2027-05-03T07:01:00Z', status);
      await run('2027-05-03T19:00:00Z');
      expect(pushes).toHaveLength(2);
    },
  );

  it('does not try again when one browser got it', async () => {
    await subscribe('https://web.push.apple.com/b');
    const dependencies: Dependencies = {
      ...at(DUE),
      fetch: (url, init) => at(DUE, url === ENDPOINT ? 201 : 500).fetch(url, init),
    };
    await sendDueReminders(env, dependencies);
    await run();
    expect(pushes).toHaveLength(2);
  });

  it('lists a claim for 15 minutes, or for longer when asked since a time', async () => {
    await run();
    expect(await due('2027-05-03T07:14:59Z')).toHaveLength(1);
    expect(await due('2027-05-03T07:15:00Z')).toEqual([]);
    expect(await due('2027-05-03T12:00:00Z', '?since=2027-05-03T06:00:00Z')).toHaveLength(1);
    expect(await due('2027-05-03T12:00:00Z', '?since=2027-05-03T07:00:00Z')).toEqual([]);
    expect(await due('2027-05-03T19:00:01Z', '?since=2027-01-01T00:00:00Z')).toEqual([]);
  });

  it('refuses a since that is no time', async () => {
    const response = await call('GET', '/api/reminders/due?since=yesterday', { cookie });
    expect(await errorOf(response)).toMatchObject({ status: 400, field: 'since' });
  });

  it('never sends a reminder that is set or copied for a moment already past', async () => {
    const note = `${base}/instructions/${noteId}`;
    const later = { cookie, env, dependencies: at('2027-05-03T08:00:00Z') };
    await remind({ kind: 'none' });
    await call('PUT', `${note}/reminder`, { ...later, body: { kind: 'arrival' } });
    const copy = await readJson<Trip>(
      await call('POST', `${base}/copy`, { ...later, body: { startDate: '2027-04-01' } }),
    );
    await run('2027-05-03T08:01:00Z');
    expect(copy.stops[1]?.instructions[0]?.reminder?.kind).toBe('arrival');
    expect(pushes).toEqual([]);
  });

  it('still sends a waiting reminder after an unrelated change', async () => {
    const body = { nights: 2 };
    const later = { cookie, env, dependencies: at('2027-05-03T08:00:00Z') };
    await call('PATCH', `${base}/stops/${rome}`, { ...later, body });
    await run('2027-05-03T08:01:00Z');
    expect(pushes).toHaveLength(1);
  });

  it.each([404, 410])('forgets a subscription that answers %s', async (status) => {
    await run(DUE, status);
    const { results } = await testEnv.DB.prepare('SELECT * FROM push_subscriptions').all();
    expect(results).toEqual([]);
  });

  it('runs from the cron trigger, with the sweep on its own schedule', async () => {
    await expect(worker.scheduled({ cron: '* * * * *' }, testEnv)).resolves.toBeUndefined();
    await expect(worker.scheduled({ cron: '17 3 * * *' }, testEnv)).resolves.toBeUndefined();
    const job = await testEnv.DB.prepare('SELECT name FROM job_state').first();
    expect(job).toEqual({ name: 'orphan-sweep' });
  });

  it('finds due reminders with the index', async () => {
    const { results } = await testEnv.DB.prepare(`EXPLAIN QUERY PLAN ${CLAIM_DUE_SQL}`)
      .bind(DUE, DUE, 1)
      .all<{ detail: string }>();
    expect(results.map((row) => row.detail).join()).toContain('instructions_by_reminder');
  });

  it('keeps the reminders of a trip with several stops apart', async () => {
    const trip = await client.trip('POST', '/api/trips', {
      startDate: '2027-05-03',
      stops: [stopInput('Oslo')],
    });
    const added = await client.trip('POST', `/api/trips/${trip.id}/stops/${trip.stops[0]?.id}/instructions`, {
      text: 'Other',
    });
    const id = added.stops[0]?.instructions[0]?.id;
    await client.send('PUT', `/api/trips/${trip.id}/instructions/${id}/reminder`, { kind: 'arrival' });
    await run('2027-05-03T07:00:00Z');
    expect((await due()).map((item) => item.text).sort()).toEqual(['Collect the key', 'Other']);
    expect(pushes).toHaveLength(1);
  });
});
