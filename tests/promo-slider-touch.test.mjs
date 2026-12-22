import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as promoData from "../app/components/promoData.ts";
import * as holidayHours from "../app/components/holidayHours.ts";

const { outputText } = ts.transpileModule(readFileSync(new URL("../app/components/PromoSlider.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

// Drive the actual track handlers with touch events, without fetching banners or running autoplay.
function swipe({ lostOnTrack = false, dx = -150, dy = 0 } = {}) {
  const state = [];
  let cursor = 0, track, dots;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
      return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
    },
    useRef: current => ({ current }), useEffect() {}, useCallback: fn => fn, useMemo: fn => fn(),
  };
  const jsx = (_, props) => {
    if (props.className === "promo-track") track = props;
    if (props.className === "promo-pagination") dots = props.children;
    return props;
  };
  const deps = {
    react, "react/jsx-runtime": { jsx, jsxs: jsx }, "next/link": { default: "a" },
    "./promoData": promoData, "./holidayHours": holidayHours, "../../lib/responsiveBackground": {},
  };
  const exports = {};
  new Function("require", "exports", "window", "document", "HTMLElement", "HTMLSelectElement", outputText)(
    id => deps[id], exports, { matchMedia: () => ({ matches: false }) }, { activeElement: null }, class {}, class {},
  );
  const render = () => { cursor = 0; exports.PromoSlider({ initialHolidayHours: true }); };
  render();
  const rail = {
    getBoundingClientRect: () => ({ width: 360, left: -360 }),
    parentElement: { getBoundingClientRect: () => ({ left: 0 }) },
    setPointerCapture() {}, hasPointerCapture: () => false,
  };
  const child = { tagName: "H2" };
  const touch = { pointerType: "touch", pointerId: 7, isPrimary: true, button: 0,
    target: child, currentTarget: rail, clientX: 180, clientY: 100, preventDefault() {} };
  track.onPointerDown(touch);
  track.onPointerMove({ ...touch, clientX: 180 + dx / 5, clientY: 100 + dy / 5 });
  // On touch the child loses its implicit capture when the track takes over.
  track.onLostPointerCapture({ ...touch, target: lostOnTrack ? rail : child });
  const end = { ...touch, target: rail, clientX: 180 + dx, clientY: 100 + dy };
  track.onPointerMove(end);
  track.onPointerUp(end);
  render();
  return { selected: dots.findIndex(dot => dot["aria-current"] === "true"), count: dots.length, slides: track.children };
}

test("a touch swipe starting on banner content survives the capture handoff in both directions", () => {
  assert.equal(swipe().selected, 1);
  const backwards = swipe({ dx: 150 });
  assert.equal(backwards.selected, backwards.count - 1);
});

test("losing the track's own capture or scrolling vertically does not switch banners", () => {
  assert.equal(swipe({ lostOnTrack: true }).selected, 0);
  assert.equal(swipe({ dx: 18, dy: 150 }).selected, 0);
});

test("both loop clones accept the next swipe while their duplicated controls stay inert", () => {
  const { slides } = swipe();
  for (const clone of [slides[0], slides.at(-1)]) {
    assert.equal(clone["aria-hidden"], true);
    assert.ok(!clone.inert);
    assert.equal(clone.children.find(child => child.className === "promo-copy").inert, true);
  }
});
