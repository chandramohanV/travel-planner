// Calendar arithmetic for trips. Dates are YYYY-MM-DD and local times are YYYY-MM-DDTHH:mm, without a zone.
const MS_PER_DAY = 86_400_000;
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME_PATTERN = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/;

export type StopDates = { arrival: string; departure: string };

export function isDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < MIN_YEAR || year > MAX_YEAR) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Date.parse accepts 31 February in some engines and rolls it over, so compare the round trip.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function isLocalDateTime(value: string): boolean {
  const day = LOCAL_DATE_TIME_PATTERN.exec(value)?.[1];
  return day !== undefined && isDate(day);
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value !== '';
  } catch {
    return false;
  }
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The arrival and departure date of every stop, in the order given. */
export function scheduleStops(startDate: string, stops: readonly { nights: number }[]): StopDates[] {
  let arrival = startDate;
  return stops.map(({ nights }) => {
    const dates = { arrival, departure: addDays(arrival, nights) };
    arrival = dates.departure;
    return dates;
  });
}

export function lastDay(startDate: string, stops: readonly { nights: number }[]): string {
  return scheduleStops(startDate, stops).at(-1)?.departure ?? startDate;
}

function offsetAt(instant: number, timeZone: string): number {
  return Date.parse(`${localDateTimeAt(new Date(instant), timeZone)}Z`) - instant;
}

/**
 * The instant at which clocks in a time zone show YYYY-MM-DDTHH:mm. When clocks go back the time occurs
 * twice and the first is meant; when they go forward it never occurs and it moves on by the skipped hour.
 */
export function localToInstant(local: string, timeZone: string): Date {
  const asUtc = Date.parse(`${local}Z`);
  // The offsets a day earlier and later are the ones on either side of any clock change nearby.
  const before = asUtc - offsetAt(asUtc - MS_PER_DAY, timeZone);
  const after = asUtc - offsetAt(asUtc + MS_PER_DAY, timeZone);
  const matches = [before, after].filter((instant) => localDateTimeAt(new Date(instant), timeZone) === local);
  return new Date(matches.length > 0 ? Math.min(...matches) : before);
}

/** The wall-clock time in a time zone at one instant, as YYYY-MM-DDTHH:mm. */
export function localDateTimeAt(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
