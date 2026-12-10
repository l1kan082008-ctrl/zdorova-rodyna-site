import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { officialPriceItems } from "../app/prices/officialPriceData.ts";
import * as priceReferences from "../app/prices/priceReferences.ts";

const requirePackage = createRequire(import.meta.url);
const componentUrl = new URL("../app/services/[slug]/WartRemovalPrices.tsx", import.meta.url);

function loadComponent(url) {
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const resolve = specifier => {
    if (specifier.endsWith(".css")) return {};
    if (specifier === "next/link") return "a";
    if (specifier === "../../prices/priceReferences") return priceReferences;
    return requirePackage(specifier);
  };
  const loaded = { exports: {} };
  new Function("require", "module", "exports", outputText)(resolve, loaded, loaded.exports);
  return loaded.exports;
}

const { WartRemovalPrices } = loadComponent(componentUrl);
const render = prices => renderToStaticMarkup(React.createElement(WartRemovalPrices, { prices }));
const ids = (...numbers) => numbers.map(number => "official-256-" + String(number).padStart(3, "0"));
const radio = ids(10, 11);
const electro = ids(4, 21, 6);
const laser = ids(22, 23);
const dermoscopy = ids(2, 3);
const allIds = [...radio, ...electro, ...laser, ...dermoscopy];
const activePrices = allIds.map((id, index) => {
  const item = officialPriceItems.find(price => price.id === id);
  assert.ok(item, id);
  return { ...item, amount: 1021 + index, isActive: true };
});
const formattedAmount = amount => new Intl.NumberFormat("uk-UA").format(amount).replace(/\s+/gu, " ") + " грн";
const text = html => html.replace(/<[^>]+>/g, " ").replace(/\s+/gu, " ").trim();
const rowIds = html => [...html.matchAll(/\sdata-price-item-id="([^"]+)"/g)].map(match => match[1]);

test("the seven DocDream tariffs distinguish additional papillomas from additional radio removals", () => {
  const html = render(officialPriceItems);
  for (const [id, code, label, amount] of [
    [electro[0], "2011", "Одна папілома або кондилома", 300],
    [electro[1], "1296", "Кожна наступна папілома", 150],
    [electro[2], "2013", "10 і більше папілом", 1500],
    [laser[0], "2045", "Одне новоутворення", 500],
    [laser[1], "2046", "Кожне наступне новоутворення", 250],
    [radio[0], "1174", "Одне новоутворення", 700],
    [radio[1], "4062", "Кожне наступне новоутворення", 300],
  ]) {
    assert.deepEqual(officialPriceItems.filter(item => item.code === code).map(item => item.id), [id]);
    const row = html.split('data-price-item-id="' + id + '">')[1].split("</div>")[0];
    assert.equal(text(row), label + " " + formattedAmount(amount));
  }
  assert.doesNotMatch(html, /official-256-005|[25][-–](?:3|10) новоутворень/u);
});

test("the server groups every active removal price by method and links separately to dermoscopy", () => {
  const html = render([...activePrices.toReversed(), ...officialPriceItems.filter(item => ids(7, 8, 9).includes(item.id))]);
  const groups = [...html.matchAll(/<h3\b[^>]*>(.*?)<\/h3>.*?<dl\b[^>]*>(.*?)<\/dl>/gs)]
    .map(([, heading, list]) => ({ heading: text(heading), ids: rowIds(list) }));
  assert.equal(groups.length, 4);
  for (const [method, expectedIds] of [
    [/радіохвиль/iu, radio], [/електрокоагуляц/iu, electro],
    [/лазер/iu, laser], [/дерматоскоп/iu, dermoscopy],
  ]) {
    assert.deepEqual(groups.find(group => method.test(group.heading))?.ids, expectedIds, String(method));
  }
  assert.deepEqual(rowIds(html).sort(), [...allIds].sort(), "each current price has a single row");
  assert.match(html, /<a\b[^>]*href="\/services\/dermoscopy"/);
  assert.doesNotMatch(html, /href="[^"]*#booking"/);
  for (const { id, amount } of activePrices) {
    const row = html.split('data-price-item-id="' + id + '"')[1].split("</dd>")[0];
    assert.ok(text(row).endsWith(formattedAmount(amount)), id);
  }
});

test("the price list reflects renames, zero prices and unavailable items", () => {
  const changed = { ...activePrices[0], name: "Оновлена назва позиції", amount: 0 };
  const html = render([
    changed, { ...activePrices[1], isActive: false }, { ...activePrices[2], amount: NaN },
    { ...activePrices[3], amount: -1 }, { ...activePrices[4], amount: Infinity },
    { ...activePrices[5], id: "unrelated-procedure" },
  ]);
  assert.deepEqual(rowIds(html), [changed.id]);
  assert.ok(text(html).includes(changed.name));
  assert.ok(text(html).includes(formattedAmount(changed.amount)));
});

test("an unavailable removal price list directs patients to the administrator without stale amounts", () => {
  const html = render([]);
  assert.deepEqual(rowIds(html), []);
  assert.doesNotMatch(text(html), /\d\s*грн/u);
  assert.match(text(html), /уточн/iu);

  const diagnosisOnly = render(activePrices.filter(item => dermoscopy.includes(item.id)));
  assert.deepEqual(rowIds(diagnosisOnly), dermoscopy);
  assert.match(text(diagnosisOnly), /вартість видалення уточніть/iu);
  assert.match(diagnosisOnly, /<a\b[^>]*href="\/services\/dermoscopy"/);
});
