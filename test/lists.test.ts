// Saved lists, copying a trip and stop locations.
import { beforeEach, describe, expect, it } from 'vitest';
import type { InstructionList } from '../shared/lists';
import type { Trip } from '../shared/trip';
import { call, errorOf, PDF, readJson, resetDatabase, signedInClient, signIn, stopInput } from './api';

let client: Awaited<ReturnType<typeof signedInClient>>;
beforeEach(async () => {
  await resetDatabase();
  client = await signedInClient();
});

const ITEMS = [
  { text: 'Pack the charger', moment: 'before' },
  { text: 'Buy water', detail: 'Two bottles', mustKnow: true },
];

async function saveList(name = 'Usual', items: object[] = ITEMS) {
  return readJson<InstructionList>(await client.send('POST', '/api/lists', { name, items }));
}
const lists = async () =>
  (await readJson<{ lists: InstructionList[] }>(await client.send('GET', '/api/lists'))).lists;
const texts = (trip: Trip, stop = 0) => trip.stops[stop]?.instructions.map((i) => i.text);

describe('lists', () => {
  it('are saved with defaults, listed by name, replaced and deleted', async () => {
    const usual = await saveList();
    await saveList('Beach', [{ text: 'Towel' }]);
    expect((await lists()).map((list) => list.name)).toEqual(['Beach', 'Usual']);
    expect((await lists())[1]).toEqual({
      id: usual.id,
      name: 'Usual',
      items: [
        { text: 'Pack the charger', detail: null, moment: 'before', mustKnow: false, mapUrl: null },
        { text: 'Buy water', detail: 'Two bottles', moment: 'arrival', mustKnow: true, mapUrl: null },
      ],
    });
    await client.send('PUT', `/api/lists/${usual.id}`, { name: 'Daily', items: [{ text: 'Only this' }] });
    expect((await lists())[1]).toMatchObject({ name: 'Daily', items: [{ text: 'Only this' }] });
    expect((await client.send('DELETE', `/api/lists/${usual.id}`)).status).toBe(204);
    expect(await lists()).toHaveLength(1);
  });

  it.each([
    [{ name: ' ', items: [{ text: 'a' }] }, 'name'],
    [{ name: 'x', items: [] }, 'items'],
    [{ name: 'x', items: [{ text: '' }] }, 'items.0.text'],
    [{ name: 'x', items: Array(201).fill({ text: 'a' }) }, 'items'],
  ])('refuses invalid input', async (input, field) => {
    const error = await errorOf(await client.send('POST', '/api/lists', input));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field });
  });

  it('are not found once gone', async () => {
    const body = { name: 'x', items: [{ text: 'a' }] };
    for (const response of [
      await client.send('PUT', '/api/lists/none', body),
      await client.send('DELETE', '/api/lists/none'),
    ]) {
      expect(await errorOf(response)).toMatchObject({ status: 404, code: 'not_found' });
    }
  });

  it('are added after what a stop already has', async () => {
    const list = await saveList();
    const trip = await client.newTrip('Rome');
    const stop = `/api/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
    await client.send('POST', `${stop}/instructions`, { text: 'First' });
    const response = await client.send('POST', `${stop}/lists/${list.id}`);
    expect(response.status).toBe(201);
    const changed = await readJson<Trip>(response);
    expect(texts(changed)).toEqual(['First', 'Pack the charger', 'Buy water']);
    expect(changed.stops[0]?.instructions.map((i) => i.position)).toEqual([0, 1, 2]);
    expect(changed.stops[0]?.instructions[2]).toMatchObject({ mustKnow: true, detail: 'Two bottles' });
  });

  it('are added whole or not at all', async () => {
    const big = await saveList('Big', Array(199).fill({ text: 'x' }));
    const small = await saveList();
    const trip = await client.newTrip('Rome');
    const stop = `/api/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
    expect((await client.send('POST', `${stop}/lists/${big.id}`)).status).toBe(201);
    const error = await errorOf(await client.send('POST', `${stop}/lists/${small.id}`));
    expect(error).toMatchObject({ status: 400, code: 'invalid' });
    expect((await client.trip('GET', `/api/trips/${trip.id}`)).stops[0]?.instructions).toHaveLength(199);
  });

  it('fill the stops of a new trip', async () => {
    const usual = await saveList();
    const beach = await saveList('Beach', [{ text: 'Towel' }]);
    const trip = await client.trip('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [stopInput('Rome'), { ...stopInput('Bari'), listIds: [beach.id, usual.id] }],
    });
    expect(texts(trip, 0)).toEqual([]);
    expect(texts(trip, 1)).toEqual(['Towel', 'Pack the charger', 'Buy water']);
  });

  it('that no longer exist create no trip', async () => {
    const response = await client.send('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [{ ...stopInput('Rome'), listIds: ['none'] }],
    });
    expect((await errorOf(response)).status).toBe(400);
    expect(await (await client.send('GET', '/api/trips')).json()).toEqual({ trips: [] });
  });

  it('are part of the export', async () => {
    await saveList();
    const text = await (await client.send('GET', '/api/export?format=text')).text();
    expect(text).toContain('Saved lists\n\nUsual:\n- Pack the charger');
  });
});

describe('copying a trip', () => {
  async function fullTrip() {
    const trip = await client.newTrip('Rome', 'Florence');
    const base = `/api/trips/${trip.id}`;
    const [rome = '', florence = ''] = trip.stops.map((stop) => stop.id);
    await client.send('PATCH', `${base}/stops/${rome}`, { latitude: 41.9, longitude: 12.5 });
    await client.send('PUT', `${base}/transports/${rome}/${florence}`, {
      mode: 'train',
      departsAt: '2027-05-03T10:15',
      booked: true,
      note: 'Platform 2',
      ticketUrl: 'https://tickets.example/x',
    });
    const added = await client.trip('POST', `${base}/stops/${rome}/instructions`, {
      text: 'Museum',
      at: '2027-05-02T14:00',
      moment: 'stay',
    });
    const note = `${base}/instructions/${added.stops[0]?.instructions[0]?.id}`;
    await client.send('PUT', `${note}/done`, { done: true, changedAt: '2027-01-01T00:00:00Z' });
    await client.send('PUT', `${note}/reminder`, { kind: 'at', at: '2027-05-01T20:00' });
    await client.send('POST', `${base}/share-links`, { guestName: 'Anna', role: 'view' });
    await call('POST', `${note}/attachments?name=a.pdf`, { cookie: await signIn(), rawBody: PDF });
    return client.trip('GET', base);
  }

  it('shifts every date and leaves out what belonged to the old journey', async () => {
    const source = await fullTrip();
    expect(source.stops[0]?.instructions[0]?.attachments).toHaveLength(1);
    const response = await client.send('POST', `/api/trips/${source.id}/copy`, { startDate: '2027-10-30' });
    expect(response.status).toBe(201);
    const copy = await readJson<Trip>(response);
    expect(copy).toMatchObject({ name: source.name, startDate: '2027-10-30' });
    expect(copy.id).not.toBe(source.id);
    expect(copy.stops.map((stop) => [stop.name, stop.latitude, stop.longitude])).toEqual([
      ['Rome', 41.9, 12.5],
      ['Florence', null, null],
    ]);
    expect(copy.stops[0]?.instructions[0]).toMatchObject({
      text: 'Museum',
      stopId: copy.stops[0]?.id,
      at: '2027-10-31T14:00',
      done: false,
      attachments: [],
      reminder: { kind: 'at', at: '2027-10-30T20:00' },
    });
    expect(copy.transports[0]).toMatchObject({
      fromStopId: copy.stops[0]?.id,
      toStopId: copy.stops[1]?.id,
      departsAt: '2027-11-01T10:15',
      booked: false,
      ticketUrl: null,
      note: 'Platform 2',
    });
    const links = await client.send('GET', `/api/trips/${copy.id}/share-links`);
    expect(await links.json()).toEqual({ links: [] });
    expect(await client.trip('GET', `/api/trips/${source.id}`)).toEqual(source);
  });

  it('takes a new name and checks the date', async () => {
    const source = await client.newTrip('Rome');
    const path = `/api/trips/${source.id}/copy`;
    const copy = await client.trip('POST', path, { startDate: '2028-01-01', name: 'Again' });
    expect(copy.name).toBe('Again');
    const error = await errorOf(await client.send('POST', path, { startDate: '2028-02-30' }));
    expect(error).toMatchObject({ status: 400, field: 'startDate' });
  });
});

describe('stop locations', () => {
  it('are stored as a pair and can be cleared', async () => {
    const trip = await client.trip('POST', '/api/trips', {
      startDate: '2027-05-01',
      stops: [stopInput('Rome', { latitude: -90, longitude: 180 })],
    });
    expect(trip.stops[0]).toMatchObject({ latitude: -90, longitude: 180 });
    const path = `/api/trips/${trip.id}/stops/${trip.stops[0]?.id}`;
    const cleared = await client.trip('PATCH', path, { latitude: null, longitude: null });
    expect(cleared.stops[0]).toMatchObject({ latitude: null, longitude: null });
  });

  it.each([
    { latitude: 1 },
    { longitude: null },
    { latitude: 1, longitude: null },
    { latitude: 91, longitude: 0 },
    { latitude: 0, longitude: -181 },
  ])('refuses %o', async (location) => {
    const trip = await client.newTrip('Rome');
    const path = `/api/trips/${trip.id}/stops`;
    expect((await client.send('PATCH', `${path}/${trip.stops[0]?.id}`, location)).status).toBe(400);
    expect((await client.send('POST', path, { ...stopInput('Bari'), ...location })).status).toBe(400);
  });
});
