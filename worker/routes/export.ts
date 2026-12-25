// Downloads everything, as readable text or as JSON.
import { Hono } from 'hono';
import { z } from 'zod';
import type { InstructionList } from '../../shared/lists';
import type { Trip } from '../../shared/trip';
import { findLists } from '../db/lists';
import { listTrips } from '../db/trips';
import type { AppEnv } from '../env';
import { formatTripsAsText } from '../exportText';
import { parseInput } from '../validate';

const querySchema = z.object({ format: z.enum(['text', 'json'], 'Choose text or json.') });

const FORMATS = {
  text: { file: 'travel-plan.txt', type: 'text/plain; charset=utf-8', render: formatTripsAsText },
  json: {
    file: 'travel-plan.json',
    type: 'application/json; charset=utf-8',
    // `hasPreview` is about how the app shows a picture, so it is left out of the travel plan.
    render: (trips: Trip[], lists: InstructionList[]) =>
      JSON.stringify({ trips, lists }, (key, value) => (key === 'hasPreview' ? undefined : value), 2),
  },
};

export function exportRoutes() {
  return new Hono<AppEnv>().get('/', async (c) => {
    const { format } = parseInput(querySchema, { format: c.req.query('format') });
    const { file, type, render } = FORMATS[format];
    const [trips, lists] = await Promise.all([listTrips(c.env.DB), findLists(c.env.DB)]);
    return c.body(render(trips, lists), 200, {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${file}"`,
    });
  });
}
