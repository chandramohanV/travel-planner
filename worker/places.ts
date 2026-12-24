// Looks up place names and their time zones at Open-Meteo. Only the search text is sent.
import { z } from 'zod';
import type { Dependencies } from './env';
import { ApiError } from './errors';

const SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const TIMEOUT_MS = 5000;
const MAX_PLACES = '5';

export const placeQuerySchema = z.object({
  q: z.string().trim().min(2, 'Type at least two letters.').max(100, 'Use a shorter place name.'),
});

const searchResultSchema = z.object({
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

export type Place = {
  name: string;
  region: string;
  country: string;
  timeZone: string;
  /** Both numbers or both null. */
  latitude: number | null;
  longitude: number | null;
};

function lookupFailed(): ApiError {
  return new ApiError(
    'lookup_failed',
    'Places cannot be looked up right now. Type the name yourself and choose the time zone, or try again.',
  );
}

async function requestSearch(query: string, fetcher: Dependencies['fetch']): Promise<unknown> {
  const url = new URL(SEARCH_URL);
  url.search = new URLSearchParams({
    name: query,
    count: MAX_PLACES,
    language: 'en',
    format: 'json',
  }).toString();
  try {
    const response = await fetcher(url.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn('Place lookup failed', error);
    throw lookupFailed();
  }
}

export async function searchPlaces(query: string, fetcher: Dependencies['fetch']): Promise<Place[]> {
  const parsed = searchResultSchema.safeParse(await requestSearch(query, fetcher));
  if (!parsed.success) throw lookupFailed();
  // A place without a time zone is useless here: every stop needs one.
  return (parsed.data.results ?? []).flatMap(
    ({ name, admin1 = '', country = '', timezone, latitude, longitude }) => {
      if (!timezone) return [];
      const isLocated = latitude !== undefined && longitude !== undefined;
      const location = isLocated ? { latitude, longitude } : { latitude: null, longitude: null };
      return [{ name, region: admin1, country, timeZone: timezone, ...location }];
    },
  );
}
