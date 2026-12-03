import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

function loadModule(path, dependencies = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  const require = (name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unexpected test dependency: ${name}`);
  };
  new Function("require", "module", "exports", compiled)(require, loaded, loaded.exports);
  return loaded.exports;
}

const serviceData = loadModule("../app/services/serviceData.ts");
const origin = "https://zdorovarodynaplus.com.ua";
const cities = loadModule("../lib/doctorDirectoryCities.ts");
const branches = loadModule("../lib/doctorBranches.ts", { "./siteSettings.ts": {} });
const bookingLocations = loadModule("../lib/doctorBookingLocations.ts", {
  "./doctorBranches": branches,
  "./locationPolicy": loadModule("../lib/locationPolicy.ts"),
});
const cityDirectory = loadModule("../app/doctors/doctorCityDirectory.ts", {
  "../../lib/doctorBranches": branches,
  "../../lib/doctorBookingLocations": bookingLocations,
  "../../lib/doctorDirectoryCities": cities,
});

function loadSitemap(doctors, locations = []) {
  return loadModule("../app/sitemap.ts", {
    "./api/doctors/publicDoctors": { listPublicDoctors: async () => doctors },
    "./api/locations/publicLocations": { listPublicLocations: async () => locations },
    "./doctors/doctorCityDirectory": cityDirectory,
    "../lib/doctorDirectoryCities": cities,
    "./services/serviceData": serviceData,
  });
}

test("sitemap exposes screening and public routes without queries, private routes or invented dates", async () => {
  const { default: sitemap, dynamic } = loadSitemap([
    { id: "public-doctor", specialty: "Лікар УЗД", branch: "", isActive: true },
    { id: "hidden-doctor", specialty: "Лікар УЗД", branch: "", isActive: false },
    { id: "public-doctor", specialty: "Лікар УЗД", branch: "", isActive: true },
  ]);
  const entries = await sitemap();
  const urls = entries.map((entry) => entry.url);
  assert.equal(dynamic, "force-dynamic");
  assert.ok(urls.includes(`${origin}/services/screening-40`));
  assert.ok(urls.includes(`${origin}/doctors/public-doctor`));
  assert.ok(!urls.includes(`${origin}/doctors/hidden-doctor`));
  assert.equal(new Set(urls).size, urls.length);
  for (const entry of entries) {
    const url = new URL(entry.url);
    assert.equal(url.origin, origin);
    assert.equal(url.search, "");
    assert.equal(url.hash, "");
    assert.ok(!/^\/(?:admin|api)(?:\/|$)/u.test(url.pathname));
    assert.deepEqual(Object.keys(entry), ["url"]);
  }
});

test("a public-doctor outage result keeps screening indexable without republishing bundled doctors", async () => {
  const { default: sitemap } = loadSitemap([]);
  const entries = await sitemap();
  assert.ok(entries.some(({ url }) => url === `${origin}/services/screening-40`));
  assert.ok(entries.every(({ url }) => !url.startsWith(`${origin}/doctors/`)));
});

test("city directories include only confirmed reception addresses and expose populated cities to search", async () => {
  const locations = [["r", "Рівне"], ["z", "Звягель"], ["k", "Костопіль"]].map(([id, city]) => ({
    id, city, name: city, address: "вул. Тестова, 1", fullAddress: `м. ${city}, вул. Тестова, 1`,
  }));
  const [r, z, k] = locations.map(location => location.fullAddress);
  const doctors = [
    { id: "both", specialty: "Лікар УЗД", branch: [r, z, z].join("\n") },
    { id: "one", specialty: "Педіатр", branch: z },
    { id: "hidden", specialty: "Педіатр", branch: k, isActive: false },
    { id: "reporting", specialty: "Рентгенолог", branch: k },
    { id: "ambiguous", specialty: "Лікар УЗД", branch: "вул. Тестова, 1" },
    { id: "unknown", specialty: "Лікар УЗД", branch: "м. Звягель, вул. Невідома, 7" },
  ];
  const { byCity, availableCities } = cityDirectory.groupDoctorsByCity(doctors, locations);
  assert.deepEqual(availableCities, ["rivne", "zviahel"]);
  assert.deepEqual([...byCity.zviahel.keys()], ["both", "one"]);
  assert.deepEqual(byCity.zviahel.get("both"), [{ id: "z", fullAddress: z }]);
  assert.deepEqual([...byCity.rivne.keys()], ["both"]);
  const entries = await loadSitemap(doctors, locations).default();
  assert.deepEqual(entries.filter(({ url }) => url.includes("/doctors/city/")).map(({ url }) => url), [
    `${origin}/doctors/city/rivne`, `${origin}/doctors/city/zviahel`,
  ]);
});

test("robots permits public rendering, hides admin/API paths and advertises the production sitemap", () => {
  const { default: robots } = loadModule("../app/robots.ts");
  const result = robots();
  assert.equal(result.sitemap, `${origin}/sitemap.xml`);
  assert.equal(result.rules.userAgent, "*");
  assert.ok(result.rules.allow.includes("/"));
  assert.deepEqual(result.rules.disallow, ["/admin", "/api/"]);
  for (const path of ["/api/doctors/photo", "/api/services/image", "/api/banners/image"]) {
    assert.ok(result.rules.allow.includes(path), `${path} remains crawlable`);
  }
});
