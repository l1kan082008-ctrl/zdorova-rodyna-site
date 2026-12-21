import assert from "node:assert/strict";
import test from "node:test";
import { splitDoctorBranches, joinDoctorBranches, doctorBookingHref, getDoctorPhoneBooking } from "../lib/doctorBranches.ts";

test("branch lists preserve commas inside full addresses and legacy single addresses", () => {
  const first = "м. Рівне, вул. Тестова, 1, каб. 219";
  const second = "м. Рівне, вул. Прикладова, 2";
  assert.deepEqual(splitDoctorBranches(first), [first]);
  assert.deepEqual(splitDoctorBranches(` ${first}\r\n\n${second}\n${first} `), [first, second]);
  assert.equal(joinDoctorBranches([first, second, first]), `${first}\n${second}`);
  assert.equal(joinDoctorBranches([]), "");
  assert.deepEqual(splitDoctorBranches(" \n "), []);
});

test("doctor booking links preserve doctor identity and optional service without query injection", () => {
  const doctor = { id: "test-id", name: "Лікар & тест" };
  const link = new URL(doctorBookingHref(doctor, "Консультація & УЗД"), "https://example.invalid");
  assert.equal(link.pathname, "/contacts");
  assert.equal(link.searchParams.get("doctor"), doctor.name);
  assert.equal(link.searchParams.get("doctorId"), doctor.id);
  assert.equal(link.searchParams.get("service"), "Консультація & УЗД");
  assert.equal(link.searchParams.size, 3);
  assert.equal(link.hash, "#booking");
});

test("city booking can preselect a branch while direct telephone booking stays intact", () => {
  const doctor = { id: "one", name: "Лікар" };
  const link = new URL(doctorBookingHref(doctor, undefined, "branch&other=1"), "https://example.invalid");
  assert.equal(link.searchParams.get("location"), "branch&other=1");
  assert.equal(link.searchParams.size, 3);
  assert.equal(link.hash, "#booking");
  assert.equal(doctorBookingHref({ id: "rudenko-iryna", name: "Руденко" }, undefined, "branch"), "tel:+380504268995");
});

test("both phlebologists use the same direct booking number with or without a branch", () => {
  for (const phlebologist of [
    { id: "romanchuk-andrii", name: "Романчук Андрій Володимирович" },
    { id: "redko-kateryna", name: "Редько Катерина Юріївна" },
  ]) {
    assert.equal(getDoctorPhoneBooking(phlebologist.id)?.phone, "095 497 35 41");
    assert.equal(doctorBookingHref(phlebologist), "tel:+380954973541");
    assert.equal(doctorBookingHref(phlebologist, "Флеболог", "branch"), "tel:+380954973541");
    assert.match(doctorBookingHref({ ...phlebologist, id: "another-doctor" }), /^\/contacts\?/);
  }
});
