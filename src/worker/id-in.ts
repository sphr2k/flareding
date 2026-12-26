import { type AnyColumn, type SQL, sql } from "drizzle-orm";

/** `column IN (ids)` with one bound value. A Durable Object accepts at most 100 per query. */
export function idIn(column: AnyColumn, ids: readonly number[]): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}
