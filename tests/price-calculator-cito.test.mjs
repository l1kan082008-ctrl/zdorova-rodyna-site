import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as ultrasoundZones from "../lib/ultrasoundZones.ts";
import * as imagingPriceZones from "../lib/imagingPriceZones.ts";
import * as radiologyPriceSearch from "../app/search/radiologyPriceSearch.ts";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";
import * as studySearch from "../app/search/studySearch.ts";

// Run the real catalog, event listeners and ordered effects without browser/network I/O.
function load(path, dependencies = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const loadedModule = { exports: {} };
  const require = (id) => {
    if (!(id in dependencies)) throw new Error("Unexpected dependency: " + id);
    return dependencies[id];
  };
  new Function("require", "module", "exports", ...Object.keys(globals), outputText)(
    require, loadedModule, loadedModule.exports, ...Object.values(globals),
  );
  return loadedModule.exports;
}

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...nodes(node.props?.children)];
}

const items = [
  { id: "study-a", name: "Дослідження А", category: "general", categoryLabel: "Аналізи", amount: 300, citoAvailable: true },
  { id: "study-b", name: "Дослідження Б", category: "general", categoryLabel: "Аналізи", amount: 400, citoAvailable: true },
];

function harness(seed = {}, catalog = items, initialCategory = "all") {
  const storage = new Map(Object.entries(seed));
  const window = new EventTarget();
  const timers = new Map();
  let timerId = 0;
  Object.assign(window, {
    location: new URL("http://test.local/prices"), scrollY: 0,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => callback(),
    matchMedia: () => ({ matches: true }),
    scrollTo() {},
  });
  const document = {
    body: { style: {}, classList: { add() {}, remove() {} } },
    documentElement: { style: {} },
  };
  const selection = load("../app/prices/calculatorSelection.ts", {}, { window });
  const announcements = [];
  window.addEventListener(selection.PRICE_CALCULATOR_CHANGED_EVENT, event => {
    announcements.push({ ids: event.detail, citoIds: selection.readPriceCalculatorCitoSelection() });
  });

  const slots = [];
  let cursor = 0, dirty = true, effects = [], tree;
  const sameDeps = (left, right) => left && right && left.length === right.length && left.every((v, i) => Object.is(v, right[i]));
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], update => {
        const next = typeof update === "function" ? update(slots[i]) : update;
        if (!Object.is(slots[i], next)) { slots[i] = next; dirty = true; }
      }];
    },
    useRef(initial) { return slots[cursor++] ??= { current: initial }; },
    useMemo(compute, deps) {
      const i = cursor++;
      if (!sameDeps(slots[i]?.deps, deps)) slots[i] = { deps, value: compute() };
      return slots[i].value;
    },
    useEffect(effect, deps) {
      const i = cursor++;
      if (sameDeps(slots[i]?.deps, deps)) return;
      const old = slots[i];
      slots[i] = { deps };
      effects.push(() => { old?.cleanup?.(); slots[i].cleanup = effect(); });
    },
  };
  const jsx = (type, props) => ({ type, props });
  const { PriceCatalog } = load("../app/prices/PriceCatalog.tsx", {
    react, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "react-dom": { createPortal: child => child },
    "../components/CloseIcon": {}, "./PriceCategoryIcon": {},
    "../components/ImagingZonePicker": { ImagingZonePicker: "ZonePicker" },
    "@/lib/imagingPriceZones": imagingPriceZones,
    "../search/radiologyPriceSearch": radiologyPriceSearch,
    "@/lib/ultrasoundZones": ultrasoundZones,
    "../search/studySearch": studySearch,
    "./priceData": { catalogItems: catalog },
    "./analysisCategories": load("../app/prices/analysisCategories.ts"),
    "./deduplicateSearch": load("../app/prices/deduplicateSearch.ts"),
    "./calculatorSelection": selection,
    "../search/medicalSearch": load("../app/search/medicalSearch.ts"),
    "../components/useModalDialog": { useModalDialog() {} },
    "./citoPolicy": load("../app/prices/citoPolicy.ts"),
    "./calculatorExport": {
      isCalculatorPdfPrepared: () => false,
      prepareCalculatorPdf: () => new Promise(() => {}),
    },
  }, { window, document });

  const flush = () => {
    let passes = 0;
    while (dirty || timers.size) {
      assert.ok(++passes < 30, "selection updates must settle without an event echo loop");
      if (dirty) {
        dirty = false; cursor = 0; effects = [];
        tree = PriceCatalog({ initialItems: catalog, initialCategory });
        for (const effect of effects) effect();
      }
      const pending = [...timers.values()];
      timers.clear();
      for (const callback of pending) callback();
    }
    return tree;
  };
  const row = id => nodes(tree).find(node =>
    node.props?.className?.split(" ").includes("medical-price-row") &&
    nodes(node).some(child => child.props?.["aria-label"] === "CITO для " + items.find(item => item.id === id).name + ", термінове виконання до 2 годин"));
  const citoSwitch = id => nodes(row(id)).find(node => node.props?.role === "switch");
  flush();
  return {
    selection, announcements, flush,
    enabled: id => citoSwitch(id).props["aria-checked"],
    toggleCito(id) { citoSwitch(id).props.onClick(); flush(); },
    toggleItem(id) {
      nodes(row(id)).find(node => node.props?.className?.split(" ").includes("price-row-action")).props.onClick();
      flush();
    },
    checkout() {
      window.dispatchEvent(new Event(selection.PRICE_CALCULATOR_OPEN_EVENT)); flush();
      return new URL(nodes(tree).find(node => node.type === "a" && node.props.href?.includes("#booking")).props.href, window.location);
    },
  };
}

test("first CITO click selects the study and retains CITO through self-announcement", () => {
  const h = harness();
  h.toggleCito("study-a");
  assert.equal(h.enabled("study-a"), true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["study-a"]);
  assert.deepEqual(h.announcements.at(-1), { ids: ["study-a"], citoIds: ["study-a"] });
  const checkout = h.checkout();
  assert.equal(checkout.searchParams.get("total"), "500");
  assert.match(checkout.searchParams.get("services"), /Дослідження А — CITO/);
});

test("CITO can turn off independently, survives another addition, and is removed with its study", () => {
  const h = harness();
  h.toggleCito("study-a");
  h.toggleItem("study-b");
  assert.equal(h.enabled("study-a"), true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a", "study-b"]);
  h.toggleCito("study-a");
  assert.equal(h.enabled("study-a"), false);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a", "study-b"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
  h.toggleCito("study-a");
  h.toggleItem("study-a");
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-b"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
});

test("saved CITO hydrates and an external clear updates both sets without event loops", () => {
  const h = harness({
    "zdorova-rodyna-price-calculator-v1": '["study-a"]',
    "zdorova-rodyna-price-calculator-cito-v1": '["study-a"]',
  });
  assert.equal(h.enabled("study-a"), true);
  h.selection.clearPriceCalculatorSelection();
  h.flush();
  assert.equal(h.enabled("study-a"), false);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
});

test("ultrasound zones filter the catalog and retain the calculator selection across searches", () => {
  const study = (id, name, category = "ultrasound") => ({
    id, name, category, categoryLabel: category === "heart" ? "Кардіологія" : "УЗД", amount: 500,
  });
  const h = harness({}, [
    study("knee", "УЗД колінного суглоба (одного)"),
    study("both-knees", "УЗД колінних суглобів (обох)"),
    study("copy", "УЗД колінного суглоба (одного)"),
    { ...study("disabled", "УЗД колінного суглоба (архів)"), isActive: false },
    study("official-uzd-004", "УЗД щитоподібної залози"),
    study("official-uzd-017", "Доплерографія судин шиї", "doppler"),
    study("official-uzd-012", "ЕХО (УЗД) серця", "heart"),
    study("ecg", "ЕКГ", "heart"),
  ], "ultrasound");
  const find = test => nodes(h.flush()).find(test);
  const picker = () => find(node => node.type === "ZonePicker").props;
  const search = value => find(node => node.props?.id === "price-search").props.onChange({ target: { value } });
  const rows = () => nodes(h.flush()).filter(node => node.props?.className?.startsWith("price-row-action"));

  assert.equal(picker().total, 5);
  assert.equal(rows().length, 5);
  picker().onChange("joints");
  assert.equal(rows().length, 2);
  rows()[0].props.onClick();
  search("коліно");
  assert.equal(picker().value, "joints");
  assert.equal(rows().length, 2);
  assert.equal(rows()[0].props["aria-pressed"], true);
  search("щитовидка");
  assert.equal(rows().length, 0);
  picker().onChange("");
  assert.equal(rows().length, 1);
  assert.match(rows()[0].props["aria-label"], /щитоподібної/);
  search("");
  picker().onChange("heart");
  assert.equal(rows().length, 1);
  assert.match(rows()[0].props["aria-label"], /ЕХО/);
  picker().onChange("vessels");
  assert.equal(rows().length, 1);
  assert.match(rows()[0].props["aria-label"], /Доплерографія/);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["knee"]);
  assert.equal(h.checkout().searchParams.get("total"), "500");
});

test("CT and MRI searches stay in their zones and selected studies survive category changes", () => {
  const ctId = "official-230-030";
  const mriId = "rivne-20260909-0-66-plain";
  const catalog = officialPriceItems.filter(item => [ctId, "official-230-031", "official-230-001", mriId, "official-258-001"].includes(item.id));
  const h = harness({}, catalog, "ct");
  const find = test => nodes(h.flush()).find(test);
  const picker = () => find(node => node.type === "ZonePicker").props;
  const input = () => find(node => node.props?.id === "price-search").props;
  const search = value => input().onChange({ target: { value } });
  const rows = () => nodes(h.flush()).filter(node => node.props?.className?.startsWith("price-row-action"));
  assert.equal(picker().total, 3);
  picker().onChange("chest");
  assert.equal(rows().length, 2);
  search("легені без контрасту");
  assert.equal(rows().length, 1);
  rows()[0].props.onClick();
  find(node => node.props?.["aria-label"] === "Очистити пошук").props.onClick();
  assert.equal(picker().value, "chest");
  assert.equal(rows().length, 2);
  search("коліно");
  assert.equal(rows().length, 0);
  find(node => node.props?.role === "tab" && nodes(node).some(child => child.props?.children === "МРТ")).props.onClick();
  assert.equal(picker().value, "");
  assert.equal(input().value, "");
  assert.equal(picker().total, 2);
  picker().onChange("lower");
  search("МРТ коліна");
  assert.equal(rows().length, 1);
  rows()[0].props.onClick();
  assert.equal(find(node => node.props?.className === "price-cito-filter"), undefined);
  search("");
  assert.equal(picker().value, "lower");
  assert.equal(rows()[0].props["aria-pressed"], true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), [ctId, mriId]);
  const total = catalog.filter(item => [ctId, mriId].includes(item.id)).reduce((sum, item) => sum + item.amount, 0);
  assert.equal(h.checkout().searchParams.get("total"), String(total));
});

test("a large MRI zone shows all its prices, even beyond the general page limit", () => {
  const h = harness({}, officialPriceItems, "mri");
  const rows = () => nodes(h.flush()).filter(node => node.props?.className?.startsWith("price-row-action"));
  const picker = nodes(h.flush()).find(node => node.type === "ZonePicker").props;
  const head = picker.zones.find(zone => zone.id === "head");
  assert.equal(rows().length, 24);
  assert.ok(head.count > 24);
  picker.onChange("head");
  assert.equal(rows().length, head.count);
});

test("a lab CITO filter cannot hide imaging prices when urgent studies are unavailable", () => {
  const study = { id: "official-230-001", category: "ct", categoryLabel: "КТ", name: "КТ голови", amount: 1500 };
  const h = harness({}, [...items, study, { ...study, id: "official-230-002", citoAvailable: true, isActive: false }]);
  const find = test => nodes(h.flush()).find(test);
  const tab = name => find(node => node.props?.role === "tab" && nodes(node).some(child => child.props?.children === name)).props.onClick();
  const cito = () => find(node => node.props?.className?.split(" ").includes("price-cito-filter"));
  cito().props.onClick();
  tab("КТ");
  assert.equal(cito(), undefined);
  assert.equal(find(node => node.type === "ZonePicker").props.total, 1);
  tab("Усі послуги");
  assert.equal(cito().props["aria-pressed"], true);
});

