import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as session from "../lib/adminSession.ts";
import { isSameOriginSubmission } from "../lib/requestOrigin.ts";

function load(path, deps, environment = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("require", "exports", "process", "console", outputText)(name => {
    assert.ok(Object.hasOwn(deps, name), `Unexpected dependency: ${name}`);
    return deps[name];
  }, exports, { env: environment }, { warn() {} });
  return exports;
}

const origin = "https://site.test";
function request(headers = {}) {
  return new Request(origin + "/api/visit", { method: "POST", headers: { origin, ...headers } });
}

function setup(options = {}) {
  const writes = [], deferred = [];
  const clock = { getKyivToday: () => options.date ?? "2026-12-17" };
  const tracking = load("../lib/visitorTracking.ts", {
    "node:crypto": crypto,
    "next/server": { after: task => deferred.push(task) },
    "../app/admin/bookings/bookingDateRange": clock,
    "./adminSession": session,
    "./runtimeEnv": { env: { ADMIN_SESSION_SECRET: "isolated-test-visitor-signing-key" } },
    "./trafficStore": { recordVisitorDay: async (...args) => {
      if (options.offline) throw new Error("offline");
      writes.push(args);
    } },
  }, { VERCEL_ENV: options.environment ?? "production" });
  const { POST } = load("../app/api/visit/route.ts", {
    "@/lib/publicSubmissionSecurity": {
      isSameOriginSubmission,
      checkPublicSubmissionRateLimit: async (_, config) => {
        assert.equal(config.scope, "new-visitor");
        return { configured: true, allowed: !options.limited };
      },
    },
    "@/lib/visitorTracking": tracking,
    "../../admin/bookings/bookingDateRange": clock,
  });
  return { POST, ...tracking, writes, deferred };
}

test("signed visits reuse a hash across days and only the server can mark a conversion", async () => {
  const options = {};
  const h = setup(options);
  const first = await h.POST(new Request(origin + "/api/visit", {
    method: "POST", headers: { origin }, body: '{"converted":true,"visitor":"forged"}',
  }));
  assert.equal(first.status, 204);
  const setCookie = first.headers.get("set-cookie");
  assert.match(setCookie, /Path=\/; HttpOnly; Secure; SameSite=Lax/);
  const cookie = setCookie.split(";")[0];
  const hash = h.writes[0][0];
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.ok(!cookie.includes(hash));
  assert.equal((await h.POST(request({ cookie }))).headers.get("set-cookie"), null);
  assert.deepEqual(h.writes, [[hash, "2026-12-17", false]]);
  options.date = "2026-12-18";
  const second = await h.POST(request({ cookie }));
  assert.deepEqual(h.writes[1], [hash, "2026-12-18", false]);
  h.trackSavedBooking(request({ cookie: second.headers.get("set-cookie").split(";")[0] }));
  assert.equal(h.writes.length, 2);
  options.date = "2026-12-19";
  await h.deferred[0]();
  assert.deepEqual(h.writes[2], [hash, "2026-12-18", true]);
});

test("no visits for cross-site requests, admin sessions, previews, privacy signals or known crawlers", async () => {
  const h = setup();
  assert.equal((await h.POST(request({ origin: "https://other.test" }))).status, 403);
  for (const headers of [{ "sec-gpc": "1" }, { dnt: "1" }, { "user-agent": "Googlebot/2.1" },
    { cookie: session.ADMIN_SESSION_COOKIE + "=test" }]) {
    assert.equal((await h.POST(request(headers))).headers.get("set-cookie"), null);
  }
  assert.equal(h.writes.length, 0);
  assert.equal((await setup({ environment: "preview" }).POST(request())).headers.get("set-cookie"), null);
  assert.equal((await setup({ limited: true }).POST(request())).status, 429);
});

test("tampered, missing and opted-out cookies are skipped and an outage cannot break a booking", async () => {
  const options = {};
  const h = setup(options);
  const cookie = (await h.POST(request())).headers.get("set-cookie").split(";")[0];
  h.trackSavedBooking(request({ cookie: cookie.replace("2026-12-17", "2026-12-16") }));
  h.trackSavedBooking(request());
  h.trackSavedBooking(request({ cookie, dnt: "1" }));
  assert.equal(h.deferred.length, 0);
  options.offline = true;
  assert.equal((await h.POST(request())).status, 503);
  h.trackSavedBooking(request({ cookie }));
  await assert.doesNotReject(h.deferred[0]());
  assert.equal(h.writes.length, 1);
});

test("the report is private, verifies authorization before querying and fails closed", async () => {
  let authorized = false;
  let reads = 0;
  const { GET } = load("../app/api/admin/traffic/route.ts", {
    "../adminAuth": {
      isAuthorizedAdmin: async () => authorized,
      unauthorizedAdminResponse: () => new Response(null, { status: 401 }),
    },
    "@/lib/trafficStore": { getTrafficReport: async () => {
      if (++reads > 1) throw new Error("private error");
      return { periods: {} };
    } },
  });
  const req = new Request(origin + "/api/admin/traffic");
  assert.equal((await GET(req)).status, 401);
  assert.equal(reads, 0);
  authorized = true;
  const report = await GET(req);
  assert.match(report.headers.get("cache-control"), /private, no-store/);
  assert.deepEqual(await report.json(), { periods: {} });
  const unavailable = await GET(req);
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /private error/);
});
