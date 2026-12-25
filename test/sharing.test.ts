// Guest links: what a guest can reach, and when a link stops working.
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CreatedShareLink, GuestView, ShareLink, ShareRole } from '../shared/share';
import { closesAt } from '../shared/share';
import type { Trip } from '../shared/trip';
import { checkGuestMayUse, GUEST_ROUTES } from '../worker/auth/guest';
import { writeToTrip } from '../worker/db/trips';
import type { AppEnv } from '../worker/env';
import { createApp } from '../worker/index';
import { call, errorOf, ORIGIN, PDF, readJson, resetDatabase, signIn, stopInput, testEnv } from './api';

// The trip runs from 1 to 5 May 2027 in Rome, so its links close at 2027-05-05T22:00Z.
const BEFORE = '2027-04-01T12:00:00Z';
const ENDED = '2027-05-05T22:00:00Z';
const SECRETS = /Secret|Rome|Florence|2027-0/;

let clock: Date;
let cookie: string;

const dependencies = {
  now: () => clock,
  fetch: () => Promise.resolve(Response.json({ results: [], features: [] })),
};
const owner = (method: string, path: string, body?: unknown) =>
  call(method, path, { cookie, body, dependencies });
const guest = (token: string, method: string, path: string, body?: unknown) =>
  call(method, path, { body, dependencies, headers: { Authorization: `Guest ${token}` } });
const ownerTrip = async (method: string, path: string, body?: unknown) =>
  readJson<Trip>(await owner(method, path, body));

beforeEach(async () => {
  await resetDatabase();
  clock = new Date(BEFORE);
  cookie = await signIn();
  // Signing in used the real clock; keep that session valid under the test clock.
  await testEnv.DB.prepare("UPDATE sessions SET expires_at = '2100-01-01'").run();
});

async function share(tripId: string, role: ShareRole, guestName = 'Anna') {
  const response = await owner('POST', `/api/trips/${tripId}/share-links`, { guestName, role });
  return readJson<CreatedShareLink>(response);
}

async function sharedTrip() {
  const created = await ownerTrip('POST', '/api/trips', {
    name: 'Secret holiday',
    startDate: '2027-05-01',
    stops: [stopInput('Rome'), stopInput('Florence')],
  });
  const base = `/api/trips/${created.id}`;
  const [rome = '', florence = ''] = created.stops.map((stop) => stop.id);
  const trip = await ownerTrip('POST', `${base}/stops/${rome}/instructions`, { text: 'Secret code' });
  const note = `${base}/instructions/${trip.stops[0]?.instructions[0]?.id}`;
  const uploaded = await readJson<Trip>(
    await call('POST', `${note}/attachments?name=ticket.pdf`, {
      cookie,
      dependencies,
      rawBody: PDF,
    }),
  );
  const file = `${base}/attachments/${uploaded.stops[0]?.instructions[0]?.attachments?.[0]?.id}`;
  const list = await readJson<{ id: string }>(
    await owner('POST', '/api/lists', { name: 'Secret list', items: [{ text: 'Passport' }] }),
  );
  const view = await share(created.id, 'view', 'Vic');
  const edit = await share(created.id, 'edit', 'Eddie');
  return { id: created.id, base, rome, florence, note, file, listId: list.id, view, edit };
}
type Shared = Awaited<ReturnType<typeof sharedTrip>>;

async function expectClosed(response: Response, message: string) {
  const text = await response.clone().text();
  expect(text).not.toMatch(SECRETS);
  expect(await errorOf(response)).toMatchObject({ status: 410, code: 'link_closed', message });
}
const ENDED_MESSAGE = 'This trip has ended.';
const GONE_MESSAGE = 'This link no longer works.';

const train = { mode: 'train', departsAt: null, booked: true, note: null, ticketUrl: null };

/** Status for: no credentials, a view guest, an edit guest, an edit guest of another trip. */
type Row = [string, (t: Shared) => string, unknown, [number, number, number, number]];
const OWNER_ONLY: [number, number, number, number] = [401, 403, 403, 403];
const EDITING = (ok: number): [number, number, number, number] => [401, 403, ok, 404];
const ROUTES: Row[] = [
  ['GET', () => '/api/session', undefined, [200, 403, 403, 403]],
  ['POST', () => '/api/session', { passcode: 'x' }, [401, 403, 403, 403]],
  ['DELETE', () => '/api/session', undefined, [204, 403, 403, 403]],
  ['GET', () => '/api/guest', undefined, [401, 200, 200, 200]],
  ['GET', () => '/api/trips', undefined, OWNER_ONLY],
  ['POST', () => '/api/trips', {}, OWNER_ONLY],
  ['GET', (t) => t.base, undefined, [401, 200, 200, 404]],
  ['PATCH', (t) => t.base, { name: 'New' }, OWNER_ONLY],
  ['DELETE', (t) => t.base, undefined, OWNER_ONLY],
  ['GET', (t) => `${t.base}/share-links`, undefined, OWNER_ONLY],
  ['POST', (t) => `${t.base}/share-links`, { guestName: 'x', role: 'edit' }, OWNER_ONLY],
  ['DELETE', (t) => `${t.base}/share-links/${t.view.link.id}`, undefined, OWNER_ONLY],
  ['POST', (t) => `${t.base}/stops`, stopInput('Venice'), EDITING(201)],
  ['PATCH', (t) => `${t.base}/stops/${t.rome}`, { nights: 3 }, EDITING(200)],
  ['DELETE', (t) => `${t.base}/stops/${t.rome}?confirm=true`, undefined, OWNER_ONLY],
  ['PUT', (t) => `${t.base}/stop-order`, 'reversed', EDITING(200)],
  ['PUT', (t) => `${t.base}/transports/${t.rome}/${t.florence}`, train, EDITING(200)],
  ['DELETE', (t) => `${t.base}/transports/${t.rome}/${t.florence}`, undefined, OWNER_ONLY],
  ['POST', (t) => `${t.base}/stops/${t.rome}/instructions`, { text: 'x' }, EDITING(201)],
  ['PATCH', (t) => t.note, { text: 'y' }, EDITING(200)],
  ['PUT', (t) => `${t.note}/done`, { done: true, changedAt: BEFORE }, EDITING(200)],
  // The owner's instruction: no guest may delete it.
  ['DELETE', (t) => t.note, undefined, [401, 403, 403, 404]],
  ['GET', () => '/api/places?q=rome', undefined, [401, 403, 200, 200]],
  ['GET', () => '/api/export?format=json', undefined, OWNER_ONLY],
  ['POST', (t) => `${t.base}/copy`, { startDate: '2027-07-01' }, OWNER_ONLY],
  ['POST', (t) => `${t.base}/stops/${t.rome}/lists/${t.listId}`, undefined, OWNER_ONLY],
  ['PUT', (t) => `${t.note}/reminder`, { kind: 'arrival' }, OWNER_ONLY],
  ['GET', (t) => t.file, undefined, [401, 200, 200, 404]],
  // A body that is no accepted file: an edit guest gets as far as the content check.
  ['POST', (t) => `${t.note}/attachments`, 'text', EDITING(400)],
  // The owner's file: no guest may delete it.
  ['DELETE', (t) => t.file, undefined, [401, 403, 403, 404]],
  ['POST', (t) => `${t.base}/booking-suggestions`, { emailText: 'x' }, OWNER_ONLY],
  ['GET', () => '/api/lists', undefined, OWNER_ONLY],
  ['POST', () => '/api/lists', {}, OWNER_ONLY],
  ['PUT', (t) => `/api/lists/${t.listId}`, {}, OWNER_ONLY],
  ['DELETE', (t) => `/api/lists/${t.listId}`, undefined, OWNER_ONLY],
  ['GET', () => '/api/reminders/config', undefined, OWNER_ONLY],
  ['GET', () => '/api/reminders/due', undefined, OWNER_ONLY],
  ['POST', () => '/api/reminders/subscriptions', {}, OWNER_ONLY],
  ['DELETE', () => '/api/reminders/subscriptions', {}, OWNER_ONLY],
  ['GET', () => '/api/unknown', undefined, OWNER_ONLY],
];

describe.each(ROUTES)('%s route %#', (method, path, body, [none, view, edit, other]) => {
  let trip: Shared;
  const send = (authorization?: string) => {
    const reversed = body === 'reversed' ? { stopIds: [trip.florence, trip.rome] } : body;
    const headers: Record<string, string> = authorization ? { Authorization: authorization } : {};
    return call(method, path(trip), { body: reversed, headers, dependencies });
  };
  beforeEach(async () => {
    trip = await sharedTrip();
  });

  it(`answers ${none} without credentials`, async () => {
    expect((await send()).status).toBe(none);
  });

  it(`answers a view guest ${view}`, async () => {
    expect((await send(`Guest ${trip.view.token}`)).status).toBe(view);
  });

  it(`answers an edit guest ${edit}`, async () => {
    expect((await send(`Guest ${trip.edit.token}`)).status).toBe(edit);
  });

  it(`answers a guest of another trip ${other}, showing nothing of this one`, async () => {
    const elsewhere = await ownerTrip('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [stopInput('Oslo')],
    });
    const { token } = await share(elsewhere.id, 'edit');
    const response = await send(`Guest ${token}`);
    expect(response.status).toBe(other);
    expect(await response.text()).not.toMatch(/Secret|Florence/);
  });

  it('answers a stopped link with 410 and no trip data', async () => {
    await owner('DELETE', `${trip.base}/share-links/${trip.edit.link.id}`);
    await expectClosed(await send(`Guest ${trip.edit.token}`), GONE_MESSAGE);
  });

  it('answers an ended link with 410 and no trip data', async () => {
    clock = new Date(ENDED);
    await expectClosed(await send(`Guest ${trip.edit.token}`), ENDED_MESSAGE);
  });
});

describe('the gate', () => {
  it('lists only routes that exist, so that every other route is closed to guests', async () => {
    const app = createApp({ ...dependencies });
    const registered = new Set(app.routes.map((route) => `${route.method} ${route.path}`));
    for (const route of Object.keys(GUEST_ROUTES)) expect(registered).toContain(route);
  });

  it('stays closed for a new route that overlaps a listed one', async () => {
    const app = new Hono<AppEnv>().basePath('/api');
    app.use('*', async (c, next) => {
      checkGuestMayUse(c, { kind: 'guest', linkId: 'l', tripId: 't', role: 'edit', guestName: 'A' });
      await next();
    });
    app.get('/trips/secrets', (c) => c.text('private'));
    app.get('/trips/:tripId', (c) => c.text('trip'));
    app.onError(() => new Response(null, { status: 403 }));
    expect((await app.request('/api/trips/secrets')).status).toBe(403);
    expect((await app.request('/api/trips/t')).status).toBe(200);
  });

  it('treats a guest header as a guest even with the owner cookie', async () => {
    const trip = await sharedTrip();
    const headers = { Authorization: `Guest ${trip.view.token}` };
    expect((await call('GET', '/api/trips', { cookie, headers, dependencies })).status).toBe(403);
    const broken = await call('GET', trip.base, {
      cookie,
      headers: { Authorization: 'guest' },
      dependencies,
    });
    await expectClosed(broken, GONE_MESSAGE);
  });

  it('answers another trip and a missing trip alike', async () => {
    const trip = await sharedTrip();
    const other = await ownerTrip('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [stopInput('Oslo')],
    });
    const answer = async (id: string) => (await guest(trip.edit.token, 'GET', `/api/trips/${id}`)).text();
    expect(await answer(other.id)).toBe(await answer('missing'));
  });

  it('reads the role on every request', async () => {
    const trip = await sharedTrip();
    await testEnv.DB.prepare("UPDATE share_links SET role = 'view'").run();
    expect((await guest(trip.edit.token, 'PATCH', trip.note, { text: 'x' })).status).toBe(403);
  });
});

describe('the guest view', () => {
  it('holds the trip, the role and the closing time, and no links', async () => {
    const trip = await sharedTrip();
    const response = await guest(trip.view.token, 'GET', '/api/guest');
    const text = await response.clone().text();
    expect(await readJson<GuestView>(response)).toMatchObject({
      guestName: 'Vic',
      role: 'view',
      closesAt: ENDED.replace('Z', '.000Z'),
      trip: { id: trip.id, name: 'Secret holiday' },
    });
    for (const hidden of ['Eddie', trip.edit.link.id, trip.view.link.id, 'token']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('records who added a stop or instruction, whatever the request claims', async () => {
    const trip = await sharedTrip();
    const { token } = trip.edit;
    await guest(token, 'POST', `${trip.base}/stops`, { ...stopInput('Venice'), addedBy: 'Mallory' });
    await guest(token, 'POST', `${trip.base}/stops/${trip.rome}/instructions`, { text: 'b', addedBy: null });
    await guest(token, 'PATCH', trip.note, { addedBy: 'Mallory' });
    const after = await ownerTrip('GET', trip.base);
    expect(after.stops.map((stop) => stop.addedBy)).toEqual([null, null, 'Eddie']);
    expect(after.stops[0]?.instructions.map((i) => i.addedBy)).toEqual([null, 'Eddie']);
  });
});

describe('what a guest may delete', () => {
  it('is only what was added through the same link, even with the same name', async () => {
    const trip = await sharedTrip();
    const anna = await share(trip.id, 'edit', 'Anna');
    const otherAnna = await share(trip.id, 'edit', 'Anna');
    const path = `${trip.base}/stops/${trip.rome}/instructions`;
    const added = await readJson<Trip>(await guest(anna.token, 'POST', path, { text: 'Mine' }));
    const instructions = added.stops[0]?.instructions ?? [];
    expect(instructions.map((i) => i.isMine)).toEqual([false, true]);
    expect(JSON.stringify(added)).not.toContain(anna.link.id);
    const mine = `${trip.base}/instructions/${instructions[1]?.id}`;
    expect((await guest(otherAnna.token, 'DELETE', mine)).status).toBe(403);
    expect((await guest(anna.token, 'DELETE', mine)).status).toBe(200);
    const seenByOwner = await (await owner('GET', trip.base)).text();
    expect(seenByOwner).not.toMatch(/isMine|LinkId/);
  });
});

describe('limits', () => {
  it('holds 200 instructions in a stop, also when two arrive at once', async () => {
    const trip = await sharedTrip();
    await testEnv.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 198)
       INSERT INTO instructions (id, stop_id, position, text, moment, must_know)
       SELECT 'filler' || i, ?, i, 'x', 'stay', 0 FROM n`,
    )
      .bind(trip.rome)
      .run();
    const add = () =>
      guest(trip.edit.token, 'POST', `${trip.base}/stops/${trip.rome}/instructions`, { text: 'y' });
    const responses = await Promise.all([add(), add()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await ownerTrip('GET', trip.base)).stops[0]?.instructions).toHaveLength(200);
  });

  it('lets a link change or look up 120 times in 10 minutes, and read freely', async () => {
    const trip = await sharedTrip();
    const { token } = trip.edit;
    const uses = async () =>
      testEnv.DB.prepare('SELECT window_uses AS n FROM share_links WHERE id = ?')
        .bind(trip.edit.link.id)
        .first<{ n: number }>();
    await guest(token, 'GET', trip.base);
    expect(await uses()).toEqual({ n: 0 });
    await guest(token, 'GET', '/api/places?q=rome');
    expect(await uses()).toEqual({ n: 1 });
    await testEnv.DB.prepare('UPDATE share_links SET window_uses = 119').run();
    const change = () => guest(token, 'PATCH', trip.note, { text: 'z' });
    expect((await change()).status).toBe(200);
    for (const response of [await change(), await guest(token, 'GET', '/api/places?q=rome')]) {
      expect(await errorOf(response)).toMatchObject({ status: 429, code: 'too_many_attempts' });
    }
    expect(await uses()).toEqual({ n: 120 });
    expect((await guest(token, 'GET', trip.base)).status).toBe(200);
    clock = new Date(clock.getTime() + 10 * 60 * 1000);
    expect((await change()).status).toBe(200);
  });
});

describe('closing', () => {
  const open = async (trip: Shared) => (await guest(trip.view.token, 'GET', trip.base)).status;

  it('happens at midnight after the last day on the clocks of the last stop', async () => {
    const trip = await sharedTrip();
    clock = new Date(Date.parse(ENDED) - 1);
    expect(await open(trip)).toBe(200);
    clock = new Date(ENDED);
    expect(await open(trip)).toBe(410);
    expect(closesAt({ startDate: '2027-05-01', stops: (await ownerTrip('GET', trip.base)).stops })).toEqual(
      new Date(ENDED),
    );
  });

  /** Each change is made after the trip has ended, with no guest request in between. */
  const reopenings: [string, (t: Shared) => [string, string, unknown?]][] = [
    ['a later start date', (t) => ['PATCH', t.base, { startDate: '2027-06-01' }]],
    ['more nights', (t) => ['PATCH', `${t.base}/stops/${t.rome}`, { nights: 30 }]],
    ['another stop', (t) => ['POST', `${t.base}/stops`, stopInput('Venice')]],
    ['a later time zone', (t) => ['PATCH', `${t.base}/stops/${t.florence}`, { timeZone: 'America/Lima' }]],
  ];
  it.each(reopenings)('is for good: %s does not reopen a link', async (_case, change) => {
    const trip = await sharedTrip();
    clock = new Date(ENDED);
    expect((await owner(...change(trip))).ok).toBe(true);
    clock = new Date(BEFORE);
    await expectClosed(await guest(trip.view.token, 'GET', trip.base), ENDED_MESSAGE);
  });

  const shortenings: [string, (t: Shared) => [string, string, unknown?]][] = [
    ['an earlier start date', (t) => ['PATCH', t.base, { startDate: '2027-03-01' }]],
    ['deleting the last stop', (t) => ['DELETE', `${t.base}/stops/${t.florence}`]],
  ];
  it.each(shortenings)('is for good after %s ends the trip and it is moved back', async (_case, change) => {
    const trip = await sharedTrip();
    clock = new Date('2027-05-04T12:00:00Z');
    expect((await owner(...change(trip))).ok).toBe(true);
    await owner('PATCH', trip.base, { startDate: '2027-08-01' });
    await expectClosed(await guest(trip.view.token, 'GET', trip.base), ENDED_MESSAGE);
  });

  it('follows the zone of whichever stop is last after reordering', async () => {
    const trip = await sharedTrip();
    await owner('PATCH', `${trip.base}/stops/${trip.rome}`, { timeZone: 'Asia/Tokyo' });
    clock = new Date('2027-05-05T16:00:00Z');
    expect(await open(trip)).toBe(200);
    await owner('PUT', `${trip.base}/stop-order`, { stopIds: [trip.florence, trip.rome] });
    expect(await open(trip)).toBe(410);
  });

  it('gives a guest nothing back when their own change ends the trip', async () => {
    const trip = await sharedTrip();
    // One night less in Rome ends the trip on 4 May, which has passed by then.
    clock = new Date('2027-05-05T10:00:00Z');
    const response = await guest(trip.edit.token, 'PATCH', `${trip.base}/stops/${trip.rome}`, { nights: 1 });
    await expectClosed(response, ENDED_MESSAGE);
    await owner('PATCH', trip.base, { startDate: '2027-06-01' });
    expect(await open(trip)).toBe(410);
  });

  it('keeps the whole trip for the owner and refuses new links', async () => {
    const trip = await sharedTrip();
    await guest(trip.edit.token, 'POST', `${trip.base}/stops/${trip.rome}/instructions`, { text: 'Added' });
    clock = new Date(ENDED);
    expect((await ownerTrip('GET', trip.base)).stops[0]?.instructions).toHaveLength(2);
    const { links } = await readJson<{ links: ShareLink[] }>(await owner('GET', `${trip.base}/share-links`));
    expect(links.map((link) => link.status)).toEqual(['ended', 'ended']);
    const body = { guestName: 'Late', role: 'view' };
    expect((await owner('POST', `${trip.base}/share-links`, body)).status).toBe(400);
  });

  it('judges a slow change by the time it is written, not the time it arrived', async () => {
    const trip = await sharedTrip();
    const body = new ReadableStream(
      {
        pull(controller) {
          clock = new Date(ENDED);
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ startDate: '2027-08-01' })));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const app = createApp(dependencies);
    const init = { method: 'PATCH', headers: { Cookie: cookie }, body, duplex: 'half' };
    expect((await app.request(`${ORIGIN}${trip.base}`, init, testEnv)).status).toBe(200);
    await expectClosed(await guest(trip.view.token, 'GET', trip.base), ENDED_MESSAGE);
  });

  it('gives the neutral answer once the trip is deleted', async () => {
    const trip = await sharedTrip();
    await owner('DELETE', trip.base);
    await expectClosed(await guest(trip.view.token, 'GET', trip.base), GONE_MESSAGE);
  });
});

describe('parallel requests', () => {
  it('all succeed when nothing stands against them', async () => {
    const trip = await sharedTrip();
    const add = (text: string) =>
      guest(trip.edit.token, 'POST', `${trip.base}/stops/${trip.rome}/instructions`, { text });
    const responses = await Promise.all(['a', 'b', 'c', 'd'].map(add));
    expect(responses.map((r) => r.status)).toEqual([201, 201, 201, 201]);
  });

  it('cannot reopen a link by extending a trip while another change ends it', async () => {
    const trip = await sharedTrip();
    await Promise.all(
      ['2027-01-01', '2027-08-01'].map((startDate) => owner('PATCH', trip.base, { startDate })),
    );
    const { startDate } = await ownerTrip('GET', trip.base);
    // Whichever write came last, a trip that was ever over when replaced has closed its links.
    const status = (await guest(trip.view.token, 'GET', trip.base)).status;
    if (startDate === '2027-01-01') expect(status).toBe(410);
    await owner('PATCH', trip.base, { startDate: '2027-09-01' });
    if (startDate === '2027-01-01') expect((await guest(trip.view.token, 'GET', trip.base)).status).toBe(410);
  });

  it('writes nothing for a guest whose link is stopped between the check and the write', async () => {
    const trip = await sharedTrip();
    await owner('DELETE', `${trip.base}/share-links/${trip.edit.link.id}`);
    const rename = testEnv.DB.prepare("UPDATE trips SET start_date = '2027-07-01'");
    await expect(
      writeToTrip(testEnv.DB, {
        tripId: trip.id,
        now: () => clock,
        statements: [rename],
        linkId: trip.edit.link.id,
      }),
    ).rejects.toMatchObject({ code: 'link_closed' });
    expect((await ownerTrip('GET', trip.base)).startDate).toBe('2027-05-01');
  });

  it('judges again when another write got in between', async () => {
    const trip = await sharedTrip();
    let interfered = false;
    const db = new Proxy(testEnv.DB, {
      get(target, property) {
        if (property === 'prepare') return target.prepare.bind(target);
        return async (statements: Parameters<typeof target.batch>[0]) => {
          const isWrite = statements.length === 3;
          if (isWrite && !interfered) {
            interfered = true;
            await owner('PATCH', trip.base, { startDate: '2027-01-01' });
          }
          return target.batch(statements);
        };
      },
    });
    const extend = testEnv.DB.prepare("UPDATE trips SET start_date = '2027-07-01'");
    await writeToTrip(db, { tripId: trip.id, now: () => clock, statements: [extend] });
    expect((await ownerTrip('GET', trip.base)).startDate).toBe('2027-07-01');
    await expectClosed(await guest(trip.view.token, 'GET', trip.base), ENDED_MESSAGE);
  });
});

describe('tokens', () => {
  const rows = async (table: string) => (await testEnv.DB.prepare(`SELECT * FROM ${table}`).all()).results;

  it('are long, and only their hash is stored', async () => {
    const trip = await sharedTrip();
    expect(trip.view.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(await rows('share_links'))).not.toContain(trip.view.token);
  });

  it('are limited when wrong, without writing for valid requests', async () => {
    const trip = await sharedTrip();
    await guest(trip.view.token, 'GET', trip.base);
    expect(await rows('sign_in_attempts')).toEqual([]);
    for (let i = 0; i < 10; i += 1) expect((await guest(`wrong${i}`, 'GET', '/api/guest')).status).toBe(410);
    expect((await guest('wrong', 'GET', '/api/guest')).status).toBe(429);
    // Others on the same address are not shut out by those guesses.
    expect((await guest(trip.view.token, 'GET', '/api/guest')).status).toBe(200);
    expect(await rows('sign_in_attempts')).toHaveLength(10);
  });

  it('need a name and a known role to be made', async () => {
    const trip = await sharedTrip();
    for (const [body, field] of [
      [{ guestName: ' ', role: 'view' }, 'guestName'],
      [{ guestName: 'A', role: 'owner' }, 'role'],
    ] as const) {
      const error = await errorOf(await owner('POST', `${trip.base}/share-links`, body));
      expect(error).toMatchObject({ code: 'invalid', field });
    }
  });
});
