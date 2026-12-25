// Asks the free place services: Open-Meteo for towns and time zones, Photon (OpenStreetMap) for everything else.
import { z } from 'zod';

const OPEN_METEO_SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_ZONE_URL = 'https://api.open-meteo.com/v1/forecast';
const PHOTON_URL = 'https://photon.komoot.io/api/';
/** The kinds of OpenStreetMap places someone travels to. Without them streets and shops crowd them out. */
const PHOTON_TAGS = ['tourism', 'leisure', 'place', 'boundary', 'aeroway', 'natural', 'historic'];
const OPEN_METEO_LIMIT = '5';
const PHOTON_LIMIT = '8';
const TIMEOUT_MS = 4000;

export type PlaceFetch = (url: string, init: RequestInit) => Promise<Response>;

/** A place a service found. Photon knows no time zones, so those are looked up afterwards. */
export type Candidate = {
  name: string;
  region: string;
  country: string;
  timeZone: string | null;
  /** Both numbers or both null. */
  latitude: number | null;
  longitude: number | null;
};

const openMeteoSchema = z.object({
  // Open-Meteo leaves `results` out when nothing matches.
  results: z
    .array(
      z.object({
        name: z.string(),
        admin1: z.string().optional(),
        country: z.string().optional(),
        timezone: z.string().optional(),
        latitude: z.number().optional(),
        longitude: z.number().optional(),
      }),
    )
    .optional(),
});

const photonSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        name: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        country: z.string().optional(),
      }),
      /** GeoJSON order: longitude first. */
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
    }),
  ),
});

const zoneSchema = z.object({ timezone: z.string() });
const zonesSchema = z.union([z.array(zoneSchema), zoneSchema.transform((zone) => [zone])]);

async function getJson(address: string, parameters: URLSearchParams, fetcher: PlaceFetch): Promise<unknown> {
  const url = new URL(address);
  url.search = parameters.toString();
  // These services learn nothing about who asks beyond what the connection itself shows.
  const response = await fetcher(url.toString(), {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The host only: the full address holds what was typed.
  if (!response.ok) throw new Error(`${url.hostname} answered ${response.status}`);
  return response.json();
}

export async function searchOpenMeteo(query: string, fetcher: PlaceFetch): Promise<Candidate[]> {
  const parameters = new URLSearchParams({
    name: query,
    count: OPEN_METEO_LIMIT,
    language: 'en',
    format: 'json',
  });
  const { results = [] } = openMeteoSchema.parse(await getJson(OPEN_METEO_SEARCH_URL, parameters, fetcher));
  // A place without a time zone is useless here: every stop needs one.
  return results.flatMap(({ name, admin1 = '', country = '', timezone, latitude, longitude }) => {
    if (!timezone) return [];
    const isLocated = latitude !== undefined && longitude !== undefined;
    const location = isLocated ? { latitude, longitude } : { latitude: null, longitude: null };
    return [{ name, region: admin1, country, timeZone: timezone, ...location }];
  });
}

export async function searchPhoton(query: string, fetcher: PlaceFetch): Promise<Candidate[]> {
  const parameters = new URLSearchParams({ q: query, limit: PHOTON_LIMIT, lang: 'en' });
  for (const tag of PHOTON_TAGS) parameters.append('osm_tag', tag);
  const { features } = photonSchema.parse(await getJson(PHOTON_URL, parameters, fetcher));
  return features.flatMap(({ properties, geometry }) => {
    const { name, city, state, country = '' } = properties;
    if (!name) return [];
    const around = new Set([city === name ? undefined : city, state]);
    const region = [...around].filter(Boolean).join(', ');
    const [longitude, latitude] = geometry.coordinates;
    return [{ name, region, country, timeZone: null, latitude, longitude }];
  });
}

/** The time zones of the locations, in the same order. */
export async function findTimeZones(
  locations: readonly { latitude: number | null; longitude: number | null }[],
  fetcher: PlaceFetch,
): Promise<string[]> {
  const parameters = new URLSearchParams({
    latitude: locations.map(({ latitude }) => latitude).join(','),
    longitude: locations.map(({ longitude }) => longitude).join(','),
    timezone: locations.map(() => 'auto').join(','),
  });
  const zones = zonesSchema.parse(await getJson(OPEN_METEO_ZONE_URL, parameters, fetcher));
  return zones.map(({ timezone }) => timezone);
}
