import { isUltrasoundStudy } from "../../lib/imagingBooking.ts";
import { matchesUltrasoundSearch, singleJoint, type UltrasoundItem } from "../../lib/ultrasoundZones.ts";
import { scoreMedicalSearch } from "./medicalSearch.ts";

type SearchableStudy = UltrasoundItem & { categoryLabel: string };

// Keep direct catalogue matches ahead of zone synonyms in both search surfaces.
export function scoreStudySearch(query: string, item: SearchableStudy) {
  if (item.isActive === false) return 0;
  const score = scoreMedicalSearch(query, item.name, `${item.categoryLabel} ${(item.aliases ?? []).join(" ")}`);
  if (!isUltrasoundStudy(item)) return score;
  // Prefix matching would otherwise treat «груди» as «грудино-ключичний суглоб».
  if (/(?:^|\s)груди(?:\s|$)/iu.test(query) && /грудино[ -]ключич/iu.test(item.name)) return 0;
  const aliasMatch = matchesUltrasoundSearch(item, query);
  if (!aliasMatch) return score;
  // Break relevance ties before the usual more-expensive-first price ordering.
  return (score || 1) + (singleJoint(item.name) ? 0.25 : 0);
}
