import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { types } from "@neondatabase/serverless";
import { generateBookingReference } from "../lib/bookingReference.ts";

let bookingEditModule;
function load(path, overrides = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => {
    for (const [suffix, value] of Object.entries(overrides)) if (name.endsWith(suffix)) return value;
    if (name.endsWith("bookingDetails")) return load("../lib/bookingDetails.ts");
    if (name.endsWith("nameCorrections")) return load("../app/prices/nameCorrections.ts");
    if (name.endsWith("adminBookingEdit")) return bookingEditModule ??= load("../lib/adminBookingEdit.ts");
    if (name.endsWith("requestBody")) return load("../lib/requestBody.ts");
    if (name.endsWith("bookingReference")) return { generateBookingReference };
    if (name.endsWith("initializeOnce")) return load("../lib/initializeOnce.ts");
    if (name.endsWith("bookingDateTime")) return load("../app/admin/bookings/bookingDateTime.ts");
    if (name.endsWith("adminBookingStatistics")) return load("../lib/adminBookingStatistics.ts");
    throw new Error(`Unexpected dependency: ${name}`);
  }, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const { getBookingCategory, getBookingKyivDate, parseAdminBookingQuery, selectAdminBookings } =
  load("../lib/adminBookingStatistics.ts");
const { formatBookingComment } = load("../lib/bookingDetails.ts");
const query = (search = "") => parseAdminBookingQuery(new URLSearchParams(search));
const booking = (extra = {}) => ({
  id: "one", reference: "ZR-TEST", patientName: "Тестовий запис", phone: "+380000000001",
  service: "МРТ", doctor: "", comment: "", source: "contacts", status: "new",
  createdAt: "2026-10-16 12:00:00", consentAt: "", consentVersion: "", retentionUntil: "", ...extra,
});
const catalog = [
  { name: "Феритин", category: "anemia", aliases: ["Ferritin"] },
  { name: "Глюкоза", category: "biochemistry" },
  { name: "Холтер ЕКГ (Добове моніторування)", category: "heart" },
  { name: "Дерматоскопія родимок", category: "medical" },
];

test("request sources and service selections classify all dashboard categories", () => {
  for (const [extra, expected] of [
    [{ source: "callback", service: "МРТ", doctor: "Лікар" }, "callback"],
    [{ source: "family-declaration", service: "МРТ" }, "declaration"],
    [{ source: "screening-40", service: "Консультація терапевта", doctor: "Лікар" }, "screening40"],
    [{ source: "legacy", service: "Скринінг здоров’я 40+", doctor: "Лікар" }, "screening40"],
    [{ source: "legacy", service: "Зворотний дзвінок" }, "callback"],
    [{ source: "legacy", service: "Заявка на декларацію із сімейним лікарем" }, "declaration"],
    [{ service: "Консультації лікарів" }, "doctor"],
    [{ service: "Консультація: Пульмонолог і фтизіатр" }, "doctor"],
    [{ service: "Консультація кардіолога після Холтера" }, "doctor"],
    [{ service: "КТ головного мозку" }, "ct"],
    [{ service: "МРТ" }, "mri"],
    [{ service: "ЕХО (УЗД) серця" }, "ultrasound"],
    [{ service: "Холтерівське моніторування ЕКГ" }, "holter"],
    [{ service: "Лабораторні дослідження" }, "laboratory"],
    [{ service: "Дозамовлення аналізів", comment: "Коментар:\nФеритин, ТТГ" }, "laboratory"],
    [{ service: "Ferritin — СІТО" }, "laboratory"],
    [{ service: "Дерматоскопія родимок" }, "other"],
    [{ service: "Допоможіть обрати послугу" }, "other"],
  ]) assert.equal(getBookingCategory(booking(extra), catalog), expected, JSON.stringify(extra));
});

test("screening requests count once, filter separately and can be found by programme category or doctor", () => {
  const records = [
    booking({ id: "screening", source: "screening-40", service: "Скринінг здоров’я 40+", doctor: "Іщук Надія Степанівна" }),
    booking({ id: "consultation", service: "Консультації лікарів", doctor: "Іщук Надія Степанівна" }),
    booking({ id: "declaration", source: "family-declaration", service: "Заявка на декларацію із сімейним лікарем" }),
  ];
  const filtered = selectAdminBookings(records, query("category=screening40&q=іщук"));
  assert.deepEqual(filtered.bookings.map(({ id }) => id), ["screening"]);
  assert.equal(filtered.stats.total, 3);
  assert.deepEqual(filtered.stats.categories.filter(({ count }) => count).map(({ id, count }) => [id, count]),
    [["doctor", 1], ["screening40", 1], ["declaration", 1]]);
  assert.deepEqual(selectAdminBookings(records, query("q=Скринінг+40%2B")).bookings.map(({ id }) => id), ["screening"]);
});

test("patient comment and branch address never override the actual booking category", () => {
  for (const comment of [
    "Передзвоніть після МРТ, аналізів та УЗД, запитаю про декларацію.",
    "Коментар:\nОбрані дослідження:\n• МРТ головного мозку",
    formatBookingComment({ locationComment: "Бажане відділення: вул. Аналізів, 12.", studies: "", total: "", comment: "Зворотний дзвінок, КТ" }),
  ]) assert.equal(getBookingCategory(booking({ service: "Консультації лікарів", doctor: "Тестовий лікар", comment }), catalog), "doctor");
});

test("selected studies replace package summaries, count once and keep mixed requests in Other", () => {
  const grouped = booking({ service: "Комплекс досліджень", comment: formatBookingComment({
    locationComment: "", studies: "Феритин — СІТО | Глюкоза | Доплата СІТО (2 досл.) — 200 ₴",
    total: "800", comment: "Потрібен Холтер?",
  }) });
  const mixed = booking({ id: "two", service: "Феритин | МРТ головного мозку" });
  const result = selectAdminBookings([grouped, mixed], query(), catalog);
  assert.deepEqual(result.bookings.map(({ category }) => category).sort(), ["laboratory", "other"]);
  assert.equal(result.stats.total, 2);
  assert.equal(result.stats.categories.reduce((sum, item) => sum + item.count, 0), 2);
  assert.equal(result.stats.categories.find(({ id }) => id === "laboratory").count, 1);
});

test("calculator studies match Ukrainian apostrophes without changing mixed or manually assigned categories", () => {
  const panel = "Респіраторна панель №1";
  const profile = "Респіраторний профіль домашній (кліщ пір'яний)";
  const items = [panel, profile].map(name => ({ name, category: "allergy" }));
  const saved = studies => booking({ service: "Лабораторні дослідження", comment: formatBookingComment({
    locationComment: "", studies, total: "2700", comment: "",
  }) });
  for (const apostrophe of ["'", "’", "ʼ", "‘", "`"]) {
    const name = profile.replace("'", apostrophe);
    const record = saved([panel, name]);
    const result = selectAdminBookings([record], query("category=laboratory"), items);
    assert.equal(result.total, 1, name);
    assert.equal(result.bookings[0].comment, record.comment);
    assert.equal(selectAdminBookings([record], query("category=other"), items).total, 0);
    assert.equal(getBookingCategory({ ...record, categoryOverride: "ct" }, items), "ct");
    assert.equal(getBookingCategory(saved([name, "МРТ головного мозку"]), items), "other");
  }
});

test("conflicting catalogue aliases and unknown studies never borrow an arbitrary category", () => {
  const ambiguous = [{ name: "Назва", category: "anemia" }, { name: "Назва", category: "ultrasound" }];
  assert.equal(getBookingCategory(booking({ service: "Назва" }), ambiguous), "other");
  assert.equal(getBookingCategory(booking({ service: "Феритин невідомий пакет" }), catalog), "other");
});

test("Kyiv inclusive dates handle UTC legacy, offsets and summer/winter boundaries", () => {
  assert.equal(getBookingKyivDate("2026-10-15 21:00:00"), "2026-10-16");
  assert.equal(getBookingKyivDate("2026-10-16 20:59:59.999999"), "2026-10-16");
  assert.equal(getBookingKyivDate("2026-01-15 22:00:00"), "2026-01-16");
  assert.equal(getBookingKyivDate("2026-01-16T00:00:00+02"), "2026-01-16");
  assert.equal(getBookingKyivDate("not-a-date"), undefined);
  const result = selectAdminBookings([
    booking({ id: "before", createdAt: "2026-10-15 20:59:59" }),
    booking({ id: "start", createdAt: "2026-10-15 21:00:00" }),
    booking({ id: "end", createdAt: "2026-10-16 20:59:59.999999" }),
    booking({ id: "after", createdAt: "2026-10-16 21:00:00" }),
  ], query("from=2026-10-16&to=2026-10-16"));
  assert.equal(result.stats.total, 2);
  assert.deepEqual(result.bookings.map(({ id }) => id), ["end", "start"]);
  // Daylight-saving transitions have 23 and 25 hours, still one calendar day.
  for (const [day, start, end] of [
    ["2026-03-29", "2026-03-28T22:00:00Z", "2026-03-29T20:59:59Z"],
    ["2026-10-25", "2026-10-24T21:00:00Z", "2026-10-25T21:59:59Z"],
  ]) {
    assert.equal(getBookingKyivDate(start), day);
    assert.equal(getBookingKyivDate(end), day);
  }
});

test("filters and pagination do not narrow the date-period summary", () => {
  const records = [
    booking({ id: "a", patientName: "Олена", status: "new", createdAt: "2026-10-16 12:00:00" }),
    booking({ id: "b", patientName: "Олена", status: "confirmed", createdAt: "2026-10-16 13:00:00" }),
    booking({ id: "c", service: "Холтер ЕКГ", status: "cancelled" }),
  ];
  const result = selectAdminBookings(records, query("category=mri&status=confirmed&q=олена&page=99&pageSize=1"));
  assert.equal(result.total, 1);
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(result.bookings[0].id, "b");
  assert.equal(result.stats.total, 3);
  assert.deepEqual(result.stats.statuses, { new: 1, contacted: 0, confirmed: 1, no_answer: 0, closed: 0, cancelled: 1 });
});

test("unanswered calls filter separately without reclassifying historical completed requests", () => {
  const records = [
    booking({ id: "unanswered", status: "no_answer" }),
    booking({ id: "completed", status: "closed" }),
    booking({ id: "new" }),
  ];
  const result = selectAdminBookings(records, query("status=no_answer"));
  assert.deepEqual(result.bookings.map(({ id }) => id), ["unanswered"]);
  assert.equal(result.stats.total, 3);
  assert.equal(result.stats.statuses.no_answer, 1);
  assert.equal(result.stats.statuses.closed, 1);
  assert.equal(Object.values(result.stats.statuses).reduce((sum, count) => sum + count, 0), 3);
  assert.deepEqual(selectAdminBookings(records, query("status=closed")).bookings.map(({ id, status }) => [id, status]),
    [["completed", "closed"]]);
});

test("stable newest ordering normalizes UTC, ISO and offset timestamps", () => {
  const result = selectAdminBookings([
    booking({ id: "old", createdAt: "2026-10-16T13:00:00+03:00" }),
    booking({ id: "a", createdAt: "2026-10-16 12:00:00" }),
    booking({ id: "b", createdAt: "2026-10-16T12:00:00.000000Z" }),
  ], query());
  assert.deepEqual(result.bookings.map(({ id }) => id), ["b", "a", "old"]);
});

test("production Neon timestamps retain bookings in the period and sort newest first", () => {
  const parseTimestamp = types.getTypeParser(1184);
  const records = [
    booking({ id: "z-older", createdAt: parseTimestamp("2026-10-14 14:48:52.251+00") }),
    booking({ id: "a-newest", createdAt: parseTimestamp("2026-10-16 16:59:40+00") }),
    booking({ id: "outside", createdAt: parseTimestamp("2026-09-16 20:59:59+00") }),
  ];
  assert.ok(records.every(({ createdAt }) => createdAt instanceof Date));
  const result = selectAdminBookings(records, query("from=2026-09-17&to=2026-10-16"));
  assert.equal(result.stats.total, 2);
  assert.equal(result.stats.statuses.new, 2);
  assert.deepEqual(result.bookings.map(({ id }) => id), ["a-newest", "z-older"]);
  assert.deepEqual(selectAdminBookings(records, query()).bookings.map(({ id }) => id),
    ["a-newest", "z-older", "outside"]);
  assert.equal(getBookingKyivDate(parseTimestamp("2026-10-15 21:00:00+00")), "2026-10-16");
  assert.equal(getBookingKyivDate(new Date(NaN)), undefined);
});

test("invalid dates, categories and excessive page sizes fail before querying storage", () => {
  for (const params of ["from=2026-02-30", "from=16.10.2026", "from=2026-10-17&to=2026-10-16",
    "category=__proto__", "status=unknown", "page=-1", "page=1.5", "pageSize=101", "pageSize=0",
    `q=${"x".repeat(201)}`]) assert.throws(() => query(params));
  assert.equal(query("category=all&status=all").category, undefined);
  assert.equal(query().pageSize, 25);
});

function isolatedStore() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.function("lower", (value) => value.toLocaleLowerCase("uk-UA"));
  const queries = [];
  const prepare = (sql, values = []) => ({
    bind: (...bound) => prepare(sql, bound),
    all: async () => { queries.push({ sql, values }); return { results: sqlite.prepare(sql).all(...values) }; },
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
  });
  return { sqlite, queries, store: load("../app/api/bookings/bookingStore.ts", { runtimeEnv: { env: { DB: { prepare } } } }) };
}

test("storage counts beyond 250 and fetches full personal data for only the selected page", async () => {
  const fixture = isolatedStore();
  try {
    await fixture.store.ensureBookingsTable();
    const insert = fixture.sqlite.prepare(`INSERT INTO bookings
      (id, reference, patient_name, phone, service, comment, source, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (let index = 0; index < 301; index += 1) insert.run(
      `id-${String(index).padStart(3, "0")}`, `ZR-${index}`, index === 0 ? "Олена 100%_тест" : "Тестова заявка",
      "+380000000001", index === 0 ? "Феритин" : "МРТ", "Коментар:\nЗворотний дзвінок", "contacts",
      index === 0 ? "confirmed" : "new", new Date().toISOString(),
    );
    const result = await fixture.store.listAdminBookings(query("page=13"), catalog);
    assert.equal(await fixture.store.countNewBookings(), 300);
    assert.equal(result.total, 301);
    assert.equal(result.stats.total, 301);
    assert.equal(result.totalPages, 13);
    assert.equal(result.bookings.length, 1);
    assert.equal(result.stats.categories.find(({ id }) => id === "laboratory").count, 1);
    const summaryQuery = fixture.queries.find(({ sql }) => /SELECT id, service, doctor, comment, source,/u.test(sql));
    assert.ok(summaryQuery);
    assert.doesNotMatch(summaryQuery.sql, /patient_name|phone|consent|LIMIT/u);
    const contactQuery = fixture.queries.find(({ sql }) => /WHERE id IN/u.test(sql));
    assert.equal(contactQuery.values.length, 1);

    const search = await fixture.store.listAdminBookings(query("q=ОЛЕНА%20100%25_&status=confirmed"), catalog);
    assert.equal(search.total, 1);
    assert.equal(search.bookings[0].patientName, "Олена 100%_тест");
    assert.equal(search.stats.total, 301);
    assert.equal(search.bookings[0].category, "laboratory");
  } finally { fixture.sqlite.close(); }
});

test("GET authenticates, validates parameters and returns private paginated results", async () => {
  let authorized = false;
  let calls = 0;
  const result = { bookings: [], stats: { total: 0, statuses: {}, categories: [] }, total: 0, page: 1, pageSize: 25, totalPages: 1 };
  const route = load("../app/api/admin/bookings/route.ts", {
    adminAuth: {
      isAuthorizedAdmin: async () => authorized,
      unauthorizedAdminResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    },
    bookingStore: { listAdminBookings: async () => { calls += 1; return result; } },
    priceStore: { listManagedPriceItems: async () => catalog },
    requestBody: { readBoundedJson: async () => ({}) },
  });
  assert.equal((await route.GET(new Request("https://example.invalid/api/admin/bookings"))).status, 401);
  assert.equal(calls, 0);
  authorized = true;
  assert.equal((await route.GET(new Request("https://example.invalid/api/admin/bookings?from=2026-02-30"))).status, 400);
  assert.equal(calls, 0);
  const response = await route.GET(new Request("https://example.invalid/api/admin/bookings"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), result);
});

test("navigation count requires an admin session and returns only a private count", async () => {
  let authorized = false;
  let reads = 0;
  const route = load("../app/api/admin/bookings/new-count/route.ts", {
    adminAuth: {
      isAuthorizedAdmin: async () => authorized,
      unauthorizedAdminResponse: () => new Response(null, { status: 401 }),
    },
    bookingStore: { countNewBookings: async () => { reads += 1; return 4; } },
  });
  const request = new Request("https://example.invalid/api/admin/bookings/new-count");
  assert.equal((await route.GET(request)).status, 401);
  assert.equal(reads, 0);
  authorized = true;
  const response = await route.GET(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { count: 4 });
  assert.equal(reads, 1);
});

test("PATCH authenticates unanswered calls, rejects unknown statuses and preserves legacy completed values", async () => {
  let authorized = false;
  const updates = [];
  const route = load("../app/api/admin/bookings/route.ts", {
    adminAuth: {
      isAuthorizedAdmin: async () => authorized,
      unauthorizedAdminResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    },
    bookingStore: { updateBookingStatus: async (id, status) => { updates.push({ id, status }); return id !== "missing"; } },
    priceStore: { listManagedPriceItems: async () => catalog },
    requestBody: { readBoundedJson: async (request) => request.json() },
  });
  const patch = (status, id = "test-only") => route.PATCH(new Request("https://example.invalid/api/admin/bookings", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }),
  }));
  assert.equal((await patch("no_answer")).status, 401);
  assert.deepEqual(updates, []);
  authorized = true;
  assert.equal((await patch("unknown")).status, 400);
  assert.deepEqual(updates, []);
  const unanswered = await patch("no_answer");
  assert.equal(unanswered.status, 200);
  assert.equal(unanswered.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await unanswered.json(), { success: true });
  assert.equal((await patch("closed")).status, 200);
  assert.deepEqual(updates, [{ id: "test-only", status: "no_answer" }, { id: "test-only", status: "closed" }]);
  assert.equal((await patch("no_answer", "missing")).status, 404);
});

async function editFixture(context, values = {}, prices = catalog) {
  const { sqlite, store } = isolatedStore();
  context.after(() => sqlite.close());
  const { id } = await store.createBooking({
    patientName: "Тестова заявка", phone: "+380000000001", source: "callback",
    service: "Зворотний дзвінок", doctor: "", comment: "  Після 15:00\r\n\r\nУ робочі дні. ", consentVersion: "test", ...values,
  });
  const read = async () => (await store.listAdminBookings(query(), prices)).bookings[0];
  let authorized = true;
  const route = load("../app/api/admin/bookings/route.ts", {
    adminAuth: {
      isAuthorizedAdmin: async () => authorized,
      unauthorizedAdminResponse: () => new Response(null, { status: 401 }),
    },
    bookingStore: store,
    priceStore: { listManagedPriceItems: async () => prices },
  });
  const patch = (body) => route.PATCH(new Request("https://example.invalid/api/admin/bookings", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }),
  }));
  return { id, store, read, patch, route, signOut: () => { authorized = false; } };
}

test("admin filters and category edits recognize public, original and alias names of archived studies", async t => {
  const original = "Группа крові та резус фактор";
  const prices = [{ name: original, category: "general", aliases: ["ABO Rh"], isActive: false }];
  const comment = formatBookingComment({
    locationComment: "", studies: ["Група крові та резус-фактор — CITO", original, "ABO Rh"], total: "600", comment: "",
  });
  const { route, patch, read } = await editFixture(t, { source: "contacts", service: "Лабораторні дослідження", comment }, prices);
  const get = async category => (await route.GET(new Request("https://example.invalid/api/admin/bookings?category=" + category))).json();
  const labs = await get("laboratory");
  assert.equal(labs.total, 1);
  assert.equal(labs.bookings[0].comment, comment);
  assert.equal(labs.stats.categories.find(row => row.id === "laboratory").count, 1);
  assert.equal((await get("other")).total, 0);
  const before = await read();
  assert.equal((await patch({ revision: before.editRevision, edit: { category: "laboratory" } })).status, 200);
  assert.deepEqual(await read(), before, "saving the detected category must not write a manual override");
});

test("reclassifying a callback preserves contact details, the original note and independent status updates", async (t) => {
  const { store, read, patch } = await editFixture(t);
  const before = await read();
  assert.equal(before.category, "callback");
  assert.equal((await patch({ status: "contacted" })).status, 200);
  const response = await patch({ revision: before.editRevision, edit: { category: "mri" } });
  assert.equal(response.status, 200);
  const edited = await read();
  assert.deepEqual(edited, {
    ...before, category: "mri", categoryOverride: "mri", editRevision: before.editRevision + 1, status: "contacted",
  });
  const filtered = await store.listAdminBookings(query("category=mri"), catalog);
  assert.deepEqual(filtered.bookings.map(({ id }) => id), [before.id]);
  assert.equal(filtered.stats.total, 1);
  assert.equal(filtered.stats.categories.find(({ id }) => id === "mri").count, 1);
  assert.equal((await store.listAdminBookings(query("category=callback"), catalog)).total, 0);
  assert.deepEqual(await store.listPopularBookingServices(), []);
});

test("reclassification keeps the submitted study, amount, doctor and branch, and a same-category save is a no-op", async (t) => {
  const location = "м. Рівне, вул. Тестова, 1";
  const { store, read, patch } = await editFixture(t, {
    source: "contacts", service: "КТ головного мозку", doctor: "Тестовий лікар", comment: formatBookingComment({
      locationComment: "Бажане відділення: " + location + ".", studies: "КТ головного мозку", total: "900", comment: "Передзвонити",
    }),
  });
  const before = await read();
  assert.equal(before.category, "ct");
  assert.equal((await patch({ revision: before.editRevision, edit: { category: "ct" } })).status, 200);
  assert.deepEqual(await read(), before);
  assert.equal((await patch({ revision: before.editRevision, edit: { category: "mri" } })).status, 200);
  const edited = await read();
  assert.deepEqual(edited, { ...before, category: "mri", categoryOverride: "mri", editRevision: before.editRevision + 1 });
  assert.deepEqual(await store.listPopularBookingServices(), [{ service: before.service, count: 1 }]);
  assert.equal((await patch({ revision: edited.editRevision, edit: { category: "mri" } })).status, 200);
  assert.deepEqual(await read(), edited);
  assert.equal((await patch({ revision: before.editRevision, edit: { category: "mri" } })).status, 409);
});

test("two administrators editing the same revision cannot overwrite one another", async (t) => {
  const { read, patch } = await editFixture(t);
  const before = await read();
  const edits = [{ category: "mri" }, { category: "ct" }];
  const results = await Promise.all(edits.map(edit => patch({ revision: 0, edit })));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  const saved = await read();
  const winner = edits[results.findIndex(result => result.status === 200)];
  assert.equal(saved.category, winner.category);
  assert.equal(saved.comment, before.comment);
  assert.equal(saved.editRevision, 1);
});

test("the category endpoint rejects every other editable field even with valid values, and requires an admin session", async (t) => {
  const { read, patch, signOut } = await editFixture(t);
  const before = await read();
  for (const edit of [
    { category: "invalid" }, {}, null,
    { category: "mri", phone: "+380000000002" }, { category: "mri", patientName: "Тестове ім’я" },
    { category: "mri", note: "Новий коментар" }, { category: "mri", comment: "" },
    { category: "mri", priceItemId: "official-258-001" }, { category: "mri", priceItemId: null },
    { category: "mri", service: "МРТ головного мозку" }, { category: "mri", status: "confirmed" },
  ]) {
    assert.equal((await patch({ revision: 0, edit })).status, 400, JSON.stringify(edit));
  }
  assert.equal((await patch({ id: "missing", revision: 0, edit: { category: "ct" } })).status, 404);
  signOut();
  assert.equal((await patch({ revision: 0, edit: { category: "ct" } })).status, 401);
  assert.deepEqual(await read(), before);
});
