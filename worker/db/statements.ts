// Builds parameterised INSERT and UPDATE statements from model fields.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types/index';
import type { Columns } from './rows';

type Value = string | number | boolean | null;

function toSqlValue(value: Value): string | number | null {
  return typeof value === 'boolean' ? Number(value) : value;
}

/** The fields that were actually given: absent means unchanged, null means clear. */
function givenColumns(columns: Columns, values: Record<string, Value | undefined>) {
  return Object.entries(columns).flatMap(([field, column]) => {
    const value = values[field];
    return value === undefined ? [] : [{ column, value: toSqlValue(value) }];
  });
}

type Insert = {
  table: string;
  keys: Record<string, string | null>;
  columns: Columns;
  values: Record<string, Value | undefined>;
  /** Puts the row after its siblings: the column that groups them. */
  appendWithin?: string;
  /** Inserts nothing unless this holds at the moment of writing. */
  onlyIf?: { sql: string; bindings: Value[] };
};

export function insertRow(db: D1Database, { table, keys, columns, values, appendWithin, onlyIf }: Insert) {
  const given = [
    ...Object.entries(keys).map(([column, value]) => ({ column, value })),
    ...givenColumns(columns, values),
  ];
  const names = given.map(({ column }) => column);
  const placeholders = given.map(() => '?');
  const bindings = given.map(({ value }) => value);
  if (appendWithin) {
    names.push('position');
    placeholders.push(`(SELECT COALESCE(MAX(position) + 1, 0) FROM ${table} WHERE ${appendWithin} = ?)`);
    bindings.push(keys[appendWithin] ?? null);
  }
  const row = placeholders.join(', ');
  const source = onlyIf ? `SELECT ${row} WHERE ${onlyIf.sql}` : `VALUES (${row})`;
  bindings.push(...(onlyIf?.bindings.map(toSqlValue) ?? []));
  return db.prepare(`INSERT INTO ${table} (${names.join(', ')}) ${source}`).bind(...bindings);
}

/** Null when there is nothing to change. */
export function updateRow(
  db: D1Database,
  table: string,
  id: string,
  columns: Columns,
  values: Record<string, Value | undefined>,
): D1PreparedStatement | null {
  const given = givenColumns(columns, values);
  if (given.length === 0) return null;
  const assignments = given.map(({ column }) => `${column} = ?`).join(', ');
  return db
    .prepare(`UPDATE ${table} SET ${assignments} WHERE id = ?`)
    .bind(...given.map(({ value }) => value), id);
}
