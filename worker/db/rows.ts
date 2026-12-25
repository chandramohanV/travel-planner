// How the model's fields map to columns, and how rows become trips.
import type { Attachment } from '../../shared/attachments';
import type { ReminderKind } from '../../shared/reminders';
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
  latitude: 'latitude',
  longitude: 'longitude',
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
export type InstructionRow = Omit<
  Instruction,
  'mustKnow' | 'done' | 'isMine' | 'attachments' | 'reminder'
> & {
  mustKnow: number;
  done: number;
  addedByLinkId: string | null;
  remindKind: ReminderKind;
  remindAt: string | null;
};
export type AttachmentRow = Omit<Attachment, 'isMine' | 'hasPreview'> & {
  hasPreview: number;
  instructionId: string;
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

type TripRows = {
  trips: TripRow[];
  stops: StopRow[];
  transports: TransportRow[];
  instructions: InstructionRow[];
  attachments: AttachmentRow[];
};

/** `viewerLinkId` is set for a guest: it marks what their link added and leaves out reminders. */
function toAttachment(
  { id, name, contentType, size, hasPreview, addedByLinkId }: AttachmentRow,
  viewerLinkId: string | undefined,
): Attachment {
  // The link id itself stays on the server.
  const isMine = viewerLinkId !== undefined && { isMine: addedByLinkId === viewerLinkId };
  return { id, name, contentType, size, hasPreview: hasPreview === 1, ...isMine };
}

function toInstruction(
  { addedByLinkId, remindKind, remindAt, ...row }: InstructionRow,
  attachments: AttachmentRow[],
  viewerLinkId: string | undefined,
): Instruction {
  const isGuest = viewerLinkId !== undefined;
  return {
    ...row,
    mustKnow: row.mustKnow === 1,
    done: row.done === 1,
    attachments: attachments.map((attachment) => toAttachment(attachment, viewerLinkId)),
    ...(isGuest
      ? { isMine: addedByLinkId === viewerLinkId }
      : { reminder: { kind: remindKind, at: remindAt } }),
  };
}

export function assembleTrips(rows: TripRows, viewerLinkId?: string): Trip[] {
  const attachmentsByInstruction = groupBy(rows.attachments, (row) => row.instructionId);
  const instructionsByStop = groupBy(rows.instructions, (row) => row.stopId);
  const stopsByTrip = groupBy(rows.stops, (row) => row.tripId);
  const transportsByTrip = groupBy(rows.transports, (row) => row.tripId);
  return rows.trips.map((trip) => ({
    ...trip,
    stops: (stopsByTrip.get(trip.id) ?? []).map(withoutTripId).map((stop) => ({
      ...stop,
      instructions: (instructionsByStop.get(stop.id) ?? []).map((row) =>
        toInstruction(row, attachmentsByInstruction.get(row.id) ?? [], viewerLinkId),
      ),
    })),
    transports: (transportsByTrip.get(trip.id) ?? []).map(withoutTripId).map((transport) => ({
      ...transport,
      booked: transport.booked === 1,
    })),
  }));
}
