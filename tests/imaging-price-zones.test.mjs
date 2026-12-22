import assert from "node:assert/strict";
import test from "node:test";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";
import { radiologyPriceRegistry } from "../app/prices/radiologyPriceRegistry.ts";
import { CT_PRICE_GROUPS } from "../app/services/[slug]/ctPriceGroups.ts";
import { MRI_PRICE_GROUPS } from "../app/services/[slug]/mriPriceGroups.ts";
import { getImagingPriceZones } from "../lib/imagingPriceZones.ts";

for (const [category, groups] of [["ct", CT_PRICE_GROUPS], ["mri", MRI_PRICE_GROUPS]]) {
  test(`${category} price zones match the service page and preserve every active catalogue row`, () => {
    const active = officialPriceItems.filter(item => item.category === category && item.isActive !== false);
    const zones = getImagingPriceZones(category, officialPriceItems);
    assert.deepEqual(zones.map(({ id, label }) => ({ id, label })), groups.map(({ id, label }) => ({ id, label })));
    assert.equal(zones.flatMap(zone => zone.items).length, active.length);
    for (const zone of zones) {
      const expected = active.filter(item => radiologyPriceRegistry[item.id].group === zone.id);
      assert.equal(zone.count, expected.length);
      assert.deepEqual(zone.items, expected);
    }
  });

  test(`${category} keeps separate contrast prices, hides empty zones and respects a CITO subset`, () => {
    const prefix = category === "ct" ? "official-230" : "official-258";
    const plain = { id: prefix + "-001", category, name: "Перейменоване дослідження", amount: 0 };
    const contrast = { ...plain, id: prefix + "-002", citoAvailable: true, amount: 3200 };
    const custom = { id: "new-study", category, name: "Нова позиція", amount: 250 };
    const disabled = { ...custom, id: "disabled", isActive: false, citoAvailable: true };
    const items = Object.freeze([custom, contrast, disabled, plain]);
    const zones = getImagingPriceZones(category, items);
    assert.deepEqual(zones.map(zone => zone.id), ["head", "additional"]);
    assert.equal(zones[0].count, 2);
    assert.equal(zones[0].items[0], contrast);
    assert.equal(zones[0].items[1], plain);
    assert.deepEqual(zones[1].items, [custom]);
    const cito = getImagingPriceZones(category, items.filter(item => item.citoAvailable));
    assert.deepEqual(cito.map(zone => [zone.id, zone.count, zone.items]), [["head", 1, [contrast]]]);
    assert.deepEqual(getImagingPriceZones(category, [disabled]), []);
  });
}

test("legacy CT positions follow the registry without overriding an explicit ID or reclassifying MRI", () => {
  const ct = { category: "ct", id: "legacy", sortOrder: 3052 };
  const official = { ...ct, id: "official-230-010" };
  const extra = { ...ct, id: "outside", sortOrder: 3068 };
  const mri = { ...ct, category: "mri", id: "new-mri" };
  const items = [ct, extra, mri, official];
  assert.deepEqual(getImagingPriceZones("ct", items).map(zone => [zone.id, zone.items]), [
    ["bones", [official]], ["heart", [ct]], ["additional", [extra]],
  ]);
  assert.deepEqual(getImagingPriceZones("mri", items).map(zone => [zone.id, zone.items]), [
    ["additional", [mri]],
  ]);
});
