import { isAuthorizedAdmin, unauthorizedAdminResponse } from "../adminAuth";
import {
  deleteBooking,
  listAdminBookings,
  updateBookingCategory,
  updateBookingStatus,
  type BookingStatus,
} from "../../bookings/bookingStore";
import { readBoundedJson, RequestBodyError } from "@/lib/requestBody";
import { AdminBookingEditError, parseAdminBookingEdit } from "@/lib/adminBookingEdit";
import { listManagedPriceItems } from "../../prices/priceStore";
import { proofreadPriceItem } from "../../../prices/nameCorrections";
import { AdminBookingQueryError, parseAdminBookingQuery } from "@/lib/adminBookingStatistics";

const privateHeaders = { "Cache-Control": "private, no-store" };

const statuses = new Set<BookingStatus>([
  "new",
  "contacted",
  "confirmed",
  "no_answer",
  "closed",
  "cancelled",
]);

async function bookingCategoryCatalog() {
  // Match the public calculator's wording while keeping original names as
  // aliases and inactive studies available for historical bookings.
  return (await listManagedPriceItems()).map(proofreadPriceItem);
}

export async function GET(request: Request) {
  if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();

  try {
    const query = parseAdminBookingQuery(new URL(request.url).searchParams);
    const catalog = await bookingCategoryCatalog();
    return Response.json(await listAdminBookings(query, catalog), { headers: privateHeaders });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Не вдалося завантажити заявки";
    return Response.json({ error: message }, {
      status: error instanceof AdminBookingQueryError ? 400 : 500,
      headers: privateHeaders,
    });
  }
}

export async function DELETE(request: Request) {
  if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();

  try {
    const payload = (await readBoundedJson(request, 4 * 1024)) as { id?: string };
    const id = payload.id?.trim() ?? "";

    if (!id) {
      return Response.json({ error: "Не вказано заявку" }, { status: 400 });
    }

    const deleted = await deleteBooking(id);
    if (!deleted) {
      return Response.json({ error: "Заявку не знайдено" }, { status: 404 });
    }

    return Response.json({ success: true }, { headers: privateHeaders });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Не вдалося видалити заявку";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!(await isAuthorizedAdmin(request))) return unauthorizedAdminResponse();

  const errorResponse = (error: string, status: number) => Response.json({ error }, { status, headers: privateHeaders });
  try {
    const body = await readBoundedJson(request, 4 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("Некоректні дані заявки", 400);
    const payload = body as Record<string, unknown>;
    const id = typeof payload.id === "string" ? payload.id.trim() : "";
    if (!id || id.length > 200) return errorResponse("Не вказано заявку", 400);
    if (Object.hasOwn(payload, "edit")) {
      if (Object.keys(payload).some(key => !["id", "edit", "revision"].includes(key))
        || typeof payload.revision !== "number" || !Number.isSafeInteger(payload.revision) || payload.revision < 0) {
        return errorResponse("Некоректні дані заявки", 400);
      }
      const { category } = parseAdminBookingEdit(payload.edit);
      const result = await updateBookingCategory(id, payload.revision, category, await bookingCategoryCatalog());
      if (result === "missing") return errorResponse("Заявку не знайдено", 404);
      if (result === "conflict") return errorResponse("Заявку вже змінили. Оновіть список і перевірте її дані.", 409);
    } else {
      const status = payload.status as BookingStatus;
      if (Object.keys(payload).some(key => key !== "id" && key !== "status") || !statuses.has(status)) {
        return errorResponse("Некоректні дані заявки", 400);
      }
      if (!(await updateBookingStatus(id, status))) return errorResponse("Заявку не знайдено", 404);
    }
    return Response.json({ success: true }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof AdminBookingEditError) return errorResponse(error.message, 400);
    if (error instanceof RequestBodyError) return errorResponse("Некоректний формат запиту.", error.status);
    return errorResponse("Не вдалося оновити заявку", 500);
  }
}
