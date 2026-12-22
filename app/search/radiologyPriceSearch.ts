import type { PriceItem } from "../prices/priceData";
import { normalizeMedicalSearch } from "./medicalSearch.ts";
import { scoreStudySearch } from "./studySearch.ts";

// A protocol can mention "без ЕКГ" or "з капою" independently of contrast.
const plain = /(?:^|[^\p{L}])без\s*контраст/u;
const contrast = /(?:^|[^\p{L}])(?:з|із|зі|с)\s+(?:(?:динамічним|гепатотропним)\s+)?контраст/u;

// Only attach everyday terms to studies whose own title identifies the anatomy.
const aliases: readonly [RegExp, string][] = [
  [/колінн/, "коліно коліна колено колена"],
  [/плечов/, "плече плеча плечі плечо"],
  [/ліктьов/, "лікоть ліктя"],
  [/зап[’ʼ']?яст/, "зап’ястя"],
  [/суглоб/, "суглоби суглоба суглобу сустав сустава"],
  [/правого|правої/, "праве права правий"],
  [/лівого|лівої/, "ліве ліва лівий"],
  [/хребт/, "хребет позвоночник"],
  [/шийн/, "шийний шийного"],
  [/головного мозку|голови/, "голова голови"],
  [/шиї/, "шия"],
  [/нирок|нирк/, "нирки нирок почки почек"],
  [/очп|черевної порожнини/, "очп живіт живота черевна порожнина черевної порожнини"],
  [/огк|^кт органів грудної кліт/, "огк грудна клітка грудної клітки легені легень легких"],
  [plain, "без контрасту без контрастування без контраста"],
  [contrast, "з контрастом з контрастуванням с контрастом"],
];

export function scoreRadiologyPriceSearch(query: string, item: PriceItem): number {
  const direct = scoreStudySearch(query, item);
  if (item.isActive === false || (item.category !== "ct" && item.category !== "mri")) return direct;

  const name = item.name.toLowerCase();
  const term = normalizeMedicalSearch(query);
  if ((plain.test(term) && !plain.test(name)) || (contrast.test(term) && !contrast.test(name))) return 0;
  if (direct) return direct;

  const extra = aliases.filter(([pattern]) => pattern.test(name)).map(([, words]) => words);
  if (!extra.length || !scoreStudySearch(query, { ...item, aliases: [...(item.aliases ?? []), ...extra] })) return 0;
  // Keep literal matches first, then a single area before a combined protocol.
  return name.includes("+") ? 1 : 2;
}
