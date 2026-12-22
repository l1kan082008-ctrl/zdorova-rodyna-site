import test from "node:test";
import assert from "node:assert/strict";
import { compareJointNames, getUltrasoundZones, inUltrasoundZone, matchesUltrasoundSearch } from "../lib/ultrasoundZones.ts";
import { findImagingBookingPrice, getImagingBookingOptions, isUltrasoundStudy } from "../lib/imagingBooking.ts";
import { scoreStudySearch } from "../app/search/studySearch.ts";

const study = (id, name, category = "ultrasound") => ({ id, name, category, categoryLabel: "УЗД", amount: 450 });

test("zones include combined exams, custom items and only available studies", () => {
  const combined = study("official-uzd-025", "УЗД ОЧП + нирки");
  const other = study("new", "Нове обстеження");
  const shoulder = study("shoulder", "УЗД плечового суглобу (одного)");
  const items = [combined, other, shoulder, study("ct", "КТ нирок", "ct"),
    study("mri", "МРТ колінного суглоба", "mri"), { ...study("hidden", "УЗД щитоподібної залози"), isActive: false }];
  assert.deepEqual(getUltrasoundZones(items).map(z => [z.id, z.count]),
    [["abdomen", 1], ["kidneys", 1], ["joints", 1], ["other", 1]]);
  assert.deepEqual(items.filter(item => inUltrasoundZone(item, "")), [combined, other, shoulder]);
  assert.equal(items.find(item => inUltrasoundZone(item, "kidneys")), combined);
  assert.equal(items.find(item => inUltrasoundZone(item, "abdomen")), combined);
  assert.deepEqual(getImagingBookingOptions(items, "ultrasound"), [combined.name, other.name, shoulder.name]);
  assert.deepEqual(getImagingBookingOptions(items, "ct"), [items[3].name]);
  assert.deepEqual(getImagingBookingOptions(items, "mri"), [items[4].name]);
});

test("only echocardiography from cardiology is bookable as ultrasound with the original amount and ID", () => {
  const echo = { ...study("official-uzd-012", "ЕХО (УЗД) серця", "heart"), amount: 700 };
  const ecg = study("official-uzd-011", "ЕКГ", "heart");
  const items = [ecg, echo];
  assert.deepEqual(items.filter(isUltrasoundStudy), [echo]);
  assert.deepEqual(getImagingBookingOptions(items, "ultrasound"), [echo.name]);
  assert.equal(findImagingBookingPrice(items, echo.name, "ultrasound", echo.id), echo);
  assert.equal(findImagingBookingPrice(items, echo.name, "ultrasound", ecg.id), null);
  assert.equal(findImagingBookingPrice(items, ecg.name, "ultrasound", ecg.id), null);
  assert.equal(findImagingBookingPrice(items, echo.name, "ct", echo.id), null);
  assert.equal(isUltrasoundStudy({ ...echo, isActive: false }), false);
});

test("joint variants stay together with unilateral first, including search ties", () => {
  const hipTwo = study("hip2", "УЗД кульшових суглобів (двох)");
  const hipOne = study("hip1", "УЗД кульшового суглобу (одного)");
  const kneeOne = study("knee1", "УЗД колінного суглобу (одного)");
  const kneeTwo = study("knee2", "УЗД колінних суглобів (обох)");
  assert.deepEqual([hipTwo, kneeTwo, kneeOne, hipOne].sort((a, b) => compareJointNames(a.name, b.name)),
    [kneeOne, kneeTwo, hipOne, hipTwo]);
  assert.ok(scoreStudySearch("коліно", kneeOne) > scoreStudySearch("коліно", kneeTwo));
  assert.ok(matchesUltrasoundSearch(kneeOne, "УЗД колінного суглоба"));
});

test("study synonyms work in both selectors and general search without unrelated joints", () => {
  const breast = study("breast", "УЗД молочні залози");
  const clavicle = study("clavicle", "УЗД грудино-ключичного суглобу (одного)");
  const doppler = study("doppler", "Доплерографія вен/артерій (1 кінцівка)", "doppler");
  for (const [query, item] of [
    ["УЗД груди", breast], ["УЗД молочної залози", breast], ["вен і артерій", doppler],
    ["УЗД судин нижніх кінцівок", doppler], ["УЗД зап’ястка", study("wrist", "УЗД променезап’ясткового суглобу (одного)")],
  ]) {
    assert.ok(matchesUltrasoundSearch(item, query), query);
    assert.ok(scoreStudySearch(query, item) > 0, query);
  }
  assert.equal(matchesUltrasoundSearch(clavicle, "УЗД груди"), false);
  assert.equal(scoreStudySearch("УЗД груди", clavicle), 0);
  assert.ok(matchesUltrasoundSearch(clavicle, "грудино-ключичного"));
  assert.ok(inUltrasoundZone(doppler, "vessels"));
});
