import "server-only";
import { createHash } from "node:crypto";
import { applyDoctorShowcaseOrder } from "@/lib/doctorShowcaseOrder";
import { initializeOnce } from "@/lib/initializeOnce";
import { RequestBodyError } from "@/lib/requestBody";
import { env } from "@/lib/runtimeEnv";
import type { Doctor } from "../../doctors/doctorData";
import { listDoctors } from "./doctorStore";

const initialize = initializeOnce();

type Order = { ids: string[] | null; revision: number };

export class ShowcaseOrderConflict extends Error {}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === "string" && id.length > 0);
}

async function readOrder(): Promise<Order> {
  const database = env.DB;
  await initialize(async () => {
    await database.prepare(`CREATE TABLE IF NOT EXISTS doctor_showcase_order (
      id TEXT PRIMARY KEY CHECK (id = 'home'),
      doctor_ids TEXT,
      revision INTEGER NOT NULL
    )`).run();
  });
  const row = await database.prepare("SELECT doctor_ids, revision FROM doctor_showcase_order WHERE id = 'home'")
    .first<{ doctor_ids: string | null; revision: number }>();
  const ids: unknown = row?.doctor_ids == null ? null : JSON.parse(row.doctor_ids);
  if (ids !== null && !isIdList(ids)) throw new Error("Invalid doctor showcase order");
  return { ids, revision: row?.revision ?? 0 };
}

export async function getDoctorShowcaseOrder(): Promise<string[]> {
  try {
    if (!env.DB) return [];
    return (await readOrder()).ids ?? [];
  } catch {
    // The homepage can always use the normal catalog order.
    return [];
  }
}

function draftRevision(version: number, activeIds: string[]) {
  // A draft also expires if the active catalog changes while the editor is open.
  return createHash("sha256").update(JSON.stringify([version, activeIds])).digest("hex");
}

function adminView(doctors: Doctor[], order: Order) {
  return {
    doctors: applyDoctorShowcaseOrder(doctors, order.ids ?? []).map(
      ({ id, name, specialty, photoUrl, sortOrder }) => ({ id, name, specialty, photoUrl, sortOrder }),
    ),
    revision: draftRevision(order.revision, doctors.map(({ id }) => id)),
    custom: order.ids !== null,
  };
}

export async function getAdminDoctorShowcaseOrder() {
  const [doctors, order] = await Promise.all([listDoctors(), readOrder()]);
  return adminView(doctors, order);
}

export async function saveDoctorShowcaseOrder(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new RequestBodyError("Некоректні дані для збереження порядку.", 400);
  }
  const { revision, doctorIds } = payload as Record<string, unknown>;
  if (typeof revision !== "string" || !revision || (doctorIds !== null && !isIdList(doctorIds))) {
    throw new RequestBodyError("Передайте поточну версію та список лікарів.", 400);
  }

  const [doctors, current] = await Promise.all([listDoctors(), readOrder()]);
  const activeIds = doctors.map(({ id }) => id);
  if (revision !== draftRevision(current.revision, activeIds)) throw new ShowcaseOrderConflict();
  if (doctorIds !== null) {
    const remaining = new Set(activeIds);
    if (!doctorIds.every((id) => remaining.delete(id)) || remaining.size !== 0) {
      throw new RequestBodyError("Кожен активний лікар має бути у списку рівно один раз.", 400);
    }
  }

  // Check membership and revision in the same statement as the write. Keeping
  // the row on reset prevents a stale draft from replacing a newer reset.
  const next = { ids: doctorIds, revision: current.revision + 1 };
  const placeholders = activeIds.map(() => "?").join(", ") || "NULL";
  const result = await env.DB.prepare(`INSERT INTO doctor_showcase_order (id, doctor_ids, revision)
    SELECT 'home', ?, ?
    WHERE (SELECT COUNT(*) FROM doctors WHERE is_active = 1) = ?
      AND NOT EXISTS (SELECT 1 FROM doctors WHERE is_active = 1 AND id NOT IN (${placeholders}))
    ON CONFLICT(id) DO UPDATE SET doctor_ids = excluded.doctor_ids, revision = excluded.revision
    WHERE doctor_showcase_order.revision = ?`)
    .bind(doctorIds === null ? null : JSON.stringify(doctorIds), next.revision,
      activeIds.length, ...activeIds, current.revision)
    .run();
  if (result.meta.changes !== 1) throw new ShowcaseOrderConflict();
  return adminView(doctors, next);
}
