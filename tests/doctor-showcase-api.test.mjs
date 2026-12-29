import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

// Exercise the route, session checks and both stores against an isolated database.
const compiled = new Map();
function load(path, dependencies = {}) {
  if (!compiled.has(path)) {
    const source = readFileSync(new URL("../" + path + ".ts", import.meta.url), "utf8");
    compiled.set(path, ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText);
  }
  const require = (name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error("Unexpected dependency " + name);
  };
  const loaded = { exports: {} };
  new Function("require", "module", "exports", "process", compiled.get(path))(
    require, loaded, loaded.exports, { env: {} },
  );
  return loaded.exports;
}

const session = load("lib/adminSession", { "./adminCookie.ts": load("lib/adminCookie") });
const common = {
  "@/lib/initializeOnce": load("lib/initializeOnce"),
  "@/lib/requestBody": load("lib/requestBody"),
  "@/lib/doctorShowcaseOrder": load("lib/doctorShowcaseOrder"),
  "node:crypto": { createHash },
  "server-only": {},
};

async function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const prepare = (sql, values = []) => ({
    bind: (...bound) => prepare(sql, bound),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: async () => {
      DB.beforeRun?.(sql);
      return { meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } };
    },
  });
  const DB = { prepare, batch: (statements) => Promise.all(statements.map((s) => s.run())) };
  const env = { DB, ADMIN_SESSION_SECRET: "temporary-database-only-test-secret" };
  await session.ensureAdminSecuritySchema(DB);
  const token = await session.createAdminSession(env.ADMIN_SESSION_SECRET, DB);
  const auth = load("app/api/admin/adminAuth", { "@/lib/runtimeEnv": { env }, "@/lib/adminSession": session });
  const catalog = load("app/api/doctors/doctorStore", {
    "../../../lib/initializeOnce": common["@/lib/initializeOnce"],
    "@/lib/runtimeEnv": { env },
    "@/lib/doctorPublication": load("lib/doctorPublication"),
    "@/lib/doctorPricing": load("lib/doctorPricing"),
    "../../doctors/doctorData": load("app/doctors/doctorData"),
  });
  for (const [index, id] of ["a", "b", "c", "hidden"].entries()) {
    await catalog.createDoctor({ id, name: id, specialty: "Уролог", sortOrder: index + 1, isActive: id !== "hidden" });
  }
  const store = load("app/api/doctors/showcaseOrderStore", {
    ...common, "@/lib/runtimeEnv": { env }, "./doctorStore": catalog,
  });
  const route = load("app/api/admin/doctors/showcase-order/route", {
    ...common, "../../adminAuth": auth, "../../../doctors/showcaseOrderStore": store,
  });
  function request(method, body, headers) {
    return route[method](new Request("https://order.test/api/admin/doctors/showcase-order", {
      method,
      headers: {
        "content-type": "application/json", origin: "https://order.test",
        cookie: session.ADMIN_SESSION_COOKIE + "=" + token, ...headers,
      },
      body: JSON.stringify(body),
    }));
  }
  const get = async () => (await request("GET")).json();
  const put = (revision, doctorIds) => request("PUT", { revision, doctorIds });
  return { env, sqlite, catalog, store, request, get, put };
}

const ids = ({ doctors }) => doctors.map((doctor) => doctor.id);

test("saving or resetting the homepage order never changes the catalog", async (t) => {
  const { catalog, get, put, store } = await fixture(t);
  const initial = await get();
  const snapshot = await catalog.listDoctors({ includeInactive: true });
  assert.equal(initial.custom, false);
  assert.deepEqual(ids(initial), ["a", "b", "c"]);
  assert.deepEqual(Object.keys(initial.doctors[0]).sort(), ["id", "name", "photoUrl", "sortOrder", "specialty"]);
  const order = ["c", "a", "b"];
  const saved = await (await put(initial.revision, order)).json();
  assert.equal(saved.custom, true);
  assert.deepEqual(ids(saved), order);
  assert.deepEqual(await get(), saved);
  assert.deepEqual(await store.getDoctorShowcaseOrder(), order);
  assert.deepEqual(await catalog.listDoctors({ includeInactive: true }), snapshot);
  const reset = await (await put(saved.revision, null)).json();
  assert.equal(reset.custom, false);
  assert.deepEqual(ids(reset), ids(initial));
  assert.deepEqual(await store.getDoctorShowcaseOrder(), []);
  assert.equal((await put(initial.revision, order)).status, 409);
  assert.deepEqual(await catalog.listDoctors({ includeInactive: true }), snapshot);
});

test("admin access, origin, body limit and full active permutation are required", async (t) => {
  const { request, get, put } = await fixture(t);
  const { revision } = await get();
  const body = { revision, doctorIds: null };
  assert.equal((await request("GET", undefined, { cookie: "" })).status, 401);
  assert.equal((await request("PUT", body, { cookie: "" })).status, 401);
  assert.equal((await request("PUT", body, { origin: "https://other.test" })).status, 401);
  assert.equal((await request("PUT", body, { "content-type": "text/plain" })).status, 415);
  assert.equal((await put(revision, ["a".repeat(65536)])).status, 413);
  for (const bad of [undefined, "a", [], ["a", "b"], ["a", "a", "b"], ["a", "b", "hidden"], ["a", "b", "c", "d"]]) {
    assert.equal((await put(revision, bad)).status, 400);
  }
  assert.equal((await get()).revision, revision);
});

test("stale simultaneous saves and changes to the active list cannot overwrite newer data", async (t) => {
  const { env, sqlite, store, get, put } = await fixture(t);
  const { revision } = await get();
  const orders = [["c", "a", "b"], ["a", "c", "b"]];
  const results = await Promise.all(orders.map((order) => put(revision, order)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const saved = orders[results.findIndex((r) => r.ok)];
  const next = await get();
  assert.deepEqual(ids(next), saved);
  env.DB.beforeRun = (sql) => {
    if (sql.includes("INSERT INTO doctor_showcase_order")) {
      sqlite.exec("UPDATE doctors SET is_active = 1 - is_active WHERE id IN ('a', 'hidden')");
    }
  };
  assert.equal((await put(next.revision, null)).status, 409);
  env.DB.beforeRun = undefined;
  assert.equal((await put(next.revision, null)).status, 409);
  assert.deepEqual(ids(await get()), [...saved.filter((id) => id !== "a"), "hidden"]);
  assert.deepEqual(await store.getDoctorShowcaseOrder(), saved);
});

test("public reads fall back safely on missing or unreadable storage", async (t) => {
  const { env, sqlite, store } = await fixture(t);
  assert.deepEqual(await store.getDoctorShowcaseOrder(), []);
  sqlite.exec("INSERT INTO doctor_showcase_order VALUES ('home', 'broken', 1)");
  assert.deepEqual(await store.getDoctorShowcaseOrder(), []);
  env.DB = undefined;
  assert.deepEqual(await store.getDoctorShowcaseOrder(), []);
});
