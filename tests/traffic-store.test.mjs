import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
import * as dates from "../app/admin/bookings/bookingDateRange.ts";
import * as init from "../lib/initializeOnce.ts";

const source = readFileSync(new URL("../lib/trafficStore.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture(context) {
  const sqlite = new DatabaseSync(":memory:");
  context.after(() => sqlite.close());
  const queries = [];
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    run: async () => {
      queries.push(sql);
      return sqlite.prepare(sql).run(...args);
    },
    all: async () => {
      queries.push(sql);
      // Match Neon's bigint representation.
      const results = sqlite.prepare(sql).all(...args).map(row => ({
        ...row, visitors: String(row.visitors), converted: String(row.converted),
      }));
      return { results };
    },
  });
  const dependencies = {
    "server-only": {}, "./initializeOnce": init, "../app/admin/bookings/bookingDateRange": dates,
    "./runtimeEnv": { env: { DB: { prepare } } },
  };
  const store = {};
  new Function("require", "exports", outputText)(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, store);
  return { ...store, sqlite, queries };
}

test("empty report returns six zero counts and no tracking start date", async context => {
  const { getTrafficReport, queries } = fixture(context);
  const report = await getTrafficReport("2026-12-17");
  assert.equal(report.since, null);
  assert.equal(report.today, "2026-12-17");
  assert.deepEqual(report.days, []);
  assert.equal(Object.keys(report.periods).length, 6);
  for (const period of Object.values(report.periods)) {
    assert.deepEqual(period, { visitors: 0, converted: 0 });
  }
  assert.equal(queries.filter(sql => sql.includes("COUNT(")).length, 1);
});

test("deduplicates visits and successful bookings across days, including out-of-order events", async context => {
  const { getTrafficReport, recordVisitorDay, queries } = fixture(context);
  await recordVisitorDay("a", "2026-12-16", true);
  await recordVisitorDay("a", "2026-12-17", false);
  await recordVisitorDay("a", "2026-12-17", true);
  await recordVisitorDay("a", "2026-12-17", true);
  await recordVisitorDay("a", "2026-12-17", false);
  await recordVisitorDay("b", "2026-12-17", false);
  await recordVisitorDay("b", "2026-12-17", false);
  const report = await getTrafficReport("2026-12-17");
  assert.equal(report.since, "2026-12-16");
  assert.deepEqual(report.days, [
    { day: "2026-12-17", visitors: 2, converted: 1 },
    { day: "2026-12-16", visitors: 1, converted: 1 },
  ]);
  assert.deepEqual(report.periods.today, { visitors: 2, converted: 1 });
  assert.deepEqual(report.periods.yesterday, { visitors: 1, converted: 1 });
  assert.deepEqual(report.periods["this-week"], { visitors: 2, converted: 1 });
  assert.deepEqual(report.periods["this-month"], { visitors: 2, converted: 1 });
  assert.equal(queries.filter(sql => sql.includes("DELETE FROM")).length, 2);
});

test("Kyiv midnight separates monthly conversions even within a single week", async context => {
  const { getTrafficReport, recordVisitorDay } = fixture(context);
  const december = dates.getKyivToday(new Date("2025-12-31T21:59:59Z"));
  const january = dates.getKyivToday(new Date("2025-12-31T22:00:00Z"));
  await recordVisitorDay("x", "2025-12-28", false);
  await recordVisitorDay("a", december, false);
  await recordVisitorDay("b", december, true);
  await recordVisitorDay("b", january, false);
  await recordVisitorDay("c", january, true);
  await recordVisitorDay("a", january, true);
  const report = await getTrafficReport(january);
  assert.deepEqual(report, {
    today: "2026-01-01", since: "2025-12-28",
    days: [
      { day: "2026-01-01", visitors: 3, converted: 2 },
      { day: "2025-12-31", visitors: 2, converted: 1 },
      { day: "2025-12-30", visitors: 0, converted: 0 },
      { day: "2025-12-29", visitors: 0, converted: 0 },
      { day: "2025-12-28", visitors: 1, converted: 0 },
    ],
    periods: {
      today: { visitors: 3, converted: 2 }, yesterday: { visitors: 2, converted: 1 },
      "this-week": { visitors: 3, converted: 3 }, "last-week": { visitors: 1, converted: 0 },
      "this-month": { visitors: 3, converted: 2 }, "last-month": { visitors: 3, converted: 1 },
    },
  });
});

test("sparse days include an empty today but never predate the first visit", async context => {
  const { getTrafficReport, recordVisitorDay } = fixture(context);
  await recordVisitorDay("a", "2026-10-24", false);
  await recordVisitorDay("b", "2026-10-26", true);
  const report = await getTrafficReport("2026-10-27");
  assert.deepEqual(report.days, [
    { day: "2026-10-27", visitors: 0, converted: 0 },
    { day: "2026-10-26", visitors: 1, converted: 1 },
    { day: "2026-10-25", visitors: 0, converted: 0 },
    { day: "2026-10-24", visitors: 1, converted: 0 },
  ]);
});

test("retains exactly 62 calendar days and can use the preinstalled PostgreSQL table", async context => {
  const { sqlite, getTrafficReport, recordVisitorDay } = fixture(context);
  const schema = readFileSync(new URL("../db/schema.postgres.sql", import.meta.url), "utf8");
  sqlite.exec(schema.match(/CREATE TABLE IF NOT EXISTS site_visitor_days [^;]+;/u)[0]);
  await recordVisitorDay("old", "2026-06-30", true);
  await recordVisitorDay("kept", "2026-07-01", false);
  await recordVisitorDay("new", "2026-08-31", true);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS rows FROM site_visitor_days").get().rows, 2);
  const report = await getTrafficReport("2026-08-31");
  assert.equal(report.since, "2026-07-01");
  assert.equal(report.days.length, 62);
  assert.deepEqual(report.days[0], { day: "2026-08-31", visitors: 1, converted: 1 });
  assert.deepEqual(report.days.at(-1), { day: "2026-07-01", visitors: 1, converted: 0 });
  assert.deepEqual(report.periods["last-month"], { visitors: 1, converted: 0 });
  const expired = await getTrafficReport("2026-11-01");
  assert.equal(expired.since, null);
  assert.deepEqual(expired.days, []);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS rows FROM site_visitor_days").get().rows, 0);
});
