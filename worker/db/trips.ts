// Reads and writes whole trips.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types/index';
import { MAX_STOPS, type NewStop, type NewTrip, type Trip } from '../../shared/trip';
import {
  assembleTrips,
  INSTRUCTION_COLUMNS,
  selectList,
  STOP_COLUMNS,
  TRANSPORT_COLUMNS,
  TRIP_COLUMNS,
  type InstructionRow,
  type StopRow,
  type TransportRow,
  type TripRow,
} from './rows';
import { insertRow } from './statements';

/** Every trip, or one. Always four queries in one round trip, however many trips there are. */
async function queryTrips(db: D1Database, tripId?: string): Promise<Trip[]> {
  // Two statements rather than "?1 IS NULL OR id = ?1", which would stop the index from being used.
  const select = (columnsAndJoins: string, tripColumn: string, order: string) => {
    const filter = tripId === undefined ? '' : `WHERE ${tripColumn} = ?1`;
    const statement = db.prepare(`SELECT ${columnsAndJoins} ${filter} ORDER BY ${order}`);
    return tripId === undefined ? statement : statement.bind(tripId);
  };
  const results = await db.batch([
    select(
      `t.id, ${selectList('t', TRIP_COLUMNS)}, t.created_at AS "createdAt", t.updated_at AS "updatedAt"
       FROM trips t`,
      't.id',
      't.start_date, t.created_at',
    ),
    select(
      `s.id, s.trip_id AS "tripId", s.position, ${selectList('s', STOP_COLUMNS)} FROM stops s`,
      's.trip_id',
      's.position',
    ),
    select(
      `r.id, s.trip_id AS "tripId", r.from_stop_id AS "fromStopId", r.to_stop_id AS "toStopId",
         ${selectList('r', TRANSPORT_COLUMNS)}
       FROM transports r JOIN stops s ON s.id = r.from_stop_id`,
      's.trip_id',
      's.position',
    ),
    select(
      `i.id, i.stop_id AS "stopId", i.position, i.done, ${selectList('i', INSTRUCTION_COLUMNS)}
       FROM instructions i JOIN stops s ON s.id = i.stop_id`,
      's.trip_id',
      'i.position',
    ),
  ]);
  const [trips, stops, transports, instructions] = results.map((result) => result.results);
  return assembleTrips(
    trips as TripRow[],
    stops as StopRow[],
    transports as TransportRow[],
    instructions as InstructionRow[],
  );
}

export function listTrips(db: D1Database): Promise<Trip[]> {
  return queryTrips(db);
}

export async function findTrip(db: D1Database, tripId: string): Promise<Trip | undefined> {
  const [trip] = await queryTrips(db, tripId);
  return trip;
}

export function insertStop(db: D1Database, tripId: string, stopId: string, stop: NewStop) {
  return insertRow(db, {
    table: 'stops',
    keys: { id: stopId, trip_id: tripId },
    columns: STOP_COLUMNS,
    values: stop,
    appendWithin: 'trip_id',
    onlyIf: { sql: '(SELECT COUNT(*) FROM stops WHERE trip_id = ?) < ?', bindings: [tripId, MAX_STOPS] },
  });
}

export async function createTrip(db: D1Database, input: NewTrip, now: Date): Promise<string> {
  const tripId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const name = input.name ?? input.stops[0]?.name;
  await db.batch([
    insertRow(db, {
      table: 'trips',
      keys: { id: tripId, created_at: createdAt, updated_at: createdAt },
      columns: TRIP_COLUMNS,
      values: { name, startDate: input.startDate },
    }),
    ...input.stops.map((stop) => insertStop(db, tripId, crypto.randomUUID(), stop)),
  ]);
  return tripId;
}

/** Applies the changes and marks the trip as updated, all or nothing. */
export async function writeToTrip(
  db: D1Database,
  tripId: string,
  now: Date,
  statements: D1PreparedStatement[],
): Promise<void> {
  // Always later than before, even for writes in the same millisecond: the app drops older answers by it.
  const touch = db
    .prepare(
      `UPDATE trips SET updated_at = max(?, strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'))
       WHERE id = ?`,
    )
    .bind(now.toISOString(), tripId);
  await db.batch([...statements, touch]);
}

/**
 * Deletes the stop and closes the gap it leaves in the order, unless it is the trip's only stop. Both
 * statements look at the rows as they are when written, so parallel deletes cannot empty a trip.
 */
export function deleteStopStatements(db: D1Database, tripId: string, stopId: string) {
  const hasOtherStops = '(SELECT COUNT(*) FROM stops WHERE trip_id = ?1) > 1';
  return [
    db
      .prepare(
        `UPDATE stops SET position = position - 1
         WHERE trip_id = ?1 AND position > (SELECT position FROM stops WHERE id = ?2) AND ${hasOtherStops}`,
      )
      .bind(tripId, stopId),
    db.prepare(`DELETE FROM stops WHERE trip_id = ?1 AND id = ?2 AND ${hasOtherStops}`).bind(tripId, stopId),
  ];
}

export async function deleteTrip(db: D1Database, tripId: string): Promise<void> {
  await db.prepare('DELETE FROM trips WHERE id = ?').bind(tripId).run();
}
