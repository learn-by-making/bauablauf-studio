// The price table CSV (app/formate/preise-csv.js): read and write without kern and without a
// demo analysis.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { preiseLesen, preiseCsv } from "../app/formate/preise-csv.js";
import { t } from "../app/texte.js";

const ZEILEN = [
  { art: "position", schluessel: "1.01.0010", name: "Bodenplatte", einheit: "m³", ep: 262.5 },
  { art: "gewerk", schluessel: "Lüftung|m", name: "Lüftung", einheit: "m", menge: 120.25, ep: null },
  { art: "kg", schluessel: "330|m²", name: "330", einheit: "m²", menge: 4, ep: 80 },
];

test("preiseCsv: German head, decimal comma, BOM and CRLF; English head and decimal point", () => {
  assert.equal(preiseCsv(ZEILEN, "de"),
    "﻿Art;Schlüssel;Bezeichnung;Einheit;Menge;EP\r\n"
    + "position;1.01.0010;Bodenplatte;m³;;262,5\r\n"
    + "gewerk;Lüftung|m;Lüftung;m;120,25;\r\n"
    + "kg;330|m²;330;m²;4;80\r\n");
  assert.equal(preiseCsv(ZEILEN.slice(0, 1), "en"),
    "﻿Kind;Key;Name;Unit;Quantity;Unit price\r\nposition;1.01.0010;Bodenplatte;m³;;262.5\r\n");
  assert.equal(preiseCsv([], "de"), "﻿Art;Schlüssel;Bezeichnung;Einheit;Menge;EP\r\n");
});

test("preiseLesen: what preiseCsv writes reads back; an empty price clears it (ep null)", () => {
  assert.deepEqual(preiseLesen(preiseCsv(ZEILEN, "de"), "de"), { fehler: [], zeilen: [
    { zeile: 2, art: "position", schluessel: "1.01.0010", ep: 262.5 },
    { zeile: 3, art: "gewerk", schluessel: "Lüftung|m", ep: null },
    { zeile: 4, art: "kg", schluessel: "330|m²", ep: 80 },
  ] });
  assert.deepEqual(preiseLesen(preiseCsv(ZEILEN, "en"), "en").zeilen.map((z) => z.ep), [262.5, null, 80]);
});

test("preiseLesen: without a head the lines count from 1; the price is the last column; kind in any case", () => {
  assert.deepEqual(preiseLesen("Position;1.01.0010;12,5\nKG;330|m²;;;;1.234,5\n", "de").zeilen, [
    { zeile: 1, art: "position", schluessel: "1.01.0010", ep: 12.5 },
    { zeile: 2, art: "kg", schluessel: "330|m²", ep: 1234.5 },
  ]);
});

test("preiseLesen: unclear kind, missing key and a bad or negative price are line errors; empty lines are skipped but counted", () => {
  const r = preiseLesen("Art;Schlüssel;EP\nmaterial;X;1\n\nposition;;5\nposition;1.01;abc\ngewerk;Maler|m²;-3\ngewerk;Maler|m²;7\n", "de");
  assert.deepEqual(r.zeilen, [{ zeile: 7, art: "gewerk", schluessel: "Maler|m²", ep: 7 }]);
  assert.deepEqual(r.fehler, [
    { zeile: 2, meldung: t("kosten.zeileUnklar") },
    { zeile: 4, meldung: t("kosten.zeileUnklar") },
    { zeile: 5, meldung: t("tab.zahlUnklar", "abc") },
    { zeile: 6, meldung: t("tab.zahlUnklar", "-3") },
  ]);
  assert.deepEqual(preiseLesen("", "de"), { zeilen: [], fehler: [] });
});

test("preiseLesen: the reported line is the line in the file, as Excel shows it (an empty line in the middle counts)", () => {
  const r = preiseLesen("Art;Schlüssel;EP\nposition;1.01;1\n\n\nposition;1.02;abc\n", "de");
  assert.deepEqual(r.zeilen.map((z) => z.zeile), [2]);
  assert.deepEqual(r.fehler, [{ zeile: 5, meldung: t("tab.zahlUnklar", "abc") }]);
});
