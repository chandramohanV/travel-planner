// The one way a route gets hold of a trip and of the things inside it.
import type { Context } from 'hono';
import type { Instruction, Stop, Trip } from '../shared/trip';
import { closeLinksIfEnded, linkClosed } from './db/shareLinks';
import { findTrip } from './db/trips';
import type { AppEnv } from './env';
import { ApiError } from './errors';

function noSuchTrip(): ApiError {
  return new ApiError('not_found', 'This trip does not exist.');
}

/**
 * The trip, if the principal may see it. The owner sees every trip. A guest sees only the shared one,
 * and another trip looks exactly like one that does not exist. The trip returned is judged for closing
 * itself, so a change made during this request cannot leak an ended trip.
 */
export async function accessTrip(c: Context<AppEnv>, tripId = c.req.param('tripId')): Promise<Trip> {
  const principal = c.get('principal');
  const isGuest = principal.kind === 'guest';
  if (!tripId || (isGuest && tripId !== principal.tripId)) throw noSuchTrip();
  const trip = await findTrip(c.env.DB, tripId, isGuest ? principal.linkId : undefined);
  if (!trip) throw isGuest ? linkClosed('gone') : noSuchTrip();
  if (isGuest && (await closeLinksIfEnded(c.env.DB, trip, c.get('clock')()))) throw linkClosed('ended');
  return trip;
}

export function checkMayDelete(c: Context<AppEnv>, { isMine }: Instruction): void {
  if (c.get('principal').kind === 'guest' && !isMine) {
    throw new ApiError('not_allowed', 'You can only delete instructions that you added.');
  }
}

/** The name recorded with what this person adds; null for the owner. Never taken from the request. */
export function addedBy(c: Context<AppEnv>): string | null {
  const principal = c.get('principal');
  return principal.kind === 'guest' ? principal.guestName : null;
}

export function stopOf(trip: Trip, stopId: string): Stop {
  const stop = trip.stops.find(({ id }) => id === stopId);
  if (!stop) throw new ApiError('not_found', 'This stop is not part of the trip.');
  return stop;
}

export function instructionOf(trip: Trip, instructionId: string): Instruction {
  const instruction = trip.stops.flatMap((stop) => stop.instructions).find(({ id }) => id === instructionId);
  if (!instruction) throw new ApiError('not_found', 'This instruction is not part of the trip.');
  return instruction;
}
