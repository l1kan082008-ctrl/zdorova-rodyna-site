import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as bookingReference from "../lib/bookingReference.ts";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";

// Execute the real component handlers and API route with in-memory boundaries.
// This is not a browser rendering test. No database, credentials or network are used.
function load(path, dependencies = {}, globals = {}, suffix = "") {
  const source = readFileSync(new URL(path, import.meta.url), "utf8") + suffix;
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const loadedModule = { exports: {} };
  const require = (id) => {
    if (!(id in dependencies)) throw new Error(`Unexpected dependency: ${id}`);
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
function text(node) {
  if (Array.isArray(node)) return node.map(text).join(" ");
  return node && typeof node === "object" ? text(node.props?.children) : String(node ?? "");
}

const bookingRequest = load("../lib/bookingRequest.ts", {
  "./locationPolicy": load("../lib/locationPolicy.ts"),
  "../app/prices/priceReferences": load("../app/prices/priceReferences.ts"),
});
const siteSettings = load("../lib/siteSettings.ts");
const screening = load("../lib/screening40.ts");
const bookingDetails = load("../lib/bookingDetails.ts");
const imagingBooking = load("../lib/imagingBooking.ts");
const bookingPricing = load("../lib/bookingPricing.ts", {
  "./bookingDetails": bookingDetails,
  "./imagingBooking": imagingBooking,
  "../app/prices/priceData": { catalogItems: [] },
});
const publicDoctorSpecialties = load("../lib/publicDoctorSpecialties.ts", {
  "../app/doctors/doctorCategories.ts": load("../app/doctors/doctorCategories.ts"),
});
const doctorBookingLocations = load("../lib/doctorBookingLocations.ts", {
  "./doctorBranches": load("../lib/doctorBranches.ts", { "./siteSettings.ts": siteSettings }),
  "./locationPolicy": load("../lib/locationPolicy.ts"),
});
// The picker is a controlled child boundary, not a mocked native select.
// These tests exercise the real dialog handlers using its public props.
const BookingStudySelectBoundary = Symbol("BookingStudySelect");
const priceItems = [
  { id: "ct-head", name: "КТ головного мозку", category: "ct", categoryLabel: "КТ", amount: 1200 },
  { id: "ct-chest", name: "КТ органів грудної клітки", category: "ct", categoryLabel: "КТ", amount: 1400 },
  { id: "mri-head", name: "МРТ головного мозку", category: "mri", categoryLabel: "МРТ", amount: 1900 },
  { id: "mri-knee", name: "МРТ колінного суглоба", category: "mri", categoryLabel: "МРТ", amount: 2100 },
  { id: "ultrasound", name: "УЗД щитоподібної залози", category: "ultrasound", categoryLabel: "УЗД", amount: 500 },
  { id: "doppler", name: "Доплер судин шиї", category: "doppler", categoryLabel: "Доплер", amount: 700 },
  { id: "blood", name: "Загальний аналіз крові", category: "general", categoryLabel: "Аналізи", amount: 250, citoAvailable: true },
];
const locations = [
  { id: "imaging", city: "Рівне", name: "Тестове діагностичне відділення", fullAddress: "Рівне, тестова адреса", services: ["ct", "mri", "ultrasound"] },
  { id: "doctor", city: "Рівне", name: "Тестове консультаційне відділення", fullAddress: "Рівне, друга тестова адреса", services: ["doctors", "laboratory"] },
];

function harness(responseOverride, options = {}) {
  const stored = [], notifications = [], events = [], requests = [], resourceRequests = [], eventVisibility = [];
  let committedTree;
  const storage = new Map();
  const window = {
    dataLayer: options.dataLayer ?? [],
    location: new URL(options.url ?? "http://test.local/contacts?services=КТ&total=4100#booking"),
    history: { state: null, replaceState: (_state, _title, url) => { window.location = new URL(url, window.location); } },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
    dispatchEvent: e => events.push(e), setTimeout: () => 1, clearTimeout: () => {},
  };
  const document = { body: {}, documentElement: { classList: { add() {}, remove() {} } } };
  const originalPush = window.dataLayer.push.bind(window.dataLayer);
  Object.defineProperty(window.dataLayer, "push", { value: event => {
    if (event.event === "form_submit") eventVisibility.push(nodes(committedTree).some(node => node.props?.className === "quick-booking__success"));
    if (event.event === "booking_form_open") assert.ok(nodes(committedTree).some(node => node.props?.role === "dialog"), "opening is emitted only after the dialog commits");
    return originalPush(event);
  } });
  const selection = load("../app/prices/calculatorSelection.ts", {}, { window });
  const selected = options.calculator?.order.items ?? [{ id: "test-ct", cito: true }];
  for (const item of selected) selection.addPriceCalculatorSelection(item.id);
  selection.writePriceCalculatorCitoSelection(selected.filter(item => item.cito).map(item => item.id));
  events.length = 0;
  const loadBookingPriceCatalog = async () => {
    if (options.serverPriceFailure) throw new Error("Isolated price lookup failure");
    return options.serverPriceItems ?? options.priceItems ?? priceItems;
  };
  const route = load("../app/api/bookings/route.ts", {
    "@/lib/visitorTracking": { trackSavedBooking() {} },
    "@/lib/requestBody": load("../lib/requestBody.ts"),
    "@/lib/publicSubmissionSecurity": {
      isSameOriginSubmission: () => true,
      checkPublicSubmissionRateLimit: async () => ({ allowed: true }),
      verifyTurnstileIfConfigured: async () => true,
    },
    "@/lib/bookingReference": bookingReference,
    "./bookingStore": { createBooking: async data => {
      stored.push(data);
      return { id: crypto.randomUUID(), reference: "MC-37642" };
    } },
    "@/lib/bookingNotification": { sendBookingNotification: async data => notifications.push(data) },
    "@/lib/bookingDetails": bookingDetails,
    "@/lib/bookingPricing": {
      applyImagingBookingPrice: input => bookingPricing.applyImagingBookingPrice(input, loadBookingPriceCatalog),
    },
    "@/lib/calculatorBooking": {
      resolveCalculatorBooking: (...args) => load("../lib/calculatorBooking.ts", {
        "./bookingPricing": { loadBookingPriceCatalog },
        "./bookingDetails": bookingDetails,
        "../app/prices/citoPolicy": load("../app/prices/citoPolicy.ts"),
        "../app/prices/analysisCategories": load("../app/prices/analysisCategories.ts"),
      }).resolveCalculatorBooking(...args),
    },
    "@/lib/screening40": screening,
    "../doctors/publicDoctors": {
      getPublicDoctorById: async id => (options.serverDoctors ?? options.doctors ?? []).find(doctor => doctor.id === id) ?? null,
    },
  });
  let release, releasePrices, releaseDoctors, releaseLocations;
  const gate = new Promise(resolve => { release = resolve; });
  const pricesGate = new Promise(resolve => { releasePrices = resolve; });
  const doctorsGate = new Promise(resolve => { releaseDoctors = resolve; });
  const locationsGate = new Promise(resolve => { releaseLocations = resolve; });
  if (!options.deferPrices) releasePrices();
  if (!options.deferDoctors) releaseDoctors();
  if (!options.deferLocations) releaseLocations();
  const fetch = async (url, fetchOptions) => {
    if (url === "/api/locations") {
      resourceRequests.push(url);
      await locationsGate;
      return options.locationsResponse ? options.locationsResponse() : Response.json({ locations: options.locations ?? locations });
    }
    if (url === "/api/doctors" || url.startsWith("/api/doctors?id=")) {
      resourceRequests.push(url);
      await doctorsGate;
      if (options.doctorsResponse) return options.doctorsResponse();
      const doctors = options.doctors ?? [];
      const id = new URL(url, "http://test.local").searchParams.get("id");
      return id ? Response.json({ doctor: doctors.find(doctor => doctor.id === id) ?? null }) : Response.json({ doctors });
    }
    if (url === "/api/public/prices") {
      resourceRequests.push(url);
      await pricesGate;
      return options.pricesResponse ? options.pricesResponse() : Response.json(options.priceItems ?? priceItems);
    }
    assert.equal(url, "/api/bookings", "unexpected network request in isolated component test");
    requests.push(JSON.parse(fetchOptions.body));
    await gate;
    return responseOverride ? responseOverride() : route.POST(new Request("http://test.local/api/bookings", fetchOptions));
  };
  const slots = [], effectSlots = [], pendingEffects = [];
  let cursor = 0;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], v => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect, deps) {
      const i = cursor++;
      const previous = effectSlots[i];
      if (!previous || !deps || deps.some((value, index) => !Object.is(value, previous.deps?.[index]))) {
        pendingEffects.push(() => {
          previous?.cleanup?.();
          effectSlots[i] = { deps, effect, cleanup: effect() };
        });
      }
    },
  };
  const jsx = (type, props) => ({ type, props });
  const analytics = load("../lib/bookingAnalytics.ts", {}, { window });
  const confirmation = load("../app/components/useBookingConfirmation.ts", {
    react, "@/lib/bookingAnalytics": analytics,
  });
  const component = load("../app/components/BookingLauncher.tsx", {
    react, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "react-dom": { createPortal: child => {
      assert.ok(!options.calculator, "embedded checkout must not open another portal");
      return child;
    } },
    "./SiteSettingsProvider": { useSiteSettings: () => siteSettings.defaultSiteSettings },
    "./PublicDoctorSpecialtiesProvider": { usePublicDoctorSpecialties: () => publicDoctorSpecialties.getPublicDoctorCategories(options.publicDoctors ?? []) },
    "@/lib/siteSettings": siteSettings,
    "@/lib/bookingSubmission": load("../lib/bookingSubmission.ts"),
    "@/lib/bookingAnalytics": analytics,
    "./useBookingConfirmation": confirmation,
    "./BookingHoursNotice": {
      BookingHoursNotice: Symbol("BookingHoursNotice"),
      useBookingHours: () => ({ currentHours: options.currentHours ?? null, submittedHours: null, captureSubmissionHours() {} }),
    },
    "@/lib/bookingDetails": load("../lib/bookingDetails.ts"),
    "@/lib/screening40": screening,
    "@/lib/doctorBookingLocations": doctorBookingLocations,
    "./useModalDialog": { useModalDialog: ({ open }) => {
      if (options.calculator) assert.equal(open, false, "the calculator owns the focus trap");
    } },
    "./BookingStudySelect": { BookingStudySelect: BookingStudySelectBoundary },
    "@/lib/imagingBooking": imagingBooking,
    "next/navigation": {}, "next/link": { default: Symbol("Link") }, "./CloseIcon": {}, "./TurnstileField": {},
    "../prices/calculatorSelection": selection, "../../lib/bookingRequest": bookingRequest,
  }, { window, document, fetch, FormData: class { constructor(form) { this.form = form; } get(k) { return this.form[k] ?? null; } } },
  "\nexport { BookingDialog as TestDialog };\n");
  const request = options.calculator ? undefined : new URL(window.location);
  const opening = {};
  let closed = false;
  const render = () => {
    cursor = 0;
    const tree = component.TestDialog({
      request, opening, calculator: options.calculator, sourcePathname: options.sourcePathname,
      onClose: () => { closed = true; },
    });
    committedTree = tree;
    while (pendingEffects.length) pendingEffects.shift()();
    return tree;
  };
  const phoneField = nodes(render()).find(n => n.props?.name === "phone");
  if (!options.calculator?.draft) phoneField.props.onChange({ target: { value: options.phone ?? "0671234567" } });
  const form = { name: options.patientName ?? "ІЗОЛЬОВАНИЙ ТЕСТ", consent: options.consent ?? "on", website: options.website ?? "", comment: options.comment ?? "Не реальна заявка", querySelector: () => ({ focus() {} }), reportValidity: () => options.nativeValid ?? true };
  let clickPrevented = false;
  const event = { preventDefault() { clickPrevented = true; }, currentTarget: { form } };
  const submit = () => nodes(render()).find(n => n.props?.type === "submit").props.onClick(event);
  const nativeSubmit = () => nodes(render()).find(n => n.type === "form").props.onSubmit({ preventDefault() {} });
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); return render(); };
  const dispose = () => effectSlots.forEach(effect => effect?.cleanup?.());
  const replayEffects = () => effectSlots.forEach(slot => { if (slot) { slot.cleanup?.(); slot.cleanup = slot.effect(); } });
  return { render, submit, nativeSubmit, release, releasePrices, releaseDoctors, releaseLocations, flush, dispose, replayEffects, selection, events, stored, notifications, requests, resourceRequests, window, eventVisibility, get conversions() { return window.dataLayer.filter(event => event.event === "form_submit"); }, isClickPrevented: () => clickPrevented, isClosed: () => closed };
}

test("a visible booking dialog emits one opening across rerenders and StrictMode effect replay", context => {
  const h = harness();
  context.after(h.dispose);
  h.render();
  h.replayEffects();
  h.render();
  assert.deepEqual(h.window.dataLayer, [{ event: "booking_form_open", form_type: "appointment" }]);
  assert.deepEqual(h.conversions, []);
  assert.deepEqual(h.requests, []);
});

function launcherHarness(url = "http://test.local/") {
  const listeners = new Map(), timers = new Map();
  const navigations = [];
  const router = { push: href => navigations.push(href) };
  let request = null, mounted = false, cleanup, nextTimer = 0;
  const analyticsEvents = [];
  const window = {
    location: new URL(url),
    history: { state: null, replaceState: (_state, _title, next) => { window.location = new URL(next, window.location); } },
    setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout: id => timers.delete(id),
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener: type => listeners.delete(type),
    dataLayer: analyticsEvents,
  };
  const document = { addEventListener: window.addEventListener, removeEventListener: window.removeEventListener };
  class Element {
    constructor(href, target = "") { this.href = href; this.target = target; }
    closest() { return this; }
    hasAttribute() { return false; }
  }
  const jsx = (type, props, key) => ({ type, props, key });
  const component = load("../app/components/BookingLauncher.tsx", {
    react: {
      useState: () => [request, next => { request = typeof next === "function" ? next(request) : next; }],
      useEffect: effect => { if (!mounted) { mounted = true; cleanup = effect(); } },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-dom": {}, "next/navigation": { usePathname: () => window.location.pathname, useRouter: () => router },
    "next/link": { default: Symbol("Link") },
    "./SiteSettingsProvider": {}, "./PublicDoctorSpecialtiesProvider": {},
    "@/lib/siteSettings": {}, "@/lib/bookingSubmission": {}, "./useBookingConfirmation": {},
    "./BookingHoursNotice": {},
    "@/lib/bookingAnalytics": load("../lib/bookingAnalytics.ts", {}, { window }),
    "@/lib/bookingDetails": {}, "@/lib/doctorBookingLocations": {}, "@/lib/imagingBooking": {},
    "@/lib/screening40": screening,
    "./useModalDialog": {}, "./BookingStudySelect": {}, "./CloseIcon": {}, "./TurnstileField": {},
    "../prices/calculatorSelection": {}, "../../lib/bookingRequest": bookingRequest,
  }, { window, document, Element });
  return {
    render: () => component.BookingLauncher(),
    flushUrl: () => { for (const [id, callback] of timers) { timers.delete(id); callback(); } },
    click: (href, modifiers = {}) => {
      const event = { target: new Element(href, modifiers.target), button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...modifiers };
      listeners.get("click")(event);
      return event;
    },
    navigate: href => { window.location = new URL(href); listeners.get("hashchange")(); },
    dispose: () => cleanup?.(), window, navigations,
  };
}

test("mounting the launcher or activating non-booking/modified links never reports a form opening", context => {
  const h = launcherHarness();
  context.after(h.dispose);
  assert.equal(h.render(), null);
  h.flushUrl();
  for (const [url, modifiers] of [
    ["http://test.local/contacts", {}],
    ["https://other.invalid/contacts#booking", {}],
    ["http://test.local/contacts#booking", { ctrlKey: true }],
    ["http://test.local/contacts#booking", { target: "_blank" }],
  ]) {
    assert.equal(h.click(url, modifiers).defaultPrevented, false);
    assert.equal(h.render(), null);
  }
  assert.deepEqual(h.window.dataLayer, []);
});

test("booking links keep one opening session until the dialog actually closes", context => {
  const h = launcherHarness();
  context.after(h.dispose);
  h.render(); h.flushUrl();
  const firstUrl = "http://test.local/contacts?service=КТ#booking";
  assert.equal(h.click(firstUrl).defaultPrevented, true);
  const first = h.render();
  assert.equal(first.props.request.href, new URL(firstUrl).href);
  h.click("http://test.local/contacts?service=МРТ#booking");
  const changed = h.render();
  assert.equal(changed.props.opening, first.props.opening, "selection changes in an open dialog cannot double count it");
  assert.deepEqual(h.window.dataLayer, [], "a click alone cannot emit before BookingDialog commits");
  changed.props.onClose();
  assert.equal(h.render(), null);
  h.click(firstUrl);
  assert.notEqual(h.render().props.opening, first.props.opening, "reopening is a new session");
});

test("direct booking URLs and hash navigation create sessions only while the dialog is open", context => {
  const h = launcherHarness("http://test.local/contacts?service=КТ#booking");
  context.after(h.dispose);
  assert.equal(h.render(), null);
  h.flushUrl();
  const first = h.render();
  assert.ok(first.props.opening);
  h.navigate("http://test.local/contacts?service=МРТ#booking");
  assert.equal(h.render().props.opening, first.props.opening);
  h.navigate("http://test.local/contacts");
  assert.equal(h.render(), null);
  h.navigate("http://test.local/contacts#booking");
  assert.notEqual(h.render().props.opening, first.props.opening);
});

test("legacy screening booking links open the dedicated programme form without a generic appointment event", context => {
  const url = `http://test.local/contacts?service=${encodeURIComponent("Скринінг здоров’я 40+")}#booking`;
  const direct = launcherHarness(url);
  context.after(direct.dispose);
  direct.render(); direct.flushUrl();
  assert.equal(direct.render(), null);
  assert.deepEqual(direct.navigations, ["/services/screening-40#screening-doctors"]);
  assert.deepEqual(direct.window.dataLayer, []);

  const clicked = launcherHarness();
  context.after(clicked.dispose);
  clicked.render(); clicked.flushUrl();
  assert.equal(clicked.click(url).defaultPrevented, true);
  assert.equal(clicked.render(), null);
  assert.deepEqual(clicked.navigations, ["/services/screening-40#screening-doctors"]);
});

test("screening doctor links open the same preselected dialog on activation and direct navigation", context => {
  const url = bookingUrl({ service: screening.screeningServiceName, doctorId: screening.screeningDoctorIds[1], doctor: "Обрана лікарка" });
  for (const direct of [false, true]) {
    const h = launcherHarness(direct ? url : "http://test.local/doctors");
    context.after(h.dispose);
    h.render(); h.flushUrl();
    if (!direct) assert.equal(h.click(url).defaultPrevented, true);
    const dialog = h.render();
    assert.ok(dialog, "a doctor-specific programme link must open a dialog instead of losing the doctor in a redirect");
    assert.equal(dialog.props.request.searchParams.get("service"), screening.screeningServiceName);
    assert.equal(dialog.props.request.searchParams.get("doctorId"), screening.screeningDoctorIds[1]);
    assert.deepEqual(h.navigations, []);
    assert.deepEqual(h.window.dataLayer, [], "the launcher click alone cannot count a visible form");
  }
});

test("booking phone is invalid before the browser can dispatch submit", context => {
  for (const [phone, expectedValid] of [
    ["", false], ["09877", false], ["098765432", false],
    ["1987654321", false], ["0000000000", false],
    ["0987654321", true], ["+380987654321", true],
  ]) {
    const h = harness(undefined, { phone });
    context.after(h.dispose);
    const input = nodes(h.render()).find(node => node.props?.id === "quick-phone").props;
    assert.equal(input.required, true);
    assert.ok(input.pattern, "tel inputs need a native constraint, not only an onSubmit guard");
    const valid = Boolean(input.value) && new RegExp(`^(?:${input.pattern})$`, "v").test(input.value);
    assert.equal(valid, expectedValid, `browser constraint for ${phone || "empty phone"}`);
  }
});

test("appointment: native constraints block click activation before a request and native submit is inert", async () => {
  const h = harness(undefined, { nativeValid: false });
  await h.submit();
  assert.equal(h.isClickPrevented(), true);
  assert.deepEqual(h.requests, []);
  await h.nativeSubmit();
  assert.deepEqual(h.requests, [], "a submit event must never be the request entry point");
  assert.deepEqual(h.conversions, []);
  assert.deepEqual(h.window.dataLayer, [{ event: "booking_form_open", form_type: "appointment" }]);
});

test("appointment: a synthetic native submit with valid fields cannot start a request", async () => {
  const h = harness();
  await h.nativeSubmit();
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.conversions, []);
});

test("successful booking confirms, clears cart and CITO, and blocks a rapid duplicate submit", async () => {
  const h = harness();
  const pending = h.submit();
  await h.submit();
  assert.equal(h.requests.length, 1);
  assert.deepEqual(h.conversions, [], "no success event before API confirmation");
  assert.equal(nodes(h.render()).find(n => n.props?.type === "submit").props.disabled, true);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"]);
  h.release();
  await pending;
  assert.equal(h.stored.length, 1);
  assert.equal(h.notifications.length, 1);
  assert.equal(h.notifications[0].reference, "MC-37642");
  assert.deepEqual(h.conversions, [], "API confirmation alone cannot emit before the confirmation UI commits");
  assert.match(h.stored[0].comment, /Обрані дослідження:\n• КТ/);
  assert.match(h.stored[0].comment, /4\s?100/);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
  assert.ok(h.events.some(e => e.type === "zdorova-rodyna-price-calculator-changed" && e.detail.length === 0));
  assert.equal(h.window.location.searchParams.has("services"), false);
  assert.equal(h.window.location.searchParams.has("total"), false);
  const result = h.render();
  assert.deepEqual(h.conversions, [{ event: "form_submit", form_type: "appointment" }]);
  assert.deepEqual(h.window.dataLayer, [
    { event: "booking_form_open", form_type: "appointment" },
    { event: "form_submit", form_type: "appointment" },
  ]);
  assert.deepEqual(h.eventVisibility, [true], "the confirmation exists when analytics observes the event");
  assert.equal(h.isClickPrevented(), true, "the native submit default was cancelled before the request");
  h.render();
  assert.equal(h.conversions.length, 1, "a rerender cannot repeat the conversion");
  assert.match(text(result), /Заявку отримано/);
  assert.equal(nodes(result).some(n => n.type === "form"), false);
  nodes(result).find(n => n.type === "button" && text(n) === "Готово").props.onClick();
  assert.equal(h.isClosed(), true);
});

for (const [name, response] of [
  ["server rejection", () => Response.json({ error: "Тестова помилка" }, { status: 500 })],
  ["missing confirmation", () => Response.json({})],
  ["empty confirmation", () => Response.json({ reference: " " })],
  ["malformed confirmation", () => Response.json({ reference: 123 })],
  ["non-JSON response", () => new Response("unavailable")],
  ["network failure", () => { throw new Error("Test network failure"); }],
]) {
  test(`${name} preserves selection, shows an error and permits retry`, async () => {
    const h = harness(response);
    const pending = h.submit(); h.release(); await pending;
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"]);
    assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["test-ct"]);
    const result = h.render();
    assert.ok(nodes(result).some(n => n.props?.role === "alert"));
    assert.equal(nodes(result).find(n => n.props?.type === "submit").props.disabled, false);
    assert.doesNotMatch(text(result), /Заявку отримано/);
    await h.submit();
    assert.equal(h.requests.length, 2);
    assert.equal(h.stored.length, 0);
    assert.deepEqual(h.conversions, []);
  });
}

for (const phone of ["", "067", "067123456", "0000000000"]) {
  test(`invalid phone ${JSON.stringify(phone)} neither submits nor reports a booking`, async () => {
    const h = harness(undefined, { phone });
    await h.submit();
    assert.equal(h.requests.length, 0);
    assert.deepEqual(h.conversions, []);
    assert.deepEqual(h.window.dataLayer, [{ event: "booking_form_open", form_type: "appointment" }]);
    assert.ok(nodes(h.render()).some(n => n.props?.role === "alert"));
  });
}

test("mobile validation reports only the first invalid field and clears the phone warning on edit", context => {
  const h = harness();
  context.after(h.dispose);
  h.window.matchMedia = () => ({ matches: true });
  const phone = () => nodes(h.render()).find(n => n.props?.id === "quick-phone");
  const form = nodes(h.render()).find(n => n.type === "form");
  const input = { focus() {} };
  const currentTarget = { querySelector: () => input };
  let suppressed = 0;
  const invalid = { currentTarget, preventDefault() { suppressed++; }, stopPropagation() {} };
  form.props.onInvalidCapture({ ...invalid, target: input });
  assert.equal(suppressed, 0);
  phone().props.onInvalid({ currentTarget: input, preventDefault() {} });
  form.props.onInvalidCapture({ ...invalid, target: {} });
  assert.equal(suppressed, 1);
  assert.equal(phone().props["aria-invalid"], true);
  phone().props.onChange({ target: { value: "050" } });
  assert.equal(phone().props["aria-invalid"], undefined);
  assert.equal(h.requests.length, 0);
});

test("honeypot decoy confirmation never becomes an analytics conversion", async () => {
  const h = harness(undefined, { website: "https://bot.invalid" });
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.requests.length, 1);
  assert.equal(h.stored.length, 0);
  assert.equal(h.notifications.length, 0);
  assert.deepEqual(h.conversions, []);
  assert.match(text(h.render()), /Заявку отримано/, "keep the honeypot response indistinguishable to bots");
});

test("server validation failure does not report a booking", async () => {
  const h = harness(undefined, { consent: "" });
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored.length, 0);
  assert.deepEqual(h.conversions, []);
  assert.ok(nodes(h.render()).some(n => n.props?.role === "alert"));
});

test("analytics failure cannot turn a saved booking into a visible failure", async () => {
  const h = harness(undefined, { dataLayer: { push() { throw new Error("Third-party error"); } } });
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored.length, 1);
  assert.match(text(h.render()), /Заявку отримано/);
  assert.equal(nodes(h.render()).some(n => n.props?.role === "alert"), false);
});


function serviceControl(tree) {
  return nodes(tree).find(node => (node.type === "select" || node.type === BookingStudySelectBoundary) && node.props.id === "quick-service");
}
function optionValues(select) {
  assert.ok(select, "the native service/location selector must be rendered");
  assert.equal(select.type, "select", "native option assertions must not emulate the custom study picker");
  return nodes(select).filter(node => node.type === "option").map(node => node.props.value ?? text(node));
}
function studyProps(control) {
  assert.ok(control, "the controlled study picker must be rendered");
  assert.equal(control.type, BookingStudySelectBoundary);
  assert.equal(typeof control.props.label, "string");
  assert.ok(control.props.label.trim());
  assert.equal(typeof control.props.onChange, "function");
  return control.props;
}
function bookingUrl(params = {}) {
  const url = new URL("http://test.local/contacts#booking");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.href;
}

test("lab add-ons request existing material without a new appointment or calculator checkout", async context => {
  const service = "Дозамовлення аналізів";
  for (const comment of ["Феритин, ТТГ", ""]) {
    const h = harness(undefined, { url: bookingUrl({ service }), sourcePathname: "/", comment });
    context.after(h.dispose);
    const form = await h.flush();
    assert.equal(text(nodes(form).find(n => n.props?.id === "quick-booking-title")), service);
    assert.match(text(form), /Які аналізи хочете дозамовити/);
    assert.match(text(nodes(form).find(n => n.props?.type === "submit")), /Дозамовити аналізи/);
    assert.doesNotMatch(text(form), /живої черги|порядку черги|Уточнення щодо аналізів|Змінити|Додати коментар/);
    assert.equal(nodes(form).filter(n => n.type === "textarea" && n.props.name === "comment").length, 1);
    assert.equal(nodes(form).some(n => n.type === "select" || n.props?.id === "quick-options"), false);
    assert.deepEqual(h.resourceRequests, []);
    const pending = h.submit();
    h.release();
    await pending;
    assert.equal(h.stored.length, 1);
    assert.equal(h.stored[0].service, service);
    assert.deepEqual(bookingDetails.parseBookingDetails(h.stored[0].comment), { location: "", studies: [], total: "", comment });
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"]);
    assert.match(text(h.render()), /запит на дозамовлення аналізів/);
    assert.doesNotMatch(JSON.stringify(h.window.dataLayer), /Феритин|ТТГ/);
  }
});

test("regular laboratory and calculator inquiries keep their original booking flow", async context => {
  for (const params of [{ service: "Лабораторні дослідження" }, { services: "Феритин", bookingIntent: "lab-inquiry" }]) {
    const h = harness(undefined, { url: bookingUrl(params) });
    context.after(h.dispose);
    const form = await h.flush();
    assert.match(text(form), /Уточнення щодо аналізів/);
    assert.match(text(form), /Надіслати запит/);
    assert.doesNotMatch(text(form), /дозамов/iu);
    assert.ok(nodes(form).some(n => n.props?.id === "quick-location"));
  }
});

test("current and earlier skin removal booking URLs select one service", context => {
  const oldNames = ["Видалення бородавок", "Видалення новоутворень шкіри"];
  const currentName = "Видалення новоутворень";
  for (const requested of [...oldNames, currentName]) {
    const h = harness(undefined, { url: bookingUrl({ service: requested }) });
    context.after(h.dispose);
    const select = serviceControl(h.render());
    assert.equal(select.props.value, currentName);
    const options = optionValues(select);
    assert.equal(options.filter(value => value === currentName).length, 1);
    assert.ok(oldNames.every(name => !options.includes(name)));
  }
});

const screeningDoctor = {
  id: screening.screeningDoctorIds[1], name: "Тестова Лікарка Програми",
  branch: "м. Костопіль, тестова адреса", isActive: true,
};

function screeningOptions(extra = {}) {
  return {
    url: bookingUrl({ service: screening.screeningServiceName, doctorId: screeningDoctor.id, doctor: "Застаріле ім’я з URL" }),
    doctors: [screeningDoctor], ...extra,
  };
}

test("screening dialog submits the selected active doctor and fixed programme contract without calculator or branch contamination", async context => {
  const h = harness(undefined, screeningOptions({
    url: bookingUrl({ service: screening.screeningServiceName, doctorId: screeningDoctor.id,
      doctor: "Застаріле ім’я з URL", services: "СТОРОННЄ ДОСЛІДЖЕННЯ", total: "9999", location: "imaging", bookingCategory: "ct" }),
    patientName: "  Тестова   Олена  Іванівна ", sourcePathname: "/services/ct",
  }));
  context.after(h.dispose);
  const tree = await h.flush();
  assert.ok(text(tree).includes(screening.screeningServiceName));
  assert.ok(text(tree).includes(screeningDoctor.name));
  assert.ok(text(tree).includes(screening.screeningAddress));
  assert.doesNotMatch(text(tree), /Застаріле ім’я|СТОРОННЄ ДОСЛІДЖЕННЯ|9999|Костопіль/u);
  assert.equal(serviceControl(tree), undefined);
  assert.equal(locationControl(tree), undefined);
  assert.equal(nodes(tree).some(node => node.type === "textarea"), false);
  assert.equal(nodes(tree).find(node => node.props?.id === "quick-name").props.placeholder, "П.І.Б.");
  assert.deepEqual(h.resourceRequests, [`/api/doctors?id=${encodeURIComponent(screeningDoctor.id)}`]);
  assert.deepEqual(h.window.dataLayer, [{ event: "booking_form_open", form_type: "screening_40" }]);

  const pending = h.submit();
  await h.submit();
  assert.equal(h.requests.length, 1, "rapid duplicate activation must not create a second programme request");
  assert.equal(h.requests[0].source, "screening-40");
  assert.equal(h.requests[0].consentVersion, "screening-40-v1");
  assert.equal(h.requests[0].service, screening.screeningServiceName);
  assert.equal(h.requests[0].doctorId, screeningDoctor.id);
  assert.equal(h.requests[0].phone, "+380671234567");
  assert.equal(h.requests[0].consent, true);
  assert.deepEqual(h.conversions, []);
  h.release(); await pending;

  assert.equal(h.stored.length, 1);
  assert.equal(h.notifications.length, 1);
  const saved = h.stored[0];
  assert.equal(saved.patientName, "Тестова Олена Іванівна");
  assert.equal(saved.service, screening.screeningServiceName);
  assert.equal(saved.doctor, screeningDoctor.name);
  assert.equal(saved.source, "screening-40");
  assert.equal(saved.consentVersion, "screening-40-v1");
  assert.equal(bookingDetails.parseBookingDetails(saved.comment).location, screening.screeningAddress);
  assert.deepEqual(bookingDetails.parseBookingDetails(saved.comment).studies, []);
  assert.doesNotMatch(JSON.stringify(saved), /Костопіль|СТОРОННЄ ДОСЛІДЖЕННЯ|9999|Застаріле ім’я/u);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["test-ct"]);
  assert.deepEqual(h.events, [], "a programme booking must leave an unrelated calculator untouched");
  assert.deepEqual(h.conversions, [], "success analytics waits for the confirmation UI");
  assert.match(text(h.render()), /Заявку отримано/);
  assert.deepEqual(h.conversions, [{ event: "form_submit", form_type: "screening_40" }]);
  assert.deepEqual(h.eventVisibility, [true]);
  h.render();
  assert.equal(h.conversions.length, 1);
});

test("screening cannot submit before the selected doctor's lookup finishes, then uses the resolved doctor", async context => {
  const h = harness(undefined, screeningOptions({ deferDoctors: true }));
  context.after(h.dispose);
  const waiting = await h.flush();
  assert.equal(nodes(waiting).find(node => node.props?.type === "submit").props.disabled, true);
  await h.submit();
  assert.deepEqual(h.requests, [], "calling a handler directly must not bypass the disabled control");
  assert.deepEqual(h.conversions, []);
  h.releaseDoctors();
  const loaded = await h.flush();
  assert.equal(nodes(loaded).find(node => node.props?.type === "submit").props.disabled, false);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].doctor, screeningDoctor.name);
});

test("screening retries the original doctor after a failed lookup without replacing the selection or reopening analytics", async context => {
  let attempts = 0;
  const h = harness(undefined, screeningOptions({
    doctorsResponse: () => ++attempts === 1
      ? Response.json({}, { status: 503 })
      : Response.json({ doctor: screeningDoctor }),
  }));
  context.after(h.dispose);
  const failed = await h.flush();
  const retry = nodes(failed).find(node => node.type === "button" && text(node) === "Спробувати ще раз");
  assert.ok(retry);
  assert.equal(nodes(failed).find(node => node.props?.type === "submit").props.disabled, true);
  retry.props.onClick();
  const loading = h.render();
  assert.equal(nodes(loading).find(node => node.props?.type === "submit").props.disabled, true);
  assert.match(text(loading), /Завантажуємо дані лікаря/u);
  await h.submit();
  assert.deepEqual(h.requests, []);
  const ready = await h.flush();
  assert.equal(nodes(ready).find(node => node.props?.type === "submit").props.disabled, false);
  assert.ok(text(ready).includes(screeningDoctor.name));
  assert.deepEqual(h.resourceRequests, Array(2).fill(`/api/doctors?id=${encodeURIComponent(screeningDoctor.id)}`));
  assert.deepEqual(h.window.dataLayer, [{ event: "booking_form_open", form_type: "screening_40" }]);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored.length, 1);
  assert.equal(h.stored[0].doctor, screeningDoctor.name);
});

test("screening failed lookup offers the programme picker and closes the dialog before navigating", async context => {
  const h = harness(undefined, screeningOptions({ doctorsResponse: () => Response.json({}, { status: 404 }) }));
  context.after(h.dispose);
  const fallback = nodes(await h.flush()).find(node => node.props?.href === "/services/screening-40#screening-doctors");
  assert.ok(fallback);
  assert.match(text(fallback), /Обрати іншого лікаря/u);
  fallback.props.onClick();
  assert.equal(h.isClosed(), true);
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.conversions, []);
});

for (const [failure, doctorsResponse] of [
  ["server failure", () => Response.json({}, { status: 503 })],
  ["missing doctor", () => Response.json({}, { status: 404 })],
  ["wrong doctor", () => Response.json({ doctor: { ...screeningDoctor, id: screening.screeningDoctorIds[0] } })],
  ["inactive doctor", () => Response.json({ doctor: { ...screeningDoctor, isActive: false } })],
]) {
  test(`screening ${failure} cannot silently substitute another doctor or create a no-preference request`, async context => {
    const h = harness(undefined, screeningOptions({ doctorsResponse }));
    context.after(h.dispose);
    const tree = await h.flush();
    assert.equal(nodes(tree).find(node => node.props?.type === "submit").props.disabled, true);
    assert.doesNotMatch(text(tree), /Застаріле ім’я з URL/u);
    await h.submit();
    assert.deepEqual(h.requests, []);
    assert.deepEqual(h.stored, []);
    assert.deepEqual(h.notifications, []);
    assert.deepEqual(h.conversions, []);
  });
}

test("screening rejects a published doctor outside the programme even when the URL carries a valid-looking name", async context => {
  const doctor = { ...screeningDoctor, id: "unrelated-published-doctor" };
  const h = harness(undefined, screeningOptions({
    url: bookingUrl({ service: screening.screeningServiceName, doctorId: doctor.id, doctor: doctor.name }), doctors: [doctor],
  }));
  context.after(h.dispose);
  const tree = await h.flush();
  assert.equal(nodes(tree).find(node => node.props?.type === "submit").props.disabled, true);
  await h.submit();
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.conversions, []);
});

test("screening requires a full name before sending even if native validation is bypassed", async context => {
  for (const patientName of ["Олена", "Коваль 123"]) {
    const h = harness(undefined, screeningOptions({ patientName }));
    context.after(h.dispose);
    await h.flush();
    await h.submit();
    assert.deepEqual(h.requests, []);
    assert.ok(nodes(h.render()).some(node => node.props?.role === "alert"));
    assert.deepEqual(h.conversions, []);
  }
});

test("screening requires consent and rejects a doctor removed at the server after the form opened", async context => {
  for (const patch of [{ consent: "" }, { serverDoctors: [] }]) {
    const h = harness(undefined, screeningOptions(patch));
    context.after(h.dispose);
    await h.flush();
    const pending = h.submit(); h.release(); await pending;
    assert.equal(h.requests.length, patch.consent === "" ? 0 : 1);
    assert.deepEqual(h.stored, []);
    assert.deepEqual(h.notifications, []);
    assert.deepEqual(h.conversions, []);
    assert.ok(nodes(h.render()).some(node => node.props?.role === "alert"));
  }
});

test("screening server failure keeps the selected doctor and permits retry without a false success", async context => {
  const h = harness(() => Response.json({ error: "Тестова помилка" }, { status: 503 }), screeningOptions());
  context.after(h.dispose);
  await h.flush();
  const pending = h.submit(); h.release(); await pending;
  const tree = h.render();
  assert.ok(text(tree).includes(screeningDoctor.name));
  assert.equal(nodes(tree).find(node => node.props?.type === "submit").props.disabled, false);
  assert.ok(nodes(tree).some(node => node.props?.role === "alert"));
  await h.submit();
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.stored, []);
  assert.deepEqual(h.conversions, []);
});

for (const [category, label, requested, changed, allowed] of [
  ["ct", "КТ", "КТ головного мозку", "КТ органів грудної клітки", ["КТ головного мозку", "КТ органів грудної клітки"]],
  ["mri", "МРТ", "МРТ головного мозку", "МРТ колінного суглоба", ["МРТ головного мозку", "МРТ колінного суглоба"]],
  ["ultrasound", "УЗД", "УЗД щитоподібної залози", "Доплер судин шиї", ["УЗД щитоподібної залози", "Доплер судин шиї"]],
]) {
  test(category + " booking lists only its studies and submits the newly chosen name to the real API handler", async context => {
    const initialPrice = priceItems.find(item => item.name === requested);
    const changedPrice = priceItems.find(item => item.name === changed);
    const h = harness(undefined, { url: bookingUrl({ service: requested, bookingCategory: category, priceItemId: initialPrice.id }) });
    context.after(h.dispose);
    let tree = await h.flush();
    let select = serviceControl(tree);
    assert.equal(select.props.value, requested);
    assert.deepEqual(studyProps(select).options, allowed);
    assert.deepEqual(select.props.ultrasoundItems, category === "ultrasound" ? priceItems : undefined);
    assert.equal(select.props.helpValue, label);
    assert.ok(studyPriceText(tree).includes(initialPrice.amount.toLocaleString("uk-UA")));
    select.props.onChange(changed);
    tree = h.render();
    select = serviceControl(tree);
    assert.equal(select.props.value, changed);
    assert.ok(studyPriceText(tree).includes(changedPrice.amount.toLocaleString("uk-UA")));
    const locationSelect = nodes(tree).find(node => node.props?.id === "quick-location");
    assert.deepEqual(optionValues(locationSelect), ["imaging"], "modality-compatible branch remains available for a name without its prefix");
    const pending = h.submit();
    assert.equal(studyProps(serviceControl(h.render())).disabled, true, "the picker is disabled while the form submits");
    assert.equal(h.requests[0].service, changed);
    assert.equal(h.requests[0].priceItemId, changedPrice.id, "changing the study replaces the URL's initial price item");
    h.release();
    await pending;
    assert.equal(h.stored[0].service, changed);
    assert.equal(h.notifications[0].service, changed);
    assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, `${changedPrice.amount.toLocaleString("uk-UA")} ₴`);
    assert.doesNotMatch(h.stored[0].comment, new RegExp(requested));
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"], "single study booking must not clear the unrelated calculator");
    assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["test-ct"]);
  });
}

test("ultrasound picker combines zone and plain-language search without changing the booked item until selection", async context => {
  const knee = { id: "knee", name: "УЗД колінного суглоба (одного)", category: "ultrasound", amount: 400 };
  const thyroid = priceItems.find(item => item.id === "ultrasound");
  const h = harness(undefined, {
    priceItems: [...priceItems, knee, { ...knee, id: "retired", name: "УЗД плечового суглоба", isActive: false }],
    url: bookingUrl({ bookingCategory: "ultrasound", service: thyroid.name, priceItemId: thyroid.id }),
  });
  context.after(h.dispose);
  const props = studyProps(serviceControl(await h.flush()));
  const slots = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const { BookingStudySelect } = load("../app/components/BookingStudySelect.tsx", {
    react: {
      useState(initial) {
        const i = cursor++;
        return [slots[i] ??= initial, next => { slots[i] = next; }];
      },
      useMemo: fn => fn(),
      useRef: current => ({ current }),
      useEffect() {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "./BookingStudySelect.module.css": { default: {} },
    "@/lib/ultrasoundZones": load("../lib/ultrasoundZones.ts", { "./imagingBooking.ts": imagingBooking }),
  });
  const picker = () => { cursor = 0; return nodes(BookingStudySelect(props)); };
  const zone = () => picker().find(node => node.type === "select");
  const search = () => picker().find(node => node.props.role === "combobox");
  const results = () => picker().filter(node => node.props.role === "option").map(node => text(node.props.children[0]));
  picker().find(node => node.type === "button").props.onClick();
  assert.equal(zone().props.value, "");
  const joints = nodes(zone()).find(node => node.type === "option" && /суглоб/i.test(text(node)));
  zone().props.onChange({ target: { value: joints.props.value } });
  assert.deepEqual(results(), [knee.name]);
  search().props.onChange({ target: { value: "щитовидка" } });
  assert.deepEqual(results(), []);
  zone().props.onChange({ target: { value: "" } });
  assert.deepEqual(results(), [thyroid.name]);
  search().props.onChange({ target: { value: "коліно" } });
  assert.deepEqual(results(), [knee.name]);
  assert.equal(serviceControl(h.render()).props.value, thyroid.name);
  search().props.onKeyDown({ key: "Enter", nativeEvent: {}, preventDefault() {} });
  assert.equal(serviceControl(h.render()).props.value, knee.name);
  const pending = h.submit();
  assert.equal(h.requests[0].priceItemId, knee.id);
  h.release();
  await pending;
});

test("header booking on each modality page inherits the category while an ordinary page stays broad", async context => {
  for (const [category, label] of [["ct", "КТ"], ["mri", "МРТ"], ["ultrasound", "УЗД"]]) {
    const h = harness(undefined, { url: bookingUrl(), sourcePathname: "/services/" + category });
    context.after(h.dispose);
    const select = serviceControl(await h.flush());
    assert.equal(select.props.value, label);
    assert.equal(studyProps(select).helpValue, label);
    const allowed = priceItems.filter(item => item.category === category || (category === "ultrasound" && item.category === "doppler")).map(item => item.name);
    assert.deepEqual(select.props.options, allowed);
    assert.equal(h.resourceRequests.filter(url => url === "/api/public/prices").length, 1);
  }
  const h = harness(undefined, { url: bookingUrl(), sourcePathname: "/about" });
  context.after(h.dispose);
  const select = serviceControl(await h.flush());
  const choices = optionValues(select);
  for (const value of ["МРТ", "КТ", "УЗД", "Лабораторні дослідження", "Консультації лікарів"]) assert.ok(choices.includes(value));
  assert.equal(h.resourceRequests.includes("/api/public/prices"), false);
  select.props.onChange({ target: { value: "Лабораторні дослідження" } });
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].service, "Лабораторні дослідження");
});

function studyPriceText(tree) {
  const price = nodes(tree).find(node => node.props?.className === "quick-booking__hint" && text(node).startsWith("Орієнтовна вартість:"));
  return price ? text(price) : "";
}

test("mobile summary keeps the selected study and verified price through editing without submitting", async context => {
  const item = priceItems[0];
  const h = harness(undefined, {
    url: bookingUrl({ service: item.name, bookingCategory: "ct", priceItemId: item.id, total: "1" }),
    currentHours: { state: "closed", hours: [] },
  });
  context.after(h.dispose);
  const toggle = tree => nodes(tree).find(n => n.props?.["aria-controls"] === "quick-options");
  const summary = tree => nodes(tree).find(n => n.props?.className?.includes("quick-booking__summary"));
  const options = tree => nodes(tree).find(n => n.props?.id === "quick-options");
  const tree = await h.flush();
  assert.ok(text(nodes(tree).find(n => n.props?.id === "quick-booking-description")).includes("Адміністратор зателефонує в робочі години"));
  assert.ok(text(summary(tree)).includes(item.name));
  assert.match(text(summary(tree)), /1\s200\s+₴/u);
  assert.equal(options(tree).props["data-collapsed"], true);
  assert.equal(toggle(tree).props.type, "button");
  toggle(tree).props.onClick();
  const expanded = h.render();
  assert.equal(toggle(expanded).props["aria-expanded"], true);
  assert.equal(options(expanded).props["data-collapsed"], false);
  assert.equal(serviceControl(expanded).props.value, item.name);
  toggle(expanded).props.onClick();
  const collapsed = h.render();
  assert.equal(text(summary(collapsed)), text(summary(tree)));
  assert.equal(nodes(collapsed).filter(n => n.props?.type === "submit").length, 1);
  assert.equal(h.requests.length, 0);
});

test("mobile optional controls never contain the required home visit address", async context => {
  const h = harness(undefined, { url: bookingUrl({ service: "Медсестра додому" }) });
  context.after(h.dispose);
  const tree = await h.flush();
  const address = nodes(tree).find(n => n.props?.id === "quick-address");
  assert.equal(address.props.required, true);
  assert.ok(!nodes(nodes(tree).find(n => n.props?.id === "quick-options")).includes(address));
});

test("single-study price preview ignores a URL total and the saved price comes from the server catalog", async context => {
  const item = priceItems[0];
  const h = harness(undefined, {
    url: bookingUrl({ service: item.name, bookingCategory: "ct", priceItemId: item.id, total: "1" }),
    serverPriceItems: [{ ...item, amount: 1350 }],
  });
  context.after(h.dispose);
  assert.ok(studyPriceText(await h.flush()).includes("1 200"));
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.requests[0].priceItemId, item.id);
  assert.equal(bookingDetails.parseBookingDetails(h.requests[0].comment).total, "1 200 ₴");
  assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, "1 350 ₴");
  assert.equal(bookingDetails.parseBookingDetails(h.notifications[0].comment).total, "1 350 ₴");
});

test("a catalog category and ID preserve pricing for a CT study whose name has no modality prefix", async context => {
  const study = { id: "ct-metastases", category: "ct", categoryLabel: "КТ", name: "Пошук метастазів за призначенням лікаря", amount: 3200 };
  const h = harness(undefined, {
    url: bookingUrl({ service: study.name, bookingCategory: study.category, priceItemId: study.id }),
    priceItems: [study],
  });
  context.after(h.dispose);
  const tree = await h.flush();
  assert.equal(serviceControl(tree).props.helpValue, "КТ");
  assert.deepEqual(studyProps(serviceControl(tree)).options, [study.name]);
  assert.ok(studyPriceText(tree).includes(study.amount.toLocaleString("uk-UA")));
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.requests[0].priceItemId, study.id);
  assert.equal(h.stored[0].service, study.name);
  assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, `${study.amount.toLocaleString("uk-UA")} ₴`);
});

test("generic imaging booking remains available without an invented price", async context => {
  for (const [bookingCategory, service] of [["ct", "КТ"], ["mri", "МРТ"], ["ultrasound", "УЗД"]]) {
    const h = harness(undefined, { url: bookingUrl({ service, bookingCategory, total: "9999" }) });
    context.after(h.dispose);
    assert.equal(studyPriceText(await h.flush()), "");
    const pending = h.submit(); h.release(); await pending;
    assert.equal(h.requests[0].priceItemId, undefined);
    assert.equal(h.stored[0].service, service);
    assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, "");
  }
});

test("unavailable or mismatched requested IDs never borrow another study's price", async context => {
  for (const id of ["missing", "ct-chest", ""]) {
    const h = harness(undefined, { url: bookingUrl({ service: priceItems[0].name, bookingCategory: "ct", priceItemId: id, total: "9999" }) });
    context.after(h.dispose);
    assert.equal(studyPriceText(await h.flush()), "");
    const pending = h.submit(); h.release(); await pending;
    assert.equal(h.requests[0].priceItemId, id);
    assert.equal(h.stored[0].service, priceItems[0].name);
    assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, "");
  }
});

test("ambiguous names need a price item ID, while an explicit zero price remains visible", async context => {
  const first = { ...priceItems[0], amount: 0 };
  const catalog = [first, { ...first, id: "same-name-other-price", amount: 800 }];
  for (const id of [undefined, first.id]) {
    const h = harness(undefined, { url: bookingUrl({ service: first.name, ...(id ? { priceItemId: id } : {}) }), priceItems: catalog });
    context.after(h.dispose);
    const preview = studyPriceText(await h.flush());
    assert.equal(Boolean(preview), Boolean(id));
    if (id) assert.match(preview, /0\s+₴/u);
    const pending = h.submit(); h.release(); await pending;
    assert.equal(h.requests[0].priceItemId, id);
    assert.equal(bookingDetails.parseBookingDetails(h.stored[0].comment).total, id ? "0 ₴" : "");
  }
});

test("an explicitly chosen non-imaging service on a modality page keeps general service booking", async context => {
  const h = harness(undefined, { url: bookingUrl({ service: "Консультації лікарів" }), sourcePathname: "/services/mri" });
  context.after(h.dispose);
  const select = serviceControl(await h.flush());
  assert.equal(select.props.value, "Консультації лікарів");
  assert.ok(optionValues(select).includes("Лабораторні дослідження"));
  assert.equal(h.resourceRequests.includes("/api/public/prices"), false);
});

test("a new public doctor specialty can be booked with compatible branches and reaches the saved request", async context => {
  const h = harness(undefined, {
    url: bookingUrl(),
    publicDoctors: [
      { specialty: "Проктолог-хірург, професор" },
      { specialty: "Нейрохірург", isActive: false },
    ],
  });
  context.after(h.dispose);
  const control = serviceControl(await h.flush());
  const service = "Консультація: Проктолог-хірург";
  assert.ok(optionValues(control).includes(service));
  assert.equal(optionValues(control).includes("Консультація: Нейрохірург"), false);
  control.props.onChange({ target: { value: service } });
  assert.deepEqual(optionValues(locationControl(h.render())), ["doctor"]);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].service, service);
  assert.equal(h.notifications[0].service, service);
  assert.equal(h.resourceRequests.includes("/api/doctors"), false);
});

test("doctor booking preserves the doctor and consultation without fetching or showing a modality selector", async context => {
  const h = harness(undefined, { url: bookingUrl({ doctor: "Тестовий лікар", bookingCategory: "ct" }), sourcePathname: "/services/ct" });
  context.after(h.dispose);
  const tree = await h.flush();
  assert.equal(serviceControl(tree), undefined);
  assert.match(text(tree), /Обраний лікар.*Тестовий лікар/);
  assert.equal(h.resourceRequests.includes("/api/public/prices"), false);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].doctor, "Тестовий лікар");
  assert.equal(h.stored[0].service, "Консультації лікарів");
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["test-ct"]);
});

function locationControl(tree) {
  return nodes(tree).find(node => node.props?.id === "quick-location");
}

test("a doctor's two assigned branches are the only choices and the chosen address reaches the saved booking", async context => {
  const doctor = { id: "doctor-two", name: "Тестовий лікар", branch: locations.map(location => location.fullAddress).join("\n") };
  const unrelated = { id: "unrelated", city: "Рівне", name: "Інше відділення", fullAddress: "Рівне, стороння адреса", services: ["doctors"] };
  const h = harness(undefined, {
    url: bookingUrl({ doctorId: doctor.id, doctor: doctor.name, location: unrelated.id }),
    doctors: [doctor], locations: [...locations, unrelated],
  });
  context.after(h.dispose);
  let tree = await h.flush();
  assert.deepEqual(optionValues(locationControl(tree)), ["", "imaging", "doctor"]);
  assert.equal(locationControl(tree).props.value, "", "a stale URL cannot select an unrelated branch");
  locationControl(tree).props.onChange({ target: { value: "imaging" } });
  tree = h.render();
  assert.equal(locationControl(tree).props.value, "imaging", "doctor assignment permits a real branch regardless of broad service flags");
  const pending = h.submit(); h.release(); await pending;
  assert.match(h.stored[0].comment, /Бажане відділення:\nРівне, тестова адреса/);
  assert.doesNotMatch(h.stored[0].comment, /стороння адреса|друга тестова адреса/);
  assert.equal(h.stored[0].doctor, doctor.name);
  assert.deepEqual(h.conversions, []);
  h.render();
  assert.deepEqual(h.conversions, [{ event: "form_submit", form_type: "appointment" }]);
});

test("doctorId uses the current doctor's name and branches even when the old link name differs", async context => {
  const doctor = { id: "stable-id", name: "Оновлене прізвище лікаря", branch: locations[0].fullAddress };
  const h = harness(undefined, { url: bookingUrl({ doctorId: doctor.id, doctor: "Старе прізвище", bookingCategory: "ct" }), doctors: [doctor], sourcePathname: "/services/ct" });
  context.after(h.dispose);
  const tree = await h.flush();
  assert.match(text(tree), /Оновлене прізвище лікаря/);
  assert.doesNotMatch(text(tree), /Старе прізвище/);
  assert.deepEqual(optionValues(locationControl(tree)), ["imaging"]);
  assert.equal(locationControl(tree).props.value, "imaging");
  assert.equal(h.resourceRequests.includes("/api/public/prices"), false);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].doctor, doctor.name);
});

test("legacy doctor-name links resolve unique names to the same assigned branches", async context => {
  const doctor = { id: "legacy-name", name: "Тестовий Лікар", branch: locations[0].fullAddress };
  const h = harness(undefined, { url: bookingUrl({ doctor: "  тестовий   лікар  " }), doctors: [doctor] });
  context.after(h.dispose);
  const tree = await h.flush();
  assert.deepEqual(optionValues(locationControl(tree)), ["imaging"]);
  assert.ok(h.resourceRequests.includes("/api/doctors"));
});

for (const resource of ["Doctors", "Locations"]) {
  test(`while ${resource.toLowerCase()} load, no unrelated branch can be selected or sent`, async context => {
    const doctor = { id: "slow-doctor", name: "Тестовий лікар", branch: locations[0].fullAddress };
    const h = harness(undefined, { url: bookingUrl({ doctor: doctor.name, doctorId: doctor.id, location: "doctor" }), doctors: [doctor], [`defer${resource}`]: true });
    context.after(h.dispose);
    const waiting = locationControl(await h.flush());
    assert.equal(waiting.props.disabled, true);
    assert.equal(waiting.props.value, "");
    assert.equal(optionValues(waiting).includes("doctor"), false);
    const pending = h.submit(); h.release(); await pending;
    assert.match(h.stored[0].comment, /Допоможіть обрати відділення/);
    assert.doesNotMatch(h.stored[0].comment, /друга тестова адреса/);
    h[`release${resource}`]();
  });
}

test("finishing a delayed doctor lookup selects only that doctor's single verified branch", async context => {
  const doctor = { id: "slow-doctor", name: "Тестовий лікар", branch: locations[0].fullAddress };
  const h = harness(undefined, { url: bookingUrl({ doctor: doctor.name, doctorId: doctor.id, location: "doctor" }), doctors: [doctor], deferDoctors: true });
  context.after(h.dispose);
  assert.deepEqual(optionValues(locationControl(await h.flush())), [""]);
  h.releaseDoctors();
  const loaded = locationControl(await h.flush());
  assert.equal(loaded.props.disabled, false);
  assert.deepEqual(optionValues(loaded), ["imaging"]);
  assert.equal(loaded.props.value, "imaging");
});

for (const [failure, doctorsResponse] of [
  ["server error", () => Response.json({}, { status: 503 })],
  ["network failure", () => { throw new Error("isolated doctor failure"); }],
  ["missing doctor", () => Response.json({}, { status: 404 })],
  ["malformed response", () => Response.json({ doctors: [] })],
  ["wrong doctor ID", () => Response.json({ doctor: { id: "another-id", name: "Інший лікар", branch: locations[1].fullAddress } })],
  ["inactive doctor", () => Response.json({ doctor: { id: "requested", name: "Тестовий лікар", branch: locations[1].fullAddress, isActive: false } })],
]) {
  test(`doctor lookup ${failure} offers administrator help without unrelated branch choices`, async context => {
    const h = harness(undefined, { url: bookingUrl({ doctor: "Тестовий лікар", doctorId: "requested", location: "doctor" }), doctorsResponse });
    context.after(h.dispose);
    const selector = locationControl(await h.flush());
    assert.deepEqual(optionValues(selector), [""]);
    assert.match(text(selector), /Адміністратор допоможе обрати/);
    const pending = h.submit(); h.release(); await pending;
    assert.match(h.stored[0].comment, /Допоможіть обрати відділення/);
    assert.doesNotMatch(h.stored[0].comment, /тестова адреса/);
  });
}

test("unassigned doctors and unknown legacy names keep consultation choices without falsely preselecting one", async context => {
  for (const doctors of [[], [{ id: "unassigned", name: "Тестовий лікар", branch: "" }]]) {
    const h = harness(undefined, { url: bookingUrl({ doctor: "Тестовий лікар" }), doctors });
    context.after(h.dispose);
    const selector = locationControl(await h.flush());
    assert.deepEqual(optionValues(selector), ["", "doctor"]);
    assert.equal(selector.props.value, "");
    const pending = h.submit(); h.release(); await pending;
    assert.match(h.stored[0].comment, /Допоможіть обрати відділення/);
  }
});

test("an unmatched saved doctor address remains verbatim, requires an explicit choice, and is never guessed", async context => {
  const address = "м. Рівне, вул. Давня, 99, каб. 4";
  const doctor = { id: "legacy-address", name: "Тестовий лікар", branch: address };
  const h = harness(undefined, { url: bookingUrl({ doctorId: doctor.id, doctor: doctor.name }), doctors: [doctor] });
  context.after(h.dispose);
  const selector = locationControl(await h.flush());
  assert.deepEqual(optionValues(selector), ["", `doctor-address:${address}`]);
  assert.match(text(selector), /вул\. Давня, 99, каб\. 4 · уточнити адресу/);
  assert.equal(selector.props.value, "");
  selector.props.onChange({ target: { value: `doctor-address:${address}` } });
  const pending = h.submit(); h.release(); await pending;
  assert.ok(h.stored[0].comment.includes(`Бажане відділення:\n${address}.`));
});

test("known information-only branches stay excluded instead of becoming unknown-address options", async context => {
  const informationOnly = { ...locations[1], id: "brody-zaliznychna-37b", city: "Броди", fullAddress: "м. Броди, вул. Залізнична, 37-Б" };
  const doctor = { id: "info-doctor", name: "Тестовий лікар", branch: `${informationOnly.fullAddress}\n${locations[0].fullAddress}` };
  const h = harness(undefined, { url: bookingUrl({ doctorId: doctor.id, doctor: doctor.name }), doctors: [doctor], locations: [...locations, informationOnly] });
  context.after(h.dispose);
  assert.deepEqual(optionValues(locationControl(await h.flush())), ["imaging"]);
});

test("information-only town addresses remain excluded when the public API intentionally omits that branch", () => {
  assert.deepEqual(doctorBookingLocations.assignedDoctorBookingLocations("м. Броди, вул. Залізнична, 37-Б", locations), []);
});

test("an explicit historical Стельмаха address resolves only to its known, unique current branch", () => {
  const location = { ...locations[1], id: "stelmakha-18m", city: "Рівне", address: "вул. Володимира Стельмаха, 18-М", fullAddress: "м. Рівне, вул. Володимира Стельмаха (Курчатова), 18-М" };
  for (const address of ["вул. Стельмаха, 18-М", "м. Рівне, вул. Стельмаха, 18-М", location.address, location.fullAddress]) {
    const resolved = doctorBookingLocations.assignedDoctorBookingLocations(address, [...locations, location]);
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].id, location.id);
    assert.equal(resolved[0].fullAddress, location.fullAddress);
    assert.equal(resolved[0].requiresConfirmation, false);
  }
  const foreignBranch = { ...location, id: "other-town", city: "Костопіль" };
  const unresolved = doctorBookingLocations.assignedDoctorBookingLocations("вул. Стельмаха, 18-М", [foreignBranch]);
  assert.equal(unresolved[0].fullAddress, "вул. Стельмаха, 18-М");
  assert.equal(unresolved[0].requiresConfirmation, true);
});

test("two locations sharing an address cannot cause an arbitrary branch match", () => {
  const address = "вул. Спільна, 1";
  const ambiguous = locations.map(location => ({ ...location, address }));
  const resolved = doctorBookingLocations.assignedDoctorBookingLocations(address, ambiguous);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].fullAddress, address);
  assert.equal(resolved[0].requiresConfirmation, true);
});

test("duplicate legacy doctor names do not combine different doctors' branches", async context => {
  const doctors = locations.map((location, index) => ({ id: `duplicate-${index}`, name: "Тестовий лікар", branch: location.fullAddress }));
  const h = harness(undefined, { url: bookingUrl({ doctor: "Тестовий лікар" }), doctors });
  context.after(h.dispose);
  assert.deepEqual(optionValues(locationControl(await h.flush())), [""]);
});

const pricesUrl = "http://test.local/prices";
function embeddedCheckout(laboratoryOnly = false) {
  const items = [
    ...(laboratoryOnly ? [] : [{ ...priceItems.find(item => item.id === "ct-head"), cito: false, turnaround: "1 дн." }]),
    { ...priceItems.find(item => item.id === "blood"), cito: true, turnaround: "2 год." },
  ];
  const studies = [
    ...items.map(item => item.cito ? `${item.name} — CITO` : item.name),
    "Доплата CITO (1 досл., до 2 годин) — 200 ₴",
  ].join(" | ");
  return {
    order: { items, studies, laboratoryOnly, citoSurcharge: 200, total: laboratoryOnly ? 450 : 1650 },
    draft: null,
    pending: false,
    onPendingChange(pending) { this.pending = pending; },
    onBack() { assert.fail("submitting an order must not go back to the calculator"); },
  };
}

test("embedded calculator submits mixed studies and CITO once on the prices page", async context => {
  const calculator = embeddedCheckout();
  const h = harness(undefined, { url: pricesUrl, calculator, comment: "Після 12 години" });
  context.after(h.dispose);
  const form = await h.flush();
  assert.equal(form.props.role, "dialog");
  assert.equal(nodes(form).filter(node => node.props?.role === "dialog").length, 1);
  assert.equal(serviceControl(form), undefined);
  assert.deepEqual(h.resourceRequests, [], "a mixed order must not reload options for a single study");
  const summary = nodes(form).find(node => node.props?.order === calculator.order);
  const renderedSummary = summary.type(summary.props);
  assert.equal(renderedSummary.props["data-clarity-mask"], "true");
  assert.match(text(renderedSummary), /1\s?650/);
  assert.match(text(renderedSummary), /Доплата CITO\s+200/);
  assert.equal(nodes(renderedSummary).filter(n => n.type === "li").length, 3);
  h.replayEffects();
  const pending = h.submit();
  await h.submit();
  assert.equal(h.requests.length, 1);
  assert.equal(calculator.pending, true);
  const controls = nodes(h.render());
  assert.equal(controls.find(n => n.props?.type === "submit").props.disabled, true);
  assert.equal(controls.find(n => n.props?.className === "calculator-booking__back").props.disabled, true);
  assert.equal(h.window.location.href, pricesUrl);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["ct-head", "blood"]);
  assert.deepEqual(h.conversions, []);
  h.release();
  await pending;
  assert.equal(calculator.pending, false);
  assert.equal(h.stored.length, 1);
  assert.equal(h.stored[0].service, "Комплекс досліджень");
  assert.equal(h.stored[0].source, "contacts");
  assert.equal(h.stored[0].consentVersion, "contacts-v1");
  assert.equal(h.notifications.length, 1);
  assert.equal(h.notifications[0].comment, h.stored[0].comment);
  const details = bookingDetails.parseBookingDetails(h.stored[0].comment);
  assert.deepEqual(details.studies, calculator.order.studies.split(" | "));
  assert.match(details.total, /^1\s?650 ₴$/);
  assert.equal(details.comment, "Після 12 години");
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), []);
  assert.deepEqual(h.conversions, []);
  const success = h.render();
  assert.match(text(success), /Заявку отримано/);
  assert.deepEqual(h.eventVisibility, [true]);
  assert.deepEqual(h.window.dataLayer, [
    { event: "booking_form_open", form_type: "appointment" },
    { event: "form_submit", form_type: "appointment" },
  ]);
  nodes(success).find(n => n.type === "button" && text(n) === "Готово").props.onClick();
  assert.equal(h.isClosed(), true);
  assert.equal(h.window.location.href, pricesUrl);
});

test("embedded laboratory-only checkout remains a lab inquiry and preserves the CITO surcharge", async context => {
  const calculator = embeddedCheckout(true);
  const h = harness(undefined, { url: pricesUrl, calculator });
  context.after(h.dispose);
  const form = await h.flush();
  assert.deepEqual(h.resourceRequests, ["/api/locations"]);
  assert.match(text(nodes(form).find(n => n.props?.type === "submit")), /Надіслати запит/);
  assert.doesNotMatch(text(form), /дозамов/iu);
  const pending = h.submit();
  h.release();
  await pending;
  assert.equal(h.stored[0].service, "Лабораторні дослідження");
  const details = bookingDetails.parseBookingDetails(h.stored[0].comment);
  assert.deepEqual(details.studies, calculator.order.studies.split(" | "));
  assert.equal(details.location, "Рівне, друга тестова адреса");
  assert.equal(details.total, "450 ₴");
  assert.match(text(h.render()), /без попереднього запису/);
  assert.equal(h.window.location.href, pricesUrl);
});

test("embedded checkout opened on an MRI page keeps the mixed order and total", async context => {
  const calculator = embeddedCheckout();
  const url = "http://test.local/services/mri";
  const h = harness(undefined, { url, sourcePathname: "/services/mri", calculator });
  context.after(h.dispose);
  const form = await h.flush();
  assert.equal(serviceControl(form), undefined);
  assert.deepEqual(h.resourceRequests, []);
  const pending = h.submit();
  h.release();
  await pending;
  const details = bookingDetails.parseBookingDetails(h.stored[0].comment);
  assert.deepEqual(details.studies, calculator.order.studies.split(" | "));
  assert.match(details.total, /^1\s?650 ₴$/);
  assert.equal(h.window.location.href, url);
});

test("checkout refuses a stale basket even if the storage event has not arrived", async context => {
  const calculator = embeddedCheckout();
  const h = harness(undefined, { url: pricesUrl, calculator });
  context.after(h.dispose);
  await h.flush();
  h.selection.addPriceCalculatorSelection("new-item");
  await h.submit();
  assert.equal(h.requests.length, 0);
  assert.match(text(h.render()), /Список послуг змінився/);
  h.selection.removePriceCalculatorSelection("new-item");
  h.selection.writePriceCalculatorCitoSelection([]);
  await h.submit();
  assert.equal(h.requests.length, 0);
  calculator.selectionChanged = true;
  const changed = h.render();
  assert.match(text(changed), /Переглянути зміни/);
  assert.ok(!nodes(changed).some(node => node.props?.type === "submit"));
  calculator.selectionEmpty = true;
  assert.match(text(h.render()), /Кошик порожній/);
});

test("successful checkout preserves additions and changed CITO from a second tab during submit", async context => {
  const calculator = embeddedCheckout();
  const h = harness(undefined, { url: pricesUrl, calculator });
  context.after(h.dispose);
  await h.flush();
  const pending = h.submit();
  h.selection.savePriceCalculatorSelection(["ct-head", "blood", "new-item"], ["new-item"]);
  h.release();
  await pending;
  assert.equal(h.stored.length, 1);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["blood", "new-item"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["new-item"]);
  assert.match(text(h.render()), /Заявку отримано/);
});

test("returning to the calculator keeps a draft without submitting or pre-accepting consent", async context => {
  const calculator = embeddedCheckout();
  calculator.onBack = draft => { calculator.draft = draft; };
  const h = harness(undefined, { url: pricesUrl, calculator, phone: "0671112233" });
  context.after(h.dispose);
  const controls = nodes(await h.flush());
  controls.find(n => n.type === "form").props.ref.current = { name: "Тест", comment: "Уранці", consent: "on" };
  controls.find(n => n.props?.className === "calculator-booking__back").props.onClick();
  assert.deepEqual(calculator.draft, { name: "Тест", phone: "067 111 22 33", comment: "Уранці", locationId: "" });
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.conversions, []);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["ct-head", "blood"]);
  const reopened = harness(undefined, { url: pricesUrl, calculator });
  context.after(reopened.dispose);
  const fields = nodes(await reopened.flush());
  const field = name => fields.find(n => n.props?.name === name).props;
  assert.equal(field("name").defaultValue, "Тест");
  assert.equal(field("phone").value, "067 111 22 33");
  assert.equal(field("comment").defaultValue, "Уранці");
  assert.ok(!field("consent").checked && !field("consent").defaultChecked);
});

test("failed embedded checkout keeps the selected studies, CITO and form available for retry", async context => {
  const calculator = embeddedCheckout();
  const h = harness(() => Response.json({ error: "Спробуйте пізніше" }, { status: 503 }), { url: pricesUrl, calculator });
  context.after(h.dispose);
  await h.flush();
  const pending = h.submit();
  h.release();
  await pending;
  const retry = h.render();
  assert.match(text(retry), /Спробуйте пізніше/);
  assert.equal(nodes(retry).find(n => n.props?.type === "submit").props.disabled, false);
  assert.equal(calculator.pending, false);
  assert.equal(h.isClosed(), false);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["ct-head", "blood"]);
  assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["blood"]);
  assert.deepEqual(h.conversions, []);
  assert.equal(h.window.location.href, pricesUrl);
});

test("calculator booking retains its study bundle even when a modality context is present", async context => {
  const h = harness(undefined, { url: bookingUrl({ services: "КТ головного мозку | МРТ колінного суглоба", total: "3300", bookingCategory: "ct" }), sourcePathname: "/services/ct" });
  context.after(h.dispose);
  assert.equal(serviceControl(await h.flush()), undefined);
  assert.equal(h.resourceRequests.includes("/api/public/prices"), false);
  const pending = h.submit(); h.release(); await pending;
  assert.equal(h.stored[0].service, "Комплекс досліджень");
  assert.match(h.stored[0].comment, /• КТ головного мозку\n• МРТ колінного суглоба/);
  assert.match(h.stored[0].comment, /3\s?300/);
  assert.deepEqual(h.selection.readPriceCalculatorSelection(), []);
});

test("while modality studies load the requested study is preserved and unrelated services never appear", async context => {
  const requested = "МРТ головного мозку";
  const h = harness(undefined, { url: bookingUrl({ service: requested }), deferPrices: true });
  context.after(h.dispose);
  const initial = await h.flush();
  const select = serviceControl(initial);
  assert.equal(select.props.value, requested);
  assert.equal(studyProps(select).loading, true);
  assert.deepEqual(select.props.options, []);
  assert.equal(select.props.helpValue, "МРТ");
  assert.equal(studyPriceText(initial), "", "do not guess a price before the catalog arrives");
  h.releasePrices();
  const loaded = serviceControl(await h.flush());
  assert.equal(loaded.props.value, requested);
  assert.equal(studyProps(loaded).loading, false);
  assert.deepEqual(loaded.props.options, ["МРТ головного мозку", "МРТ колінного суглоба"]);
});

for (const [name, response] of [
  ["HTTP error", () => Response.json({ error: "Isolated prices failure" }, { status: 503 })],
  ["network failure", () => { throw new Error("Isolated prices network failure"); }],
  ["malformed catalog", () => Response.json({ items: priceItems })],
  ["malformed catalog entry", () => Response.json([null])],
  ["malformed study name", () => Response.json([{ ...priceItems[0], name: null }])],
  ["malformed study amount", () => Response.json([{ ...priceItems[0], amount: "1200" }])],
  ["empty catalog", () => Response.json([])],
]) {
  test(name + " never broadens the scoped study selector or discards the requested study", async context => {
    const requested = "КТ головного мозку";
    const h = harness(undefined, { url: bookingUrl({ service: requested }), pricesResponse: response });
    context.after(h.dispose);
    const tree = await h.flush();
    const select = serviceControl(tree);
    assert.equal(select.props.value, requested);
    assert.equal(studyProps(select).loading, false);
    assert.deepEqual(select.props.options, []);
    assert.equal(select.props.helpValue, "КТ");
    assert.equal(studyPriceText(tree), "", "failed catalog lookups must not display a price");
    const pending = h.submit(); h.release(); await pending;
    assert.equal(h.stored[0].service, requested);
    assert.equal(bookingDetails.parseBookingDetails(h.requests[0].comment).total, "");
  });
}

test("retrying a failed study catalog loads only the original modality and keeps the selected study", async context => {
  let attempt = 0;
  const requested = "МРТ головного мозку";
  const h = harness(undefined, {
    url: bookingUrl({ service: requested }),
    pricesResponse: () => ++attempt === 1 ? Response.json({}, { status: 503 }) : Response.json(priceItems),
  });
  context.after(h.dispose);
  const errorTree = await h.flush();
  const retry = nodes(errorTree).find(node => node.type === "button" && text(node) === "Спробувати ще раз");
  assert.ok(retry);
  assert.equal(retry.props.type, "button");
  retry.props.onClick();
  h.render();
  const recovered = await h.flush();
  assert.equal(serviceControl(recovered).props.value, requested);
  assert.deepEqual(studyProps(serviceControl(recovered)).options, ["МРТ головного мозку", "МРТ колінного суглоба"]);
  assert.equal(h.resourceRequests.filter(url => url === "/api/public/prices").length, 2);
  assert.equal(nodes(recovered).some(node => node.type === "button" && text(node) === "Спробувати ще раз"), false);
});

const longAllergyIds = ["official-249-006", "rivne-20260909-2-418-item"];
const longPanelIds = ["official-253-043", "official-253-037", "official-253-022", "official-253-009", "official-253-008"];

for (const [label, ids, total] of [
  ["two respiratory studies", longAllergyIds, 2700],
  ["five panels", longPanelIds, 15515],
]) {
  test(`calculator submits ${label} without charging their names against the comment limit`, async context => {
    const calculator = embeddedCheckout(true);
    const items = ids.map(id => officialPriceItems.find(item => item.id === id));
    const studies = items.map(item => item.name).join(" | ");
    calculator.order = { items, studies, laboratoryOnly: true, citoSurcharge: 0, total };
    const h = harness(undefined, { url: pricesUrl, calculator, serverPriceItems: officialPriceItems, comment: "" });
    context.after(h.dispose);
    await h.flush();
    const pending = h.submit();
    h.release();
    await pending;
    assert.equal(h.requests.length, 1);
    assert.deepEqual(h.requests[0].calculator.ids, ids);
    assert.equal(h.requests[0].comment, "");
    assert.ok(!JSON.stringify(h.requests[0]).includes(items[0].name));
    assert.equal(h.stored.length, 1);
    assert.ok(h.stored[0].comment.length > 1200);
    assert.equal(h.notifications[0].comment, h.stored[0].comment);
    const details = bookingDetails.parseBookingDetails(h.stored[0].comment);
    assert.deepEqual(details.studies, items.map(item => item.name));
    assert.equal(details.total, `${total.toLocaleString("uk-UA")} ₴`);
    assert.equal(details.comment, "");
  });
}

test("calculator rebuilds CITO only from the verified catalogue, keeping multiline patient text separate", async context => {
  const calculator = embeddedCheckout(true);
  const ids = [...longAllergyIds, "official-231-001", "official-231-002", "official-231-003"];
  const items = ids.map(id => officialPriceItems.find(item => item.id === id));
  const total = items.reduce((sum, item) => sum + item.amount, 250);
  const selected = items.map((item, index) => ({ ...item, name: "Застаріла назва", cito: index >= 2 }));
  calculator.order = { items: selected, studies: "Застаріла назва", laboratoryOnly: true, citoSurcharge: 250, total };
  const comment = "Прошу передзвонити\n\nОбрані дослідження:\n• МРТ\n\nОрієнтовна сума: 1 ₴.".padEnd(700, "а");
  const h = harness(undefined, { url: pricesUrl, calculator, comment, serverPriceItems: officialPriceItems });
  context.after(h.dispose);
  await h.flush();
  const pending = h.submit();
  h.release();
  await pending;
  assert.equal(h.stored.length, 1);
  assert.equal(h.notifications[0].comment, h.stored[0].comment);
  const details = bookingDetails.parseBookingDetails(h.stored[0].comment);
  assert.deepEqual(details.studies, [
    ...items.map((item, index) => index >= 2 ? item.name + " — CITO" : item.name),
    "Доплата CITO (3 досл., до 2 годин) — 250 ₴",
  ]);
  assert.equal(details.total, `${total.toLocaleString("uk-UA")} ₴`);
  assert.equal(details.comment, comment);
});

test("calculator never confirms an incomplete or outdated selection", async context => {
  for (const options of [
    { serverPriceItems: [] },
    { serverPriceItems: [{ ...priceItems.at(-1), isActive: false }] },
    { serverPriceItems: [{ ...priceItems.at(-1), citoAvailable: false }] },
    { serverPriceItems: [{ ...priceItems.at(-1), amount: 260 }] },
    { serverPriceFailure: true },
  ]) {
    const calculator = embeddedCheckout(true);
    const h = harness(undefined, { url: pricesUrl, calculator, ...options });
    context.after(h.dispose);
    await h.flush();
    const pending = h.submit();
    h.release();
    await pending;
    assert.equal(h.requests.length, 1);
    assert.equal(h.stored.length, 0);
    assert.equal(h.notifications.length, 0);
    assert.deepEqual(h.selection.readPriceCalculatorSelection(), ["blood"]);
    assert.deepEqual(h.selection.readPriceCalculatorCitoSelection(), ["blood"]);
    assert.match(text(h.render()), /Перелік послуг або ціни змінилися|Не вдалося перевірити вартість/);
  }
});
