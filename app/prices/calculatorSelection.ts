export const PRICE_CALCULATOR_STORAGE_KEY =
  "zdorova-rodyna-price-calculator-v1";
export const PRICE_CALCULATOR_CITO_STORAGE_KEY =
  "zdorova-rodyna-price-calculator-cito-v1";
export const PRICE_CALCULATOR_CHANGED_EVENT =
  "zdorova-rodyna-price-calculator-changed";
export const PRICE_CALCULATOR_OPEN_EVENT =
  "zdorova-rodyna-price-calculator-open";

// Keep a tab-local copy only for keys whose writes the browser refused.
const unsaved = new Map<string, string[]>();

function readIds(key: string): string[] {
  const pending = unsaved.get(key);
  if (pending) return [...pending];
  try {
    const value = window.localStorage.getItem(key);
    const parsed: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((id): id is string => typeof id === "string"))]
      : [];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    if (ids.length) window.localStorage.setItem(key, JSON.stringify(ids));
    else window.localStorage.removeItem(key);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, [...ids]);
  }
}

export function readPriceCalculatorSelection() {
  return readIds(PRICE_CALCULATOR_STORAGE_KEY);
}

export function readPriceCalculatorCitoSelection() {
  return readIds(PRICE_CALCULATOR_CITO_STORAGE_KEY);
}

export function writePriceCalculatorCitoSelection(ids: string[]) {
  writeIds(PRICE_CALCULATOR_CITO_STORAGE_KEY, ids);
}

export function savePriceCalculatorSelection(ids: string[], citoIds: string[]) {
  const selected = new Set(ids);
  writePriceCalculatorCitoSelection(citoIds.filter(id => selected.has(id)));
  writeIds(PRICE_CALCULATOR_STORAGE_KEY, ids);
  window.dispatchEvent(new CustomEvent(PRICE_CALCULATOR_CHANGED_EVENT, { detail: ids }));
  return ids;
}

export function addPriceCalculatorSelection(itemId: string) {
  const ids = readPriceCalculatorSelection();
  if (!ids.includes(itemId)) ids.push(itemId);
  return savePriceCalculatorSelection(ids, readPriceCalculatorCitoSelection());
}

export function removePriceCalculatorSelection(itemId: string) {
  const remaining = readPriceCalculatorSelection().filter(id => id !== itemId);
  return savePriceCalculatorSelection(remaining, readPriceCalculatorCitoSelection());
}

export function clearPriceCalculatorSelection() {
  savePriceCalculatorSelection([], []);
}

type CheckoutItem = { id: string; cito?: boolean };

export function matchesCalculatorSelection(
  items: CheckoutItem[],
  ids = readPriceCalculatorSelection(),
  citoIds = readPriceCalculatorCitoSelection(),
) {
  const selected = new Set(ids);
  const urgent = new Set(citoIds);
  return items.length === selected.size &&
    items.every(item => selected.has(item.id) && urgent.has(item.id) === Boolean(item.cito));
}

// A second tab may have added services or changed urgency during the request.
export function removeSubmittedSelection(items: CheckoutItem[]) {
  const submitted = new Map(items.map(item => [item.id, Boolean(item.cito)]));
  const urgent = new Set(readPriceCalculatorCitoSelection());
  const remaining = readPriceCalculatorSelection().filter(id => submitted.get(id) !== urgent.has(id));
  savePriceCalculatorSelection(remaining, [...urgent]);
}
