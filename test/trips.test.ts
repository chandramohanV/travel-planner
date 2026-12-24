// Trips, stops, transport and instructions.
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_STOPS, type Trip } from '../shared/trip';
import { findTrip } from '../worker/db/trips';
import { call, errorOf, readJson, resetDatabase, signIn, signedInClient, stopInput, testEnv } from './api';

let api: Awaited<ReturnType<typeof signedInClient>>;
beforeEach(async () => {
  await resetDatabase();
  api = await signedInClient();
});

const train = { mode: 'train', departsAt: '2027-05-03T10:00', booked: true, note: null, ticketUrl: null };

function ids(trip: Trip): string[] {
  return trip.stops.map((stop) => stop.id);
}

async function tripWithTwoStops() {
  const created = await api.newTrip('Rome', 'Florence');
  const [rome = '', florence = ''] = ids(created);
  const base = `/api/trips/${created.id}`;
  return { base, rome, florence };
}

describe('trips', () => {
  it('names a new trip after its first stop, and lists trips by start date', async () => {
    const created = await api.send('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [stopInput('Rome')],
    });
    expect(created.status).toBe(201);
    await api.send('POST', '/api/trips', {
      name: 'Spring',
      startDate: '2027-04-01',
      stops: [stopInput('Oslo')],
    });
    const { trips } = await readJson<{ trips: Trip[] }>(await api.send('GET', '/api/trips'));
    expect(trips.map((t) => t.name)).toEqual(['Spring', 'Rome']);
    expect(trips[1]?.stops[0]).toMatchObject({ name: 'Rome', position: 0, stayName: null, instructions: [] });
  });

  it('reads, changes and deletes a trip, leaving nothing behind', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    await api.send('PUT', `${base}/transports/${rome}/${florence}`, train);
    await api.send('POST', `${base}/stops/${rome}/instructions`, { text: 'x' });
    expect((await api.trip('GET', base)).name).toBe('Rome');
    const changed = await api.trip('PATCH', base, { name: 'Italy', startDate: '2027-06-01' });
    expect(changed).toMatchObject({ name: 'Italy', startDate: '2027-06-01' });
    expect(changed.transports[0]?.departsAt).toBe(train.departsAt);
    expect(await api.trip('PATCH', base, {})).toEqual(changed);
    expect((await api.send('DELETE', base)).status).toBe(204);
    expect((await api.send('GET', base)).status).toBe(404);
    for (const table of ['stops', 'transports', 'instructions']) {
      expect((await testEnv.DB.prepare(`SELECT * FROM ${table}`).all()).results).toEqual([]);
    }
  });

  it.each([
    [{ startDate: '2027-02-30', stops: [stopInput('Rome')] }, 'startDate'],
    [{ startDate: '2027-05-01', stops: [] }, 'stops'],
    [{ startDate: '2027-05-01', stops: [stopInput('Rome', { nights: 0 })] }, 'stops.0.nights'],
  ])('names the field that is wrong', async (body, field) => {
    const error = await errorOf(await api.send('POST', '/api/trips', body));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field });
  });
});

describe('reading one trip', () => {
  it('uses the indexes instead of reading whole tables', async () => {
    const { id } = await api.newTrip('Rome');
    const queries: string[] = [];
    const db = new Proxy(testEnv.DB, {
      get(target, property) {
        if (property === 'batch') return target.batch.bind(target);
        return (sql: string) => {
          queries.push(sql);
          return target.prepare(sql);
        };
      },
    });
    expect((await findTrip(db, id))?.id).toBe(id);
    expect(queries).toHaveLength(4);
    for (const sql of queries) {
      const plan = await testEnv.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(id).all<{ detail: string }>();
      expect(plan.results.filter(({ detail }) => detail.startsWith('SCAN'))).toEqual([]);
    }
  });
});

describe('stops', () => {
  it('adds a second stop without touching the instructions of the first', async () => {
    const created = await api.newTrip('Rome');
    const base = `/api/trips/${created.id}`;
    const before = await api.trip('POST', `${base}/stops/${ids(created)[0]}/instructions`, { text: 'Keys' });
    const response = await api.send('POST', `${base}/stops`, stopInput('Florence'));
    expect(response.status).toBe(201);
    const after = await readJson<Trip>(response);
    expect(after.stops.map((s) => [s.name, s.position])).toEqual([
      ['Rome', 0],
      ['Florence', 1],
    ]);
    expect(after.stops[0]?.instructions).toEqual(before.stops[0]?.instructions);
  });

  it('changes a stop: null clears a field, an absent field stays', async () => {
    const { base, rome } = await tripWithTwoStops();
    await api.send('PATCH', `${base}/stops/${rome}`, { stayName: 'Hotel', stayNote: 'Ring twice' });
    const trip = await api.trip('PATCH', `${base}/stops/${rome}`, { stayName: null, nights: 4 });
    expect(trip.stops[0]).toMatchObject({ name: 'Rome', nights: 4, stayName: null, stayNote: 'Ring twice' });
  });

  it('asks before deleting a stop with instructions or transport', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    await api.send('PUT', `${base}/transports/${rome}/${florence}`, train);
    for (const stopId of [rome, florence]) {
      const error = await errorOf(await api.send('DELETE', `${base}/stops/${stopId}`));
      expect(error).toMatchObject({ status: 409, code: 'needs_confirmation' });
    }
    const trip = await api.trip('DELETE', `${base}/stops/${rome}?confirm=true`);
    expect(trip.stops.map((s) => [s.name, s.position])).toEqual([['Florence', 0]]);
    expect(trip.transports).toEqual([]);
  });

  it('deletes an empty stop at once, but never the last one', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    expect((await api.send('DELETE', `${base}/stops/${florence}`)).status).toBe(200);
    const error = await errorOf(await api.send('DELETE', `${base}/stops/${rome}?confirm=true`));
    expect(error).toMatchObject({ status: 400, code: 'invalid' });
  });

  it('keeps one stop when both are deleted at the same time', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    const responses = await Promise.all(
      [rome, florence].map((id) => api.send('DELETE', `${base}/stops/${id}`)),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await api.trip('GET', base)).stops.map((s) => s.position)).toEqual([0]);
  });

  it('keeps the stop limit when two stops are added at the same time', async () => {
    const created = await api.newTrip(...Array.from({ length: MAX_STOPS - 1 }, (_, i) => `Stop ${i}`));
    const base = `/api/trips/${created.id}`;
    const add = () => api.send('POST', `${base}/stops`, stopInput('Extra'));
    const responses = await Promise.all([add(), add()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
    const { stops } = await api.trip('GET', base);
    expect(stops.map((s) => s.position)).toEqual([...Array(MAX_STOPS).keys()]);
  });

  it('reorders stops without touching transport or instructions', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    await api.send('POST', `${base}/stops/${rome}/instructions`, { text: 'Keys' });
    const before = await api.trip('PUT', `${base}/transports/${rome}/${florence}`, train);
    const after = await api.trip('PUT', `${base}/stop-order`, { stopIds: [florence, rome] });
    expect(ids(after)).toEqual([florence, rome]);
    expect(after.transports).toEqual(before.transports);
    expect(after.stops[1]?.instructions).toEqual(before.stops[0]?.instructions);
  });

  it('rejects an order with missing, extra or duplicate stops', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    for (const stopIds of [[rome], [rome, florence, 'other'], [rome, rome], [rome, 'other']]) {
      const error = await errorOf(await api.send('PUT', `${base}/stop-order`, { stopIds }));
      expect(error).toMatchObject({ status: 400, code: 'invalid', field: 'stopIds' });
    }
  });
});

describe('transport', () => {
  it('creates, replaces and removes the transport between two stops', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    const path = `${base}/transports/${rome}/${florence}`;
    const first = await api.trip('PUT', path, train);
    expect(first.transports).toMatchObject([{ fromStopId: rome, toStopId: florence, ...train }]);
    const second = await api.trip('PUT', path, { ...train, mode: 'bus', booked: false, departsAt: null });
    expect(second.transports).toMatchObject([{ mode: 'bus', booked: false, departsAt: null }]);
    expect(second.transports[0]?.id).toBe(first.transports[0]?.id);
    expect((await api.trip('DELETE', path)).transports).toEqual([]);
  });

  it('refuses transport from a stop to itself and unsafe ticket links', async () => {
    const { base, rome, florence } = await tripWithTwoStops();
    expect((await api.send('PUT', `${base}/transports/${rome}/${rome}`, train)).status).toBe(400);
    const error = await errorOf(
      await api.send('PUT', `${base}/transports/${rome}/${florence}`, {
        ...train,
        ticketUrl: 'http://x.test',
      }),
    );
    expect(error).toMatchObject({ code: 'invalid', field: 'ticketUrl' });
  });
});

describe('instructions', () => {
  it('adds with defaults in order, changes, clears and deletes', async () => {
    const { base, rome } = await tripWithTwoStops();
    const path = `${base}/stops/${rome}/instructions`;
    expect((await api.send('POST', path, { text: 'First' })).status).toBe(201);
    const added = await api.trip('POST', path, { text: 'Second', detail: 'd', mustKnow: true });
    expect(added.stops[0]?.instructions).toMatchObject([
      {
        text: 'First',
        position: 0,
        moment: 'arrival',
        mustKnow: false,
        detail: null,
        at: null,
        mapUrl: null,
      },
      { text: 'Second', position: 1, mustKnow: true },
    ]);
    const second = `${base}/instructions/${added.stops[0]?.instructions[1]?.id}`;
    const changed = await api.trip('PATCH', second, { detail: null, moment: 'stay' });
    expect(changed.stops[0]?.instructions[1]).toMatchObject({ detail: null, moment: 'stay', mustKnow: true });
    expect((await api.trip('DELETE', second)).stops[0]?.instructions).toHaveLength(1);
  });

  it('refuses a map link that is not Google Maps', async () => {
    const { base, rome } = await tripWithTwoStops();
    const body = { text: 'x', mapUrl: 'https://google.com.evil.com/maps' };
    const error = await errorOf(await api.send('POST', `${base}/stops/${rome}/instructions`, body));
    expect(error).toMatchObject({ code: 'invalid', field: 'mapUrl' });
  });
});

describe('ticking off', () => {
  async function tripWithNote() {
    const { base, rome, florence } = await tripWithTwoStops();
    const trip = await api.trip('POST', `${base}/stops/${rome}/instructions`, { text: 'Keys' });
    const note = `${base}/instructions/${trip.stops[0]?.instructions[0]?.id}`;
    const tick = (done: boolean, changedAt: string) => api.trip('PUT', `${note}/done`, { done, changedAt });
    return { base, rome, florence, note, tick };
  }
  const isDone = (trip: Trip) => trip.stops.flatMap((s) => s.instructions)[0]?.done;

  it('starts unticked and the last change wins by the time it was made', async () => {
    const { base, tick } = await tripWithNote();
    expect(isDone(await api.trip('GET', base))).toBe(false);
    expect(isDone(await tick(true, '2026-05-02T10:00:00Z'))).toBe(true);
    expect(isDone(await tick(false, '2026-05-02T09:59:59.999Z'))).toBe(true);
    expect(isDone(await tick(false, '2026-05-02T10:00:01Z'))).toBe(false);
  });

  it('treats a time in the future as now, so later ticks still count', async () => {
    const { tick } = await tripWithNote();
    await tick(true, '2199-01-01T00:00:00Z');
    expect(isDone(await tick(false, new Date().toISOString()))).toBe(false);
  });

  it('keeps the tick when things are changed, added or moved', async () => {
    const { base, rome, florence, note, tick } = await tripWithNote();
    await tick(true, new Date().toISOString());
    await api.send('PATCH', note, { text: 'All keys', done: false });
    await api.send('POST', `${base}/stops`, stopInput('Venice'));
    const { stops } = await api.trip('GET', base);
    const stopIds = [florence, rome, stops[2]?.id];
    expect(isDone(await api.trip('PUT', `${base}/stop-order`, { stopIds }))).toBe(true);
  });

  it.each([
    [{ done: 'yes', changedAt: '2026-05-02T10:00:00Z' }, 'done'],
    [{ done: true, changedAt: 'yesterday' }, 'changedAt'],
  ])('refuses %o', async (body, field) => {
    const { note } = await tripWithNote();
    const error = await errorOf(await api.send('PUT', `${note}/done`, body));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field });
  });
});

describe('emergency number', () => {
  it('is stored, changed, cleared and limited to 30 characters', async () => {
    const { base, rome } = await tripWithTwoStops();
    const stopPath = `${base}/stops/${rome}`;
    const number = async (emergencyNumber: string | null) =>
      (await api.trip('PATCH', stopPath, { emergencyNumber })).stops[0]?.emergencyNumber;
    expect((await api.trip('GET', base)).stops[0]?.emergencyNumber).toBeNull();
    expect(await number(' 112 ')).toBe('112');
    expect(await number(null)).toBeNull();
    const error = await errorOf(await api.send('PATCH', stopPath, { emergencyNumber: '1'.repeat(31) }));
    expect(error).toMatchObject({ code: 'invalid', field: 'emergencyNumber' });
  });
});

describe('ids from another trip', () => {
  it('are not found, and nothing changes', async () => {
    const mine = await tripWithTwoStops();
    const other = await tripWithTwoStops();
    const withNote = await api.trip('POST', `${other.base}/stops/${other.rome}/instructions`, { text: 'x' });
    const note = `${mine.base}/instructions/${withNote.stops[0]?.instructions[0]?.id}`;
    const attempts: [string, string, unknown?][] = [
      ['PATCH', `${mine.base}/stops/${other.rome}`, { name: 'x' }],
      ['DELETE', `${mine.base}/stops/${other.rome}?confirm=true`],
      ['PUT', `${mine.base}/transports/${mine.rome}/${other.florence}`, train],
      ['DELETE', `${mine.base}/transports/${other.rome}/${other.florence}`],
      ['POST', `${mine.base}/stops/${other.rome}/instructions`, { text: 'x' }],
      ['PATCH', note, { text: 'y' }],
      ['DELETE', note],
      ['PUT', `${note}/done`, { done: true, changedAt: '2026-01-01T00:00:00Z' }],
    ];
    for (const [method, path, body] of attempts) {
      const error = await errorOf(await api.send(method, path, body));
      expect(error, `${method} ${path}`).toMatchObject({ status: 404, code: 'not_found' });
    }
    expect(await api.trip('GET', other.base)).toEqual(withNote);
  });
});

describe('updatedAt', () => {
  it('moves forward on every write, even within one millisecond', async () => {
    const cookie = await signIn();
    const dependencies = { now: () => new Date('2027-01-01T10:00:00.000Z') };
    const write = async (method: string, path: string, body: unknown) =>
      readJson<Trip>(await call(method, path, { cookie, body, dependencies }));
    const trip = await write('POST', '/api/trips', { startDate: '2027-05-01', stops: [stopInput('Rome')] });
    const base = `/api/trips/${trip.id}`;
    const stopped = await write('POST', `${base}/stops`, stopInput('Florence'));
    const noted = await write('POST', `${base}/stops/${trip.stops[0]?.id}/instructions`, { text: 'Keys' });
    const moved = await write('PUT', `${base}/transports/${trip.stops[0]?.id}/${stopped.stops[1]?.id}`, {
      mode: 'train',
      departsAt: null,
      booked: false,
      note: null,
      ticketUrl: null,
    });
    const times = [trip, stopped, noted, moved].map((t) => t.updatedAt);
    expect(times).toEqual([
      '2027-01-01T10:00:00.000Z',
      '2027-01-01T10:00:00.001Z',
      '2027-01-01T10:00:00.002Z',
      '2027-01-01T10:00:00.003Z',
    ]);
  });
});
