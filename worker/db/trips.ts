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
import { closeLinksIfEnded, findLink, linkClosedFor } from './shareLinks';
import { insertRow } from './statements';

/** Every trip, or one. Always four queries in one round trip, however many trips there are. */
async function queryTrips(db: D1Database, tripId?: string, viewerLinkId?: string): Promise<Trip[]> {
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
      `s.id, s.trip_id AS "tripId", s.position, s.added_by AS "addedBy", ${selectList('s', STOP_COLUMNS)} FROM stops s`,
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
      `i.id, i.stop_id AS "stopId", i.position, i.done, i.added_by AS "addedBy",
         i.added_by_link_id AS "addedByLinkId", ${selectList('i', INSTRUCTION_COLUMNS)}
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
    viewerLinkId,
  );
}

export function listTrips(db: D1Database): Promise<Trip[]> {
  return queryTrips(db);
}

/** `viewerLinkId` marks, for a guest, which instructions their link added. */
export async function findTrip(db: D1Database, tripId: string, viewerLinkId?: string) {
  const [trip] = await queryTrips(db, tripId, viewerLinkId);
  return trip;
}

export function insertStop(
  db: D1Database,
  tripId: string,
  stopId: string,
  stop: NewStop,
  addedBy: string | null = null,
) {
  return insertRow(db, {
    table: 'stops',
    keys: { id: stopId, trip_id: tripId, added_by: addedBy },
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

const MAX_WRITE_ATTEMPTS = 10;
/** Which guard stopped a write: each breaks a different NOT NULL column of the trip. */
const TRIP_CHANGED = 'NOT NULL constraint failed: trips.updated_at';
const LINK_SHUT = 'NOT NULL constraint failed: trips.name';

type TripWrite = {
  tripId: string;
  /** Read on every attempt, after the trip: an earlier reading could judge an ended trip as open. */
  now: () => Date;
  statements: D1PreparedStatement[];
  /** The guest's link, which must still be open at the moment of writing. */
  linkId?: string;
};

/** Statements that abort the whole batch when what was checked beforehand no longer holds. */
function guards(db: D1Database, { tripId, linkId }: TripWrite, seenUpdatedAt: string) {
  const unchanged = db
    .prepare('UPDATE trips SET updated_at = NULL WHERE id = ? AND updated_at <> ?')
    .bind(tripId, seenUpdatedAt);
  if (!linkId) return [unchanged];
  const linkOpen = db
    .prepare(
      `UPDATE trips SET name = NULL WHERE id = ?1 AND NOT EXISTS
         (SELECT 1 FROM share_links WHERE id = ?2 AND stopped_at IS NULL AND closed_at IS NULL)`,
    )
    .bind(tripId, linkId);
  return [linkOpen, unchanged];
}

/**
 * Applies the changes and marks the trip as updated, all or nothing. No state of a trip is replaced
 * before it has been judged for closing its links: if another write gets in between, it starts over.
 */
export async function writeToTrip(db: D1Database, write: TripWrite): Promise<void> {
  const { tripId, statements, linkId } = write;
  for (let attempt = 1; ; attempt += 1) {
    const trip = await findTrip(db, tripId);
    if (!trip) return;
    const now = write.now();
    await closeLinksIfEnded(db, trip, now);
    // Always later than before, even for writes in the same millisecond: it is the trip's version.
    const touch = db
      .prepare(
        `UPDATE trips SET updated_at = max(?, strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds'))
         WHERE id = ?`,
      )
      .bind(now.toISOString(), tripId);
    try {
      await db.batch([...guards(db, write, trip.updatedAt), ...statements, touch]);
      return;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      if (linkId && reason.includes(LINK_SHUT)) throw linkClosedFor(await findLink(db, linkId));
      if (attempt >= MAX_WRITE_ATTEMPTS || !reason.includes(TRIP_CHANGED)) throw error;
    }
  }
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
