import assert from "node:assert/strict";
import test from "node:test";
import { scoreRadiologyPriceSearch as score } from "../app/search/radiologyPriceSearch.ts";
import { scoreStudySearch } from "../app/search/studySearch.ts";

const study = (category, name, extra = {}) => ({
  id: name, name, category, categoryLabel: category === "ct" ? "КТ" : "МРТ", amount: 100, ...extra,
});

test("MRI price search matches everyday terms, side and modality within each title", () => {
  const right = study("mri", "МРТ правого колінного суглоба без контрасту");
  const left = study("mri", "МРТ лівого колінного суглоба з контрастуванням");
  const shoulder = study("mri", "МРТ правого плечового суглоба без контрасту");
  const neck = study("mri", "МРТ шийного відділу хребта без контрасту");
  const find = query => [right, left, shoulder, neck].filter(item => score(query, item));
  assert.deepEqual(find("МРТ коліна"), [right, left]);
  assert.deepEqual(find("праве коліно"), [right]);
  assert.deepEqual(find("МРТ лівого коліна з контрастом"), [left]);
  assert.deepEqual(find("плече"), [shoulder]);
  assert.deepEqual(find("шийний хребет"), [neck]);
  assert.deepEqual(find("КТ коліна"), []);
  assert.deepEqual(find("УЗД плеча"), []);
});

test("chest aliases prefer dedicated CT over combined scans and exclude spine studies", () => {
  const chest = study("ct", "КТ органів грудної клітини без контрасту");
  const combined = study("ct", "КТ ОГК + ОЧП + органів таза з контрастуванням");
  const spine = study("ct", "КТ одного відділу хребта (шийний, грудний, попереково-крижовий) без контрасту");
  for (const query of ["КТ легень", "КТ грудної клітки"]) {
    assert.ok(score(query, chest) > score(query, combined));
    assert.ok(score(query, combined) > 0);
    assert.equal(score(query, spine), 0);
  }
  assert.ok(score("живіт", combined) > 0);
  assert.ok(score("КТ нирки", study("ct", "КТ сечовидільної системи (пошук конкрементів нирок)")) > 0);
});

test("contrast requests use the explicit protocol, not stray prepositions or missing information", () => {
  const enhanced = study("ct", "КТ-ангіографія всієї аорти (без ЕКГ синхронізації) з контрастуванням");
  const plain = study("mri", "МРТ головного мозку та орбіт, зорових нервів без контрасту");
  const unknown = study("mri", "МР-ангіографія артерій шиї");
  const dynamic = study("mri", "МРТ гіпофіза з динамічним контрастуванням");
  const find = query => [enhanced, plain, unknown, dynamic].filter(item => score(query, item));
  assert.deepEqual(find("без контрасту"), [plain]);
  assert.deepEqual(find("з контрастом"), [enhanced, dynamic]);
  assert.ok(score("з контрастом", study("mri", "МРТ печінки з гепатотропним контрастним препаратом")) > 0);
});

test("existing title and catalogue alias scores survive, inactive and unrelated items stay excluded", () => {
  const item = study("mri", "МРТ правого колінного суглоба без контрасту", { aliases: ["тестова назва"] });
  for (const query of [item.name, "колінного", "тестова назва"]) {
    assert.equal(score(query, item), scoreStudySearch(query, item));
    assert.ok(score(query, item) > score("коліно", item));
  }
  assert.equal(score("коліно", { ...item, isActive: false }), 0);
  assert.equal(score("коліно", study("general", "Аналіз крові")), 0);
  assert.equal(scoreStudySearch("коліно", item), 0);
});
