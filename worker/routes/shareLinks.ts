// The owner's guest links for a trip: list, create and stop.
import { Hono } from 'hono';
import { closesAt, newShareLinkSchema } from '../../shared/share';
import { accessTrip } from '../access';
import { randomUrlToken, sha256Hex } from '../auth/crypto';
import { closeLinksIfEnded, insertLink, listLinks, stopLink } from '../db/shareLinks';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { parseBody } from '../validate';

export function shareLinkRoutes() {
  return new Hono<AppEnv>()
    .get('/:tripId/share-links', async (c) => {
      const trip = await accessTrip(c);
      await closeLinksIfEnded(c.env.DB, trip, c.get('requestedAt'));
      return c.json({ links: await listLinks(c.env.DB, trip.id) });
    })
    .post('/:tripId/share-links', async (c) => {
      const trip = await accessTrip(c);
      const input = await parseBody(c, newShareLinkSchema);
      const now = c.get('requestedAt');
      if (now.getTime() >= closesAt(trip).getTime()) {
        throw new ApiError('invalid', 'This trip has ended, so a new link would not open.');
      }
      const token = randomUrlToken();
      const link = await insertLink(c.env.DB, trip.id, input, await sha256Hex(token), now);
      return c.json({ link, token }, 201);
    })
    .delete('/:tripId/share-links/:linkId', async (c) => {
      const trip = await accessTrip(c);
      const isStopped = await stopLink(c.env.DB, trip.id, c.req.param('linkId'), c.get('requestedAt'));
      if (!isStopped) throw new ApiError('not_found', 'This link is not part of the trip.');
      return c.body(null, 204);
    });
}
