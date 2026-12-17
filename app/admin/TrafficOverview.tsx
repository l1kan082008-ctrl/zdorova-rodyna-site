"use client";

import { useEffect, useState } from "react";
import type { TrafficPeriod, TrafficReport } from "@/lib/trafficStore";
import { adminFetch } from "./adminFetch";
import { bookingDatePresets, getBookingPresetRange } from "./bookings/bookingDateRange";
import styles from "./TrafficOverview.module.css";

const groups = [
  { label: "Поточні", keys: ["today", "this-week", "this-month"] },
  { label: "Попередні", keys: ["yesterday", "last-week", "last-month"] },
] as const;
const count = new Intl.NumberFormat("uk-UA");
const percent = new Intl.NumberFormat("uk-UA", {
  style: "percent", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("uk-UA", { weekday: "short", timeZone: "UTC" });

function shortDate(day: string) {
  return `${day.slice(8)}.${day.slice(5, 7)}`;
}

function conversion(visitors: number, converted: number) {
  return visitors ? percent.format(converted / visitors) : "—";
}

function PeriodRow({ period, report }: { period: TrafficPeriod; report: TrafficReport }) {
  const { from, to } = getBookingPresetRange(period, report.today);
  const { visitors, converted } = report.periods[period];
  const available = report.since && report.since <= to;
  const start = report.since && available && report.since > from ? report.since : from;
  const dates = date.formatRange(new Date(start), new Date(to));

  return (
    <tr>
      <th scope="row">
        {bookingDatePresets.find(item => item.id === period)?.label}
        <span>{dates}</span>
      </th>
      {available ? (
        <>
          <td><small aria-hidden="true">Відвідувачі</small>{count.format(visitors)}</td>
          <td><small aria-hidden="true">Із заявкою</small>{count.format(converted)}</td>
          <td className={styles.conversion}>
            <small aria-hidden="true">Конверсія</small>
            {conversion(visitors, converted)}
          </td>
        </>
      ) : <td className={styles.missing} colSpan={3}>Немає даних за цей період</td>}
    </tr>
  );
}

function DailyTraffic({ days }: { days: TrafficReport["days"] }) {
  const [size, setSize] = useState(7);
  const [page, setPage] = useState(0);
  const lastPage = Math.ceil(days.length / size) - 1;
  const currentPage = Math.min(page, lastPage);
  const rows = days.slice(currentPage * size, (currentPage + 1) * size);
  const peak = Math.max(1, ...rows.map(row => row.visitors));
  const first = rows[rows.length - 1].day;
  const last = rows[0].day;
  const range = date.formatRange(new Date(first), new Date(last));
  const compactRange = first === last ? shortDate(first) : `${shortDate(first)}–${shortDate(last)}`;

  return (
    <div className={styles.daily}>
      <div className={styles.heading}>
        <h3>За днями</h3>
        <div className={styles.paging}>
          <button type="button" className="admin-ui-icon-button" data-variant="ghost"
            aria-label="Раніші дати" disabled={currentPage >= lastPage}
            onClick={() => setPage(currentPage + 1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <span aria-live="polite" aria-atomic="true">
            <span className={styles.fullDate}>{range}</span>
            <span className={styles.shortDate}>{compactRange}</span>
          </span>
          <button type="button" className="admin-ui-icon-button" data-variant="ghost"
            aria-label="Пізніші дати" disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        </div>
        <div className={styles.periods} role="group" aria-label="Кількість днів">
          {[7, 14, 30].map(value => (
            <button key={value} type="button" className="admin-ui-button"
              data-variant={size === value ? "primary" : "ghost"} aria-pressed={size === value}
              onClick={() => { setSize(value); setPage(0); }}>
              {value} днів
            </button>
          ))}
        </div>
      </div>
      <table className={styles.days} aria-label={`За днями, ${range}, за київським часом`}>
        <thead>
          <tr>
            <th scope="col">Дата</th>
            <th scope="col">Відвідувачі</th>
            <th scope="col">Із заявкою</th>
            <th scope="col">Конверсія</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ day, visitors, converted }) => {
            const instant = new Date(day);
            return (
              <tr key={day}>
                <th scope="row">
                  <time dateTime={day} aria-label={date.format(instant)}>
                    <span className={styles.fullDate}>{date.format(instant)}</span>
                    <span className={styles.shortDate}>{shortDate(day)}</span>
                  </time>
                  <span className={styles.weekday}>{weekday.format(instant)}</span>
                </th>
                <td>
                  <div className={styles.volume}>
                    <span aria-hidden="true"><i style={{ width: `${100 * visitors / peak}%` }} /></span>
                    {count.format(visitors)}
                  </div>
                </td>
                <td>{count.format(converted)}</td>
                <td className={styles.conversion}>{conversion(visitors, converted)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TrafficOverview() {
  const [selection, setSelection] = useState(0);
  const [report, setReport] = useState<TrafficReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const group = groups[selection];

  useEffect(() => {
    let pending: AbortController | undefined;
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort("timeout"), 15_000);
      try {
        const response = await adminFetch("/api/admin/traffic", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("Statistics unavailable");
        const data: TrafficReport = await response.json();
        if (!controller.signal.aborted) {
          setReport(data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted || controller.signal.reason === "timeout") setFailed(true);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [retry]);

  const partial = report?.since && group.keys.some(period =>
    getBookingPresetRange(period, report.today).from < report.since!);

  return (
    <section className={`admin-ui-panel ${styles.panel}`} aria-labelledby="traffic-title">
      <header className={styles.heading}>
        <h2 id="traffic-title">Відвідуваність сайту</h2>
        <div className={styles.periods} role="group" aria-label="Періоди статистики">
          {groups.map(({ label }, index) => (
            <button key={label} type="button" className="admin-ui-button"
              data-variant={selection === index ? "primary" : "ghost"}
              aria-pressed={selection === index} onClick={() => setSelection(index)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      {failed && (
        <div className={styles.error} role="alert">
          {report ? "Не вдалося оновити дані. Показано останні збережені показники." : "Не вдалося завантажити статистику."}
          <button className="admin-ui-button" data-variant="secondary" type="button"
            onClick={() => { setFailed(false); setRetry(value => value + 1); }}>
            Спробувати ще раз
          </button>
        </div>
      )}
      <div aria-busy={!failed && !report}>
        {!report ? (!failed && <p role="status" className={styles.message}>Завантажуємо статистику…</p>)
          : !report.since ? <p role="status" className={styles.message}>Статистика з’явиться після першого відвідування сайту.</p>
          : (
            <>
              <table className={styles.table} aria-live="polite" aria-label={`${group.label} періоди за київським часом`}>
                <thead>
                  <tr>
                    <th scope="col">Період</th>
                    <th scope="col">Відвідувачі</th>
                    <th scope="col">Залишили заявку</th>
                    <th scope="col">Конверсія</th>
                  </tr>
                </thead>
                <tbody>
                  {group.keys.map(period => <PeriodRow key={period} period={period} report={report} />)}
                </tbody>
              </table>
              {report.days.length > 0 && <DailyTraffic days={report.days} />}
              <p className={styles.note}>
                {partial && <strong>Дані з {date.format(new Date(report.since))}. </strong>}
                Конверсія показує, який відсоток відвідувачів залишив хоча б одну заявку за період.
              </p>
            </>
          )}
      </div>
    </section>
  );
}
