// The place lookup with fake services: what is asked, how the answers are merged and ordered.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import headers from '../app/public/_headers?raw';
import { isSearchable, searchPlaces } from '../app/src/places/searchPlaces';
import type { PlaceFetch } from '../app/src/places/sources';
import {
  fakeServices,
  kempervennen,
  openMeteoTown,
  otherParc,
  photonFeature,
  type FakeServices,
} from './placeServices';

beforeEach(() => {
  // Failed lookups are logged on purpose; keep the test output readable.
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const search = async (query: string, services: FakeServices) => {
  const { fetch, requested } = fakeServices(services);
  const places = await searchPlaces(query, fetch);
  if (!places) throw new Error('The lookup failed');
  return { places, requested };
};
const namesOf = (places: { name: string }[]) => places.map((place) => place.name);
const offline = () => new Error('offline');

describe('searchPlaces', () => {
  it('asks Photon for travel places and, for several words, also for the longest one', async () => {
    const { requested } = await search('center parcs kempervennen', {});
    const photon = requested.filter((url) => url.hostname === 'photon.komoot.io');
    expect(photon.map((url) => url.searchParams.get('q'))).toEqual([
      'center parcs kempervennen',
      'kempervennen',
    ]);
    expect(photon[0]?.searchParams.getAll('osm_tag')).toEqual([
      'tourism',
      'leisure',
      'place',
      'boundary',
      'aeroway',
      'natural',
      'historic',
    ]);
    expect(photon[0]?.searchParams.get('limit')).toBe('8');
    expect(photon[0]?.searchParams.get('lang')).toBe('en');
  });

  it.each(['efteling', 'den bos'])('asks Photon once for "%s"', async (query) => {
    const { requested } = await search(query, {});
    expect(requested.filter((url) => url.hostname === 'photon.komoot.io')).toHaveLength(1);
  });

  it('finds a park whose map name lacks the other words, and puts it first', async () => {
    const { places } = await search('center parcs kempervennen', {
      photon: (q) => (q === 'kempervennen' ? [kempervennen] : [otherParc]),
      zones: ['Europe/Amsterdam', 'Europe/Berlin'],
    });
    expect(places[0]).toEqual({
      name: 'De Kempervennen',
      region: 'Valkenswaard, North Brabant',
      country: 'Netherlands',
      timeZone: 'Europe/Amsterdam',
      latitude: 51.33,
      longitude: 5.46,
    });
    expect(namesOf(places)).toEqual(['De Kempervennen', 'Center Parcs Bispinger Heide']);
  });

  it('asks for all time zones at once, in the order of the places', async () => {
    const { requested } = await search('parc', {
      photon: () => [kempervennen, otherParc],
      zones: ['Europe/Amsterdam', 'Europe/Berlin'],
    });
    const zones = requested.filter((url) => url.hostname === 'api.open-meteo.com');
    expect(zones).toHaveLength(1);
    expect(zones[0]?.searchParams.get('latitude')).toBe('53.08,51.33');
    expect(zones[0]?.searchParams.get('longitude')).toBe('9.95,5.46');
    expect(zones[0]?.searchParams.get('timezone')).toBe('auto,auto');
  });

  it('ranks by the words found, ignoring case and accents, with Photon first among equals', async () => {
    const { places } = await search('Zurich', {
      photon: () => [photonFeature('Uetliberg', [8.49, 47.35]), photonFeature('Zürich', [8.54, 47.37])],
      towns: [openMeteoTown('Zurich', 'Netherlands', [5.39, 53.11])],
      zones: ['Europe/Zurich', 'Europe/Zurich'],
    });
    expect(namesOf(places)).toEqual(['Zürich', 'Zurich', 'Uetliberg']);
  });

  it('keeps one of the same place from both services', async () => {
    const { places, requested } = await search('rome', {
      photon: () => [photonFeature('Rome', [12.48, 41.89], { country: 'Italy' })],
      towns: [openMeteoTown('Rome', 'Italy', [12.51, 41.89]), openMeteoTown('Rome', 'Italy', [13.2, 41.89])],
    });
    expect(places.map((place) => [place.longitude, place.timeZone])).toEqual([
      [12.48, 'Europe/Rome'],
      [13.2, 'Europe/Rome'],
    ]);
    // The zone came with the copy, so none had to be asked.
    expect(requested.some((url) => url.hostname === 'api.open-meteo.com')).toBe(false);
  });

  it('lists a city and the district of the same name once', async () => {
    const { places } = await search('lisbon', {
      photon: () => [
        photonFeature('Lisbon', [-9.14, 38.71], { city: 'Lisbon', country: 'Portugal' }),
        photonFeature('Lisbon', [-9.14, 39.0], { country: 'Portugal' }),
      ],
      zones: ['Europe/Lisbon'],
    });
    expect(places).toHaveLength(1);
  });

  it('gives at most six places and skips those without a name', async () => {
    const features = Array.from({ length: 8 }, (_, i) => photonFeature(`Hill ${i}`, [i, 50]));
    const { places } = await search('hill', {
      photon: () => [photonFeature(undefined, [0, 0]), ...features],
      zones: Array.from({ length: 6 }, () => 'Europe/London'),
    });
    expect(namesOf(places)).toEqual(['Hill 0', 'Hill 1', 'Hill 2', 'Hill 3', 'Hill 4', 'Hill 5']);
  });

  it('keeps the other results when one service fails', async () => {
    const towns = [openMeteoTown('Lisbon', 'Portugal', [-9.13, 38.72])];
    const withoutPhoton = await search('lisbon', { photon: offline, towns });
    expect(namesOf(withoutPhoton.places)).toEqual(['Lisbon']);
    const withoutOpenMeteo = await search('kempervennen', {
      photon: () => [kempervennen],
      towns: offline(),
      zones: ['Europe/Amsterdam'],
    });
    expect(namesOf(withoutOpenMeteo.places)).toEqual(['De Kempervennen']);
  });

  it('drops places left without a time zone', async () => {
    const { places } = await search('rome', {
      photon: () => [photonFeature('Rome Hill', [1, 1])],
      towns: [openMeteoTown('Rome', 'Italy', [12.51, 41.89])],
      zones: offline(),
    });
    expect(namesOf(places)).toEqual(['Rome']);
  });

  it.each<[string, FakeServices]>([
    ['every service fails', { photon: offline, towns: offline() }],
    ['the zones fail and nothing else is left', { photon: () => [kempervennen], zones: offline() }],
  ])('fails when %s', async (_case, services) => {
    expect(await searchPlaces('kempervennen', fakeServices(services).fetch)).toBeNull();
  });

  it('reads towns, skipping those without a time zone and keeping those without a location', async () => {
    const towns = [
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
    const { places, requested } = await search('Rome & co', { towns });
    expect(places).toEqual([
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
    ]);
    expect(requested.map(String)).toContain(
      'https://geocoding-api.open-meteo.com/v1/search?name=Rome+%26+co&count=5&language=en&format=json',
    );
  });

  it('finds nothing, without failing, when nothing matches', async () => {
    expect(await searchPlaces('rome', () => Promise.resolve(Response.json({})))).toEqual([]);
  });

  it.each<[string, PlaceFetch]>([
    ['cannot be reached', () => Promise.reject(new Error('offline'))],
    ['fails', () => Promise.resolve(new Response('', { status: 500 }))],
    ['answers something else', () => Promise.resolve(Response.json({ results: 'no' }))],
  ])('gives null when every service %s', async (_case, fetch) => {
    expect(await searchPlaces('rome', fetch)).toBeNull();
  });

  it('never logs what was typed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await searchPlaces('secretville', () => Promise.resolve(new Response('', { status: 500 })));
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.flat().map(String).join()).not.toContain('secretville');
  });

  it('calls the browser fetch without detaching it from the window', async () => {
    const receivers: unknown[] = [];
    vi.stubGlobal('fetch', function (this: unknown) {
      receivers.push(this);
      return Promise.resolve(Response.json({ features: [] }));
    });
    await searchPlaces('rome');
    vi.unstubAllGlobals();
    expect(receivers.every((receiver) => receiver === undefined || receiver === globalThis)).toBe(true);
    expect(receivers).not.toHaveLength(0);
  });

  it('gives each request a time limit and nothing that says who asks', async () => {
    const inits: RequestInit[] = [];
    const fetch: PlaceFetch = (_url, init) => {
      inits.push(init);
      return Promise.resolve(Response.json({ features: [] }));
    };
    await searchPlaces('rome', fetch);
    expect(inits).toHaveLength(2);
    for (const init of inits) {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.headers).toBeUndefined();
      expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    }
  });
});

describe('isSearchable', () => {
  it.each([
    ['a', false],
    ['ab', true],
    ['a'.repeat(100), true],
    ['a'.repeat(101), false],
  ])('for "%s" is %s', (query, expected) => {
    expect(isSearchable(query)).toBe(expected);
  });
});

describe('Content-Security-Policy', () => {
  it('lets the app connect to every service the lookup asks', async () => {
    const allowed = /connect-src ([^;]*)/.exec(headers)?.[1]?.split(' ') ?? [];
    const { requested } = await search('center parcs kempervennen', {
      photon: () => [kempervennen],
      zones: ['Europe/Amsterdam'],
    });
    const asked = new Set(requested.map((url) => url.origin));
    expect(asked.size).toBe(3);
    for (const origin of asked) expect(allowed).toContain(origin);
  });
});
