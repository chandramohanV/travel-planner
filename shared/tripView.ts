// Pure rules about how a trip is shown: its timing, instruction order, transport fit and stop order.
import { lastDay, localDateTimeAt, scheduleStops } from './dates';
import { MOMENTS, type Instruction, type Moment, type Transport, type Trip } from './trip';

export type TripTiming = 'upcoming' | 'current' | 'finished';

const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;
const MAX_DAYS_IN_DAYS = 13;
const MAX_DAYS_IN_WEEKS = 62;

function todayIn(timeZone: string | undefined, now: Date): string {
  return localDateTimeAt(now, timeZone ?? 'UTC').slice(0, 10);
}

/** A trip starts on the first stop's calendar and ends on the last stop's. */
export function tripTiming(trip: Trip, now: Date): TripTiming {
  if (todayIn(trip.stops.at(-1)?.timeZone, now) > lastDay(trip.startDate, trip.stops)) return 'finished';
  return todayIn(trip.stops[0]?.timeZone, now) < trip.startDate ? 'upcoming' : 'current';
}

export function groupTrips(trips: readonly Trip[], now: Date) {
  const byStart = [...trips].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const upcoming = byStart.filter((trip) => tripTiming(trip, now) === 'upcoming');
  return {
    current: byStart.filter((trip) => tripTiming(trip, now) === 'current'),
    next: upcoming[0],
    later: upcoming.slice(1),
    past: byStart.filter((trip) => tripTiming(trip, now) === 'finished').reverse(),
  };
}

/** "tomorrow", "in 6 weeks": how long until a trip starts. */
export function timeUntil(startDate: string, now: Date, timeZone: string | undefined): string {
  const days = Math.round((Date.parse(startDate) - Date.parse(todayIn(timeZone, now))) / MS_PER_DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days <= MAX_DAYS_IN_DAYS) return `in ${days} days`;
  if (days <= MAX_DAYS_IN_WEEKS) return `in ${Math.round(days / DAYS_PER_WEEK)} weeks`;
  return `in ${Math.round(days / DAYS_PER_MONTH)} months`;
}

/** Timed instructions first, in time order; the rest keep the order they were added in. */
function compareInstructions(a: Instruction, b: Instruction): number {
  if (a.at && b.at) return a.at.localeCompare(b.at) || a.position - b.position;
  if (a.at || b.at) return a.at ? -1 : 1;
  return a.position - b.position;
}

/** The moments that have instructions, in the order they happen. */
export function groupByMoment(instructions: readonly Instruction[]) {
  return MOMENTS.map((moment: Moment) => ({
    moment,
    items: instructions.filter((item) => item.moment === moment).sort(compareInstructions),
  })).filter((group) => group.items.length > 0);
}

export function fitsRoute(trip: Trip, transport: Transport): boolean {
  const from = trip.stops.findIndex((stop) => stop.id === transport.fromStopId);
  if (from < 0 || trip.stops[from + 1]?.id !== transport.toStopId) return false;
  const departure = scheduleStops(trip.startDate, trip.stops)[from]?.departure;
  return !transport.departsAt || transport.departsAt.startsWith(`${departure}T`);
}

/** The list with this trip in it, by start date. An answer that arrives late never undoes a newer one. */
export function withTrip(trips: readonly Trip[], trip: Trip): Trip[] {
  const held = trips.find((other) => other.id === trip.id);
  if (held && held.updatedAt > trip.updatedAt) return [...trips];
  return [...trips.filter((other) => other.id !== trip.id), trip].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const moved = next.splice(from, 1);
  next.splice(to, 0, ...moved);
  return next;
}

/** What deleting a stop would take with it. */
export function stopLosses(trip: Trip, stopId: string) {
  return {
    instructions: trip.stops.find((stop) => stop.id === stopId)?.instructions.length ?? 0,
    transports: trip.transports.filter((t) => t.fromStopId === stopId || t.toStopId === stopId).length,
  };
}
