// Bound caches so repeated keystrokes reuse catalogue normalization without growing indefinitely.
function memoizeSearchText<T>(compute: (value: string) => T, limit = 8192) {
  const cache = new Map<string, T>();
  return (value: string): T => {
    if (cache.has(value)) return cache.get(value)!;
    const result = compute(value);
    if (cache.size >= limit) cache.delete(cache.keys().next().value!);
    cache.set(value, result);
    return result;
  };
}
const latinToUkrainianKeyboard: Record<string, string> = {
  q: "й", w: "ц", e: "у", r: "к", t: "е", y: "н", u: "г", i: "ш",
  o: "щ", p: "з", "[": "х", "]": "ї", a: "ф", s: "і", d: "в",
  f: "а", g: "п", h: "р", j: "о", k: "л", l: "д", ";": "ж",
  "'": "є", z: "я", x: "ч", c: "с", v: "м", b: "и", n: "т",
  m: "ь", ",": "б", ".": "ю",
};

const searchAliases: Record<string, string[]> = {
  uzi: ["узд"],
  mrt: ["мрт"],
  kt: ["кт"],
  ekg: ["екг"],
  ecg: ["екг"],
  holter: ["холтер"],
  cardiolog: ["кардіолог"],
  angiografia: ["ангіографія"],
  узи: ["узд", "ультразвук"],
  экг: ["екг"],
  эхокг: ["ехокг", "узд серця"],
  анализ: ["аналіз", "дослідження"],
  анализы: ["аналізи", "дослідження"],
  анализов: ["аналізів", "досліджень"],
  врач: ["лікар"],
  врачи: ["лікарі"],
  доктор: ["лікар"],
  кардиолог: ["кардіолог"],
  ангиография: ["ангіографія"],
  ангеография: ["ангіографія"],
  ангеографія: ["ангіографія"],
  ангиографія: ["ангіографія"],
  сосуды: ["судини", "судин"],
  сосудов: ["судин"],
  головного: ["головного"],
  мозга: ["мозку"],
  мозг: ["мозок", "мозку"],
  шеи: ["шиї"],
  конечностей: ["кінцівок"],
  нижних: ["нижніх"],
  верхних: ["верхніх"],
  сердце: ["серце"],
  сердца: ["серця"],
  почки: ["нирки"],
  почек: ["нирок"],
  щитовидка: ["щитоподібна", "щитоподібної"],
  щитовидной: ["щитоподібної"],
  домой: ["додому", "вдома"],
  дома: ["вдома", "додому"],
  медсестра: ["медична сестра", "медсестри"],
  цена: ["ціна", "вартість"],
  цены: ["ціни", "вартість"],
  компьютерная: ["компютерна"],
  компьютерный: ["компютерний"],
  томография: ["томографія"],
  магнитная: ["магнітна"],
  резонансная: ["резонансна"],
};

// A package can mention a test in its ingredients. Rank the requested study
// ahead of those mentions before the catalogue's price tie-breaker runs.
type SearchPhrase = { aliases: string[]; rank?: (title: string) => number };

function rankSugar(title: string, includeUrine = false) {
  if (/сечі|сеча|урині/u.test(title)) return includeUrine ? 550 : 0;
  if (!title.startsWith("глюкоза")) return 500;
  return /\+|толерант/u.test(title) ? 600 : 700;
}
const sugar: SearchPhrase = { aliases: ["глюкоза", "цукор"], rank: title => rankSugar(title, true) };
const bloodSugar: SearchPhrase = { aliases: sugar.aliases, rank: rankSugar };
const urineSugar: SearchPhrase = { aliases: sugar.aliases, rank: title => /сечі|сеча|урині/u.test(title) ? 700 : 0 };
const thyroidMarkers = [
  ["ттг", "тиреотропний", "tsh"],
  ["т3", "трийодтиронін", "t3", "ft3"],
  ["т4", "тироксин", "t4", "ft4"],
];
const thyroidHormones = {
  aliases: thyroidMarkers.flat(),
  rank(title) {
    if (/^(?:тиреотроп|ттг|tsh)/u.test(title)) return 700;
    if (/^(?:[фf]?[тt][34]|тироксин|тр[иі]иодтиронін)/u.test(title)) return 650;
    // Include thyroid panels, but not antibody-only tests or unrelated bundles containing TSH.
    return /щитоподібн|щитовидн/u.test(title) && !/^антитіл/u.test(title) ? 500 : 0;
  },
} satisfies SearchPhrase;
const abdominalUltrasound: SearchPhrase = {
  aliases: ["узд черевної порожнини", "узд очп"],
  rank: title => /\+|навантаження|еластограф/u.test(title) ? 500 : 700,
};
const spineMri: SearchPhrase = {
  aliases: ["мрт хребта", "мрт хребет"],
  rank(title) {
    if (/скринінг|сколіоз|ангіограф|\+/u.test(title)) return 500;
    return /відділів/u.test(title) ? 600 : 700;
  },
};
const spineMriPlain = { ...spineMri, aliases: ["мрт хребта без контрасту", "мрт хребта без контрастування"] };
const spineMriContrast = { ...spineMri, aliases: ["мрт хребта з контрастом", "мрт хребта з контрастуванням"] };

const exactPhraseAliases: Record<string, string[] | SearchPhrase> = {
  зак: ["загальний розгорнутий аналіз крові"],
  "общий анализ крови": ["загальний розгорнутий аналіз крові"],
  "загальний аналіз крові": ["загальний розгорнутий аналіз крові"],
  цукор: sugar,
  сахар: sugar,
  "аналіз на цукор": sugar,
  "анализ на сахар": sugar,
  "аналіз крові на цукор": bloodSugar,
  "анализ крови на сахар": bloodSugar,
  "кров на цукор": bloodSugar,
  "кровь на сахар": bloodSugar,
  "сахар в крови": bloodSugar,
  "цукор в крові": bloodSugar,
  "цукор у крові": bloodSugar,
  "цукор в сечі": urineSugar,
  "цукор у сечі": urineSugar,
  "сахар в моче": urineSugar,
  "гормони щитовидки": thyroidHormones,
  "гормони щитовидної залози": thyroidHormones,
  "гормони щитоподібної залози": thyroidHormones,
  "мрт спини": spineMri,
  "мрт спини без контрасту": spineMriPlain,
  "мрт спини без контрастування": spineMriPlain,
  "мрт спини з контрастом": spineMriContrast,
  "мрт спини з контрастуванням": spineMriContrast,
  "узд живота": abdominalUltrasound,
  "узи живота": abdominalUltrasound,
  "узд живіт": abdominalUltrasound,
  "узи щитовидки": ["узд щитоподібної"],
  "узд щитовидки": ["узд щитоподібної"],
  "узи сердца": ["узд серця", "ехо"],
  "узд серця": ["узд серця", "ехо"],
  "детский врач": ["педіатр"],
  "дитячий лікар": ["педіатр"],
  "семейный врач": ["сімейний лікар"],
  "родинки": ["дерматоскопія"],
  "перевірити родимки": ["дерматоскопія"],
};

export const normalizeMedicalSearch = memoizeSearchText((value: string) =>
  value
    .toLocaleLowerCase("uk-UA")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[’'`ʼ]/g, "")
    .replace(/ан[\s–—-]*г[\s–—-]*[еиі][\s–—-]*о[\s–—-]*граф[иі][яюиії]/gu, "ангіографія")
    .replace(/(^|\s)ан[\s–—-]*г[еиі](?:[\s–—-]*о)?(?=$|\s)/gu, "$1ангіограф")
    .replace(/[–—-]/g, " ")
    .replace(/(^|\s)(?:із|зі|с|со)\s+(?=контраст)/gu, "$1з ")
    .replace(/\s+/g, " ")
    .trim());

const tokenize = memoizeSearchText((value: string): string[] =>
  Array.from(normalizeMedicalSearch(value).match(/[\p{L}\p{N}]+/gu) ?? []));

const normalizedThyroidMarkers = thyroidMarkers.map(group => group.map(normalizeMedicalSearch));

const phraseAlternatives = memoizeSearchText<SearchPhrase | undefined>((query) => {
  // Allow a thyroid panel query to be narrowed by one or more named tests.
  // Do not discard those qualifiers when matching any other medical phrase.
  const markers: string[][] = [];
  const words = tokenize(query).filter(word => {
    const group = normalizedThyroidMarkers.find(aliases => aliases.includes(word));
    if (!group) return true;
    markers.push(word === "ft3" || word === "ft4" ? [word] : group);
    return false;
  });
  const entry = Object.entries(exactPhraseAliases).find(([phrase]) => {
    const candidates = tokenize(phrase);
    return candidates.length === words.length && candidates.every((word, index) =>
      word === words[index] || (word.length >= 4 && Math.abs(word.length - words[index].length) <= 1 &&
        editDistance(word, words[index]) <= 1),
    );
  });
  const rule = entry?.[1];
  if (markers.length) {
    if (rule !== thyroidHormones) return undefined;
    return {
      aliases: markers.flat(),
      rank(title) {
        const tokens = tokenize(title);
        return markers.every(group => group.some(token => tokens.includes(token)))
          ? thyroidHormones.rank(title) : 0;
      },
    };
  }
  return Array.isArray(rule) ? { aliases: rule } : rule;
}, 256);

const fixKeyboardLayout = (value: string) =>
  normalizeMedicalSearch(value)
    .split("")
    .map((character) => latinToUkrainianKeyboard[character] ?? character)
    .join("");

const editDistance = (first: string, second: string) => {
  const rows = first.length + 1;
  const columns = second.length + 1;
  const matrix = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) =>
      row === 0 ? column : column === 0 ? row : 0,
    ),
  );

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const substitution = first[row - 1] === second[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + substitution,
      );

      if (
        row > 1 &&
        column > 1 &&
        first[row - 1] === second[column - 2] &&
        first[row - 2] === second[column - 1]
      ) {
        matrix[row][column] = Math.min(
          matrix[row][column],
          matrix[row - 2][column - 2] + 1,
        );
      }
    }
  }

  return matrix[first.length][second.length];
};

const normalizedSearchAliases = Object.fromEntries(Object.entries(searchAliases).map(([key, values]) => [normalizeMedicalSearch(key), values]));

const queryAlternatives = memoizeSearchText((word: string) => {
  const variants = new Set([word, fixKeyboardLayout(word)]);

  // Пацієнти часто пишуть назву ангіографії російською або через
  // поширену помилку «ангео-». Додаємо медичний корінь окремо, щоб пошук
  // розумів також відмінки та довші запити, а не лише точні словникові форми.
  if (/^ан(?:ге|ги|гі)ограф/u.test(word)) {
    variants.add("ангіограф");
    variants.add("ангіографія");
  }

  for (const variant of [...variants]) {
    for (const alias of normalizedSearchAliases[variant] ?? []) {
      tokenize(alias).forEach((token) => variants.add(token));
    }
  }

  return [...variants].filter(Boolean);
}, 512);

const scoreWord = (
  alternatives: string[],
  searchable: string,
  searchableWords: string[],
) => {
  let bestScore = 0;

  for (const word of alternatives) {
    if (searchableWords.includes(word)) bestScore = Math.max(bestScore, 120);
    if (searchableWords.some((candidate) => candidate.startsWith(word))) {
      bestScore = Math.max(bestScore, 105);
    }
    if (word.length >= 3 && searchable.includes(word)) {
      bestScore = Math.max(bestScore, 88);
    }

    if (word.length >= 4 && bestScore < 76) {
      const allowedDistance = word.length >= 8 ? 2 : 1;
      for (const candidate of searchableWords) {
        if (Math.abs(candidate.length - word.length) > allowedDistance) continue;
        const distance = editDistance(word, candidate);
        if (distance <= allowedDistance) {
          bestScore = Math.max(bestScore, 76 - distance * 12);
        }
      }
    }
  }

  return bestScore;
};

export const medicalHighlightParts = (text: string, query: string) => {
  const normalized = normalizeMedicalSearch(query);
  const words = tokenize(normalized);
  const aliases = phraseAlternatives(normalized)?.aliases ?? [];
  const alternatives = [...words.flatMap(queryAlternatives), ...aliases.flatMap(tokenize)];
  return text.split(/([\p{L}\p{N}’']+)/u).map((part) => ({
    text: part,
    matched: !!normalized && !!tokenize(part).length && scoreWord(alternatives, normalizeMedicalSearch(part), tokenize(part)) > 0,
  }));
};

export const scoreMedicalSearch = (
  query: string,
  title: string,
  supportingText = "",
) => {
  const normalizedQuery = normalizeMedicalSearch(query);
  const words = tokenize(normalizedQuery);
  if (!words.length) return 1;

  const normalizedTitle = normalizeMedicalSearch(title);
  const searchable = normalizeMedicalSearch(`${title} ${supportingText}`);
  const searchableWords = tokenize(searchable);
  const titleWords = tokenize(normalizedTitle);
  if (normalizedTitle === normalizedQuery) return 10000;
  const phrase = phraseAlternatives(normalizedQuery);

  if (phrase) {
    const matchedPhrase = phrase.aliases.find((alias) =>
      (` ${searchable} `).includes(` ${normalizeMedicalSearch(alias)} `) ||
      tokenize(alias).every((word) => searchableWords.includes(word)),
    );

    // Recognized medical phrases must not fall back to unrelated partial matches.
    if (!matchedPhrase) return 0;
    return phrase.rank?.(normalizedTitle) ??
      (normalizedTitle.includes(normalizeMedicalSearch(matchedPhrase)) ? 600 : 500);
  }

  let totalScore = 0;

  for (const word of words) {
    const alternatives = queryAlternatives(word);
    const wordScore = scoreWord(alternatives, searchable, searchableWords);
    if (!wordScore) return 0;
    totalScore += wordScore;
    if (alternatives.some((variant) => titleWords.includes(variant))) {
      totalScore += 28;
    }
  }

  if (searchable.includes(normalizedQuery)) totalScore += 90;
  if (normalizedTitle === normalizedQuery) totalScore += 180;
  if (normalizedTitle.startsWith(normalizedQuery)) totalScore += 110;

  return totalScore;
};

// Price is a tie-breaker for equally relevant studies, never for unrelated matches.
export function compareStudyMatches(
  first: { score: number; index: number; item: { amount?: number } },
  second: { score: number; index: number; item: { amount?: number } },
) {
  const amount = (value?: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : -1;
  return second.score - first.score || amount(second.item.amount) - amount(first.item.amount) || first.index - second.index;
}
