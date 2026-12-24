// How the model's fields map to columns, and how rows become trips.
import type { Instruction, Stop, Transport, Trip } from '../../shared/trip';

export type Columns = Record<string, string>;

export const TRIP_COLUMNS = { name: 'name', startDate: 'start_date' } as const;
export const STOP_COLUMNS = {
  name: 'name',
  nights: 'nights',
  timeZone: 'time_zone',
  stayName: 'stay_name',
  stayNote: 'stay_note',
  stayMapUrl: 'stay_map_url',
  emergencyNumber: 'emergency_number',
} as const;
export const TRANSPORT_COLUMNS = {
  mode: 'mode',
  departsAt: 'departs_at',
  booked: 'booked',
  note: 'note',
  ticketUrl: 'ticket_url',
} as const;
export const INSTRUCTION_COLUMNS = {
  text: 'text',
  detail: 'detail',
  moment: 'moment',
  at: 'at',
  mustKnow: 'must_know',
  mapUrl: 'map_url',
} as const;

/** `column AS field` for every mapped field, so that rows come back with the model's names. */
export function selectList(table: string, columns: Columns): string {
  return Object.entries(columns)
    .map(([field, column]) => `${table}.${column} AS "${field}"`)
    .join(', ');
}

export type TripRow = Omit<Trip, 'stops' | 'transports'>;
export type StopRow = Omit<Stop, 'instructions'> & { tripId: string };
export type TransportRow = Omit<Transport, 'booked'> & { booked: number; tripId: string };
export type InstructionRow = Omit<Instruction, 'mustKnow' | 'done' | 'isMine'> & {
  mustKnow: number;
  done: number;
  addedByLinkId: string | null;
};

function withoutTripId<T extends { tripId: string }>(row: T): Omit<T, 'tripId'> {
  const copy: Omit<T, 'tripId'> & { tripId?: string } = { ...row };
  delete copy.tripId;
  return copy;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

export function assembleTrips(
  trips: TripRow[],
  stops: StopRow[],
  transports: TransportRow[],
  instructions: InstructionRow[],
  viewerLinkId?: string,
): Trip[] {
  const instructionsByStop = groupBy(instructions, (row) => row.stopId);
  const stopsByTrip = groupBy(stops, (row) => row.tripId);
  const transportsByTrip = groupBy(transports, (row) => row.tripId);
  return trips.map((trip) => ({
    ...trip,
    stops: (stopsByTrip.get(trip.id) ?? []).map(withoutTripId).map((stop) => ({
      ...stop,
      instructions: (instructionsByStop.get(stop.id) ?? []).map(({ addedByLinkId, ...row }) => ({
        ...row,
        mustKnow: row.mustKnow === 1,
        done: row.done === 1,
        // The link id itself stays on the server.
        ...(viewerLinkId !== undefined && { isMine: addedByLinkId === viewerLinkId }),
      })),
    })),
    transports: (transportsByTrip.get(trip.id) ?? []).map(withoutTripId).map((transport) => ({
      ...transport,
      booked: transport.booked === 1,
    })),
  }));
}
