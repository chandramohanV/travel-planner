// Looks up places for a typed destination, with their time zones, straight from the browser: Photon refuses
// requests from Cloudflare. Only the search text and coordinates are sent.
import { longestWordOf, rankPlaces, withoutDuplicates } from './ranking';
import { findTimeZones, searchOpenMeteo, searchPhoton, type Candidate, type PlaceFetch } from './sources';

const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;
const MAX_PLACES = 6;

export type Place = Candidate & { timeZone: string };

/** Wrapped, because `window.fetch` called as anything but a method of the window throws. */
const browserFetch: PlaceFetch = (url, init) => fetch(url, init);

/** Too short says too little, and no place has a name as long as the limit. */
export function isSearchable(query: string): boolean {
  return query.length >= MIN_QUERY_LENGTH && query.length <= MAX_QUERY_LENGTH;
}

function logFailure(error: unknown): void {
  console.warn('Place lookup failed', error);
}

/** Asks all services side by side. Null only when every one of them fails. */
async function findCandidates(query: string, fetcher: PlaceFetch): Promise<Candidate[] | null> {
  const word = longestWordOf(query);
  // In this order, so that equally good matches keep Photon's first.
  const answers = await Promise.allSettled([
    searchPhoton(query, fetcher),
    ...(word ? [searchPhoton(word, fetcher)] : []),
    searchOpenMeteo(query, fetcher),
  ]);
  for (const answer of answers) if (answer.status === 'rejected') logFailure(answer.reason);
  if (answers.every((answer) => answer.status === 'rejected')) return null;
  return answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []));
}

/** Fills in the missing time zones in one request. A place left without one is dropped. */
async function withTimeZones(places: Candidate[], fetcher: PlaceFetch): Promise<Place[] | null> {
  const unzoned = places.filter((place) => place.timeZone === null);
  let zones: string[] = [];
  if (unzoned.length > 0) {
    try {
      zones = await findTimeZones(unzoned, fetcher);
    } catch (error) {
      logFailure(error);
      // "Nothing found" would be untrue when there are places that only lack a zone.
      if (unzoned.length === places.length) return null;
    }
  }
  return places.flatMap((place) => {
    const timeZone = place.timeZone ?? zones[unzoned.indexOf(place)];
    return timeZone ? [{ ...place, timeZone }] : [];
  });
}

/** Null when the lookup failed, which is not the same as finding nothing. */
export async function searchPlaces(
  query: string,
  fetcher: PlaceFetch = browserFetch,
): Promise<Place[] | null> {
  const candidates = await findCandidates(query, fetcher);
  if (!candidates) return null;
  const ranked = rankPlaces(query, candidates);
  return withTimeZones(withoutDuplicates(ranked).slice(0, MAX_PLACES), fetcher);
}
