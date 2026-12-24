// Makes new trips: from the form, with the items of saved lists, or as a copy of another trip.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types/index';
import { addDays } from '../../shared/dates';
import { MAX_INSTRUCTIONS_PER_STOP, type NewTrip, type Trip, type TripCopy } from '../../shared/trip';
import { ApiError } from '../errors';
import { findLists, instructionRows } from './lists';
import { reminderInstants, sentIfPast } from './reminders';
import { INSTRUCTION_COLUMNS, STOP_COLUMNS, TRANSPORT_COLUMNS, TRIP_COLUMNS } from './rows';
import { insertRow, insertRows, toColumnValues } from './statements';
import { insertStop } from './trips';

function insertTrip(db: D1Database, id: string, values: { name?: string; startDate: string }, now: Date) {
  const createdAt = now.toISOString();
  return insertRow(db, {
    table: 'trips',
    keys: { id, created_at: createdAt, updated_at: createdAt },
    columns: TRIP_COLUMNS,
    values,
  });
}

/** The items of each stop's saved lists, in the order the lists were chosen. */
async function listItemRows(db: D1Database, stops: { id: string; listIds: string[] }[]) {
  const ids = [...new Set(stops.flatMap(({ listIds }) => listIds))];
  if (ids.length === 0) return [];
  const lists = new Map((await findLists(db, ids)).map((list) => [list.id, list]));
  return stops.flatMap((stop) => {
    const items = stop.listIds.flatMap((listId) => {
      const list = lists.get(listId);
      if (!list) throw new ApiError('invalid', 'A chosen list no longer exists.', 'stops');
      return list.items;
    });
    if (items.length > MAX_INSTRUCTIONS_PER_STOP) {
      throw new ApiError('invalid', `A stop can have at most ${MAX_INSTRUCTIONS_PER_STOP} instructions.`);
    }
    return instructionRows(stop.id, items);
  });
}

export async function createTrip(db: D1Database, input: NewTrip, now: Date): Promise<string> {
  const tripId = crypto.randomUUID();
  const name = input.name ?? input.stops[0]?.name;
  const stops = input.stops.map(({ listIds = [], ...values }) => ({
    id: crypto.randomUUID(),
    listIds,
    values,
  }));
  const instructions = await listItemRows(db, stops);
  await db.batch([
    insertTrip(db, tripId, { name, startDate: input.startDate }, now),
    ...stops.map(({ id, values }) => insertStop(db, tripId, id, values)),
    ...insertRows(db, 'instructions', instructions),
  ]);
  return tripId;
}

/** The same local time, this many days later. */
function shifted(local: string | null, days: number): string | null {
  return local && `${addDays(local.slice(0, 10), days)}${local.slice(10)}`;
}

/** The trip as it starts on another date: same plans, nothing done, booked or attached. */
function copiedTrip(trip: Trip, { startDate, name = trip.name }: TripCopy): Trip {
  const days = (Date.parse(startDate) - Date.parse(trip.startDate)) / 86_400_000;
  const stopIds = new Map(trip.stops.map((stop) => [stop.id, crypto.randomUUID()]));
  const newStopId = (oldId: string) => stopIds.get(oldId) ?? oldId;
  return {
    ...trip,
    id: crypto.randomUUID(),
    name,
    startDate,
    stops: trip.stops.map((stop) => ({
      ...stop,
      id: newStopId(stop.id),
      instructions: stop.instructions.map((instruction) => ({
        ...instruction,
        id: crypto.randomUUID(),
        stopId: newStopId(stop.id),
        at: shifted(instruction.at, days),
        reminder: instruction.reminder && {
          kind: instruction.reminder.kind,
          at: shifted(instruction.reminder.at, days),
        },
      })),
    })),
    transports: trip.transports.map((transport) => ({
      ...transport,
      id: crypto.randomUUID(),
      fromStopId: newStopId(transport.fromStopId),
      toStopId: newStopId(transport.toStopId),
      departsAt: shifted(transport.departsAt, days),
      booked: false,
      ticketUrl: null,
    })),
  };
}

/** Everything is inserted together or not at all. Share links and attachments are not copied. */
export async function copyTrip(db: D1Database, source: Trip, copy: TripCopy, now: Date): Promise<string> {
  const trip = copiedTrip(source, copy);
  const instants = reminderInstants(trip);
  const stops = trip.stops.map((stop, position) => ({
    id: stop.id,
    trip_id: trip.id,
    position,
    ...toColumnValues(STOP_COLUMNS, stop),
  }));
  const transports = trip.transports.map((transport) => ({
    id: transport.id,
    from_stop_id: transport.fromStopId,
    to_stop_id: transport.toStopId,
    ...toColumnValues(TRANSPORT_COLUMNS, transport),
  }));
  const instructions = trip.stops.flatMap((stop) =>
    stop.instructions.map((instruction) => ({
      id: instruction.id,
      stop_id: stop.id,
      position: instruction.position,
      ...toColumnValues(INSTRUCTION_COLUMNS, instruction),
      remind_kind: instruction.reminder?.kind ?? 'none',
      remind_at: instruction.reminder?.at ?? null,
      remind_at_utc: instants.get(instruction.id) ?? null,
      reminder_sent_for: sentIfPast(instants.get(instruction.id) ?? null, now),
    })),
  );
  const statements: D1PreparedStatement[] = [
    insertTrip(db, trip.id, trip, now),
    ...insertRows(db, 'stops', stops),
    ...insertRows(db, 'transports', transports),
    ...insertRows(db, 'instructions', instructions),
  ];
  await db.batch(statements);
  return trip.id;
}
