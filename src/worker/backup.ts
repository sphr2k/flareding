/** The nightly copy of every table, as one JSON object per line. `scripts/open-backup.ts` turns it into SQLite. */
export type BackupValue = string | number | null | { base64: string };
export type BackupRow = { table: string; row: Record<string, BackupValue> };
type SqlValue = string | number | null | ArrayBuffer | Uint8Array;
type Query = (sql: string) => Iterable<Record<string, SqlValue>>;

function encode(value: SqlValue): BackupValue {
  if (value === null || typeof value !== "object") return value;
  return { base64: Buffer.from(value as Uint8Array).toString("base64") };
}

export function* backupRows(query: Query): Generator<BackupRow> {
  const tables = Array.from(
    query(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
       AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY rowid`,
    ),
    ({ name }) => String(name),
  );
  for (const table of tables) {
    for (const row of query(`SELECT * FROM "${table}"`)) {
      yield {
        table,
        row: Object.fromEntries(Object.entries(row).map(([key, value]) => [key, encode(value)])),
      };
    }
  }
}

/** Grandfather, father, son. The bucket's lifecycle rules delete each prefix by age. */
export function backupKeys(time: Date): string[] {
  const file = `${time.toISOString().slice(0, 10)}.ndjson.gz`;
  return [
    `daily/${file}`,
    ...(time.getUTCDay() === 0 ? [`weekly/${file}`] : []),
    ...(time.getUTCDate() === 1 ? [`monthly/${file}`] : []),
  ];
}
