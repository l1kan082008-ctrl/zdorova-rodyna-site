import assert from "node:assert/strict";
import test from "node:test";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";
import { compareStudyMatches, medicalHighlightParts, normalizeMedicalSearch } from "../app/search/medicalSearch.ts";
import { scoreRadiologyPriceSearch } from "../app/search/radiologyPriceSearch.ts";
import { scoreStudySearch } from "../app/search/studySearch.ts";

function search(query, category) {
  const normalized = normalizeMedicalSearch(query);
  const score = category === "mri" ? scoreRadiologyPriceSearch : scoreStudySearch;
  return officialPriceItems
    .filter(item => !category || item.category === category)
    .map((item, index) => ({ item, index, score: score(normalized, item) }))
    .filter(match => match.score > 0)
    .sort(compareStudyMatches)
    .map(match => match.item);
}

test("МРТ спини finds MRI of each spine region in the full price list and the MRI tab", () => {
  const results = search("МРТ спини");
  assert.deepEqual(results, search("МРТ спини", "mri"));
  assert.ok(results.every(item => item.category === "mri" && /хребта/iu.test(item.name)));
  for (const region of ["шийного", "грудного", "поперекового"]) {
    assert.ok(results.some(item => item.name.includes(`${region} відділу хребта`)));
  }
  assert.ok(!/скринінг|ангіограф|сколіоз/u.test(results[0].name));
});

test("an explicit contrast request stays specific when using everyday language", () => {
  for (const [suffix, protocol] of [["без контрасту", "без контрасту"], ["з контрастом", "з контрастуванням"]]) {
    const query = `МРТ спини ${suffix}`;
    const results = search(query);
    assert.ok(results.length > 0);
    assert.deepEqual(results, search(query, "mri"));
    assert.ok(results.every(item => item.name.includes(protocol)));
  }
});

test("contrast prepositions produce the same MRI protocols on both search surfaces", () => {
  const expected = search("МРТ спини з контрастом");
  for (const query of ["МРТ спини із контрастом", "МРТ спини зі контрастуванням", "МРТ спины с контрастом"]) {
    assert.deepEqual(search(query), expected, query);
    assert.deepEqual(search(query, "mri"), expected, query);
  }
  assert.ok(expected.every(item => !item.name.includes("без контрасту")));
});

test("УЗД живота puts the basic abdominal ultrasound before expensive combined scans", () => {
  const results = search("УЗД живота");
  assert.equal(results[0].name, "УЗД органів черевної порожнини (комплексне)");
  assert.ok(results.every(item => item.category === "ultrasound"));
  assert.ok(results.some(item => /нирки/iu.test(item.name)));
});

test("Цукор у крові ranks individual blood glucose tests above panels and excludes urine", () => {
  for (const query of ["Цукор у крові", "цукор в крові", "сахар в крови", "аналіз крові на цукор", "кров на цукор", "анализ крови на сахар"]) {
    const results = search(query);
    assert.deepEqual(results.slice(0, 2).map(item => item.name), ["Глюкоза (венозна кров)", "Глюкоза (експрес-тест)"]);
    assert.ok(results.every(item => !/сечі/iu.test(item.name)));
    assert.equal(scoreStudySearch(query, { name: "Глюкоза в сечі", category: "general", categoryLabel: "Аналізи" }), 0);
  }
});

test("an unspecified sugar query prioritizes glucose and still allows a urine test", () => {
  for (const query of ["цукор", "сахар", "аналіз на цукор"]) {
    const results = search(query);
    assert.equal(results[0].name, "Глюкоза (венозна кров)");
    assert.ok(results.some(item => item.name.includes("сечі на цукор")));
    assert.ok(medicalHighlightParts(results[0].name, query).some(part => part.text === "Глюкоза" && part.matched));
  }
  for (const query of ["аналіз сечі на цукор", "цукор у сечі"]) {
    assert.deepEqual(search(query).map(item => item.name), ["Аналіз сечі на цукор (кількісний)"]);
  }
});

test("Гормони щитовидки finds individual TSH, T3, T4 tests and thyroid panels only", () => {
  const results = search("Гормони щитовидки");
  assert.equal(results[0].name, "Тиреотропний гормон (ТТГ)");
  assert.ok(results.some(item => item.name.startsWith("Т3")));
  assert.ok(results.some(item => item.name.startsWith("Т4")));
  assert.ok(results.some(item => item.category === "complexes"));
  assert.ok(results.every(item => /^(?:Тиреотропний|Т3 |Т4 )|щитоподібна залоза/iu.test(item.name)));
  assert.deepEqual(results, search("гормони щитоподібної залози"));
});

test("a named hormone narrows a thyroid query without matching unrelated tests", () => {
  for (const query of ["Гормони щитовидки ТТГ", "ТТГ гормони щитоподібної залози", "гормони щитовидки (TSH)"]) {
    const results = search(query);
    assert.equal(results[0].name, "Тиреотропний гормон (ТТГ)");
    assert.ok(results.every(item => item.name.includes("ТТГ") && !item.name.startsWith("Антитіла")));
  }
  const panels = search("Гормони щитовидки Т3 Т4");
  assert.ok(panels.length > 0);
  assert.ok(panels.every(item => item.name.includes("Т3") && item.name.includes("Т4")));
  assert.deepEqual(search("МРТ спини ТТГ"), []);
});

test("patient phrases highlight matching catalogue terms and never show hidden services", () => {
  for (const query of ["МРТ спини", "УЗД живота", "Цукор у крові", "Гормони щитовидки"]) {
    const [first] = search(query);
    assert.ok(medicalHighlightParts(first.name, query).some(part => part.matched), query);
    assert.equal(scoreStudySearch(query, { ...first, isActive: false }), 0);
  }
});
