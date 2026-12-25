// Looks up places for a typed destination, with their time zones. Only the search text and coordinates are sent.
import { z } from 'zod';
import type { Dependencies } from './env';
import { ApiError } from './errors';
import { longestWordOf, rankPlaces, withoutDuplicates } from './placeRanking';
import { findTimeZones, searchOpenMeteo, searchPhoton, type Candidate } from './placeSources';

const MAX_PLACES = 6;

export const placeQuerySchema = z.object({
  q: z.string().trim().min(2, 'Type at least two letters.').max(100, 'Use a shorter place name.'),
});

export type Place = Candidate & { timeZone: string };

function lookupFailed(): ApiError {
  return new ApiError(
    'lookup_failed',
    'Places cannot be looked up right now. Type the name yourself and choose the time zone, or try again.',
  );
}

function logFailure(error: unknown): void {
  console.warn('Place lookup failed', error);
}

/** Asks all services side by side. The lookup fails only when every one of them does. */
async function findCandidates(query: string, fetcher: Dependencies['fetch']): Promise<Candidate[]> {
  const word = longestWordOf(query);
  // In this order, so that equally good matches keep Photon's first.
  const answers = await Promise.allSettled([
    searchPhoton(query, fetcher),
    ...(word ? [searchPhoton(word, fetcher)] : []),
    searchOpenMeteo(query, fetcher),
  ]);
  for (const answer of answers) if (answer.status === 'rejected') logFailure(answer.reason);
  if (answers.every((answer) => answer.status === 'rejected')) throw lookupFailed();
  return answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []));
}

/** Fills in the missing time zones in one request. A place left without one is dropped. */
async function withTimeZones(places: Candidate[], fetcher: Dependencies['fetch']): Promise<Place[]> {
  const unzoned = places.filter((place) => place.timeZone === null);
  let zones: string[] = [];
  if (unzoned.length > 0) {
    try {
      zones = await findTimeZones(unzoned, fetcher);
    } catch (error) {
      logFailure(error);
      // "Nothing found" would be untrue when there are places that only lack a zone.
      if (unzoned.length === places.length) throw lookupFailed();
    }
  }
  return places.flatMap((place) => {
    const timeZone = place.timeZone ?? zones[unzoned.indexOf(place)];
    return timeZone ? [{ ...place, timeZone }] : [];
  });
}

export async function searchPlaces(query: string, fetcher: Dependencies['fetch']): Promise<Place[]> {
  const ranked = rankPlaces(query, await findCandidates(query, fetcher));
  return withTimeZones(withoutDuplicates(ranked).slice(0, MAX_PLACES), fetcher);
}
