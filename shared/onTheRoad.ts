// Small rules and wording for using a trip while travelling. Pure.
import { formatDay } from './format';
import type { Trip } from './trip';

/** Digits with the marks people write between them; a plus only in front. */
const ONE_NUMBER = /^\+?[\d\s().-]+$/;
const SEPARATORS = /[\s().-]+/;
/** The longest telephone number there is (E.164), and the shortest emergency number. */
const MAX_DIGITS = 15;
const MIN_DIGITS = 2;
/** Two of these side by side are two numbers to choose from, not one to dial. */
const SHORT_EMERGENCY = new Set(['000', '110', '112', '113', '115', '117', '118', '119', '911', '999']);

/** A dictated telephone number without the punctuation of speech, or `null` when it is not a number. */
export function spokenNumber(heard: string): string | null {
  const number = heard
    .trim()
    .replace(/^plus\s*/i, '+')
    .replace(/[.,!?]+$/, '');
  return ONE_NUMBER.test(number) && /\d/.test(number) ? number : null;
}

/** "Tuesday 13 April" */
export function formatLongWeekday(date: string): string {
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
  return `${weekday} ${formatDay(date)}`;
}

/** A link that calls the typed text, only when it is clearly one number: a wrong call is worse than none. */
export function telHref(typed: string): string | null {
  const text = typed.trim();
  const digits = text.replace(/\D/g, '');
  const isOneNumber =
    ONE_NUMBER.test(text) &&
    digits.length >= MIN_DIGITS &&
    digits.length <= MAX_DIGITS &&
    text.split(SEPARATORS).filter((group) => SHORT_EMERGENCY.has(group)).length <= 1;
  return isOneNumber ? `tel:${text.startsWith('+') ? '+' : ''}${digits}` : null;
}

/** Unticked "before you go" instructions of the whole trip. */
export function stillToDo(trip: Trip): number {
  return trip.stops
    .flatMap((stop) => stop.instructions)
    .filter((instruction) => instruction.moment === 'before' && !instruction.done).length;
}
