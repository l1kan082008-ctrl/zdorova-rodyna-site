import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requirePackage = createRequire(import.meta.url);
const modules = new Map();
const doctors = [
  { specialty: "Проктолог-хірург, професор", biography: "Навчання з онкології." },
  { specialty: "Нейрохірург", isActive: false },
  { specialty: "Уролог-онколог", isActive: false },
];
const publicDoctors = { listPublicDoctors: async () => doctors };
const navigation = { useSearchParams: () => new URLSearchParams() };
// Render real public consumers and context with an isolated public-data boundary.
// No database, environment files, credentials, or network are accessed.
function load(relative) {
  let filename = path.resolve(root, relative);
  if (!path.extname(filename)) filename += existsSync(filename + ".tsx") ? ".tsx" : ".ts";
  assert.ok(filename.startsWith(root + path.sep));
  if (filename === path.join(root, "app/api/doctors/publicDoctors.ts")) return publicDoctors;
  if (modules.has(filename)) return modules.get(filename).exports;
  const loaded = { exports: {} };
  modules.set(filename, loaded);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const resolve = (name) => {
    if (name.endsWith(".css")) return {};
    if (name === "next/navigation") return navigation;
    if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
    if (name === "next/image") return { __esModule: true, default: (props) => {
      const htmlProps = { ...props };
      for (const key of ["fill", "sizes", "quality", "priority", "preload", "unoptimized"]) delete htmlProps[key];
      return React.createElement("img", htmlProps);
    } };
    if (name.startsWith("@/")) return load(name.slice(2));
    if (name.startsWith(".")) return load(path.relative(root, path.resolve(path.dirname(filename), name)));
    if (["react", "react/jsx-runtime", "react-dom"].includes(name)) return requirePackage(name);
    throw new Error("Unexpected isolated rendering dependency: " + name);
  };
  new Function("require", "module", "exports", source)(resolve, loaded, loaded.exports);
  return loaded.exports;
}

const { getPublicDoctorCategories } = load("lib/publicDoctorSpecialties.ts");
const { PublicDoctorSpecialtiesProvider } = load("app/components/PublicDoctorSpecialtiesProvider.tsx");
const { SiteHeader } = load("app/components/SiteChrome.tsx");
const { DoctorsDirectory } = load("app/doctors/DoctorsDirectory.tsx");
const { groupDoctorsByCity, getDoctorCityOptions } = load("app/doctors/doctorCityDirectory.ts");
const { defaultDoctors } = load("app/doctors/doctorData.ts");
const { ConsultationExperience } = load("app/services/[slug]/ConsultationExperience.tsx");

const allergyMenuHref = "/doctors?specialty=" + encodeURIComponent("Алерголог");
const allergyCardHref = "/doctors?specialty=" + encodeURIComponent("group:allergy");
const pediatricAllergyDescription = "Консультація алерголога для дітей у Рівному. Профіль лікаря та запис на прийом.";
const rudenko = defaultDoctors.find(({ id }) => id === "rudenko-iryna");

function linkContent(html, href) {
  const links = html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu);
  return Array.from(links).find(([, target]) => target === href)?.[2];
}

function renderHeader(catalog) {
  return renderToStaticMarkup(React.createElement(PublicDoctorSpecialtiesProvider, { categories: getPublicDoctorCategories(catalog) }, React.createElement(SiteHeader)));
}

test("header navigation renders a linked new public specialty from context without hidden specialties", () => {
  const html = renderHeader(doctors);
  assert.ok(html.includes(`/doctors?specialty=${encodeURIComponent("Проктолог-хірург")}`));
  assert.ok(html.includes("Проктолог-хірург</a>"));
  assert.doesNotMatch(html, /Нейрохірург/);
  assert.doesNotMatch(html, /Онкологія/);
});

test("directory renders the new specialty as a selectable individual category", () => {
  const html = renderToStaticMarkup(React.createElement(DoctorsDirectory, { initialDoctors: [{ ...defaultDoctors[0], specialty: doctors[0].specialty }] }));
  assert.ok(html.includes('<option value="specialty:проктолог-хірург">Проктолог-хірург</option>'));
  assert.ok(!html.includes('<option value="specialty:професор">'));
});

test("consultation directions render new specialty with a working category URL and generic description", async () => {
  const html = renderToStaticMarkup(await ConsultationExperience());
  assert.ok(html.includes(`/doctors?specialty=${encodeURIComponent("specialty:проктолог-хірург")}`));
  assert.ok(html.includes("<strong>Проктолог-хірург</strong>"));
  assert.ok(html.includes("Профілі лікарів, графік прийому та запис."));
  assert.doesNotMatch(html, /Нейрохірург/);
  assert.doesNotMatch(html, /Онкологія/);
});

test("both oncology links open the filtered directory when an oncologist is published", async (t) => {
  const catalog = [
    { ...defaultDoctors[0], id: "published-oncologist", specialty: "Онколог", isActive: true },
    { ...defaultDoctors[1], id: "radiologist", specialty: "Рентгенолог", biography: "Онкологічна візуалізація." },
  ];
  t.mock.method(publicDoctors, "listPublicDoctors", async () => catalog);
  const currentSearchParams = t.mock.method(navigation, "useSearchParams");
  const links = [
    [renderHeader(catalog), `/doctors?specialty=${encodeURIComponent("Онкологія")}`],
    [renderToStaticMarkup(await ConsultationExperience()), `/doctors?specialty=${encodeURIComponent("group:oncology")}`],
  ];
  for (const [html, href] of links) {
    assert.ok(html.includes(`href="${href}"`));
    const query = new URL(href, "https://example.test").searchParams;
    currentSearchParams.mock.mockImplementation(() => query);
    const directory = renderToStaticMarkup(React.createElement(DoctorsDirectory, { initialDoctors: catalog }));
    assert.ok(directory.includes('href="/doctors/published-oncologist"'));
    assert.ok(!directory.includes('href="/doctors/radiologist"'));
  }
});

test("city links match public doctors across the whole catalog, including from a city page", (t) => {
  const search = t.mock.method(navigation, "useSearchParams");
  const locations = ["Рівне", "Звягель", "Костопіль"].map((city, i) => ({
    id: String(i), city, name: city, address: "вул. Тестова, 1", fullAddress: `м. ${city}, вул. Тестова, 1`,
  }));
  const [r, z, k] = locations.map(location => location.fullAddress);
  const doctor = (id, specialty, branch) => ({ ...defaultDoctors[0], id, name: id, specialty, branch });
  const catalog = [
    doctor("Бульчак", "Уролог, лікар УЗД", r),
    doctor("Кардіолог", "Кардіолог", r),
    doctor("Сонолог", "Лікар УЗД", z),
    doctor("Нейрохірург", "Нейрохірург", [z, k].join("\n")),
    doctor("Рентгенолог", "Рентгенолог", k),
    doctor("Без адреси", "Уролог", "вул. Тестова, 1"),
    { ...doctor("Прихований", "Уролог", k), isActive: false },
  ];
  const directory = groupDoctorsByCity(catalog, locations);
  const cityOptions = getDoctorCityOptions(catalog, directory);
  function render(params, city) {
    search.mock.mockImplementation(() => new URLSearchParams(params));
    const initialDoctors = catalog.filter(d => d.isActive && (!city || directory.byCity[city].has(d.id)));
    return renderToStaticMarkup(React.createElement(DoctorsDirectory, {
      initialDoctors, cityOptions, city, catalogSpecialties: getPublicDoctorCategories(catalog),
      cityBranches: city && Object.fromEntries(directory.byCity[city]),
    }));
  }
  const slugs = html => [...html.matchAll(/href="\/doctors\/city\/([a-z]+)/gu)].map(match => match[1]);
  for (const specialty of ["Уролог", "group:urology", "Кардіологія"]) {
    const html = render({ specialty });
    assert.deepEqual(slugs(html), ["rivne"]);
    assert.doesNotMatch(html, /Усі міста/);
  }
  assert.deepEqual(slugs(render({ specialty: "Лікар-УЗД" })), ["rivne", "zviahel"]);
  const fromCity = render({ specialty: "group:ultrasound" }, "zviahel");
  assert.deepEqual(slugs(fromCity), ["rivne", "zviahel"]);
  assert.ok(fromCity.includes('href="/doctors?specialty=group%3Aultrasound"'));
  assert.ok(fromCity.includes('href="/doctors/city/rivne?specialty=group%3Aultrasound"'));
  assert.deepEqual(slugs(render({ specialty: "Нейрохірург" })), ["zviahel", "kostopil"]);
  assert.deepEqual(slugs(render({ search: "бульчак" })), ["rivne"]);
  assert.deepEqual(slugs(render({ search: "Костопіль" })), ["kostopil"]);
  const reporting = render({ specialty: "group:radiology" });
  assert.doesNotMatch(reporting, /Місто прийому/);
  assert.ok(reporting.includes("doctor-card-Рентгенолог"));
  assert.deepEqual(slugs(render({})), ["rivne", "zviahel", "kostopil"]);
});

test("address searches keep exactly the same doctors before and after choosing a city", t => {
  const search = t.mock.method(navigation, "useSearchParams");
  const { centerLocations } = load("app/contacts/locationData.ts");
  const rivne = centerLocations.find(location => location.id === "stelmakha-18m");
  const zviahel = centerLocations.find(location => location.city === "Звягель");
  const doctor = (id, branch) => ({ ...defaultDoctors[0], id, name: id, specialty: "Уролог", branch });
  const catalog = [
    doctor("short", rivne.address),
    doctor("legacy", "вул. Стельмаха, 18-М"),
    doctor("both", [rivne.fullAddress, zviahel.fullAddress].join("\n")),
    doctor("other", zviahel.fullAddress),
    { ...doctor("reporting", rivne.address), specialty: "Рентгенолог" },
  ];
  const directory = groupDoctorsByCity(catalog, centerLocations);
  const cityOptions = getDoctorCityOptions(catalog, directory);
  function render(query, city) {
    search.mock.mockImplementation(() => new URLSearchParams({ search: query }));
    const initialDoctors = catalog.filter(doctor => !city || directory.byCity[city].has(doctor.id));
    const html = renderToStaticMarkup(React.createElement(DoctorsDirectory, {
      initialDoctors, cityOptions, city, cityBranches: city && Object.fromEntries(directory.byCity[city]),
    }));
    return {
      doctors: catalog.filter(doctor => html.includes(`doctor-card-${doctor.id}`)).map(doctor => doctor.id),
      cities: [...html.matchAll(/href="\/doctors\/city\/([a-z]+)/gu)].map(match => match[1]),
    };
  }
  for (const query of ["Курчатова", "Стельмаха, 18", "Рівне", "Курчатова 18", "Стельмаха 18м", "вул. Стельмаха, 18-М"]) {
    const results = { doctors: ["short", "legacy", "both"], cities: ["rivne"] };
    assert.deepEqual(render(query), results, query);
    assert.deepEqual(render(query, "rivne"), results, query);
    assert.deepEqual(render(query, "zviahel").doctors, [], query);
  }
  assert.deepEqual(render("Звягель"), { doctors: ["both", "other"], cities: ["zviahel"] });
  assert.deepEqual(render("reporting"), { doctors: ["reporting"], cities: [] });
});

test("the current Rivne address still matches the former street name without changing the displayed branch", t => {
  const search = t.mock.method(navigation, "useSearchParams");
  const { centerLocations } = load("app/contacts/locationData.ts");
  const address = "м. Рівне, вул. Володимира Стельмаха, 18-М";
  const locations = centerLocations.map(location => location.id === "stelmakha-18m"
    ? { ...location, fullAddress: address } : location);
  const catalog = [{ ...defaultDoctors[0], id: "current", specialty: "Уролог", branch: address }];
  const directory = groupDoctorsByCity(catalog, locations);
  const cityOptions = getDoctorCityOptions(catalog, directory);
  for (const city of [undefined, "rivne"]) {
    for (const query of ["Курчатова", "Курчатова 18", "Стельмаха, 18", "Курчатова 19"]) {
      search.mock.mockImplementation(() => new URLSearchParams({ search: query }));
      const html = renderToStaticMarkup(React.createElement(DoctorsDirectory, {
        initialDoctors: catalog, cityOptions, city, cityBranches: city && Object.fromEntries(directory.byCity[city]),
      }));
      assert.equal(html.includes("doctor-card-current"), query !== "Курчатова 19", query);
      if (query !== "Курчатова 19") assert.ok(html.includes(address), query);
    }
  }
  assert.equal(directory.byCity.rivne.get("current")[0].fullAddress, address);
});

test("ultrasound directory links to the service for both entry points and the selected city", (t) => {
  const search = t.mock.method(navigation, "useSearchParams");
  const initialDoctors = [{ ...defaultDoctors[0], specialty: "Лікар УЗД" }];
  function render(specialty, city) {
    search.mock.mockImplementation(() => new URLSearchParams({ specialty }));
    return renderToStaticMarkup(React.createElement(DoctorsDirectory, { initialDoctors, city }));
  }

  const service = "/services/ultrasound";
  for (const specialty of ["Лікар-УЗД", "group:ultrasound"]) {
    const prices = service + "#ultrasound-prices";
    assert.match(linkContent(render(specialty), prices), /Ціни на УЗД/u);
    assert.match(linkContent(render(specialty, "rivne"), prices), /Ціни на УЗД/u);
    const branch = service + "#ultrasound-location-zviahel-shevchenka-41-1";
    assert.match(linkContent(render(specialty, "zviahel"), branch), /УЗД у Звягелі/u);
    assert.ok(!render(specialty, "kostopil").includes(service));
  }
  assert.ok(!render("all").includes(service));
});

test("pediatric allergy links keep their filter and open Rudenko’s bookable card", async (t) => {
  const otherDoctor = { ...defaultDoctors[0], specialty: "Кардіолог", patientGroups: ["adults"] };
  const catalog = [rudenko, otherDoctor];
  const data = [...catalog, { specialty: "Алерголог", patientGroups: ["adults"], isActive: false }];
  t.mock.method(publicDoctors, "listPublicDoctors", async () => data);
  assert.equal(linkContent(renderHeader(data), allergyMenuHref), "Дитячий алерголог");
  const card = linkContent(renderToStaticMarkup(await ConsultationExperience()), allergyCardHref);
  assert.ok(card?.includes("<strong>Дитячий алерголог</strong>"));
  assert.ok(card.includes(`<small>${pediatricAllergyDescription}</small>`));

  const search = t.mock.method(navigation, "useSearchParams");
  for (const href of [allergyMenuHref, allergyCardHref]) {
    search.mock.mockImplementation(() => new URL(href, "https://example.test").searchParams);
    const directory = renderToStaticMarkup(React.createElement(DoctorsDirectory, { initialDoctors: catalog }));
    assert.ok(directory.includes('href="/doctors/rudenko-iryna"'));
    assert.ok(!directory.includes(`href="/doctors/${otherDoctor.id}"`));
    assert.match(linkContent(directory, "tel:+380504268995"), /Зателефонувати/u);
    assert.ok(directory.includes("Зателефонувати 050 426 89 95"));
    assert.ok(!directory.includes("doctorId=rudenko-iryna#booking"));
  }
});

test("adult, mixed, unknown and empty allergy rosters keep the general direction", async (t) => {
  const source = t.mock.method(publicDoctors, "listPublicDoctors");
  const rosters = [
    [],
    ...[["adults"], ["children", "adults"], [], undefined].map((patientGroups) => [
      rudenko,
      { specialty: "Алерголог", patientGroups, isActive: true },
    ]),
  ];
  for (const roster of rosters) {
    source.mock.mockImplementation(async () => roster);
    assert.equal(linkContent(renderHeader(roster), allergyMenuHref), "Алерголог");
    const card = linkContent(renderToStaticMarkup(await ConsultationExperience()), allergyCardHref);
    assert.ok(card?.includes("<strong>Алерголог</strong>"));
    assert.ok(!card.includes(pediatricAllergyDescription));
  }
});
