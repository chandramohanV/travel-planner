// Searching the trips held on the device: any word, without regard to capitals or accents.
import type { Instruction, Stop, Trip } from './trip';

export const MAX_SEARCH_RESULTS = 50;

export type SearchResult = { trip: Trip; stop: Stop; instruction?: Instruction };

/** "Café" and "cafe" are the same word to someone searching. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Punctuation is left out, so that a dictated "Colosseum." still matches. */
function wordsOf(query: string): string[] {
  return fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Every typed word has to be found. An instruction is listed when at least one of them is in its own text
 * or detail; a stop when its name, place to stay or trip name hold them all.
 */
export function searchTrips(
  trips: readonly Trip[],
  query: string,
): { results: SearchResult[]; isCapped: boolean } {
  const words = wordsOf(query);
  if (words.length === 0) return { results: [], isCapped: false };
  const results: SearchResult[] = [];
  for (const trip of trips) {
    for (const stop of trip.stops) {
      const place = fold([trip.name, stop.name, stop.stayName, stop.stayNote].join(' '));
      if (words.every((word) => place.includes(word))) results.push({ trip, stop });
      for (const instruction of stop.instructions) {
        const own = fold(`${instruction.text} ${instruction.detail ?? ''}`);
        const isFound =
          words.some((word) => own.includes(word)) &&
          words.every((word) => own.includes(word) || place.includes(word));
        if (isFound) results.push({ trip, stop, instruction });
      }
    }
  }
  return { results: results.slice(0, MAX_SEARCH_RESULTS), isCapped: results.length > MAX_SEARCH_RESULTS };
}
