// Who a guest token belongs to, and the only routes a guest may use.
import type { Context } from 'hono';
import { matchedRoutes } from 'hono/route';
import type { ShareRole } from '../../shared/share';
import { closeLinksIfEnded, findLinkByTokenHash, isOpen, linkClosed, linkClosedFor } from '../db/shareLinks';
import { findTrip } from '../db/trips';
import type { AppEnv, Guest } from '../env';
import { ApiError } from '../errors';
import { sha256Hex } from './crypto';
import { countAttempt, refuseBlocked } from './rateLimit';

/** Where `app.use('*')` middleware is registered under the API's base path. */
const MIDDLEWARE_PATH = '/api/*';

/**
 * Closed by default: a guest reaches a route only if it is listed here, with the least role it takes.
 * Which trip they reach is checked by `accessTrip`.
 */
export const GUEST_ROUTES: Readonly<Record<string, ShareRole>> = {
  'GET /api/guest': 'view',
  'GET /api/trips/:tripId': 'view',
  'PATCH /api/trips/:tripId': 'edit',
  'POST /api/trips/:tripId/stops': 'edit',
  'PATCH /api/trips/:tripId/stops/:stopId': 'edit',
  'DELETE /api/trips/:tripId/stops/:stopId': 'edit',
  'PUT /api/trips/:tripId/stop-order': 'edit',
  'PUT /api/trips/:tripId/transports/:fromStopId/:toStopId': 'edit',
  'DELETE /api/trips/:tripId/transports/:fromStopId/:toStopId': 'edit',
  'POST /api/trips/:tripId/stops/:stopId/instructions': 'edit',
  'PATCH /api/trips/:tripId/instructions/:instructionId': 'edit',
  'PUT /api/trips/:tripId/instructions/:instructionId/done': 'edit',
  'DELETE /api/trips/:tripId/instructions/:instructionId': 'edit',
  'GET /api/places': 'edit',
};

/** Reads the link afresh on every request, so that stopping it works at once. */
export async function resolveGuest(c: Context<AppEnv>, token: string, now: Date): Promise<Guest> {
  const db = c.env.DB;
  const guesser = {
    db,
    scope: `${c.env.OWNER_PASSCODE ?? ''}:guest`,
    address: c.req.header('CF-Connecting-IP') ?? 'unknown',
    now,
  };
  await refuseBlocked(guesser);
  const link = await findLinkByTokenHash(db, await sha256Hex(token));
  // Only unknown tokens are counted: a guest's ordinary requests write nothing.
  if (!link) {
    await countAttempt(guesser);
    throw linkClosed('gone');
  }
  if (!isOpen(link)) throw linkClosedFor(link);
  const trip = await findTrip(db, link.tripId);
  if (!trip) throw linkClosed('gone');
  if (await closeLinksIfEnded(db, trip, now)) throw linkClosed('ended');
  const { id: linkId, tripId, role, guestName } = link;
  return { kind: 'guest', linkId, tripId, role, guestName };
}

/**
 * Every handler the path matches has to be listed, not just one: otherwise a new route that overlaps a
 * listed pattern would be open to guests without anyone deciding so.
 */
export function checkGuestMayUse(c: Context<AppEnv>, { role }: Guest): void {
  const handlers = matchedRoutes(c).filter(({ path }) => path !== MIDDLEWARE_PATH);
  const isAllowed = handlers.every(({ method, path }) => {
    const needed = GUEST_ROUTES[`${method} ${path}`];
    return needed === 'view' || (needed === 'edit' && role === 'edit');
  });
  if (handlers.length === 0 || !isAllowed) {
    throw new ApiError('not_allowed', 'Your link does not let you do this.');
  }
}
