// The one way a route gets hold of a trip and of the things inside it.
import type { Context } from 'hono';
import type { Instruction, Stop, Trip } from '../shared/trip';
import { findTrip } from './db/trips';
import type { AppEnv } from './env';
import { ApiError } from './errors';

/**
 * The trip named in the path, if the principal may see it. Only the owner exists today, who may see
 * every trip; a guest principal (phase 3) is limited here.
 */
export async function accessTrip(c: Context<AppEnv>): Promise<Trip> {
  const tripId = c.req.param('tripId');
  const trip = tripId ? await findTrip(c.env.DB, tripId) : undefined;
  if (!trip) throw new ApiError('not_found', 'This trip does not exist.');
  return trip;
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
