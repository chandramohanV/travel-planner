// Place lookup (with a fake Open-Meteo) and the downloads.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dependencies } from '../worker/env';
import { call, errorOf, resetDatabase, signedInClient, signIn } from './api';

let cookie: string;
beforeEach(async () => {
  // Failed lookups are logged on purpose; keep the test output readable.
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await resetDatabase();
  cookie = await signIn();
});

const search = (fetch: Dependencies['fetch'], q = 'Rome') =>
  call('GET', `/api/places?q=${encodeURIComponent(q)}`, { cookie, dependencies: { fetch } });

describe('GET /api/places', () => {
  it('returns places that have a time zone and sends only the search text', async () => {
    const requested: { url: string; init: RequestInit }[] = [];
    const response = await search((url, init) => {
      requested.push({ url, init });
      const results = [
        {
          name: 'Rome',
          admin1: 'Lazio',
          country: 'Italy',
          timezone: 'Europe/Rome',
          latitude: 41.89,
          longitude: 12.48,
        },
        { name: 'Unplaced', timezone: 'Europe/Rome' },
        { name: 'Nowhere' },
      ];
      return Promise.resolve(Response.json({ results }));
    }, 'Rome & co');
    expect(await response.json()).toEqual({
      places: [
        {
          name: 'Rome',
          region: 'Lazio',
          country: 'Italy',
          timeZone: 'Europe/Rome',
          latitude: 41.89,
          longitude: 12.48,
        },
        {
          name: 'Unplaced',
          region: '',
          country: '',
          timeZone: 'Europe/Rome',
          latitude: null,
          longitude: null,
        },
      ],
    });
    expect(requested[0]?.url).toBe(
      'https://geocoding-api.open-meteo.com/v1/search?name=Rome+%26+co&count=5&language=en&format=json',
    );
    expect(requested[0]?.init.headers).toBeUndefined();
  });

  it('returns an empty list when nothing matches', async () => {
    const response = await search(() => Promise.resolve(Response.json({})));
    expect(await response.json()).toEqual({ places: [] });
  });

  it.each<[string, Dependencies['fetch']]>([
    ['cannot be reached', () => Promise.reject(new Error('offline'))],
    ['fails', () => Promise.resolve(new Response('', { status: 500 }))],
    ['answers something else', () => Promise.resolve(Response.json({ results: 'no' }))],
  ])('says so when the lookup %s', async (_case, fetch) => {
    expect(await errorOf(await search(fetch))).toMatchObject({ status: 502, code: 'lookup_failed' });
  });

  it.each(['', 'a', 'a'.repeat(101)])('refuses the search text "%s"', async (q) => {
    const error = await errorOf(await search(() => Promise.reject(new Error('unused')), q));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field: 'q' });
  });
});

describe('GET /api/export', () => {
  it('downloads every trip as text or JSON', async () => {
    const { newTrip, send } = await signedInClient();
    const trip = await newTrip('Rome');
    const text = await send('GET', '/api/export?format=text');
    expect(text.headers.get('Content-Disposition')).toBe('attachment; filename="travel-plan.txt"');
    expect(text.headers.get('Content-Type')).toContain('text/plain');
    expect(await text.text()).toContain('Rome (2027-05-01 to 2027-05-03, 2 nights, Europe/Rome)');
    const json = await send('GET', '/api/export?format=json');
    expect(json.headers.get('Content-Disposition')).toBe('attachment; filename="travel-plan.json"');
    expect(await json.json()).toEqual({ trips: [trip], lists: [] });
  });

  it('refuses an unknown format', async () => {
    const error = await errorOf(await call('GET', '/api/export?format=pdf', { cookie }));
    expect(error).toMatchObject({ status: 400, code: 'invalid', field: 'format' });
  });
});
