import { env } from "@/lib/runtimeEnv";
import { initializeOnce } from "@/lib/initializeOnce";
import { parseBookingDetails } from "@/lib/bookingDetails";
import { generateBookingReference } from "@/lib/bookingReference";
import {
  getBookingCategory,
  selectAdminBookings,
  type AdminBookingQuery,
  type AdminBookingsResponse,
  type BookingCategoryPrice,
  type BookingCategory,
  type BookingSummary,
} from "@/lib/adminBookingStatistics";

export type BookingStatus =
  | "new"
  | "contacted"
  | "confirmed"
  | "no_answer"
  | "closed"
  | "cancelled";

export type Booking = {
  id: string;
  reference: string;
  patientName: string;
  phone: string;
  service: string;
  doctor: string;
  comment: string;
  source: string;
  categoryOverride: BookingCategory | null;
  editRevision: number;
  consentVersion: string;
  consentAt: string;
  retentionUntil: string;
  status: BookingStatus;
  createdAt: string;
};

type BookingRow = {
  id: string;
  reference: string;
  patient_name: string;
  phone: string;
  service: string;
  doctor: string;
  comment: string;
  source: string;
  category_override: BookingCategory | null;
  edit_revision: number;
  consent_version: string;
  consent_at: string;
  retention_until: string;
  status: BookingStatus;
  created_at: string;
};

const createBookingsTable = `
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    patient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    service TEXT NOT NULL,
    doctor TEXT NOT NULL DEFAULT '',
    comment TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'legacy',
    category_override TEXT,
    edit_revision INTEGER NOT NULL DEFAULT 0,
    consent_version TEXT NOT NULL DEFAULT '',
    consent_at TEXT NOT NULL DEFAULT '',
    retention_until TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;

const initializeSchema = initializeOnce();

async function initializeBookingsTable() {
  await env.DB.prepare(createBookingsTable).run();
  const columns = await env.DB.prepare("PRAGMA table_info(bookings)")
    .all<{ name: string }>();
  const names = new Set(columns.results.map((column) => column.name));
  if (!names.has("source")) {
    await env.DB.prepare(
      "ALTER TABLE bookings ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy'",
    ).run();
  }
  if (!names.has("consent_version")) {
    await env.DB.prepare(
      "ALTER TABLE bookings ADD COLUMN consent_version TEXT NOT NULL DEFAULT ''",
    ).run();
  }
  if (!names.has("consent_at")) {
    await env.DB.prepare(
      "ALTER TABLE bookings ADD COLUMN consent_at TEXT NOT NULL DEFAULT ''",
    ).run();
  }
  if (!names.has("retention_until")) {
    await env.DB.prepare(
      "ALTER TABLE bookings ADD COLUMN retention_until TEXT NOT NULL DEFAULT ''",
    ).run();
  }
  for (const [name, statement] of [
    ["category_override", "ALTER TABLE bookings ADD COLUMN category_override TEXT"],
    ["edit_revision", "ALTER TABLE bookings ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0"],
  ]) {
    if (names.has(name)) continue;
    try {
      await env.DB.prepare(statement).run();
    } catch (error) {
      // Another instance may have migrated the production table concurrently.
      const current = await env.DB.prepare("PRAGMA table_info(bookings)").all<{ name: string }>();
      if (!current.results.some(column => column.name === name)) throw error;
    }
  }
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS bookings_created_at_idx ON bookings (created_at DESC)",
  ).run();
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS bookings_retention_idx ON bookings (retention_until)",
  ).run();
}

export async function ensureBookingsTable() {
  await initializeSchema(initializeBookingsTable);
  await env.DB.prepare(`
    DELETE FROM bookings
    WHERE (
      retention_until <> ''
      AND datetime(retention_until) <= datetime('now')
      AND status IN ('closed', 'cancelled')
    ) OR datetime(created_at) <= datetime('now', '-365 days')
  `).run();
}

function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    reference: row.reference,
    patientName: row.patient_name,
    phone: row.phone,
    service: row.service,
    doctor: row.doctor,
    comment: row.comment,
    source: row.source,
    categoryOverride: row.category_override,
    editRevision: row.edit_revision,
    consentVersion: row.consent_version,
    consentAt: row.consent_at,
    retentionUntil: row.retention_until,
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function createBooking(values: {
  patientName: string;
  phone: string;
  service: string;
  doctor: string;
  comment: string;
  source: string;
  consentVersion: string;
}) {
  await ensureBookingsTable();
  const id = crypto.randomUUID();
  const consentAt = new Date().toISOString();
  const retentionUntil = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
    .toISOString();

  const insert = env.DB.prepare(
    `INSERT INTO bookings
      (id, reference, patient_name, phone, service, doctor, comment,
       source, consent_version, consent_at, retention_until)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (reference) DO NOTHING
     RETURNING reference`,
  );
  for (let attempt = 0; attempt < 32; attempt++) {
    const row = await insert.bind(
      id,
      generateBookingReference(),
      values.patientName,
      values.phone,
      values.service,
      values.doctor,
      values.comment,
      values.source,
      values.consentVersion,
      consentAt,
      retentionUntil,
    ).first<{ reference: string }>();
    if (row) return { id, reference: row.reference };
  }
  throw new Error("Could not allocate a unique booking reference");
}

export async function listBookings() {
  await ensureBookingsTable();
  const result = await env.DB.prepare(
    `SELECT id, reference, patient_name, phone, service, doctor, comment,
            source, category_override, edit_revision, consent_version, consent_at, retention_until, status, created_at
     FROM bookings
     ORDER BY created_at DESC
     LIMIT 250`,
  ).all<BookingRow>();

  return result.results.map(toBooking);
}

export async function countNewBookings() {
  await initializeSchema(initializeBookingsTable);
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM bookings
     WHERE status = 'new' AND NOT (datetime(created_at) <= datetime('now', '-365 days'))`,
  ).first<{ count: number | string }>();
  return Number(row?.count ?? 0);
}

export async function listAdminBookings(
  query: AdminBookingQuery,
  catalog: BookingCategoryPrice[],
): Promise<AdminBookingsResponse> {
  await ensureBookingsTable();
  // Counts must cover every retained request, not the old 250-card limit.
  // Keep contact and consent fields out of the statistics dataset.
  const summary = await env.DB.prepare(
    `SELECT id, service, doctor, comment, source, category_override, edit_revision, status, created_at
     FROM bookings`,
  ).all<Pick<BookingRow, "id" | "service" | "doctor" | "comment" | "source" | "category_override" | "edit_revision" | "status" | "created_at">>();
  const records = summary.results.map(({ created_at, category_override, edit_revision, ...row }) => ({
    ...row, createdAt: created_at, categoryOverride: category_override, editRevision: edit_revision,
  }));

  let searchMatches: Set<string> | undefined;
  if (query.q) {
    // LIKE metacharacters are literal search text, never extra wildcards.
    const needle = `%${query.q.toLocaleLowerCase("uk-UA").replace(/[!%_]/gu, "!$&")}%`;
    const matches = await env.DB.prepare(
      `SELECT id FROM bookings
       WHERE LOWER(reference || ' ' || patient_name || ' ' || phone) LIKE ? ESCAPE '!'`,
    ).bind(needle).all<{ id: string }>();
    searchMatches = new Set(matches.results.map(({ id }) => id));
  }
  const selection = selectAdminBookings(records, query, catalog, searchMatches);
  if (!selection.bookings.length) return { ...selection, bookings: [] };

  // Fetch personal data only for the requested page (at most 100 records).
  const ids = selection.bookings.map(({ id }) => id);
  const page = await env.DB.prepare(
    `SELECT id, reference, patient_name, phone, service, doctor, comment,
            source, category_override, edit_revision, consent_version, consent_at, retention_until, status, created_at
     FROM bookings WHERE id IN (${ids.map(() => "?").join(", ")})`,
  ).bind(...ids).all<BookingRow>();
  const rows = new Map(page.results.map((row) => [row.id, row]));
  return {
    ...selection,
    bookings: selection.bookings.flatMap(({ id, category, categoryOverride, editRevision }) => {
      const row = rows.get(id);
      // The revision must describe the category seen by the admin, even if it
      // changed between the summary query and this page's contact-data query.
      return row ? [{ ...toBooking(row), category, categoryOverride, editRevision }] : [];
    }),
  };
}

export async function listPopularBookingServices() {
  await ensureBookingsTable();
  const result = await env.DB.prepare(
    `SELECT service, comment
     FROM bookings
     WHERE status IN ('new', 'contacted', 'confirmed', 'no_answer', 'closed')
       AND datetime(created_at) >= datetime('now', '-30 days')
       AND source NOT IN ('callback', 'family-declaration', 'screening-40')
       AND TRIM(service) NOT IN ('Зворотний дзвінок', 'Заявка на декларацію із сімейним лікарем', 'Скринінг здоров’я 40+', 'Скринінг 40+')
     ORDER BY created_at DESC`,
  ).all<{ service: string; comment: string }>();

  const counts = new Map<string, { service: string; count: number }>();

  result.results.forEach((booking) => {
    // The selected studies replace a package/summary label. Never score free text.
    const studies = parseBookingDetails(booking.comment).studies;
    const services = studies.length ? studies : booking.service.split("|");
    const seen = new Set<string>();
    services.forEach((value) => {
      const service = value.replace(/\s+/gu, " ").trim()
        .replace(/\s+[—–-]\s*(?:CITO|СІТО|ЦІТО)$/iu, "").trim();
      if (!service || /^Доплата\s+(?:CITO|СІТО|ЦІТО)(?=\s|\(|$)/iu.test(service)) return;
      const key = service.toLocaleLowerCase("uk-UA");
      if (seen.has(key)) return;
      seen.add(key);
      const item = counts.get(key) ?? { service, count: 0 };
      item.count += 1;
      counts.set(key, item);
    });
  });

  return [...counts.values()]
    .sort((left, right) => right.count - left.count);
}

export async function updateBookingStatus(id: string, status: BookingStatus) {
  await ensureBookingsTable();
  const result = await env.DB.prepare(
    `UPDATE bookings
     SET status = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  )
    .bind(status, id)
    .run();

  return result.meta.changes > 0;
}

export async function updateBookingCategory(id: string, revision: number, category: BookingCategory, catalog: BookingCategoryPrice[]) {
  await ensureBookingsTable();
  const current = await env.DB.prepare(
    `SELECT id, service, doctor, comment, source, status, created_at AS "createdAt",
            category_override AS "categoryOverride", edit_revision AS "editRevision"
     FROM bookings WHERE id = ?`,
  ).bind(id).first<BookingSummary & Pick<Booking, "editRevision">>();
  if (!current) return "missing";
  if (current.editRevision !== revision) return "conflict";
  if (getBookingCategory(current, catalog) === category) return "updated";
  const result = await env.DB.prepare(
    `UPDATE bookings
     SET category_override = ?, edit_revision = edit_revision + 1, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND edit_revision = ?`,
  ).bind(category, id, revision).run();
  return result.meta.changes ? "updated" : "conflict";
}

export async function deleteBooking(id: string) {
  await ensureBookingsTable();
  const result = await env.DB.prepare("DELETE FROM bookings WHERE id = ?")
    .bind(id)
    .run();

  return result.meta.changes > 0;
}
