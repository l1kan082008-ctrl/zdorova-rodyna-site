import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { migrateRemovalPrices } from "../app/api/prices/removalMigration.ts";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";

const schema = readFileSync(new URL("../db/schema.postgres.sql", import.meta.url), "utf8");
const tariffs = officialPriceItems.filter(item => /^official-256-0(04|06|10|11|21|22|23)$/.test(item.id));

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(schema.match(/CREATE TABLE IF NOT EXISTS price_items \([\s\S]+?price_catalog_meta \([\s\S]+?\);/)[0]);
  sql.exec("ALTER TABLE price_items ADD COLUMN code TEXT NOT NULL DEFAULT ''");
  const prepare = (query, args = []) => ({
    bind: (...values) => prepare(query, values),
    first: async () => sql.prepare(query).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(query).all(...args) }),
    run: () => ({ meta: { changes: sql.prepare(query).run(...args).changes } }),
  });
  const db = {
    prepare,
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const results = statements.map(statement => statement.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const rows = () => sql.prepare("SELECT * FROM price_items ORDER BY id").all();
  return { sql, rows, migrate: () => migrateRemovalPrices(db, officialPriceItems) };
}

function seed(sql, hidden = false) {
  const insert = sql.prepare(`INSERT INTO price_items (id, code, name, category, category_label, amount, is_active)
    VALUES (?, ?, ?, 'medical', 'Лікарські послуги', ?, ?)`);
  insert.run("official-256-010", "1174", "Видалення новоутворень шкіри (радіохвильовий метод) Перше новоутворення (папілом, невусів, «бородавок»)", 500, 1);
  insert.run("official-256-011", "1296", "Видалення новоутворень (радіохвильовий метод) кожні наступні видалення (папіломи, невуси та ін.)", 300, 1);
  insert.run("official-256-005", "2012", "Видалення новоутворень (електрокоагуляція) 2-3 новоутворень", 500, 0);
  insert.run("other", "999", "Консультація", 725, 1);
  if (hidden) {
    insert.run("official-256-004", "2011", "Видалення новоутворень (електрокоагуляція) одного новоутворення", 300, 0);
    insert.run("official-256-006", "2013", "Видалення новоутворень (електрокоагуляція) 5-10 новоутворень", 900, 0);
  }
}

for (const hidden of [false, true]) {
  test(`removal tariffs migrate once with ${hidden ? "hidden" : "absent"} electrocoagulation rows`, async t => {
    const { sql, rows, migrate } = fixture(t);
    seed(sql, hidden);
    const untouched = () => rows().filter(row => !tariffs.some(item => item.id === row.id));
    const before = untouched();
    await migrate();
    assert.deepEqual(untouched(), before);
    const active = rows().filter(row => row.is_active && row.id !== "other");
    assert.equal(active.length, 7);
    for (const { id, name, code, amount } of tariffs) {
      const row = active.find(item => item.id === id);
      assert.deepEqual([row?.name, row?.code, row?.amount], [name, code, amount], id);
    }
    sql.exec("UPDATE price_items SET amount = 875 WHERE id = 'official-256-010'; UPDATE price_items SET is_active = 0 WHERE id = 'official-256-022'");
    const edited = rows();
    await migrate();
    assert.deepEqual(rows(), edited);
  });
}

test("an interrupted migration rolls back the rows and marker together, then retries", async t => {
  const { sql, rows, migrate } = fixture(t);
  seed(sql);
  const before = rows();
  sql.exec(`CREATE TRIGGER interrupt BEFORE INSERT ON price_items WHEN NEW.id = 'official-256-023'
    BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  await assert.rejects(migrate(), /test failure/);
  assert.deepEqual(rows(), before);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM price_catalog_meta").get().n, 0);
  sql.exec("DROP TRIGGER interrupt");
  await migrate();
  assert.equal(rows().filter(row => row.is_active && row.id !== "other").length, 7);
});

test("empty and manually repriced catalogues are preserved", async t => {
  const { sql, rows, migrate } = fixture(t);
  await migrate();
  assert.deepEqual(rows(), []);
  seed(sql);
  sql.exec("UPDATE price_items SET amount = 855 WHERE id = 'official-256-010'");
  const before = rows();
  await migrate();
  assert.deepEqual(rows(), before);
});
