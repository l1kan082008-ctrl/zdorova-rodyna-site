import { bookingCategoryLabels, type BookingCategory } from "./adminBookingStatistics";

export type AdminBookingEdit = { category: BookingCategory };

export class AdminBookingEditError extends Error {}

export function parseAdminBookingEdit(value: unknown): AdminBookingEdit {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AdminBookingEditError("Некоректні дані заявки.");
  }
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some(key => key !== "category")) {
    throw new AdminBookingEditError("Можна змінити лише категорію заявки.");
  }
  if (typeof fields.category !== "string" || !Object.hasOwn(bookingCategoryLabels, fields.category)) {
    throw new AdminBookingEditError("Оберіть категорію заявки.");
  }
  return { category: fields.category as BookingCategory };
}
