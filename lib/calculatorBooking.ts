import { ANALYSIS_CATEGORIES } from "../app/prices/analysisCategories";
import { calculateCitoSurcharge } from "../app/prices/citoPolicy";
import { formatBookingComment } from "./bookingDetails";
import { loadBookingPriceCatalog } from "./bookingPricing";

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value)
    && value.every(id => typeof id === "string" && id.length > 0 && id.length <= 200)
    && new Set(value).size === value.length;
}

/** Rebuild the original admin and email format from published prices only. */
export async function resolveCalculatorBooking(
  order: Record<string, unknown>,
  service: string,
  comment: string,
): Promise<{ comment: string } | { status: 400 | 409 | 503; error: string }> {
  const { ids, citoIds, total, address } = order;
  const invalid = { status: 400, error: "Перевірте вибрані послуги в калькуляторі." } as const;
  const changed = { status: 409, error: "Перелік послуг або ціни змінилися. Оновіть сторінку й перевірте вибрані послуги." } as const;
  if (!isIdList(ids) || !ids.length || !isIdList(citoIds)
    || typeof total !== "number" || !Number.isFinite(total) || total < 0
    || typeof address !== "string" || address.length > 500 || /[\r\n]/u.test(address)) return invalid;
  const selected = new Set(ids);
  if (citoIds.some(id => !selected.has(id))) return invalid;

  const catalog = await loadBookingPriceCatalog().catch(() => null);
  if (!catalog) {
    return { status: 503, error: "Не вдалося перевірити вартість послуг. Спробуйте ще раз." } as const;
  }
  const prices = new Map(catalog.map(item => [item.id, item]));
  const urgent = new Set(citoIds);
  const surcharge = calculateCitoSurcharge(urgent.size);
  const studies: string[] = [];
  let subtotal = 0;
  let laboratoryOnly = true;
  for (const id of ids) {
    const item = prices.get(id);
    if (!item || item.isActive === false || !item.name.trim()
      || !Number.isFinite(item.amount) || item.amount < 0
      || (urgent.has(id) && !item.citoAvailable)) return changed;
    laboratoryOnly &&= ANALYSIS_CATEGORIES.has(item.category);
    subtotal += item.amount;
    studies.push(urgent.has(id) ? `${item.name} — CITO` : item.name);
  }
  const expectedService = laboratoryOnly ? "Лабораторні дослідження" : "Комплекс досліджень";
  if (service !== expectedService || subtotal + surcharge !== total) return changed;
  if (surcharge) {
    studies.push(`Доплата CITO (${urgent.size} досл., до 2 годин) — ${surcharge.toLocaleString("uk-UA")} ₴`);
  }
  return {
    comment: formatBookingComment({
      locationComment: address.trim() ? `Бажане відділення: ${address.trim()}.` : "Допоможіть обрати відділення.",
      studies,
      total: String(subtotal + surcharge),
      comment,
    }),
  };
}
