import { isUltrasoundStudy } from "./imagingBooking.ts";

export type UltrasoundItem = {
  id: string;
  name: string;
  category: string;
  aliases?: readonly string[];
  isActive?: boolean;
};

const zones = [
  { id: "abdomen", label: "Черевна порожнина" },
  { id: "kidneys", label: "Нирки та сечовий міхур" },
  { id: "thyroid", label: "Щитоподібна залоза" },
  { id: "breast", label: "Молочні залози" },
  { id: "gynecology", label: "Гінекологія та вагітність" },
  { id: "urology", label: "Урологія" },
  { id: "joints", label: "Суглоби" },
  { id: "vessels", label: "Судини" },
  { id: "tissues", label: "М’які тканини та лімфовузли" },
  { id: "heart", label: "Серце" },
  { id: "other", label: "Інші обстеження" },
] as const;

export type UltrasoundZoneId = typeof zones[number]["id"];

// The same catalog item can be reached from several zones. Never clone a price or a booking ID.
const official: Partial<Record<number, readonly UltrasoundZoneId[]>> = {
  1: ["abdomen"], 2: ["kidneys"], 3: ["kidneys"], 4: ["thyroid"], 5: ["tissues"],
  6: ["tissues"], 7: ["gynecology"], 8: ["gynecology"], 9: ["urology"], 10: ["urology"],
  12: ["heart"], 13: ["vessels"], 14: ["vessels"], 15: ["vessels"], 16: ["vessels"], 17: ["vessels"],
  18: ["abdomen"], 19: ["other"], 20: ["other"], 21: ["kidneys"], 22: ["breast"],
  23: ["urology"], 24: ["breast"], 25: ["abdomen", "kidneys"], 26: ["abdomen", "kidneys"],
  29: ["thyroid"], 30: ["breast"], 31: ["abdomen"], 32: ["abdomen"], 33: ["tissues"],
  34: ["gynecology"], 35: ["kidneys"], 36: ["kidneys"], 37: ["abdomen", "kidneys"],
  38: ["abdomen"], 39: ["abdomen"], 40: ["abdomen", "kidneys"], 41: ["abdomen"],
  42: ["abdomen", "kidneys"], 43: ["urology"], 44: ["kidneys"], 45: ["kidneys", "urology"],
};

// Also handle new studies created in the admin panel, which have opaque IDs.
const patterns: Partial<Record<UltrasoundZoneId, RegExp>> = {
  abdomen: /очп|черевн|печін|селезін|шлунк|шлунок|жовчн/,
  kidneys: /нирк|нирок|сечов|сечів/,
  thyroid: /щитоподіб|щитовид/,
  breast: /(?:молочн|грудн)\S* залоз/,
  gynecology: /гінекол|малого таз|вагіт|матк|яєчник|фолікул|цервікометр/,
  urology: /уролог|простат|калитк|передміхур|трузд|трансрект/,
  joints: /суглоб|меніск/,
  vessels: /доплер|допплер|судин|артері|вен[аиу]?(\s|$)/,
  tissues: /мяких тканин|мякі тканини|лімф/,
  heart: /серц|ехокг|ехокардіо/,
  other: /слинн|плевр|леген|мигдалик|пазух/,
};

function normalize(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/[\p{M}’'ʼ\p{Sk}]+/gu, "")
    .replace(/[^\p{L}\d]+/gu, " ").trim();
}

function zoneIds(item: UltrasoundItem): readonly UltrasoundZoneId[] {
  if (item.category === "doppler") return ["vessels"];
  const code = /^official-uzd-(\d{3})$/.exec(item.id);
  const known = code && official[Number(code[1])];
  if (known) return known;
  const name = normalize(item.name);
  const ids = zones.filter(zone => patterns[zone.id]?.test(name)).map(zone => zone.id);
  return ids.length ? ids : ["other"];
}

export function getUltrasoundZones(items: readonly UltrasoundItem[]) {
  const counts = new Map<UltrasoundZoneId, number>();
  for (const item of items) {
    if (!isUltrasoundStudy(item)) continue;
    for (const id of zoneIds(item)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return zones.filter(zone => counts.has(zone.id))
    .map(zone => ({ ...zone, count: counts.get(zone.id)! }));
}

export function inUltrasoundZone(item: UltrasoundItem, zoneId: string): boolean {
  return isUltrasoundStudy(item) && (!zoneId || zoneIds(item).some(id => id === zoneId));
}

// Search aliases describe the study itself, never every study in its zone.
const synonyms: readonly [RegExp, string][] = [
  [/колін/, "коліно коліна колін колінний колено колена"],
  [/плечов/, "плече плеча плечі плечей плечовий плечо"],
  [/кульшов/, "стегно стегна тазостегновий тазобедренный"],
  [/гомілковостоп/, "гомілкостопу гомілкостопа щиколотка голеностоп"],
  [/променезапяст/, "запястя запястка запястье"],
  [/щелеп/, "щелепа щелепи снщс"],
  [/кист/, "кисть кистей пальців руки"],
  [/^стоп| стоп/, "стопа стопи стоп пальців ноги"],
  [/суглоб/, "суглоби суглобів сустав суставы"],
  [/суглобу/, "суглоба"],
  [/щитоподіб|щитовид/, "щитоподібна щитоподібної щитовидка щитовидки щитовидна щитовидної щитоподібної залози"],
  [/молочн|грудн\S* залоз/, "молочних молочної залози груди грудей грудні грудних"],
  [/(?:^| )нирк|нирок/, "нирки нирок почки почек"],
  [/сечов\S* міхур/, "сечовий міхур сечового міхура мочевой пузырь"],
  [/простат|передміхур|трузд/, "простата простати передміхурова залоза передміхурової залози"],
  [/калитк/, "калитка мошонка яєчка"],
  [/очп|черевн/, "очп живіт живота черевна порожнина черевної порожнини брюшной полости"],
  [/печін/, "печінка печінки печень печени"],
  [/шлунк|шлунок/, "шлунок шлунка шлунку"],
  [/малого таз|фолікул|цервікометр/, "гінекологія гінекологічне"],
  [/вагіт/, "вагітність вагітності"],
  [/допп?лер|судин/, "судини судин доплер допплер"],
  [/кінців/, "ніг рук ноги руки кінцівок нижніх верхніх"],
  [/вен[аиу]?(\s|$)/, "вени вен"],
  [/лімф/, "лімфовузли лімфовузлів лімфатичні вузли"],
  [/серц|ехокг/, "серце серця ехо ехокг ехокардіографія"],
];

// Pair unilateral/bilateral options, keeping hands and feet in separate groups.
const jointOrder = [/колін/, /плечов/, /кульшов/, /гомілковостоп/, / стоп/, /кист/, /запяст/, /ключич/, /щелеп/];

export function singleJoint(name: string) {
  return /суглоб.*\(одн/i.test(name);
}

export function compareJointNames(first: string, second: string) {
  const rank = (name: string) => {
    const key = normalize(name);
    const index = jointOrder.findIndex(pattern => pattern.test(key));
    return index === -1 ? jointOrder.length : index;
  };
  return rank(first) - rank(second) || Number(singleJoint(second)) - Number(singleJoint(first));
}

export function matchesUltrasoundSearch(item: UltrasoundItem, query: string): boolean {
  if (!isUltrasoundStudy(item)) return false;
  const terms = normalize(query).split(" ").filter(term => term && term !== "та" && term !== "і");
  if (!terms.length) return true;
  const name = normalize(item.name);
  const words = normalize([name, "узд узи ультразвук", ...(item.aliases ?? []),
    ...synonyms.filter(([pattern]) => pattern.test(name)).map(([, aliases]) => aliases),
  ].join(" ")).split(" ");
  return terms.every(term => words.some(word => term === "груди" ? word === term : word.startsWith(term)));
}
