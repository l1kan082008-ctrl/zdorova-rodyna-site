"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { applyDoctorShowcaseOrder, moveShowcaseDoctor } from "@/lib/doctorShowcaseOrder";
import { compareDoctors, type Doctor } from "../../doctors/doctorData";
import { adminFetch } from "../adminFetch";
import { useAdminSafeSave } from "../useAdminSafeSave";
import DoctorAvatar from "../doctors/DoctorAvatar";
import { useDoctorDrag } from "./useDoctorDrag";
import styles from "./order.module.css";

const endpoint = "/api/admin/doctors/showcase-order";
type Profile = Pick<Doctor, "id" | "name" | "specialty" | "photoUrl" | "sortOrder">;
type Snapshot = { doctors: Profile[]; revision: string; custom: boolean };
type Draft = { doctorIds: string[] | null; revision: string };

function Preview({ doctors }: { doctors: Profile[] }) {
  return (
    <aside className={`admin-ui-panel ${styles.preview}`}>
      <h2>На головній</h2>
      <div className={styles.portraits}>
        {doctors.slice(0, 4).map((doctor, index) => (
          <div key={doctor.id} className={styles.portrait}>
            <DoctorAvatar doctor={doctor} sizes="256px" loading={index === 0 ? "eager" : "lazy"} />
            <span>{index === 0 ? doctor.name : doctor.name.split(" ")[0]}</span>
          </div>
        ))}
      </div>
      <p>Першою відкривається картка лікаря на позиції 1.</p>
      <a className={styles.link} href="/#doctors" target="_blank" rel="noopener noreferrer">
        Відкрити головну
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 19 19 5M6 5h13v13" /></svg>
      </a>
    </aside>
  );
}

function Editor({ initial, reload }: { initial: Snapshot; reload: () => void }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState(0);

  const baseline = useMemo(() => ({
    revision: saved.revision,
    doctorIds: saved.custom ? saved.doctors.map(({ id }) => id) : null,
  }), [saved]);
  const value = draft ?? baseline;
  const doctors = useMemo(() => applyDoctorShowcaseOrder(
    [...saved.doctors].sort(compareDoctors), value.doctorIds ?? [],
  ), [saved, value]);
  const { list, drag, start, offset } = useDoctorDrag(move);
  const busy = saving || Boolean(drag);
  const safe = useAdminSafeSave<Draft>({
    storageKey: "admin:doctor-showcase-order",
    baseline, value, busy: busy || conflict,
    onRestore: (stored) => {
      if (stored?.revision === saved.revision && (stored.doctorIds === null || Array.isArray(stored.doctorIds))) {
        setDraft(stored);
      }
    },
    onSave: save,
  });

  const positions = useMemo(() => Array.from({ length: doctors.length }, (_, i) => (
    <option key={i} value={i}>{i + 1}</option>
  )), [doctors.length]);

  const search = query.trim().toLocaleLowerCase("uk");
  const matches = useMemo(() => search ? doctors.filter((doctor) =>
    doctor.name.toLocaleLowerCase("uk").includes(search)) : [], [doctors, search]);
  const found = matches[match]?.id;

  const reveal = useCallback((index: number) => {
    const container = list.current;
    const row = container?.children[index];
    if (!container || !row) return;
    const rect = row.getBoundingClientRect();
    const viewport = container.getBoundingClientRect();
    if (rect.top < viewport.top || rect.bottom > viewport.bottom) {
      container.scrollBy(0, rect.top - viewport.top - (viewport.height - rect.height) / 2);
    }
  }, [list]);

  useEffect(() => {
    if (found) reveal(doctors.findIndex(({ id }) => id === found));
  }, [doctors, found, reveal]);

  function move(from: number, to: number, control?: HTMLSelectElement) {
    if (saving || from === to || !doctors[to]) return;
    const next = moveShowcaseDoctor(doctors, from, to);
    const original = next.every(({ id }, i) => id === saved.doctors[i].id);
    setDraft(original ? null : {
      revision: saved.revision, doctorIds: next.map(({ id }) => id),
    });
    if (!conflict) setError("");
    setNotice(original ? "" : doctors[from].name + " — позиція " + (to + 1));
    if (search) setQuery("");
    requestAnimationFrame(() => {
      control?.focus({ preventScroll: true });
      reveal(to);
    });
  }

  function reset(followCatalog: boolean) {
    setDraft(followCatalog ? { doctorIds: null, revision: saved.revision } : null);
    setQuery("");
    setNotice(followCatalog ? "Відновлено порядок каталогу" : "Зміни скасовано");
    if (!conflict) setError("");
    list.current?.scrollTo(0, 0);
  }

  async function save() {
    if (busy || conflict || !safe.dirty) return;
    setSaving(true);
    setError("");
    try {
      const response = await adminFetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        setError(result.error || "Не вдалося зберегти порядок. Спробуйте ще раз.");
        return;
      }
      safe.clearStoredDraft();
      setSaved(result);
      setDraft(null);
      setNotice("Порядок збережено");
    } catch {
      setError("Не вдалося зберегти порядок. Перевірте з’єднання та спробуйте ще раз.");
    } finally {
      setSaving(false);
    }
  }

  const preview = drag ? moveShowcaseDoctor(doctors, drag.from, drag.to) : doctors;

  return (
    <>
      <header className={styles.heading}>
        <div className="admin-intro">
          <h1>Порядок лікарів</h1>
          <p>Зміни стосуються лише блоку «Наші лікарі» на головній.</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className="admin-ui-button" data-variant="secondary" disabled={!safe.dirty || busy} onClick={() => reset(false)}>Скасувати</button>
          <button type="button" className="admin-ui-button" data-variant="primary" disabled={!safe.dirty || busy || conflict} aria-busy={saving} onClick={save}>
            {saving ? "Зберігаємо…" : "Зберегти порядок"}
          </button>
        </div>
      </header>

      {error && <div className={styles.error} role="alert">
        {error}
        {conflict && <button type="button" className="admin-ui-button" data-variant="secondary" onClick={() => {
          if (safe.confirmDiscard()) reload();
        }}>Оновити список</button>}
      </div>}
      <div className={styles.layout}>
        <section className={`admin-ui-panel ${styles.panel}`}>
          <div className={styles.tools}>
            <h2>Лікарі <span>{doctors.length}</span></h2>
            <div className={styles.find}>
              <input type="search" aria-label="Знайти лікаря за прізвищем" placeholder="Знайти лікаря" value={query}
                onChange={(e) => { setQuery(e.target.value); setMatch(0); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches.length) setMatch((match + 1) % matches.length);
                }} />
              {search && <span role="status">{found ? (match + 1) + " / " + matches.length : "Не знайдено"}</span>}
            </div>
          </div>
          <p className={styles.guide}>Перетягніть рядок за крапки зліва або виберіть номер позиції справа.</p>
          <ol ref={list} className={styles.list} aria-label="Лікарі на головній" data-sorting={Boolean(drag) || undefined}>
            {doctors.map((doctor, index) => (
              <li key={doctor.id} className={styles.row}
                data-match={found === doctor.id || undefined} data-dragging={drag?.from === index || undefined}
                style={offset(index) ? { transform: "translateY(" + offset(index) + "px)" } : undefined}>
                <div aria-hidden="true" className={styles.grip} onPointerDown={(e) => {
                  if (!saving) start(e, index);
                }}>
                  <svg width="20" height="24" viewBox="0 0 20 24" fill="currentColor">
                    {[5, 12, 19].map((y) => <g key={y}><circle cx="7" cy={y} r="1.7" /><circle cx="13" cy={y} r="1.7" /></g>)}
                  </svg>
                </div>
                <span className={styles.photo} aria-hidden="true"><DoctorAvatar doctor={doctor} sizes="48px" /></span>
                <div className={styles.identity}><strong>{doctor.name}</strong><span>{doctor.specialty}</span></div>
                <select aria-label={"Позиція — " + doctor.name} value={drag?.from === index ? drag.to : index + Math.sign(offset(index))}
                  disabled={saving} onChange={(e) => { if (!drag) move(index, Number(e.target.value), e.currentTarget); }}>
                  {positions}
                </select>
              </li>
            ))}
          </ol>
          <div className={styles.footer}>
            <span role="status" className={styles.status}>
              {safe.dirty ? "Є незбережені зміни" : notice || (saved.custom ? "Власний порядок" : "Як у каталозі")}
              {safe.dirty && <span className={styles.announcement}>{notice || (safe.recoveredAt ? "Чернетку відновлено" : "")}</span>}
            </span>
            {value.doctorIds && <button type="button" className="admin-ui-button" data-variant="ghost" onClick={() => reset(true)} disabled={busy}>Як у каталозі</button>}
          </div>
        </section>
        <Preview doctors={preview} />
      </div>
    </>
  );
}

export default function DoctorOrderPage() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    adminFetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setFailed(false);
    setData(null);
    setAttempt((current) => current + 1);
  }

  if (data?.doctors.length) return <div className={styles.page}><Editor initial={data} reload={reload} /></div>;
  return (
    <div className="admin-intro">
      <h1>Порядок лікарів</h1>
      {failed ? <div className={styles.error} role="alert">
        Не вдалося завантажити порядок лікарів.
        <button type="button" className="admin-ui-button" data-variant="secondary"
          onClick={reload}>Спробувати ще раз</button>
      </div> : <p role="status">{data ? "Немає опублікованих профілів лікарів." : "Завантажуємо лікарів…"}</p>}
    </div>
  );
}
