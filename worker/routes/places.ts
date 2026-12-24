// Place search for the destination field.
import { Hono } from 'hono';
import type { AppEnv, Dependencies } from '../env';
import { placeQuerySchema, searchPlaces } from '../places';
import { parseInput } from '../validate';

export function placeRoutes({ fetch }: Dependencies) {
  return new Hono<AppEnv>().get('/', async (c) => {
    const { q } = parseInput(placeQuerySchema, { q: c.req.query('q') });
    return c.json({ places: await searchPlaces(q, fetch) });
  });
}
