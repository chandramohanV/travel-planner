// Small rules and wording for using a trip while travelling. Pure.
import { formatDay } from './format';
import type { Trip } from './trip';

const DIALLABLE = /[^\d+*#]/g;

/** "Tuesday 13 April" */
export function formatLongWeekday(date: string): string {
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
  return `${weekday} ${formatDay(date)}`;
}

/** A link that calls a typed number, or null when there is nothing to dial in it. */
export function telHref(number: string): string | null {
  const digits = number.replace(DIALLABLE, '');
  return /\d/.test(digits) ? `tel:${digits}` : null;
}

/** Unticked "before you go" instructions of the whole trip. */
export function stillToDo(trip: Trip): number {
  return trip.stops
    .flatMap((stop) => stop.instructions)
    .filter((instruction) => instruction.moment === 'before' && !instruction.done).length;
}
