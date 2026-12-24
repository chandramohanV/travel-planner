// Sharing one trip with a guest: the input schema, what the API returns and when links close.
import { z } from 'zod';
import { addDays, lastDay, localToInstant } from './dates';
import type { Trip } from './trip';

export const SHARE_ROLES = ['view', 'edit'] as const;
export const MAX_GUEST_NAME_LENGTH = 60;
/** A guest sends `Authorization: Guest <token>`. */
export const GUEST_SCHEME = 'Guest';

export const newShareLinkSchema = z.object({
  guestName: z.string().trim().min(1, 'Write their name.').max(MAX_GUEST_NAME_LENGTH),
  role: z.enum(SHARE_ROLES),
});

export type NewShareLink = z.infer<typeof newShareLinkSchema>;
export type ShareRole = (typeof SHARE_ROLES)[number];
export type ShareStatus = 'open' | 'stopped' | 'ended';
export type ShareLink = NewShareLink & { id: string; tripId: string; createdAt: string; status: ShareStatus };
/** The token is part of this answer only; it cannot be asked for again. */
export type CreatedShareLink = { link: ShareLink; token: string };
export type GuestView = { guestName: string; role: ShareRole; closesAt: string; trip: Trip };

/** Midnight at the end of the trip's last day, on the clocks of the last stop. */
export function closesAt(trip: Pick<Trip, 'startDate' | 'stops'>): Date {
  const dayAfter = addDays(lastDay(trip.startDate, trip.stops), 1);
  return localToInstant(`${dayAfter}T00:00`, trip.stops.at(-1)?.timeZone ?? 'UTC');
}
