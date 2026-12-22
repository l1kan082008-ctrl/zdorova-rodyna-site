import type { PriceItem } from "../app/prices/priceData";
import { radiologyPriceRegistry } from "../app/prices/radiologyPriceRegistry.ts";
import { CT_PRICE_GROUPS } from "../app/services/[slug]/ctPriceGroups.ts";
import { MRI_PRICE_GROUPS } from "../app/services/[slug]/mriPriceGroups.ts";
import { getOfficialCtPosition } from "./imagingBooking.ts";

function priceGroup(item: PriceItem) {
  const entry = radiologyPriceRegistry[item.id];
  if (entry) return entry.group;

  // Legacy CT rows can retain their original sort position after an ID change.
  // Look up that position in the same registry rather than copying group ranges.
  if (item.category === "ct") {
    const position = getOfficialCtPosition(item);
    if (position !== null) {
      const id = `official-230-${String(position).padStart(3, "0")}`;
      return radiologyPriceRegistry[id]?.group;
    }
  }
}

/** Group the currently eligible rows, keeping each price and contrast variant selectable. */
export function getImagingPriceZones(category: "ct" | "mri", items: readonly PriceItem[]) {
  const groups = category === "ct" ? CT_PRICE_GROUPS : MRI_PRICE_GROUPS;
  const buckets = new Map<string, PriceItem[]>();
  for (const { id } of groups) buckets.set(id, []);
  const additional = buckets.get("additional")!;

  for (const item of items) {
    if (item.category !== category || item.isActive === false) continue;
    const group = priceGroup(item);
    const bucket = group ? buckets.get(group) : undefined;
    (bucket ?? additional).push(item);
  }

  return groups.flatMap(({ id, label }) => {
    const rows = buckets.get(id)!;
    return rows.length ? [{ id, label, count: rows.length, items: rows }] : [];
  });
}
