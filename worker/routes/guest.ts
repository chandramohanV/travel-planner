// What a guest opens: their one trip and what they may do with it.
import { Hono } from 'hono';
import { closesAt, type GuestView } from '../../shared/share';
import { accessTrip } from '../access';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';

export function guestRoutes() {
  return new Hono<AppEnv>().get('/', async (c) => {
    const principal = c.get('principal');
    if (principal.kind !== 'guest') throw new ApiError('not_found', 'This does not exist.');
    const trip = await accessTrip(c, principal.tripId);
    const { guestName, role } = principal;
    const view: GuestView = { guestName, role, closesAt: closesAt(trip).toISOString(), trip };
    return c.json(view);
  });
}
