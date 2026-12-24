// The API routes of docs/architecture.md, as typed functions.
import type { CreatedShareLink, GuestView, NewShareLink, ShareLink } from '../../../shared/share';
import type { PendingTick } from '../../../shared/tickQueue';
import type {
  InstructionChanges,
  NewInstruction,
  NewStop,
  NewTrip,
  StopChanges,
  TransportInput,
  Trip,
  TripChanges,
} from '../../../shared/trip';
import { request } from './client';

export type Place = { name: string; region: string; country: string; timeZone: string };

const tripPath = (tripId: string) => `/api/trips/${encodeURIComponent(tripId)}`;
const stopPath = (tripId: string, stopId: string) =>
  `${tripPath(tripId)}/stops/${encodeURIComponent(stopId)}`;
const instructionPath = (tripId: string, id: string) =>
  `${tripPath(tripId)}/instructions/${encodeURIComponent(id)}`;
const transportPath = (tripId: string, fromStopId: string, toStopId: string) =>
  `${tripPath(tripId)}/transports/${encodeURIComponent(fromStopId)}/${encodeURIComponent(toStopId)}`;

export const exportUrl = (format: 'text' | 'json') => `/api/export?format=${format}`;

export const api = {
  session: () => request<{ signedIn: boolean }>('GET', '/api/session'),
  signIn: (passcode: string) => request<undefined>('POST', '/api/session', { passcode }),
  signOut: () => request<undefined>('DELETE', '/api/session'),
  trips: () => request<{ trips: Trip[] }>('GET', '/api/trips'),
  createTrip: (trip: NewTrip) => request<Trip>('POST', '/api/trips', trip),
  changeTrip: (tripId: string, changes: TripChanges) => request<Trip>('PATCH', tripPath(tripId), changes),
  deleteTrip: (tripId: string) => request<undefined>('DELETE', tripPath(tripId)),
  addStop: (tripId: string, stop: NewStop) => request<Trip>('POST', `${tripPath(tripId)}/stops`, stop),
  changeStop: (tripId: string, stopId: string, changes: StopChanges) =>
    request<Trip>('PATCH', stopPath(tripId, stopId), changes),
  deleteStop: (tripId: string, stopId: string, isConfirmed: boolean) =>
    request<Trip>('DELETE', `${stopPath(tripId, stopId)}${isConfirmed ? '?confirm=true' : ''}`),
  orderStops: (tripId: string, stopIds: string[]) =>
    request<Trip>('PUT', `${tripPath(tripId)}/stop-order`, { stopIds }),
  saveTransport: (tripId: string, from: string, to: string, transport: TransportInput) =>
    request<Trip>('PUT', transportPath(tripId, from, to), transport),
  deleteTransport: (tripId: string, from: string, to: string) =>
    request<Trip>('DELETE', transportPath(tripId, from, to)),
  addInstruction: (tripId: string, stopId: string, instruction: NewInstruction) =>
    request<Trip>('POST', `${stopPath(tripId, stopId)}/instructions`, instruction),
  changeInstruction: (tripId: string, id: string, changes: InstructionChanges) =>
    request<Trip>('PATCH', instructionPath(tripId, id), changes),
  deleteInstruction: (tripId: string, id: string) => request<Trip>('DELETE', instructionPath(tripId, id)),
  setDone: ({ tripId, instructionId, done, changedAt }: PendingTick) =>
    request<Trip>(
      'PUT',
      `${instructionPath(tripId, instructionId)}/done`,
      { done, changedAt },
      { isRepeatable: true },
    ),
  shareLinks: (tripId: string) => request<{ links: ShareLink[] }>('GET', `${tripPath(tripId)}/share-links`),
  createShareLink: (tripId: string, link: NewShareLink) =>
    request<CreatedShareLink>('POST', `${tripPath(tripId)}/share-links`, link),
  stopSharing: (tripId: string, linkId: string) =>
    request<undefined>('DELETE', `${tripPath(tripId)}/share-links/${encodeURIComponent(linkId)}`),
  guestView: () => request<GuestView>('GET', '/api/guest'),
  places: (query: string) =>
    request<{ places: Place[] }>('GET', `/api/places?q=${encodeURIComponent(query)}`),
};
