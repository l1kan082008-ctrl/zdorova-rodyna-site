import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMedicalSearch, scoreMedicalSearch } from "../app/search/medicalSearch.ts";
import { scoreStudySearch } from "../app/search/studySearch.ts";

const studies = [
  { id: "knee-one", name: "УЗД колінного суглобу (одного)" },
  { id: "knee-two", name: "УЗД колінних суглобів (обох)" },
  { id: "shoulder", name: "УЗД плечового суглобу (одного)" },
  { id: "official-uzd-004", name: "УЗД щитоподібна залоза" },
  { id: "official-uzd-029", name: "УЗД щитоподібна залоза + еластографія" },
  { id: "inactive", name: "УЗД коліно", isActive: false },
].map(item => ({ ...item, category: "ultrasound", categoryLabel: "УЗД" }));

test("home and price search find only the requested ultrasound studies by everyday names", () => {
  for (const [query, ids] of [
    ["коліно", ["knee-one", "knee-two"]],
    ["УЗД коліна", ["knee-one", "knee-two"]],
    ["плече", ["shoulder"]],
    ["щитовидка", ["official-uzd-004", "official-uzd-029"]],
    ["УЗД щитовидки", ["official-uzd-004", "official-uzd-029"]],
    ["МРТ коліна", []],
    ["КТ плеча", []],
  ]) {
    const matches = studies.filter(item => scoreStudySearch(normalizeMedicalSearch(query), item) > 0);
    assert.deepEqual(matches.map(item => item.id), ids, query);
  }
});

test("zone synonyms cannot outrank exact matches or change non-ultrasound scoring", () => {
  const knee = studies[0];
  const fallback = scoreStudySearch("коліно", knee);
  assert.ok(fallback > 0 && fallback < scoreStudySearch(knee.name, knee));
  for (const [category, categoryLabel, name, query] of [
    ["ct", "КТ", "КТ плечового суглоба", "плече"],
    ["mri", "МРТ", "МРТ колінного суглоба", "УЗД коліна"],
    ["general", "Аналізи", "Загальний розгорнутий аналіз крові", "ЗАК"],
    ["heart", "Кардіологія", "ЕКГ з описом", "УЗД серця"],
  ]) {
    assert.equal(
      scoreStudySearch(query, { id: category, name, category, categoryLabel }),
      scoreMedicalSearch(query, name, categoryLabel),
    );
  }
});

test("a search for УЗД серця includes echocardiography without mixing in ECG", () => {
  const heart = [
    { id: "official-uzd-012", name: "ЕХО (УЗД) серця" },
    { id: "official-uzd-011", name: "ЕКГ (електрокардіограма)" },
    { id: "official-uzd-027", name: "Холтер ЕКГ" },
  ].map(item => ({ ...item, category: "heart", categoryLabel: "Серце" }));
  for (const query of ["УЗД серця", "УЗД серце", "УЗИ сердца"]) {
    const matches = heart.filter(item => scoreStudySearch(normalizeMedicalSearch(query), item) > 0);
    assert.deepEqual(matches.map(item => item.id), ["official-uzd-012"], query);
  }
});
