// What matters today during a trip: where you are, what to do now, what comes next and what you must know.
import { localDateTimeAt, localToInstant, scheduleStops, type StopDates } from './dates';
import type { Instruction, Stop, Transport, Trip } from './trip';
import { groupByMoment, tripTiming } from './tripView';

/** How long an unticked instruction with a time stays on screen after that time. */
const OVERDUE_MINUTES = 60;
const MS_PER_MINUTE = 60_000;

/** `at` is YYYY-MM-DDTHH:mm, local to the stop (for transport: the stop it leaves from). */
export type TodayItem =
  | { kind: 'instruction'; at: string | null; stop: Stop; instruction: Instruction }
  | { kind: 'transport'; at: string | null; from: Stop; to: Stop; transport: Transport };

export type TodayView = {
  trip: Trip;
  /** The date at the current stop. */
  date: string;
  stop: Stop;
  /** The next stop, on the day you travel to it. */
  movingTo: Stop | null;
  now: TodayItem[];
  next: TodayItem[];
  mustKnow: { stop: Stop; instructions: Instruction[] }[];
};

type Day = { date: string; dates: StopDates; stop: Stop; movingTo: Stop | null };

function dateAt(stop: Stop, now: Date): string {
  return localDateTimeAt(now, stop.timeZone).slice(0, 10);
}

/** The current stop is the first one you have not yet left behind; on a moving day, the one you leave. */
function findDay(trip: Trip, now: Date): Day | null {
  const schedule = scheduleStops(trip.startDate, trip.stops);
  const found = trip.stops.findIndex((stop, i) => dateAt(stop, now) <= (schedule[i]?.departure ?? ''));
  const index = found < 0 ? trip.stops.length - 1 : found;
  const stop = trip.stops[index];
  const dates = schedule[index];
  if (!stop || !dates) return null;
  const date = dateAt(stop, now);
  const movingTo = date === dates.departure ? (trip.stops[index + 1] ?? null) : null;
  return { date, dates, stop, movingTo };
}

function isStillRelevant(at: string, stop: Stop, now: Date, overdueMinutes: number): boolean {
  return localToInstant(at, stop.timeZone).getTime() + overdueMinutes * MS_PER_MINUTE >= now.getTime();
}

/** Unticked instructions of one stop for this day, in the order they happen. */
function instructionItems(
  stop: Stop,
  { date, now, isArriving, isLeaving }: { date: string; now: Date; isArriving: boolean; isLeaving: boolean },
): TodayItem[] {
  const open = groupByMoment(stop.instructions.filter((instruction) => !instruction.done));
  const untimed = (moment: 'arrival' | 'leaving') =>
    open.find((group) => group.moment === moment)?.items.filter((instruction) => !instruction.at) ?? [];
  const timed = open
    .flatMap((group) => group.items)
    .filter(({ at }) => at?.startsWith(date) && isStillRelevant(at, stop, now, OVERDUE_MINUTES))
    .sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '') || a.position - b.position);
  const ordered = [
    ...(isArriving ? untimed('arrival') : []),
    ...timed,
    ...(isLeaving ? untimed('leaving') : []),
  ];
  return ordered.map((instruction) => ({ kind: 'instruction', at: instruction.at, stop, instruction }));
}

/** Today's journeys from the current stop, and whether the one to the next stop has already left. */
function journeys(trip: Trip, { date, stop, movingTo }: Day, now: Date) {
  const today = trip.transports.filter(
    (transport) =>
      transport.fromStopId === stop.id &&
      (transport.departsAt ? transport.departsAt.startsWith(date) : transport.toStopId === movingTo?.id),
  );
  const isAhead = ({ departsAt }: Transport) => !departsAt || isStillRelevant(departsAt, stop, now, 0);
  const items = today
    .filter(isAhead)
    .sort((a, b) => (a.departsAt ?? '').localeCompare(b.departsAt ?? ''))
    .flatMap((transport): TodayItem[] => {
      const to = trip.stops.find(({ id }) => id === transport.toStopId);
      return to ? [{ kind: 'transport', at: transport.departsAt, from: stop, to, transport }] : [];
    });
  const hasLeft = today.some((transport) => transport.toStopId === movingTo?.id && !isAhead(transport));
  return { items, hasLeft };
}

function timeline(trip: Trip, day: Day, now: Date): TodayItem[] {
  const { date, dates, stop, movingTo } = day;
  const { items: transport, hasLeft } = journeys(trip, day, now);
  // Once you have left, nothing at this stop can still be done.
  const here = hasLeft
    ? []
    : instructionItems(stop, {
        date,
        now,
        isArriving: date === dates.arrival,
        isLeaving: date === dates.departure,
      });
  const there = movingTo ? instructionItems(movingTo, { date, now, isArriving: true, isLeaving: false }) : [];
  return [...here, ...transport, ...there];
}

/** "Now" is the first item together with those that share its time, or the lack of one. */
function countNow(items: TodayItem[]): number {
  const end = items.findIndex((item) => item.at !== items[0]?.at);
  return end < 0 ? items.length : end;
}

function mustKnowAt(stops: (Stop | null)[]) {
  return stops.flatMap((stop) => {
    if (!stop) return [];
    const instructions = groupByMoment(stop.instructions)
      .flatMap((group) => group.items)
      .filter((instruction) => instruction.mustKnow);
    return instructions.length > 0 ? [{ stop, instructions }] : [];
  });
}

/** Null when no trip is under way. Of two overlapping trips, the one that started last is shown. */
export function todayView(trips: readonly Trip[], now: Date): TodayView | null {
  const trip = trips
    .filter((candidate) => tripTiming(candidate, now) === 'current')
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const day = trip && findDay(trip, now);
  if (!trip || !day) return null;
  const items = timeline(trip, day, now);
  const nowCount = countNow(items);
  return {
    trip,
    date: day.date,
    stop: day.stop,
    movingTo: day.movingTo,
    now: items.slice(0, nowCount),
    next: items.slice(nowCount),
    mustKnow: mustKnowAt([day.stop, day.movingTo]),
  };
}
