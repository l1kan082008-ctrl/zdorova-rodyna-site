"use client";

import styles from "./UltrasoundZonePicker.module.css";

type Zone = { id: string; label: string; count?: number };

type Props = {
  zones: readonly Zone[];
  total?: number;
  value: string;
  onChange: (zoneId: string) => void;
};

export function UltrasoundZonePicker({ zones, total, value, onChange }: Props) {
  if (!zones.length) return null;

  const options = [{ id: "", label: "Усі зони", count: total }, ...zones];
  const selected = options.find(zone => zone.id === value) ?? options[0];

  return (
    <div className={styles.picker}>
      <div className={styles.title} aria-hidden="true">Зона обстеження</div>
      <div className={styles.grid} role="group" aria-label="Зона обстеження">
        {options.map(zone => (
          <button
            type="button"
            key={zone.id}
            aria-pressed={zone.id === selected.id}
            onClick={() => onChange(zone.id)}
          >
            {zone.label}
            {zone.count !== undefined && <small aria-hidden="true">{zone.count}</small>}
          </button>
        ))}
      </div>
      <div className={styles.mobile}>
        <span aria-hidden="true">{selected.label}</span>
        {selected.count !== undefined && <small aria-hidden="true">{selected.count}</small>}
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <select
          aria-label="Зона обстеження"
          value={selected.id}
          onChange={event => onChange(event.target.value)}
        >
          {options.map(zone => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
        </select>
      </div>
    </div>
  );
}
