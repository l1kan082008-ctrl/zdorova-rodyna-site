import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminBookingEdit } from "@/lib/adminBookingEdit";
import { bookingCategoryLabels, type AdminBooking, type BookingCategory } from "@/lib/adminBookingStatistics";
import styles from "./bookings.module.css";

type Props = {
  booking: Pick<AdminBooking, "category" | "reference">;
  busy: boolean;
  onCancel: () => void;
  onSave: (edit: AdminBookingEdit) => Promise<void>;
};

export default function BookingEditForm({ booking, busy, onSave, onCancel }: Props) {
  const [category, setCategory] = useState(booking.category);
  const [error, setError] = useState("");
  const categoryRef = useRef<HTMLSelectElement>(null);

  useEffect(() => { categoryRef.current?.focus({ preventScroll: true }); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || category === booking.category) return;
    setError("");
    try {
      await onSave({ category });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не вдалося змінити категорію.");
    }
  }

  return (
    <form className={styles.editForm} aria-label={`Змінити категорію заявки ${booking.reference}`} onSubmit={submit}>
      <label>
        <span>Категорія заявки</span>
        <select
          ref={categoryRef}
          value={category}
          disabled={busy}
          onChange={event => {
            setCategory(event.target.value as BookingCategory);
            setError("");
          }}
        >
          {Object.entries(bookingCategoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {error && <p className={styles.editError} role="alert">{error}</p>}
      <div className={styles.editActions}>
        <button type="submit" className="admin-ui-button" data-variant="primary" disabled={busy || category === booking.category} aria-busy={busy}>
          {busy ? "Зберігаємо…" : "Зберегти зміни"}
        </button>
        <button type="button" className="admin-ui-button" data-variant="secondary" disabled={busy} onClick={onCancel}>Скасувати</button>
      </div>
    </form>
  );
}
