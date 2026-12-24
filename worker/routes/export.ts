// Downloads everything, as readable text or as JSON.
import { Hono } from 'hono';
import { z } from 'zod';
import type { Trip } from '../../shared/trip';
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
    render: (trips: Trip[]) => JSON.stringify({ trips }, null, 2),
  },
};

export function exportRoutes() {
  return new Hono<AppEnv>().get('/', async (c) => {
    const { format } = parseInput(querySchema, { format: c.req.query('format') });
    const { file, type, render } = FORMATS[format];
    return c.body(render(await listTrips(c.env.DB)), 200, {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${file}"`,
    });
  });
}
