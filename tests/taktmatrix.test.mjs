// Taktplan: the box matrix (app/taktmatrix.js) from plan and weeks, without a DOM.   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taktmatrix, taktOrte } from "../app/taktmatrix.js";
import { erzeugeKalender } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";

const kal = erzeugeKalender({ bundesland: "", schliesszeiten: [] });  // Monday to Friday
const START = "2027-03-01";                                            // a Monday
const tagBei = (iso) => kal.zuTag(START, iso);
const wochen = ["2027-03-01", "2027-03-08", "2027-03-15", "2027-03-22"].map((von) => ({ von }));
let n = 0;
const v = (gewerk, tagAnfang, tagEnde, ort = {}) => ({ schluessel: `v${++n}`, name: `${gewerk} ${n}`, gewerk, tagAnfang, tagEnde,
  gebaeude: "Haus", geschoss: "EG", geschossIndex: 0, abschnitt: "Haus BA1", elemente: ["x"], ...ort });
const zelle = (m, ort, woche) => m.zellen[m.orte.findIndex((o) => o.schluessel === ort)][woche];

test("Ein Vorgang über zwei Wochen füllt zwei Kästchen, mit seinem Anteil der Woche", () => {
  const a = v("Estrich", 3, 7);  // Thursday of week 1 to Wednesday of week 2
  const m = taktmatrix({ vorgaenge: [a] }, wochen, tagBei);
  assert.deepEqual(m.zellen[0].map((z) => z.map((x) => x.vorgang.schluessel)), [[a.schluessel], [a.schluessel], [], []]);
  assert.deepEqual(m.zellen[0].slice(0, 2).map((z) => z[0].anteil), [0.4, 0.6]);
  assert.deepEqual(m.wochen.map((w) => [w.a, w.b]), [[0, 4], [5, 9], [10, 14], [15, 19]]);
});

test("Zwei Gewerke in derselben Woche am selben Ort stehen beide im Kästchen, nach Anfang", () => {
  const a = v("Trockenbau", 0, 1), b = v("Estrich", 2, 4);
  const m = taktmatrix({ vorgaenge: [b, a] }, wochen, tagBei);
  assert.deepEqual(m.zellen[0][0].map((x) => x.vorgang.gewerk), ["Trockenbau", "Estrich"]);
});

test("Ein Vorgang, der mitten in der Woche endet, zählt in dieser Woche; einer ganz davor nicht", () => {
  const a = v("Maler", 5, 6);   // Monday and Tuesday of week 2
  const m = taktmatrix({ vorgaenge: [a] }, wochen, tagBei);
  assert.equal(m.zellen[0][1].length, 1);
  assert.equal(m.zellen[0][1][0].anteil, 0.4);
  assert.equal(m.zellen[0][0].length + m.zellen[0][2].length, 0);
});

test("Ein Vorgang, der genau am Freitag endet, füllt nur seine Woche, ganz", () => {
  const m = taktmatrix({ vorgaenge: [v("Estrich", 5, 9)] }, wochen, tagBei);  // Monday to Friday of week 2
  assert.deepEqual(m.zellen[0].map((z) => z.map((x) => x.anteil)), [[], [1], [], []]);
});

test("Eine Woche mit Feiertagen: der Anteil zählt ihre Arbeitstage", () => {
  const be = erzeugeKalender({ bundesland: "BE", schliesszeiten: [] });  // Good Friday 2027-03-26
  const m = taktmatrix({ vorgaenge: [v("Maler", 15, 18)] }, wochen, (iso) => be.zuTag(START, iso));
  const w = m.wochen[3];
  assert.equal(w.b - w.a + 1, 4, "Karfreitag frei");
  const ganz = taktmatrix({ vorgaenge: [v("Maler", w.a, w.b)] }, wochen, (iso) => be.zuTag(START, iso));
  assert.equal(ganz.zellen[0][3][0].anteil, 1, "alle vier Arbeitstage der Woche: die ganze Woche");
  const halb = taktmatrix({ vorgaenge: [v("Maler", w.a, w.a + 1)] }, wochen, (iso) => be.zuTag(START, iso));
  assert.equal(halb.zellen[0][3][0].anteil, 0.5, "zwei von vier Arbeitstagen");
});

test("Die Orte kommen in der Reihenfolge des Linienplans (der erste unten); Zusatzvorgänge haben keinen Ort", () => {
  const plan = { vorgaenge: [
    v("Estrich", 0, 1, { geschoss: "1. OG", geschossIndex: 1, abschnitt: "Haus BA2" }),
    v("Estrich", 0, 1, { geschoss: "EG", geschossIndex: 0, abschnitt: "Haus BA10" }),
    v("Estrich", 0, 1, { geschoss: "EG", geschossIndex: 0, abschnitt: "Haus BA2" }),
    v("Estrich", 0, 1, { gebaeude: "Anbau", geschoss: "EG", geschossIndex: 0, abschnitt: "Anbau BA1" }),
    { ...v("Baustelle", 0, 3), zusatz: true, gebaeude: "", geschossIndex: -1, abschnitt: "" },
  ] };
  assert.deepEqual(taktOrte(plan).map((o) => o.schluessel), ["Haus|0|Haus BA2", "Haus|0|Haus BA10", "Haus|1|Haus BA2", "Anbau|0|Anbau BA1"]);
  const m = taktmatrix(plan, wochen, tagBei);
  assert.equal(m.orte.length, 4);
  assert.ok(m.zellen.flat(2).every((x) => !x.vorgang.zusatz));
});

// Innenputz is the one exception, and it is the plan's: in the UG BA2 it starts in week 24, in every other
// takt area in week 21 or 22 (the line-of-balance chart shows the same). A change of the plan shows here.
test("Ziegelhof: je Gewerk eine Treppe, jede Zeile beginnt nicht vor der darunter (außer Innenputz, so plant es der Plan)", () => {
  const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8"));
  const k = erzeugeKern(analyse, { speichern: false });
  const m = taktmatrix(k.plan, k.auslastung.wochen, k.tagBei);
  assert.ok(m.orte.length >= 4, `${m.orte.length} Orte`);
  assert.equal(m.wochen.length, k.auslastung.wochen.length);
  const gewerke = [...new Set(k.plan.vorgaenge.filter((x) => !x.zusatz).map((x) => x.gewerk))];
  let treppen = 0;
  const ohneTreppe = [];
  for (const g of gewerke) {
    const erste = m.orte.map((_, i) => m.zellen[i].findIndex((z) => z.some((x) => x.vorgang.gewerk === g))).filter((j) => j >= 0);
    if (erste.some((j, i) => i > 0 && j < erste[i - 1])) ohneTreppe.push(g);
    else if (erste.length > 1) treppen++;
  }
  assert.deepEqual(ohneTreppe, ["Innenputz"]);
  assert.ok(treppen >= 20, `${treppen} Gewerke als Treppe über mehrere Orte`);
  // every task with elements is in the matrix, in the weeks it works
  for (const x of k.plan.vorgaenge.filter((y) => !y.zusatz)) assert.ok(m.zellen.flat(2).some((z) => z.vorgang === x), x.name);
});
