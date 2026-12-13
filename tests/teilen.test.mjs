// Slabs by section: an in-situ slab, base slab or footing across a cut is built section by section — one share
// per section it covers (engine.js abschnitteVon), costs and feedback per piece. The Kastanienhof fixture holds only the
// slabs, foundations, walls and columns of UG and EG (scripts/fixture_kastanienhof.mjs builds it from the demo app).
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planen, abschnitteVon, abschnittVon, TEILBAR, stueckId } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";

const lesen = (pfad) => JSON.parse(readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8"));
const kast = lesen("tests/fixtures/kastanienhof_teil.json");
const START = "2027-03-01";
const plan = (a, mehr = {}) => planen(a, { start: START, ...mehr });
const sued = kast.elemente.find((e) => e.name === "Decke über UG Süd");
const GB = kast.gebaeude[0].gebaeude;
const ba = (n) => `${GB} BA${n}`;

test("Teilen: „Decke über UG Süd“ liegt mit Anteilen in BA1–BA4, die zusammen 1 und ihre Menge ergeben", () => {
  const p = plan(kast);
  const mit = p.vorgaenge.filter((v) => v.anteile?.[sued.id]);
  assert.deepEqual(mit.map((v) => v.abschnitt).sort(), [1, 2, 3, 4].map(ba));
  const summe = mit.reduce((s, v) => s + v.anteile[sued.id].anteil, 0);
  assert.ok(Math.abs(summe - 1) < 1e-9);
  // about 18 / 32 / 33 / 18 % (the cuts at 7.66, 21.56 and 35.71 m of a 43.5 m slab)
  assert.deepEqual(mit.sort((a, b) => a.abschnitt.localeCompare(b.abschnitt)).map((v) => Math.round(v.anteile[sued.id].anteil * 100)), [18, 32, 33, 18]);
  // the quantity of the element over its shares: its own
  const menge = mit.reduce((s, v) => s + sued.menge * v.anteile[sued.id].anteil, 0);
  assert.ok(Math.abs(menge - sued.menge) < 1e-6);
  // and the packages' quantities: all elements' quantities, nothing counted twice
  const gesamt = kast.elemente.reduce((s, e) => s + e.menge, 0), inPlan = p.vorgaenge.reduce((s, v) => s + (v.menge["m³"] || 0) + (v.menge["m²"] || 0) + (v.menge.St || 0) + (v.menge.m || 0), 0);
  assert.ok(Math.abs(gesamt - inPlan) < 1e-6, `${gesamt} ≠ ${inPlan}`);
});

test("Teilen: es gibt die Decke über UG in BA1, und die Stützen und Wände des EG in BA1 beginnen erst danach", () => {
  const p = plan(kast);
  const decke = p.vorgaenge.find((v) => v.gewerk === "Rohbau Decken" && v.geschoss === "Untergeschoss" && v.abschnitt === ba(1));
  assert.ok(decke, "Rohbau Decken Untergeschoss … BA1");
  assert.ok(decke.elemente.includes(sued.id));
  const eg = p.vorgaenge.filter((v) => v.geschoss === "Erdgeschoss" && v.abschnitt === ba(1) && v.gewerk === "Rohbau Wände und Stützen");
  assert.ok(eg.length);
  for (const v of eg) assert.ok(v.tagAnfang > decke.tagEnde, `${v.name} beginnt vor ${decke.name}`);
  // without splitting slabs by section (as before it) the slab of BA1 does not exist: the whole „Decke über UG Süd“ goes to one section
  const vorher = plan(kast, { deckenTeilen: false });
  const alt = vorher.vorgaenge.find((v) => v.elemente.includes(sued.id));
  assert.equal(alt.abschnitt, abschnittVon(sued, kast.gebaeude[0], kast.gebaeude[0].optionen.find((o) => o.id === String(kast.gebaeude[0].empfohlen))));
});

test("Teilen: nur Ortbeton, flach — kein Fertigteil wird geteilt, Wände auch nicht", () => {
  const p = plan(kast);
  const geteilt = new Set(p.vorgaenge.flatMap((v) => Object.keys(v.anteile || {})));
  assert.ok(geteilt.size > 0);
  const nachId = new Map(kast.elemente.map((e) => [e.id, e]));
  for (const id of geteilt) assert.ok(TEILBAR.has(nachId.get(id).art), `${nachId.get(id).name} (${nachId.get(id).art})`);
  // every other element is in exactly one task
  for (const e of kast.elemente) if (!geteilt.has(e.id)) assert.equal(p.vorgaenge.filter((v) => v.elemente.includes(e.id)).length, 1, e.name);
});

test("Teilen: 10-%-Regel — ein Streifen unter 10 % geht mit dem größeren Teil", () => {
  const gb = { gebaeude: "G" }, option = { id: "2", art: "linear", k: 2, achse: "x", schnitte: [9.5] };
  const el = { min: [0, 0, 0], max: [10, 4, 0.3] };
  assert.deepEqual(abschnitteVon(el, gb, option), [{ abschnitt: "G BA1", anteil: 1, bereich: [0, 0, 10, 4] }]);
  const teile = abschnitteVon(el, gb, { ...option, schnitte: [8.5] });
  assert.deepEqual(teile.map((t) => [t.abschnitt, Math.round(t.anteil * 100)]), [["G BA1", 85], ["G BA2", 15]]);
  assert.deepEqual(teile[1].bereich, [8.5, 0, 10, 4]);
  // quarters: the slivers (2.5 % each) of the upper row go to the quarters below them, which they touch
  const viertel = { id: "q", art: "viertel", k: 4, achse: "x", quer: "y", schnitte: [5], querschnitte: [3.8] };
  const q = abschnitteVon(el, gb, viertel);
  assert.deepEqual(q.map((t) => [t.abschnitt, Math.round(t.anteil * 100), t.bereich]), [["G BA1", 50, [0, 0, 5, 4]], ["G BA2", 50, [5, 0, 10, 4]]]);
});

test("Teilen: deckenTeilen: false gibt den Plan von vorher; Eichenhain bleibt, wie er war", () => {
  const aus = plan(kast, { deckenTeilen: false });
  assert.ok(aus.vorgaenge.every((v) => !v.anteile));
  for (const e of kast.elemente) assert.equal(aus.vorgaenge.filter((v) => v.elemente.includes(e.id)).length, 1);
  const eichenhain = lesen("demo/analyse/eichenhain.json");
  assert.deepEqual(plan(eichenhain).vorgaenge, plan(eichenhain, { deckenTeilen: false }).vorgaenge);
});

test("Teilen: Kosten über alle Vorgänge ergeben dieselbe Summe; ein Stück „fertig“ hebt nur seinen Vorgang", () => {
  const k = erzeugeKern(kast, { speichern: false });
  k.setzePreis("gewerk", "Rohbau Decken|m³", 400);
  k.setzePreis("gewerk", "Gründung|m³", 250);
  const ko = k.kosten;
  assert.ok(ko.summen.wert > 0);
  assert.ok(Math.abs(ko.vorgaenge.reduce((s, v) => s + v.wert, 0) - ko.summen.wert) < 0.05);
  // the slab of BA1 carries 18 % of the value of „Decke über UG Süd“
  const vs = k.vorgaengeVonElement(sued.id);
  assert.equal(vs.length, 4);
  assert.equal(k.vorgangVonElement(sued.id), vs[0].v);  // the largest share
  const ba1 = vs.find((x) => x.v.abschnitt === ba(1)).v, ba2 = vs.find((x) => x.v.abschnitt === ba(2)).v;
  // feedback on the piece in BA1: only the BA1 slab gets actuals
  const datum = k.plan.vorgaenge.find((v) => v.schluessel === ba1.schluessel).start;
  k.setzeStatusdatum(datum);
  assert.equal(k.elementeMelden([stueckId(sued.id, ba(1))], { art: "fertig", datum }), 1);
  assert.ok(k.zustand.ist[ba1.schluessel]?.anfang);
  assert.equal(k.zustand.ist[ba2.schluessel], undefined);
  assert.ok(k.istVonElement(sued.id, ba(1))?.ende);
  assert.equal(k.istVonElement(sued.id, ba(2)), null);
  // the earned value of the piece counts in BA1 only
  const ev = new Map(k.kosten.vorgaenge.map((v) => [v.schluessel, v.ev]));
  assert.ok(ev.get(ba1.schluessel) > 0);
  assert.equal(ev.get(ba2.schluessel), 0);
  // all of the element: every task it is in
  assert.equal(k.elementeMelden([sued.id], { art: "begonnen", datum }), 4);
  for (const { v } of vs) assert.ok(k.zustand.ist[v.schluessel]?.anfang, v.name);
  assert.equal(k.zustand.istElemente[stueckId(sued.id, ba(1))], undefined, "all of it replaces the piece's feedback");
});

test("Teilen: Ziegelhof — die Skizze hat Deckenvorgänge in BA1 und BA2 auf jedem Geschoss", () => {
  const zh = lesen("demo/analyse/ziegelhof.json");
  const p = plan(zh);
  const decken = p.vorgaenge.filter((v) => v.gewerk === "Rohbau Decken" && v.anteile);
  const gb = zh.gebaeude[0].gebaeude;
  // the four storey slabs (floor parts of EG to 3. OG) and the roof slab (ceiling of the 3. OG), each in BA1 and BA2
  const erwartet = ["Erdgeschoss|boden", "1. Obergeschoss|boden", "2. Obergeschoss|boden", "3. Obergeschoss|boden", "3. Obergeschoss|decke"];
  for (const k of erwartet) {
    const [g, teil] = k.split("|");
    assert.deepEqual(decken.filter((v) => v.geschoss === g && v.teil === teil).map((v) => v.abschnitt).sort(), [`${gb} BA1`, `${gb} BA2`], k);
  }
});
