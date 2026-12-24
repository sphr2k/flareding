import { expect, test } from "bun:test";
import { emptyDatabase, openBackup } from "../scripts/open-backup.ts";
import { backupKeys, backupRows } from "../src/worker/backup.ts";

test("a backup opens as SQLite with the same rows", () => {
  const live = emptyDatabase(":memory:");
  live.exec(`
    INSERT INTO bookmarks (id, url, url_key, title, notes, created_at, updated_at, metadata)
      VALUES (7, 'https://example.org/ä', 'https://example.org/ä', 'Quote '' "' || char(10) || '🔖', '', 1, 2, '{"a":[1]}');
    INSERT INTO tags (id, name, created_at) VALUES (3, 'docs', 1);
    INSERT INTO bookmark_tags VALUES (7, 3);
    INSERT INTO bundles (id, name, sort_order, date_created, date_modified) VALUES (1, 'Read', 0, 1, 2);
    INSERT INTO bookmark_assets VALUES (5, 7, 1, 4, 'upload', 'text/plain', 'a.txt');
    INSERT INTO bookmark_asset_chunks VALUES (5, 0, x'00ff10fe');
  `);
  const dump = (db: typeof live) => [...backupRows((sql) => db.query(sql).all() as never)];
  const rows = dump(live);
  const lines = rows.map((row) => `${JSON.stringify(row)}\n`).join("");
  expect(new Set(rows.map(({ table }) => table)).size).toBe(6);
  expect(dump(openBackup(Bun.gzipSync(new TextEncoder().encode(lines)), ":memory:"))).toEqual(rows);
});

test("Sundays and first days also go to the longer rotations", () => {
  const keys = (day: string) =>
    backupKeys(new Date(`${day}T02:15:00Z`)).map((key) => key.split("/")[0]);
  expect(keys("2026-12-24")).toEqual(["daily"]);
  expect(keys("2026-12-27")).toEqual(["daily", "weekly"]);
  expect(keys("2027-01-01")).toEqual(["daily", "monthly"]);
  expect(keys("2026-11-01")).toEqual(["daily", "weekly", "monthly"]);
});
