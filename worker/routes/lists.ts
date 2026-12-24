// Saved instruction lists, and adding one to a stop. All for the owner only.
import { Hono } from 'hono';
import { listSchema, MAX_LISTS } from '../../shared/lists';
import { MAX_INSTRUCTIONS_PER_STOP } from '../../shared/trip';
import { accessTrip, stopOf } from '../access';
import { addToStop, createList, deleteList, findLists, instructionRows, replaceList } from '../db/lists';
import type { AppEnv, Dependencies } from '../env';
import { ApiError } from '../errors';
import { parseBody } from '../validate';
import { changeTrip } from './respond';

const noSuchList = () => new ApiError('not_found', 'This list does not exist.');

export function listRoutes({ now }: Dependencies) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json({ lists: await findLists(c.env.DB) }))
    .post('/', async (c) => {
      const input = await parseBody(c, listSchema);
      if ((await findLists(c.env.DB)).length >= MAX_LISTS) {
        throw new ApiError('invalid', `You can save at most ${MAX_LISTS} lists.`);
      }
      return c.json(await createList(c.env.DB, input, now()), 201);
    })
    .put('/:listId', async (c) => {
      const input = await parseBody(c, listSchema);
      const [list] = await findLists(c.env.DB, [c.req.param('listId')]);
      if (!list) throw noSuchList();
      return c.json(await replaceList(c.env.DB, list.id, input));
    })
    .delete('/:listId', async (c) => {
      if (!(await deleteList(c.env.DB, c.req.param('listId')))) throw noSuchList();
      return c.body(null, 204);
    });
}

export function stopListRoutes() {
  return new Hono<AppEnv>().post('/:tripId/stops/:stopId/lists/:listId', async (c) => {
    const stop = stopOf(await accessTrip(c), c.req.param('stopId'));
    const [list] = await findLists(c.env.DB, [c.req.param('listId')]);
    if (!list) throw noSuchList();
    const next = Math.max(-1, ...stop.instructions.map(({ position }) => position)) + 1;
    const rows = instructionRows(stop.id, list.items, next);
    const changed = await changeTrip(c, addToStop(c.env.DB, stop.id, rows));
    const added = changed.stops.flatMap(({ instructions }) => instructions);
    if (!added.some(({ id }) => id === rows[0]?.id)) {
      throw new ApiError('invalid', `A stop can have at most ${MAX_INSTRUCTIONS_PER_STOP} instructions.`);
    }
    return c.json(changed, 201);
  });
}
