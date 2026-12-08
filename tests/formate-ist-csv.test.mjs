// Actuals from a list (CSV, pasted from Excel) (app/formate/ist-csv.js): read without kern and
// without a demo analysis. Which candidate names a task or element is decided in kern.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { istListeLesen } from "../app/formate/ist-csv.js";
import { t } from "../app/texte.js";

test("istListeLesen: header names in German and English, all target candidates in the order element, id, key, name", () => {
  const r = istListeLesen("Name;GlobalId;Nr;Ist-Anfang;Ist-Ende;% abgeschlossen;Restdauer\nGründung;2O2Fr$t4X7Zf8NOew3FLOH;12;01.03.2027;12.03.2027;100;0\n", "de");
  assert.equal(r.kopf, true);
  assert.deepEqual(r.zeilen, [{
    nr: 2, roh: ["Gründung", "2O2Fr$t4X7Zf8NOew3FLOH", "12", "01.03.2027", "12.03.2027", "100", "0"],
    ziele: [{ text: "2O2Fr$t4X7Zf8NOew3FLOH", art: "element" }, { text: "12", art: "id" }, { text: "Gründung", art: "name" }],
    werte: { anfang: "2027-03-01", ende: "2027-03-12", prozent: 100, rest: 0 }, fehler: null,
  }]);
  const en = istListeLesen("Task ID,Key,Actual Start,Quantity\nV003,A|B|C,2027-04-01,\"12.5\"\n", "en");
  assert.deepEqual(en.zeilen[0].ziele, [{ text: "V003", art: "id" }, { text: "A|B|C", art: "name" }]);
  assert.deepEqual(en.zeilen[0].werte, { anfang: "2027-04-01", menge: 12.5 });
});

test("istListeLesen: without a header the columns are Vorgang; Ist-Anfang; Ist-Ende; Menge or %", () => {
  const r = istListeLesen("V012;01.03.2027;;40 %\nMaler EG;;05.03.2027;12,5\n", "de");
  assert.equal(r.kopf, false);
  assert.deepEqual(r.zeilen.map((z) => [z.nr, z.ziele, z.werte]), [
    [1, [{ text: "V012", art: null }], { anfang: "2027-03-01", prozent: 40 }],
    [2, [{ text: "Maler EG", art: null }], { ende: "2027-03-05", menge: 12.5 }],
  ]);
});

test("istListeLesen: a 'Menge/%' column decides per value; empty target cells are no candidates", () => {
  const r = istListeLesen("Nr\tName\tEnde\tMenge/%\n\tMaler\t\t30%\n7\t\t\t3,5\n", "de");
  assert.deepEqual(r.zeilen.map((z) => [z.ziele, z.werte]), [
    [[{ text: "Maler", art: "name" }], { prozent: 30 }],
    [[{ text: "7", art: "id" }], { menge: 3.5 }],
  ]);
});

test("istListeLesen: a bad date, a bad number and a row without values are row errors; the values read so far stay", () => {
  const r = istListeLesen("Nr;Anfang;Ende;Menge\n1;01.03.2027;morgen;\n2;;;viel\n3;;;\n\n4;02.03.2027;;\n", "de");
  assert.deepEqual(r.zeilen.map((z) => [z.nr, z.werte, z.fehler]), [
    [2, { anfang: "2027-03-01" }, t("ist.datum", "morgen")],
    [3, { menge: NaN }, t("tab.zahlUnklar", "viel")],
    [4, {}, t("ist.import.leer")],
    [6, { anfang: "2027-03-02" }, null],
  ]);
});

test("istListeLesen: an empty text gives no rows; a header without a value column is read as data", () => {
  assert.deepEqual(istListeLesen("", "de"), { kopf: false, zeilen: [] });
  const r = istListeLesen("Nr;Name\n1;Maler\n", "de");
  assert.equal(r.kopf, false);
  assert.deepEqual(r.zeilen[0].ziele, [{ text: "Nr", art: null }]);
  assert.equal(r.zeilen[0].fehler, t("ist.datum", "Name"), "'Name' stands where Ist-Anfang is expected");
});

test("istListeLesen: the reported row is the line in the file, as Excel shows it (an empty line in the middle counts)", () => {
  const r = istListeLesen("Nr;Anfang\n1;01.03.2027\n\n\n2;morgen\n", "de");
  assert.equal(r.kopf, true);
  assert.deepEqual(r.zeilen.map((z) => [z.nr, z.fehler]), [[2, null], [5, t("ist.datum", "morgen")]]);
});
