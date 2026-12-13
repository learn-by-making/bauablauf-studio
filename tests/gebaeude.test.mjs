// What holds per building, on a model with two buildings (tests/fixtures/zwei_gebaeude.mjs, hand-made):
// the automatic variation tries every combination of the buildings' section options, a building without an
// option in range keeps its own, and planning and sections go per building.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { erzeugeKern } from "../app/kern.js";
import { zweiGebaeude } from "./fixtures/zwei_gebaeude.mjs";

const neuerKern = () => erzeugeKern(zweiGebaeude(), { speichern: false, sprache: "de" });
const paar = (o) => `${o["Haus Nord"]}/${o["Haus Süd"]}`;

test("Automatisch variieren über zwei Gebäude: jede Kombination ihrer Optionen, je Kolonnenzahl", () => {
  const k = neuerKern();
  const r = k.variieren({ maxAbschnitte: 4, kolonnen: [1, 2] });
  // Nord 1, 2, 3 × Süd 2, 3 × Kolonnen 1, 2
  assert.equal(r.length, 3 * 2 * 2);
  assert.deepEqual([...new Set(r.map((x) => paar(x.optionen)))].sort(), ["1/2", "1/3", "2/2", "2/3", "3/2", "3/3"]);
  for (const n of [1, 2]) assert.equal(r.filter((x) => x.kolonnen === n).length, 6);
  // the result of a combination is the plan of that combination
  const x = r.find((v) => paar(v.optionen) === "3/2" && v.kolonnen === 1);
  k.varianteUebernehmen(x);
  assert.deepEqual(k.plan.abschnitte, ["Haus Nord BA1", "Haus Nord BA2", "Haus Nord BA3", "Haus Süd BA1", "Haus Süd BA2"]);
  assert.equal(k.plan.arbeitstage, x.arbeitstage);
});

test("Automatisch variieren: ein Gebäude ohne Option im Rahmen behält seine eigene", () => {
  const k = neuerKern();
  k.setzeAbschnittOption("Haus Süd", "3");
  // at most one section: Nord has option 1, Süd has none (its options have 2 and 3 sections)
  const r = k.variieren({ maxAbschnitte: 1, kolonnen: [1, 2] });
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => paar(x.optionen) === "1/3"), r.map((x) => paar(x.optionen)).join(" "));
  assert.ok(r.every((x) => x.abschnitte === 1 + 3));
});

test("Planen je Gebäude: jedes Gebäude hat seine Abschnitte nach seiner Option, die Vorgänge bleiben in ihrem Gebäude", () => {
  const k = neuerKern();
  k.setzeAbschnittOption("Haus Nord", "3");
  k.setzeAbschnittOption("Haus Süd", "2");
  const p = k.plan;
  assert.deepEqual(p.abschnitte, ["Haus Nord BA1", "Haus Nord BA2", "Haus Nord BA3", "Haus Süd BA1", "Haus Süd BA2"]);
  const gebaeudeVon = Object.fromEntries(k.analyse.elemente.map((e) => [e.id, e.gebaeude]));
  const mitteX = Object.fromEntries(k.analyse.elemente.map((e) => [e.id, (e.min[0] + e.max[0]) / 2]));
  for (const v of p.vorgaenge.filter((x) => x.elemente?.length)) {
    assert.ok(v.abschnitt.startsWith(v.gebaeude + " BA"), `${v.name}: ${v.abschnitt}`);
    assert.ok(v.elemente.every((id) => gebaeudeVon[id] === v.gebaeude), v.name);
    // the cuts of the building's own option: Nord at x 10 and 20 m, Süd at x 50 m
    const schnitte = v.gebaeude === "Haus Nord" ? [10, 20] : [50];
    for (const id of v.elemente) assert.equal(v.abschnitt, `${v.gebaeude} BA${schnitte.filter((c) => mitteX[id] > c).length + 1}`, `${id} in ${v.name}`);
  }
  // another option for one building leaves the other's sections as they are
  k.setzeAbschnittOption("Haus Süd", "3");
  assert.deepEqual(k.plan.abschnitte, ["Haus Nord BA1", "Haus Nord BA2", "Haus Nord BA3", "Haus Süd BA1", "Haus Süd BA2", "Haus Süd BA3"]);
});

test("Gezeichnete Schnittlinien je Gebäude: jedes Bauteil wird an den Linien seines eigenen Gebäudes gemessen", () => {
  const k = neuerKern();
  // Nord x 0–30, a line at 15 and one across at y 6; Süd x 40–60, y −30 to −18, a line at 50 (each inside its own building)
  k.setzeRaster("Haus Nord", { x: [15], y: [6] });
  k.setzeRaster("Haus Süd", { x: [50], y: [] });
  assert.deepEqual(k.plan.abschnitte, ["Haus Nord BA1", "Haus Nord BA2", "Haus Nord BA3", "Haus Nord BA4", "Haus Süd BA1", "Haus Süd BA2"]);
  const el = Object.fromEntries(k.analyse.elemente.map((e) => [e.id, e]));
  const abschnitt = {};
  for (const v of k.plan.vorgaenge) for (const id of v.elemente || []) abschnitt[id] = v.abschnitt;
  const sued = k.analyse.elemente.filter((e) => e.gebaeude === "Haus Süd" && abschnitt[e.id]);
  assert.ok(sued.length > 0);
  for (const e of sued) {
    const x = (e.min[0] + e.max[0]) / 2;
    assert.equal(abschnitt[e.id], `Haus Süd BA${x > 50 ? 2 : 1}`, `${e.id} at x ${x}`);
  }
  // both Süd sections have elements: a line of Nord (15) would put every Süd element (x 40–60) into one section
  assert.equal(new Set(sued.map((e) => abschnitt[e.id])).size, 2);
  assert.ok(Object.keys(abschnitt).every((id) => abschnitt[id].startsWith(el[id].gebaeude + " BA")));
});
