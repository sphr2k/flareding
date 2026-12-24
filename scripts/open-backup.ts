/** Turn a nightly backup into a local SQLite file.
 *
 *   bun scripts/open-backup.ts 2026-12-25.ndjson.gz bookmarks.sqlite
 */
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { BackupRow, BackupValue } from "../src/worker/backup.ts";

const migrations = new URL("../drizzle/migrations/", import.meta.url);

/** An empty database with the current schema. */
export function emptyDatabase(path: string): Database {
  const db = new Database(path);
  for (const name of readdirSync(migrations).sort()) {
    const file = new URL(`${name}/migration.sql`, migrations);
    if (existsSync(file)) db.exec(readFileSync(file, "utf8"));
  }
  return db;
}

const decode = (value: BackupValue) =>
  value !== null && typeof value === "object" ? Buffer.from(value.base64, "base64") : value;

export function openBackup(gzip: Uint8Array, path: string): Database {
  const db = emptyDatabase(path);
  const lines = new TextDecoder().decode(Bun.gunzipSync(Uint8Array.from(gzip))).trimEnd();
  // A row can precede the one it refers to. Check the references at the end instead.
  db.exec("PRAGMA foreign_keys = OFF");
  db.transaction(() => {
    for (const line of lines.split("\n")) {
      const { table, row } = JSON.parse(line) as BackupRow;
      if (table === "__drizzle_migrations") continue;
      const columns = Object.keys(row);
      db.query(
        `INSERT INTO "${table}" (${columns.map((name) => `"${name}"`).join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})`,
      ).run(...Object.values(row).map(decode));
    }
  })();
  if (db.query("PRAGMA foreign_key_check").all().length)
    throw new Error("The backup is incomplete");
  return db;
}

if (import.meta.main) {
  const [source, target] = process.argv.slice(2);
  if (!source || !target || existsSync(target)) {
    throw new Error("Usage: bun scripts/open-backup.ts <backup.ndjson.gz> <new.sqlite>");
  }
  const db = openBackup(readFileSync(source), target);
  const { count } = db.query("SELECT count(*) AS count FROM bookmarks").get() as { count: number };
  console.log(`${target} holds ${count} bookmarks`);
}
