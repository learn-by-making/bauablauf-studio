// The LV-Studio file formats (app/formate/lvstudio.js): pure readers, tested without kern and
// without a demo analysis.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fruehesterBeginnLesen, FRUEHESTER_BEGINN_FORMAT, lvStudioLesen, LVSTUDIO_LV_FORMAT } from "../app/formate/lvstudio.js";
import { t } from "../app/texte.js";

const fb = (lose, mehr = {}) => JSON.stringify({ format: FRUEHESTER_BEGINN_FORMAT, erzeugt: "2027-03-01", lose, ...mehr });

test("fruehesterBeginnLesen: a valid file gives the cleaned lots with the file name", () => {
  const d = fruehesterBeginnLesen(fb([
    { los: 1, gewerk: "Rohbau", zuschlag: "2027-03-10", vorlaufTage: 14, nichtVor: "2027-03-24" },
    { gewerk: "Estrich", nichtVor: "2027-05-02" },
  ]), "fb.json");
  assert.deepEqual(d, {
    datei: "fb.json", erzeugt: "2027-03-01",
    lose: [
      { los: "1", gewerk: "Rohbau", zuschlag: "2027-03-10", vorlaufTage: 14, nichtVor: "2027-03-24" },
      { los: "", gewerk: "Estrich", zuschlag: null, vorlaufTage: null, nichtVor: "2027-05-02" },
    ],
  });
});

test("fruehesterBeginnLesen: lots without a valid 'nicht vor' or without Los and trade are left out", () => {
  const d = fruehesterBeginnLesen(fb([
    { los: 1, nichtVor: "24.03.2027" },
    { nichtVor: "2027-03-24" },
    { los: 2, nichtVor: "2027-04-01" },
  ]));
  assert.deepEqual(d.lose.map((l) => l.los), ["2"]);
  assert.equal(d.datei, "");
});

test("fruehesterBeginnLesen: not JSON, a wrong format, no list and no usable lot throw the app's texts", () => {
  assert.throws(() => fruehesterBeginnLesen("{kaputt"), { message: t("kosten.lvKeinJson") });
  assert.throws(() => fruehesterBeginnLesen(JSON.stringify({ format: "lvstudio-lv/1", lose: [] })), { message: t("fb.format", "lvstudio-lv/1") });
  assert.throws(() => fruehesterBeginnLesen(JSON.stringify({ format: FRUEHESTER_BEGINN_FORMAT })), { message: t("fb.format", FRUEHESTER_BEGINN_FORMAT) });
  assert.throws(() => fruehesterBeginnLesen("null"), { message: t("fb.format", "?") });
  assert.throws(() => fruehesterBeginnLesen(fb([])), { message: t("fb.leer") });
  assert.throws(() => fruehesterBeginnLesen(fb([{ los: 1, nichtVor: "bald" }])), { message: t("fb.leer") });
});

// ---- lvstudio-lv/1 -------------------------------------------------------------------------
const ANALYSE = { positionen: [{ oz: "1.01.0010" }, { oz: "1.01.0020" }, { oz: "2.01.0010" }], elemente: [{ id: "E1" }, { id: "E2" }] };
const lv = (lvs, mehr = {}) => JSON.stringify({ format: LVSTUDIO_LV_FORMAT, lvs, ...mehr });

test("lvStudioLesen: awarded price before the LV's own, matched by OZ, unknown OZ reported", () => {
  const d = lvStudioLesen(lv([{ name: "LV 1 Rohbau", positionen: [
    { oz: "1.01.0010", einheitspreis: 80, auftragspreis: { wert: 75.5, quelle: "x86", datei: "auftrag.x86" } },
    { oz: "1.01.0020", einheitspreis: "12" },
    { oz: "1.01.0099", einheitspreis: 5 },
    { oz: "1.01.0030" },
    { einheitspreis: 7 },
  ] }]), ANALYSE, "lv.json");
  assert.deepEqual(d.lvPreise, {
    "1.01.0010": { ep: 75.5, quelle: "x86", datei: "auftrag.x86" },
    "1.01.0020": { ep: 12, quelle: "lv", datei: "lv.json" },
  });
  assert.deepEqual(d.lvAuftraege, {});
  assert.deepEqual(d.bericht, { zugeordnet: 2, ohneTreffer: ["1.01.0099"], auftraege: 0, mitAnteilen: 0, ohneBauteil: 0, hinweise: [] });
});

test("lvStudioLesen: the award per Los (Los from the file or from the first OZ), shares per known element", () => {
  const d = lvStudioLesen(lv([
    { name: "LV 1", auftrag: { auftragnehmer: "Musterbau GmbH", datum: "2027-03-10", quelle: "x86" }, positionen: [
      { oz: "1.01.0010", einheitspreis: 10, mengenzeilen: [
        { anteil: 2, elementId: "E1" }, { anteil: 1, elementId: "E1" }, { anteil: 4, elementId: "E9" }, { anteil: 3 }, { anteil: 0, elementId: "E2" }] },
    ] },
    { los: 7, name: "LV 7", auftrag: { auftragnehmer: "Ausbau KG", datum: "bald" }, positionen: [{ oz: "2.01.0010", einheitspreis: 3 }] },
    { name: "LV ohne Auftrag", auftrag: "ja", positionen: [] },
  ], { hinweise: ["eine Notiz"] }), ANALYSE);
  assert.deepEqual(d.lvAuftraege, {
    1: { name: "LV 1", auftragnehmer: "Musterbau GmbH", datum: "2027-03-10", quelle: "x86" },
    7: { name: "LV 7", auftragnehmer: "Ausbau KG", datum: null, quelle: "" },
  });
  assert.deepEqual(d.lvPreise["1.01.0010"], { ep: 10, quelle: "lv", datei: "", anteile: { E1: 3 } });
  assert.deepEqual(d.lvPreise["2.01.0010"], { ep: 3, quelle: "lv", datei: "" });
  assert.deepEqual(d.bericht, { zugeordnet: 2, ohneTreffer: [], auftraege: 2, mitAnteilen: 1, ohneBauteil: 2, hinweise: ["eine Notiz"] });
});

test("lvStudioLesen: an empty list reads as nothing; an analysis without positions matches nothing", () => {
  assert.deepEqual(lvStudioLesen(lv([]), ANALYSE), { lvPreise: {}, lvAuftraege: {},
    bericht: { zugeordnet: 0, ohneTreffer: [], auftraege: 0, mitAnteilen: 0, ohneBauteil: 0, hinweise: [] } });
  assert.deepEqual(lvStudioLesen(lv([{ positionen: [{ oz: "1.01.0010", einheitspreis: 1 }] }]), {}).bericht.ohneTreffer, ["1.01.0010"]);
});

test("lvStudioLesen: not JSON, a wrong format and no list throw the app's texts", () => {
  assert.throws(() => lvStudioLesen("{kaputt", ANALYSE), { message: t("kosten.lvKeinJson") });
  assert.throws(() => lvStudioLesen(JSON.stringify({ format: "lvstudio-positionen/1" }), ANALYSE), { message: t("kosten.lvFormat", "lvstudio-positionen/1") });
  assert.throws(() => lvStudioLesen(JSON.stringify({ format: LVSTUDIO_LV_FORMAT }), ANALYSE), { message: t("kosten.lvFormat", LVSTUDIO_LV_FORMAT) });
  assert.throws(() => lvStudioLesen("[]", ANALYSE), { message: t("kosten.lvFormat", "?") });
});
