// Puts the places of several services in one order, the best match for the typed text first.
import type { Candidate } from './placeSources';

/** A shorter word, such as "the" or "new", says too little to be searched on its own. */
const MIN_LONE_WORD_LENGTH = 4;
/** About 20 km: two services rarely give the same spot for one place. */
const SAME_PLACE_DEGREES = 0.2;
/** For places the list would show identically: a city and the district named after it lie further apart. */
const SAME_LOOK_DEGREES = 0.5;

function wordsOf(text: string): string[] {
  return text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

/** Without case and accents, so that "zurich" finds "Zürich". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * The longest word of a text with several words. Searched on its own it finds a place whose map name
 * lacks the other words, such as "De Kempervennen" for "center parcs kempervennen".
 */
export function longestWordOf(query: string): string | null {
  const words = wordsOf(query);
  if (words.length < 2) return null;
  const longest = words.reduce((found, word) => (word.length > found.length ? word : found));
  return longest.length >= MIN_LONE_WORD_LENGTH ? longest : null;
}

/** Long words count for much more than short ones: they are what tells places apart. */
function score(queryWords: readonly string[], { name, region, country }: Candidate): number {
  const placeWords = wordsOf(fold(`${name} ${region} ${country}`));
  return queryWords
    .filter((wanted) => placeWords.some((word) => word.startsWith(wanted)))
    .reduce((total, wanted) => total + wanted.length ** 2, 0);
}

/** Equal scores keep the order given. */
export function rankPlaces(query: string, places: readonly Candidate[]): Candidate[] {
  const queryWords = wordsOf(fold(query));
  return places
    .map((place) => ({ place, points: score(queryWords, place) }))
    .sort((one, other) => other.points - one.points)
    .map(({ place }) => place);
}

/** Services write "Netherlands" and "The Netherlands". */
const countryKey = (country: string) => fold(country).replace(/^the /, '');

function isNear(one: Candidate, other: Candidate, degrees: number): boolean {
  if (one.latitude === null || one.longitude === null) return false;
  if (other.latitude === null || other.longitude === null) return false;
  return (
    Math.abs(one.latitude - other.latitude) <= degrees && Math.abs(one.longitude - other.longitude) <= degrees
  );
}

function isSamePlace(one: Candidate, other: Candidate): boolean {
  if (fold(one.name) !== fold(other.name) || countryKey(one.country) !== countryKey(other.country)) {
    return false;
  }
  const degrees = one.region === other.region ? SAME_LOOK_DEGREES : SAME_PLACE_DEGREES;
  return isNear(one, other, degrees);
}

/** The first of each place stays, and takes the time zone of a later copy when it has none. */
export function withoutDuplicates(places: readonly Candidate[]): Candidate[] {
  const kept: Candidate[] = [];
  for (const place of places) {
    const index = kept.findIndex((earlier) => isSamePlace(earlier, place));
    const earlier = kept[index];
    if (!earlier) kept.push(place);
    else kept[index] = { ...earlier, timeZone: earlier.timeZone ?? place.timeZone };
  }
  return kept;
}
