import "server-only";
import { getBookingPresetRange, getKyivToday, shiftBookingDate } from "../app/admin/bookings/bookingDateRange";
import { initializeOnce } from "./initializeOnce";
import { env } from "./runtimeEnv";

const periods = ["today", "this-week", "this-month", "yesterday", "last-week", "last-month"] as const;
export type TrafficPeriod = typeof periods[number];
type TrafficCounts = { visitors: number; converted: number };
export type TrafficReport = {
  today: string;
  since: string | null;
  periods: Record<TrafficPeriod, TrafficCounts>;
  days: Array<{ day: string } & TrafficCounts>;
};

const initializeSchema = initializeOnce();
let lastPrunedDay = "";

// Two consecutive 31-day months fit, including today.
function firstRetainedDay(today: string) {
  return shiftBookingDate(today, -61);
}

async function trafficDatabase(today: string) {
  const db = env.DB;
  if (!db) throw new Error("Visitor statistics database unavailable.");
  await initializeSchema(async () => {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS site_visitor_days (
        day TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        converted INTEGER NOT NULL DEFAULT 0 CHECK (converted IN (0, 1)),
        PRIMARY KEY (day, visitor_hash)
      )
    `).run();
  });

  // The PK starts with day for indexed cleanup.
  if (lastPrunedDay < today) {
    await db.prepare("DELETE FROM site_visitor_days WHERE day < ?")
      .bind(firstRetainedDay(today)).run();
    lastPrunedDay = today;
  }
  return db;
}

export async function recordVisitorDay(visitorHash: string, day: string, converted: boolean): Promise<void> {
  const db = await trafficDatabase(day);
  await db.prepare(`
    INSERT INTO site_visitor_days (day, visitor_hash, converted) VALUES (?, ?, ?)
    ON CONFLICT (day, visitor_hash) DO UPDATE SET converted = 1
    WHERE excluded.converted = 1 AND site_visitor_days.converted = 0
  `).bind(day, visitorHash, converted ? 1 : 0).run();
}

export async function getTrafficReport(today = getKyivToday()): Promise<TrafficReport> {
  const db = await trafficDatabase(today);
  const ranges = periods.flatMap(period => {
    const { from, to } = getBookingPresetRange(period, today);
    return [period, from, to];
  });
  const { results } = await db.prepare(`
    WITH ranges (period_id, start_day, end_day) AS (
      VALUES ${periods.map(() => "(?, ?, ?)").join(", ")}
    )
    SELECT period_id, NULL AS day,
           COUNT(DISTINCT visitor_hash) AS visitors,
           COUNT(DISTINCT visitor_hash) FILTER (WHERE converted = 1) AS converted
    FROM ranges
    LEFT JOIN site_visitor_days ON day BETWEEN start_day AND end_day
    GROUP BY period_id
    UNION ALL
    SELECT NULL, day, COUNT(*), SUM(converted)
    FROM site_visitor_days
    WHERE day BETWEEN ? AND ?
    GROUP BY day
  `).bind(...ranges, firstRetainedDay(today), today).all<{
    visitors: string | number;
    converted: string | number;
  } & ({ period_id: TrafficPeriod; day: null } | { period_id: null; day: string })>();

  // Neon returns COUNT as bigint strings. The left join also yields rows for empty periods.
  const counts = {} as TrafficReport["periods"];
  const dailyCounts = new Map<string, TrafficCounts>();
  let since: string | null = null;
  for (const row of results) {
    const totals = { visitors: Number(row.visitors), converted: Number(row.converted) };
    if (row.period_id !== null) {
      counts[row.period_id] = totals;
    } else {
      dailyCounts.set(row.day, totals);
      if (since === null || row.day < since) since = row.day;
    }
  }

  // Fill gaps only after tracking started. Daily uniques cannot be summed for period totals.
  const days: TrafficReport["days"] = [];
  for (let day = today; since && day >= since; day = shiftBookingDate(day, -1)) {
    days.push({ day, ...(dailyCounts.get(day) ?? { visitors: 0, converted: 0 }) });
  }
  return { today, since, periods: counts, days };
}
