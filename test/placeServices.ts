// Fake Photon and Open-Meteo answers, shaped like the real ones.
import type { Dependencies } from '../worker/env';

type Point = [longitude: number, latitude: number];

export function photonFeature(name: string | undefined, coordinates: Point, properties: object = {}) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: { osm_type: 'W', osm_key: 'tourism', osm_value: 'chalet', name, ...properties },
  };
}

export const kempervennen = photonFeature('De Kempervennen', [5.46, 51.33], {
  city: 'Valkenswaard',
  state: 'North Brabant',
  country: 'Netherlands',
});

export const otherParc = photonFeature('Center Parcs Bispinger Heide', [9.95, 53.08], {
  state: 'Lower Saxony',
  country: 'Germany',
});

export function openMeteoTown(name: string, country: string, [longitude, latitude]: Point) {
  const timezone = `Europe/${name}`;
  return { id: 1, name, country, timezone, latitude, longitude };
}

/** An Error means the service cannot be reached. */
export type FakeServices = {
  photon?: (query: string) => object[] | Error;
  towns?: object[] | Error;
  zones?: string[] | Error;
};

function answerTo(url: URL, { photon, towns = [], zones = [] }: FakeServices): object | Error {
  if (url.hostname === 'photon.komoot.io') {
    const features = photon?.(url.searchParams.get('q') ?? '') ?? [];
    return features instanceof Error ? features : { type: 'FeatureCollection', features };
  }
  if (url.hostname === 'geocoding-api.open-meteo.com') {
    return towns instanceof Error ? towns : { results: towns };
  }
  if (zones instanceof Error) return zones;
  const answers = zones.map((timezone) => ({ timezone }));
  // Like Open-Meteo: one location gives an object, more give a list.
  return answers.length === 1 ? { ...answers[0] } : answers;
}

export function fakeServices(services: FakeServices) {
  const requested: URL[] = [];
  const fetch: Dependencies['fetch'] = (address) => {
    const url = new URL(address);
    requested.push(url);
    const answer = answerTo(url, services);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(Response.json(answer));
  };
  return { fetch, requested };
}
