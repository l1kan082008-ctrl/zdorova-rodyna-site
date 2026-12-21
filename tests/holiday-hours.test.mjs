import assert from "node:assert/strict";
import test from "node:test";
import { holidayBranches, holidayHoursActive } from "../app/components/holidayHours.ts";

test("holiday hours run from December 20 through January 2 inclusive in Kyiv", () => {
  const start = Date.parse("2026-12-19T22:00:00Z");
  const end = Date.parse("2027-01-02T22:00:00Z");
  assert.equal(holidayHoursActive(start - 1), false);
  assert.equal(holidayHoursActive(start), true);
  assert.equal(holidayHoursActive(end - 1), true);
  assert.equal(holidayHoursActive(end), false);
});

test("all six branches show exactly the dates and hours in the holiday schedule", () => {
  const closedDays = [
    ["25 грудня", "Вихідний"],
    ["31 грудня", "Вихідний"],
    ["1 січня", "Вихідний"],
  ];
  const expected = {
    "stelmakha-18m": [
      ["25 грудня", "08:00–14:00"],
      ["31 грудня", "08:00–14:00"],
      ["1 січня", "Вихідний"],
      ["2 січня", "08:00–15:00"],
    ],
    "olesia-13": closedDays,
    "chornovola-79": closedDays,
    "kulyka-hudacheka-3": closedDays,
    "zviahel-shevchenka-41-1": [
      ["25 грудня", "Вихідний"],
      ["31 грудня", "08:00–14:00"],
      ["1 січня", "Вихідний"],
    ],
    "kostopil-hrushevskoho-4": [["24 грудня", "08:00–15:00"], ...closedDays],
  };
  assert.deepEqual(holidayBranches.map(({ id }) => id).sort(), Object.keys(expected).sort());
  for (const { id, days } of holidayBranches) {
    assert.deepEqual(days.map(({ date, hours }) => [date, hours]), expected[id], id);
  }
});
