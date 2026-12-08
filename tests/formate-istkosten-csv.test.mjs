// Actual costs pasted from Excel (app/formate/istkosten-csv.js): read without kern and without a
// demo analysis. Resolving the targets (task, OZ, Los) stays in kern.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { istKostenLesen } from "../app/formate/istkosten-csv.js";
import { t } from "../app/texte.js";

test("istKostenLesen: date and amount read, target as text (or null), with a head the lines count from 2", () => {
  const r = istKostenLesen("Datum\tBetrag\tfür\tText\n31.03.2027\t100.000,00\tLos 1\t1. AZ\n2027-04-15\t5000\n", "de");
  assert.deepEqual(r, { fehler: [], zeilen: [
    { zeile: 2, datum: "2027-03-31", betrag: 100000, ziel: "Los 1", text: "1. AZ" },
    { zeile: 3, datum: "2027-04-15", betrag: 5000, ziel: null, text: "" },
  ] });
});

test("istKostenLesen: without a head the lines count from 1; semicolons and the English decimal point", () => {
  assert.deepEqual(istKostenLesen("01/04/2027;1,234.50;V012;Regie\n", "en").zeilen,
    [{ zeile: 1, datum: "2027-04-01", betrag: 1234.5, ziel: "V012", text: "Regie" }]);
});

test("istKostenLesen: a bad date or amount is a line error (date first); the target is not checked here", () => {
  const r = istKostenLesen("Datum;Betrag;für\n32.13.2027;abc;Los 1\n01.04.2027;abc;Los 1\n\n01.04.2027;1;Los 99\n;5;Los 1\n", "de");
  assert.deepEqual(r.zeilen, [{ zeile: 5, datum: "2027-04-01", betrag: 1, ziel: "Los 99", text: "" }]);
  assert.deepEqual(r.fehler, [
    { zeile: 2, meldung: t("ist.datum", "32.13.2027") },
    { zeile: 3, meldung: t("tab.zahlUnklar", "abc") },
    { zeile: 6, meldung: t("ist.datum", "") },
  ]);
});

test("istKostenLesen: an empty text gives nothing; a missing amount column is an amount error", () => {
  assert.deepEqual(istKostenLesen("", "de"), { zeilen: [], fehler: [] });
  assert.deepEqual(istKostenLesen("01.04.2027\n", "de").fehler, [{ zeile: 1, meldung: t("tab.zahlUnklar", undefined) }]);
});

test("istKostenLesen: the reported line is the line in the file, as Excel shows it (an empty line in the middle counts)", () => {
  const r = istKostenLesen("Datum;Betrag;für\n01.04.2027;10;Los 1\n\n\n01.04.2027;abc;Los 1\n", "de");
  assert.deepEqual(r.zeilen.map((z) => z.zeile), [2]);
  assert.deepEqual(r.fehler, [{ zeile: 5, meldung: t("tab.zahlUnklar", "abc") }]);
});
