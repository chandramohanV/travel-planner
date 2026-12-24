// Saved instruction lists, and copying their items into stops.
import type { D1Database } from '@cloudflare/workers-types/index';
import type { InstructionList, ListInput, ListItem } from '../../shared/lists';
import { MAX_INSTRUCTIONS_PER_STOP } from '../../shared/trip';
import { INSTRUCTION_COLUMNS, selectList } from './rows';
import { insertRows, toColumnValues } from './statements';

const ITEM_COLUMNS = {
  text: INSTRUCTION_COLUMNS.text,
  detail: INSTRUCTION_COLUMNS.detail,
  moment: INSTRUCTION_COLUMNS.moment,
  mustKnow: INSTRUCTION_COLUMNS.mustKnow,
  mapUrl: INSTRUCTION_COLUMNS.mapUrl,
} as const;

type ItemRow = Omit<ListItem, 'mustKnow'> & { listId: string; mustKnow: number };

/** Every list, or those with the given ids, by name. */
export async function findLists(db: D1Database, ids?: string[]): Promise<InstructionList[]> {
  const filter = (column: string) =>
    ids === undefined ? '' : `WHERE ${column} IN (SELECT value FROM json_each(?1))`;
  const prepare = (sql: string) => {
    const statement = db.prepare(sql);
    return ids === undefined ? statement : statement.bind(JSON.stringify(ids));
  };
  const [lists, items] = await db.batch([
    prepare(
      `SELECT id, name FROM instruction_lists ${filter('id')} ORDER BY name COLLATE NOCASE, created_at`,
    ),
    prepare(
      `SELECT l.list_id AS "listId", ${selectList('l', ITEM_COLUMNS)} FROM instruction_list_items l
       ${filter('l.list_id')} ORDER BY l.position`,
    ),
  ]);
  const itemRows = (items?.results ?? []) as ItemRow[];
  return ((lists?.results ?? []) as { id: string; name: string }[]).map((list) => ({
    ...list,
    items: itemRows
      .filter((item) => item.listId === list.id)
      .map(({ text, detail, moment, mustKnow, mapUrl }) => ({
        text,
        detail,
        moment,
        mustKnow: mustKnow === 1,
        mapUrl,
      })),
  }));
}

function insertItems(db: D1Database, listId: string, items: ListItem[]) {
  const rows = items.map((item, position) => ({
    list_id: listId,
    position,
    ...toColumnValues(ITEM_COLUMNS, item),
  }));
  return insertRows(db, 'instruction_list_items', rows);
}

export async function createList(db: D1Database, input: ListInput, now: Date): Promise<InstructionList> {
  const id = crypto.randomUUID();
  await db.batch([
    db
      .prepare('INSERT INTO instruction_lists (id, name, created_at) VALUES (?, ?, ?)')
      .bind(id, input.name, now.toISOString()),
    ...insertItems(db, id, input.items),
  ]);
  return { id, ...input };
}

export async function replaceList(db: D1Database, id: string, input: ListInput): Promise<InstructionList> {
  await db.batch([
    db.prepare('UPDATE instruction_lists SET name = ? WHERE id = ?').bind(input.name, id),
    db.prepare('DELETE FROM instruction_list_items WHERE list_id = ?').bind(id),
    ...insertItems(db, id, input.items),
  ]);
  return { id, ...input };
}

/** False when there is no such list. */
export async function deleteList(db: D1Database, id: string): Promise<boolean> {
  const result = await db.prepare('DELETE FROM instruction_lists WHERE id = ?').bind(id).run();
  return result.meta.changes > 0;
}

/** Instruction rows for items added to a stop, in order, starting at a position. */
export function instructionRows(stopId: string, items: ListItem[], firstPosition = 0) {
  return items.map((item, index) => ({
    id: crypto.randomUUID(),
    stop_id: stopId,
    position: firstPosition + index,
    ...toColumnValues(ITEM_COLUMNS, item),
  }));
}

/** All the items or, when the stop would hold too many, none. */
export function addToStop(db: D1Database, stopId: string, rows: ReturnType<typeof instructionRows>) {
  return insertRows(db, 'instructions', rows, {
    sql: '(SELECT COUNT(*) FROM instructions WHERE stop_id = ?) + ? <= ?',
    bindings: [stopId, rows.length, MAX_INSTRUCTIONS_PER_STOP],
  });
}
