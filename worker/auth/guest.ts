// Who a guest token belongs to, and the only routes a guest may use.
import type { Context } from 'hono';
import { matchedRoutes } from 'hono/route';
import type { ShareRole } from '../../shared/share';
import {
  closeLinksIfEnded,
  countLinkUse,
  findLinkByTokenHash,
  isOpen,
  linkClosed,
  linkClosedFor,
} from '../db/shareLinks';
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
  'POST /api/trips/:tripId/stops': 'edit',
  'PATCH /api/trips/:tripId/stops/:stopId': 'edit',
  'PUT /api/trips/:tripId/stop-order': 'edit',
  'PUT /api/trips/:tripId/transports/:fromStopId/:toStopId': 'edit',
  'POST /api/trips/:tripId/stops/:stopId/instructions': 'edit',
  'PATCH /api/trips/:tripId/instructions/:instructionId': 'edit',
  'PUT /api/trips/:tripId/instructions/:instructionId/done': 'edit',
  'DELETE /api/trips/:tripId/instructions/:instructionId': 'edit',
  'GET /api/trips/:tripId/attachments/:attachmentId': 'view',
  'POST /api/trips/:tripId/instructions/:instructionId/attachments': 'edit',
  'DELETE /api/trips/:tripId/attachments/:attachmentId': 'edit',
  'GET /api/trips/:tripId/attachments/:attachmentId/preview': 'view',
  'PUT /api/trips/:tripId/attachments/:attachmentId/preview': 'edit',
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
  const link = await findLinkByTokenHash(db, await sha256Hex(token));
  // Only unknown tokens are counted and blocked, so that guests behind a shared address are never shut out
  // by someone else's guesses. A right token cannot be guessed: it has 256 random bits.
  if (!link) {
    await refuseBlocked(guesser);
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

/** Limits what a link can change. Reading the trip is not counted and writes nothing. */
export async function limitGuestUse(c: Context<AppEnv>, { linkId }: Guest, now: Date): Promise<void> {
  const isRead = c.req.method === 'GET';
  if (!isRead && !(await countLinkUse(c.env.DB, linkId, now))) {
    throw new ApiError('too_many_attempts', 'Too many changes at once. Wait 10 minutes and try again.');
  }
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
