import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as medicalSearch from "../app/search/medicalSearch.ts";
import * as studySearch from "../app/search/studySearch.ts";
import * as calculator from "../app/prices/calculatorSelection.ts";

const source = readFileSync(new URL("../app/components/HomeSearch.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const items = [
  { id: "bulchak", kind: "doctor", title: "Бульчак Вадим Миколайович", meta: "Уролог" },
  { id: "glucose", kind: "price", title: "Глюкоза", meta: "Біохімія", isLaboratoryAnalysis: true, amount: 140 },
  { id: "ferritin", kind: "price", title: "Феритин", meta: "Біохімія", isLaboratoryAnalysis: true, amount: 300 },
];

// Exercise the component's actual handlers, with isolated storage and viewport events.
function openSearch(t, query, mobile = false) {
  const window = new EventTarget();
  const viewport = Object.assign(new EventTarget(), { height: 720, scale: 1, offsetTop: 0 });
  const media = Object.assign(new EventTarget(), { matches: mobile });
  Object.assign(window, { visualViewport: viewport, matchMedia: () => media, setTimeout() {}, clearTimeout() {} });
  const document = Object.assign(new EventTarget(), { body: { classList: { add() {}, remove() {} }, style: {} } });
  const style = new Map();
  const shell = { bottom: 189, getBoundingClientRect() { return this; } };
  const panel = { style: { setProperty: (key, value) => style.set(key, value) }, scrollTo() {} };
  const state = [], effects = [], nodes = [];
  let index, selection = [];
  function jsx(type, props) {
    if (props.id === "home-search-results") props.ref.current = panel;
    if (props.className?.startsWith("home-search-shell")) props.ref.current = shell;
    nodes.push(props);
    return props;
  }
  const modules = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: {
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = initial;
        return [state[slot], next => { state[slot] = next; }];
      },
      useRef: current => ({ current }), useMemo: fn => fn(), useCallback: fn => fn,
      useEffect: fn => effects.push(fn), useLayoutEffect: fn => effects.push(fn),
    },
    "../prices/calculatorSelection": { ...calculator, readPriceCalculatorSelection: () => selection },
    "../search/medicalSearch": medicalSearch, "../search/studySearch": studySearch,
    "./useModalDialog": { useModalDialog() {} }, "./SiteSettingsProvider": { useSiteSettings: () => ({}) },
    "@/lib/siteSettings": { sitePhoneHref: () => "" }, "../../lib/imageSource": {},
    "./CalculatorSelectionIcon": {}, "./CloseIcon": {}, "next/image": {}, "next/link": {},
  };
  const component = {};
  new Function("exports", "require", "window", "document", "ResizeObserver", outputText)(
    component, id => modules[id], window, document, class { observe() {} disconnect() {} },
  );
  function render() {
    index = nodes.length = effects.length = 0;
    component.HomeSearch({ items });
  }
  function mountEffects() {
    const cleanups = effects.map(effect => effect());
    return () => cleanups.forEach(cleanup => cleanup?.());
  }
  render();
  const unmount = mountEffects();
  nodes.find(node => node.id === "home-search-input").onChange({ target: { value: query } });
  unmount();
  render();
  t.after(mountEffects());
  return {
    window, viewport, shell, style,
    footer: () => nodes.find(node => node.className?.startsWith("home-search-footer")).children,
    pressed: label => nodes.find(node => node["aria-label"]?.includes(label))["aria-pressed"],
    externalUpdate(ids, key = calculator.PRICE_CALCULATOR_STORAGE_KEY) {
      selection = ids;
      window.dispatchEvent(Object.assign(new Event("storage"), { key }));
      render();
    },
  };
}

test("the full price list carries a query only when it matches price items", t => {
  assert.equal(openSearch(t, "Бульчак").footer()[1].href, "/prices");
  assert.equal(openSearch(t, "Глюкоза").footer()[1].href, "/prices?search=" + encodeURIComponent("Глюкоза"));
  assert.equal(openSearch(t, "Аналізи").footer()[1].href, "/prices?category=analyses#price-calculator");
});

test("an open search follows selections, replacements and clearing from another tab", t => {
  const search = openSearch(t, "Аналізи");
  search.externalUpdate(["glucose"]);
  assert.equal(search.pressed("Глюкоза"), true);
  assert.match(search.footer()[0].children, /1 · 140 ₴/);
  search.externalUpdate(["ferritin"]);
  assert.equal(search.pressed("Глюкоза"), false);
  assert.equal(search.pressed("Феритин"), true);
  assert.match(search.footer()[0].children, /1 · 300 ₴/);
  search.externalUpdate([]);
  assert.equal(search.pressed("Феритин"), false);
  assert.ok(search.footer()[1].href);
  search.externalUpdate(["glucose", "ferritin"]);
  assert.match(search.footer()[0].children, /2 · 440 ₴/);
  search.externalUpdate([], null);
  assert.equal(search.pressed("Глюкоза"), false);
  assert.equal(search.pressed("Феритин"), false);
});

test("desktop dropdown accounts for actual field position on scroll and resize", t => {
  const { window, viewport, shell, style } = openSearch(t, "Глюкоза");
  assert.equal(style.get("--search-available-height"), "531px");
  shell.bottom -= 50;
  window.dispatchEvent(new Event("scroll"));
  assert.equal(style.get("--search-available-height"), "581px");
  viewport.height = 610;
  window.dispatchEvent(new Event("resize"));
  assert.equal(style.get("--search-available-height"), "471px");
});

test("mobile results stay in the visible viewport when the keyboard opens", t => {
  const { viewport, style } = openSearch(t, "Глюкоза", true);
  assert.equal(style.get("--search-available-height"), "720px");
  viewport.height = 365;
  viewport.offsetTop = 32;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(style.get("--search-available-height"), "365px");
  assert.equal(style.get("--search-viewport-top"), "32px");
});
