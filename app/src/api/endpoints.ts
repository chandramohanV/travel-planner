// The API routes of docs/architecture.md, as typed functions.
import type { InstructionList, ListInput } from '../../../shared/lists';
import type { Reminder, ReminderConfig } from '../../../shared/reminders';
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
  TripCopy,
} from '../../../shared/trip';
import { putPicture, request } from './client';

const listPath = (listId: string) => `/api/lists/${encodeURIComponent(listId)}`;

const tripPath = (tripId: string) => `/api/trips/${encodeURIComponent(tripId)}`;
const stopPath = (tripId: string, stopId: string) =>
  `${tripPath(tripId)}/stops/${encodeURIComponent(stopId)}`;
const instructionPath = (tripId: string, id: string) =>
  `${tripPath(tripId)}/instructions/${encodeURIComponent(id)}`;
const transportPath = (tripId: string, fromStopId: string, toStopId: string) =>
  `${tripPath(tripId)}/transports/${encodeURIComponent(fromStopId)}/${encodeURIComponent(toStopId)}`;

export const attachmentPath = (tripId: string, attachmentId: string) =>
  `${tripPath(tripId)}/attachments/${encodeURIComponent(attachmentId)}`;
export const previewPath = (tripId: string, attachmentId: string) =>
  `${attachmentPath(tripId, attachmentId)}/preview`;
export const uploadPath = (tripId: string, instructionId: string, name: string) =>
  `${instructionPath(tripId, instructionId)}/attachments?name=${encodeURIComponent(name)}`;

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
  copyTrip: (tripId: string, copy: TripCopy) => request<Trip>('POST', `${tripPath(tripId)}/copy`, copy),
  lists: () => request<{ lists: InstructionList[] }>('GET', '/api/lists'),
  createList: (list: ListInput) => request<InstructionList>('POST', '/api/lists', list),
  changeList: (listId: string, list: ListInput) => request<InstructionList>('PUT', listPath(listId), list),
  deleteList: (listId: string) => request<undefined>('DELETE', listPath(listId)),
  addList: (tripId: string, stopId: string, listId: string) =>
    request<Trip>('POST', `${stopPath(tripId, stopId)}/lists/${encodeURIComponent(listId)}`),
  deleteAttachment: (tripId: string, attachmentId: string) =>
    request<Trip>('DELETE', attachmentPath(tripId, attachmentId)),
  savePreview: (tripId: string, attachmentId: string, preview: Blob) =>
    putPicture<Trip>(previewPath(tripId, attachmentId), preview),
  setReminder: (tripId: string, instructionId: string, reminder: Reminder) =>
    request<Trip>('PUT', `${instructionPath(tripId, instructionId)}/reminder`, reminder),
  reminderConfig: () => request<ReminderConfig>('GET', '/api/reminders/config'),
  subscribe: (subscription: PushSubscriptionJSON) =>
    request<undefined>('POST', '/api/reminders/subscriptions', subscription),
  unsubscribe: (endpoint: string) =>
    request<undefined>('DELETE', '/api/reminders/subscriptions', { endpoint }),
};
