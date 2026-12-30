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

function harness(seed = {}, catalog = items, initialCategory = "all", storageError = "") {
  const storage = new Map(Object.entries(seed));
  const window = new EventTarget();
  const timers = new Map();
  let timerId = 0;
  Object.assign(window, {
    location: new URL("http://test.local/prices"), scrollY: 672,
    localStorage: {
      getItem(key) {
        if (storageError === "SecurityError") throw new DOMException("Storage disabled", storageError);
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (storageError) throw new DOMException("Write failed", storageError);
        storage.set(key, value);
      },
      removeItem(key) {
        if (storageError === "SecurityError") throw new DOMException("Storage disabled", storageError);
        storage.delete(key);
      },
    },
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => callback(),
    scrollTo() { assert.fail("The calculator must preserve the current scroll position"); },
  });
  const document = {
    body: { style: Object.freeze({}) },
    documentElement: { style: Object.freeze({}) },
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
    "react-dom": { createPortal: (child, host) => ({ ...child, host }) },
    "../components/BookingLauncher": { BookingDialog: "BookingDialog" },
    "../components/CloseIcon": {}, "./PriceCategoryIcon": {},
    "../components/CalculatorSelectionIcon": { CalculatorSelectionIcon: "CalculatorSelectionIcon" },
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
  const booking = () => nodes(flush()).find(node => node.type === "BookingDialog")?.props;
  const openCalculator = () => {
    window.dispatchEvent(new Event(selection.PRICE_CALCULATOR_OPEN_EVENT));
    flush();
  };
  flush();
  return {
    selection, announcements, flush, body: document.body, openCalculator, booking,
    otherTab(ids, citoIds = []) {
      for (const [key, list] of [[selection.PRICE_CALCULATOR_CITO_STORAGE_KEY, citoIds], [selection.PRICE_CALCULATOR_STORAGE_KEY, ids]]) {
        const newValue = list.length ? JSON.stringify(list) : null;
        if (newValue === null) storage.delete(key);
        else storage.set(key, newValue);
        window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
        flush();
      }
    },
    enabled: id => citoSwitch(id).props["aria-checked"],
    toggleCito(id) { citoSwitch(id).props.onClick(); flush(); },
    toggleItem(id) {
      nodes(row(id)).find(node => node.props?.className?.split(" ").includes("price-row-action")).props.onClick();
      flush();
    },
    checkout() {
      if (!nodes(flush()).some(node => node.props?.role === "dialog")) openCalculator();
      const actions = nodes(tree).find(node => node.props?.className === "calculator-total-actions");
      const action = nodes(actions).find(node => node.props?.className === "book-button");
      assert.equal(action.type, "button");
      action.props.onClick();
      const step = booking();
      assert.ok(step?.calculator, "the calculator must render its own booking step");
      assert.equal(window.location.href, "http://test.local/prices");
      return step.calculator.order;
    },
  };
}

for (const error of ["SecurityError", "QuotaExceededError"]) {
  test("calculator keeps a usable in-tab selection after " + error, () => {
    const h = harness({}, items, "all", error);
    h.selection.addPriceCalculatorSelection("study-a");
    h.flush();
    h.toggleCito("study-b");
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a", "study-b"]);
    assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["study-b"]);
    assert.equal(h.checkout().total, 900);
    h.selection.clearPriceCalculatorSelection();
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
    assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
  });
}

test("external edits flag the checkout for review and keep the draft and actual CITO", () => {
  const h = harness();
  h.toggleItem("study-a");
  h.checkout();
  assert.equal(h.booking().calculator.selectionChanged, false);
  h.otherTab(["study-a"], ["study-a"]);
  assert.equal(h.booking().calculator.selectionChanged, true);
  h.otherTab(["study-a", "study-b"], ["study-a", "study-b"]);
  assert.equal(h.booking().calculator.selectionChanged, true);
  const draft = { name: "Тест", phone: "0671234567", comment: "Деталі", locationId: "" };
  h.booking().calculator.onBack(draft);
  const updated = h.checkout();
  assert.deepEqual(updated.items.map(item => item.id), ["study-a", "study-b"]);
  assert.ok(updated.items.every(item => item.cito));
  assert.deepEqual(h.booking().calculator.draft, draft);
  assert.equal(h.booking().calculator.selectionChanged, false);
  h.otherTab([]);
  assert.equal(h.booking().calculator.selectionEmpty, true);
  assert.equal(h.booking().calculator.selectionChanged, true);
});

test("an external clear closes an open cart without leaving a 0 UAH action or echoing writes", () => {
  const h = harness();
  h.toggleItem("study-a");
  h.openCalculator();
  const dialog = () => nodes(h.flush()).find(node => node.props?.role === "dialog");
  assert.ok(dialog());
  const count = h.announcements.length;
  h.otherTab([]);
  assert.equal(dialog(), undefined);
  h.otherTab(["study-b"]);
  assert.equal(dialog(), undefined);
  assert.equal(h.announcements.length, count);
  assert.equal(h.checkout().total, 400);
});

test("CITO empty results explain how to remove the filter and keep the search query", () => {
  const study = { id: "mri-spine", category: "mri", categoryLabel: "МРТ", name: "МРТ шийного відділу хребта без контрасту", amount: 1500 };
  const h = harness({}, [...items, study]);
  const find = predicate => nodes(h.flush()).find(predicate)?.props;
  find(node => node.props?.className === "price-cito-filter").onClick();
  const search = () => find(node => node.props?.id === "price-search");
  search().onChange({target:{value:"МРТ спини"}});
  assert.ok(find(node => node.props?.className === "price-search-empty"));
  find(node => node.type === "button" && node.props?.children === "Вимкнути CITO").onClick();
  assert.equal(search().value, "МРТ спини");
  assert.ok(find(node => node.props?.["aria-label"]?.startsWith("Додати МРТ шийного")));
});

test("editing a pinned search reveals the first results only when they are above the field", () => {
  const h = harness();
  const input = () => nodes(h.flush()).find(node => node.props?.id === "price-search").props;
  const table = nodes(h.flush()).find(node => node.props?.role === "tabpanel").props;
  let top = 180;
  const scrolls = [];
  input().ref.current = { getBoundingClientRect: () => ({ bottom: 148 }), focus() {} };
  table.ref.current = {
    getBoundingClientRect: () => ({ top }),
    scrollIntoView(options) { scrolls.push(options); top = 160; },
  };
  const search = value => input().onChange({ target: { value } });
  search("досл");
  assert.equal(scrolls.length, 0);
  top = -4200;
  search("дослі");
  search("дослід");
  assert.deepEqual(scrolls, [{ block: "start", behavior: "instant" }]);
  top = -800;
  nodes(h.flush()).find(node => node.props?.className === "price-search-clear").props.onClick();
  assert.equal(input().value, "");
  assert.equal(scrolls.length, 2);
});

test("the review bar shows a grammatical count and updates its total including CITO", () => {
  const h = harness();
  const bar = () => nodes(h.flush()).find(node => node.props?.className === "calculator-bar-copy");
  const text = tag => [nodes(bar()).find(node => node.type === tag).props.children].flat().join("");
  assert.equal(bar(), undefined);
  h.toggleItem("study-a");
  assert.equal(text("span"), "Обрано 1 послугу");
  assert.equal(text("strong"), "300 ₴");
  h.toggleCito("study-b");
  assert.equal(text("span"), "Обрано 2 послуги");
  assert.equal(text("strong"), "900 ₴");
  const review = nodes(h.flush()).find(node => node.props?.["aria-haspopup"] === "dialog");
  assert.equal(review.props.children, "Переглянути");
  review.props.onClick();
  assert.ok(nodes(h.flush()).some(node => node.props?.role === "dialog"));
});

test("the fixed summary stays outside the blurred catalog when opening and closing the calculator", () => {
  const h = harness();
  h.toggleItem("study-a");
  const summary = () => nodes(h.flush()).find(node => node.props?.role === "region" && node.props["aria-label"] === "Обрані послуги");
  const dialog = () => nodes(h.flush()).find(node => node.props?.role === "dialog");
  assert.equal(summary().host, h.body);
  nodes(summary()).find(node => node.props?.["aria-haspopup"] === "dialog").props.onClick();
  assert.equal(summary().host, h.body);
  nodes(dialog()).find(node => node.props?.["aria-label"] === "Закрити калькулятор").props.onClick();
  assert.equal(dialog(), undefined);
  assert.equal(summary().host, h.body);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a"]);
});

test("price groups keep rows inert while closing and restore the selection on reopening", () => {
  const h = harness();
  const find = name => nodes(h.flush()).find(node => node.props?.className === name).props;
  const head = () => find("medical-price-group-head");
  const panel = () => find("price-disclosure");
  h.toggleCito("study-a");
  assert.equal(head()["aria-controls"], panel().id);
  head().onClick();
  assert.equal(head()["aria-expanded"], false);
  assert.equal(panel().inert, true);
  assert.equal(nodes(panel().children).filter(node => node.type === "article").length, 2);
  head().onClick();
  assert.equal(panel().inert, false);
  assert.equal(head()["aria-expanded"], true);
  assert.equal(h.enabled("study-a"), true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a"]);
});

test("first CITO click selects the study and retains CITO through self-announcement", () => {
  const h = harness();
  h.toggleCito("study-a");
  assert.equal(h.enabled("study-a"), true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["study-a"]);
  assert.deepEqual(h.announcements.at(-1), { ids: ["study-a"], citoIds: ["study-a"] });
  const checkout = h.checkout();
  assert.equal(checkout.total, 500);
  assert.equal(checkout.citoSurcharge, 200);
  assert.equal(checkout.laboratoryOnly, true);
  assert.equal(checkout.items[0].cito, true);
  assert.match(checkout.studies, /Дослідження А — CITO \| Доплата CITO .*200/);
});

test("going back edits the same cart and closing checkout leaves the studies for a new visit", () => {
  const ct = { id: "ct", name: "КТ голови", category: "ct", categoryLabel: "КТ", amount: 1500 };
  const h = harness({ "zdorova-rodyna-price-calculator-v1": '["study-a","ct"]' }, [...items, ct]);
  const mixed = h.checkout();
  assert.equal(mixed.laboratoryOnly, false);
  assert.equal(mixed.total, 1800);
  assert.equal(mixed.studies, "Дослідження А | КТ голови");
  const draft = { name: "Тест", phone: "0671234567", comment: "Уточнити час", locationId: "" };
  h.booking().calculator.onBack(draft);
  assert.equal(h.booking(), undefined);
  const dialog = nodes(h.flush()).find(node => node.props?.role === "dialog");
  nodes(dialog).find(node => node.props?.["aria-label"] === "Видалити КТ голови").props.onClick();
  const lab = h.checkout();
  assert.equal(lab.laboratoryOnly, true);
  assert.equal(lab.total, 300);
  assert.deepEqual(h.booking().calculator.draft, draft);
  h.booking().onClose();
  assert.equal(h.booking(), undefined);
  assert.ok(!nodes(h.flush()).some(node => node.props?.role === "dialog"));
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["study-a"]);
  h.openCalculator();
  assert.equal(h.booking(), undefined);
  assert.equal(h.checkout().total, 300);
  assert.ok(!h.booking().calculator.draft, "a closed form must not keep the patient's details");
});

test("clearing the cart after submission keeps the booking confirmation mounted until dismissal", () => {
  const h = harness();
  h.toggleCito("study-a");
  const order = h.checkout();
  const opening = h.booking().opening;
  const pending = h.booking().calculator.onPendingChange;
  pending(true);
  h.booking().onClose();
  assert.equal(h.booking()?.opening, opening, "do not dismiss a pending request");
  h.selection.clearPriceCalculatorSelection();
  pending(false);
  assert.equal(h.booking().opening, opening);
  assert.equal(h.booking().calculator.order, order);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
  assert.ok(!nodes(h.flush()).some(node => node.props?.["aria-label"] === "Обрані послуги"));
  h.booking().onClose();
  assert.equal(h.booking(), undefined);
  h.openCalculator();
  assert.ok(!nodes(h.flush()).some(node => node.props?.role === "dialog"));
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
  assert.equal(h.checkout().total, 500);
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
  assert.equal(h.checkout().total, total);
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

