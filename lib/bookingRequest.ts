import { isInformationOnlyLocation } from "./locationPolicy";
import { priceReferences } from "../app/prices/priceReferences";
import type { BranchServiceId, CenterLocation } from "../app/contacts/locationData";

const holterServiceNames = new Set<string>([
  ...priceReferences.holter.aliases,
  "Холтерівське моніторування ЕКГ",
].map(name => name.trim().toLocaleLowerCase("uk-UA").replace(/\s+/gu, " ")));

export function serviceCategory(service: string): BranchServiceId | null {
  if (/^КТ(?:\s|$)/u.test(service)) return "ct";
  if (/^МРТ(?:\s|$)/u.test(service)) return "mri";
  if (/^(?:УЗД|ЕХО\s*\(УЗД\))(?:\s|$)/u.test(service)) return "ultrasound";
  if (service === "Лабораторні дослідження") return "laboratory";
  if (/^Консультаці/u.test(service)) return "doctors";
  return null;
}

export function compatibleLocations(locations: CenterLocation[], service: string) {
  if (["Кардіологія", "Кардіологія та діагностика серця"].includes(service.trim())
    || holterServiceNames.has(service.trim().toLocaleLowerCase("uk-UA").replace(/\s+/gu, " "))) {
    return locations.filter(location => location.id === "stelmakha-18m");
  }
  const category = serviceCategory(service);
  return locations.filter((location) => !isInformationOnlyLocation(location) && (service === "Допоможіть обрати послугу" || (category !== null && location.services.includes(category))));
}

export function formatBookingPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00380")) digits = digits.slice(4);
  else if (digits.startsWith("380")) digits = digits.slice(2);
  digits = digits.slice(0, 10);
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 8), digits.slice(8, 10)].filter(Boolean).join(" ");
}

export const homeVisitService = "Медсестра додому";
export const labAddonService = "Дозамовлення аналізів";
export const skinRemovalServiceName = "Видалення новоутворень";

export function isHomeVisitService(service: string) {
  return [homeVisitService, "Виїзд медичної сестри додому", "Аналізи вдома"].includes(service.trim());
}

export function normalizeBookingService(service: string) {
  if (["Видалення бородавок", "Видалення новоутворень шкіри"].includes(service.trim())) return skinRemovalServiceName;
  return isHomeVisitService(service) ? homeVisitService : service;
}

export function homeVisitAddressComment(address: string) {
  const trimmed = address.trim();
  return trimmed.length >= 5 && trimmed.length <= 200
    ? `Адреса виїзду: ${trimmed}.`
    : "";
}
