import assert from "node:assert/strict";
import test from "node:test";
import { applyDoctorShowcaseOrder, moveShowcaseDoctor } from "../lib/doctorShowcaseOrder.ts";

const catalog = Object.freeze([{ id: "a" }, { id: "b", isActive: false }, { id: "c" }, { id: "d" }]);
const ids = (doctors) => doctors.map(({ id }) => id);

test("home order ignores inactive, removed and duplicate entries and appends newcomers", () => {
  assert.deepEqual(ids(applyDoctorShowcaseOrder(catalog, ["d", "b", "x", "d"])), ["d", "a", "c"]);
  assert.deepEqual(ids(applyDoctorShowcaseOrder(catalog, [])), ["a", "c", "d"]);
  assert.deepEqual(ids(catalog), ["a", "b", "c", "d"]);
});

test("moves use the final position in both directions without changing the original list", () => {
  const home = Object.freeze(applyDoctorShowcaseOrder(catalog, []));
  const lastFirst = moveShowcaseDoctor(home, 2, 0);
  assert.deepEqual(ids(lastFirst), ["d", "a", "c"]);
  assert.deepEqual(moveShowcaseDoctor(lastFirst, 0, 2), home);
  assert.deepEqual(moveShowcaseDoctor(home, 1, 3), home);
  assert.deepEqual(ids(home), ["a", "c", "d"]);
});
