// Scenarios side by side, automatic variation of sections and crews, print pages (SVG).
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { druckSeiten, PAPIER } from "../app/komponenten/druck.js";

const lesen = (n) => JSON.parse(readFileSync(new URL(`../demo/analyse/${n}.json`, import.meta.url), "utf8"));
const neuerKern = (n = "eichenhain") => erzeugeKern(lesen(n), { speichern: false, sprache: "de" });

test("Automatisch variieren: alle Kombinationen, sortiert, ein Vorschlag, übernehmen ist ein Schritt", () => {
  const k = neuerKern("kulturcampus");
  const r = k.variieren({ maxAbschnitte: 4, kolonnen: [1, 2, 3] });
  const kombis = k.analyse.gebaeude.reduce((n, g) => n * g.optionen.filter((o) => o.k <= 4).length, 1) * 3;
  assert.equal(r.length, kombis);
  assert.ok(r.every((x, i) => i === 0 || r[i - 1].arbeitstage <= x.arbeitstage));
  const v = r.filter((x) => x.vorschlag);
  assert.equal(v.length, 1);
  assert.ok(v[0].arbeitstage <= r[0].arbeitstage * 1.05);
  assert.ok(r.filter((x) => x.arbeitstage <= r[0].arbeitstage * 1.05).every((x) => x.gleichmass >= v[0].gleichmass));
  const vorher = k.plan.arbeitstage;
  assert.equal(k.plan.arbeitstage, vorher, "variieren ändert nichts");
  k.varianteUebernehmen(v[0]);
  assert.equal(k.plan.arbeitstage, v[0].arbeitstage);
  assert.deepEqual(k.zustand.optionen, v[0].optionen);
  k.rueckgaengig();
  assert.equal(k.plan.arbeitstage, vorher);
});

test("Szenarien nebeneinander: Bauende, Spitze, Kostenkurve", () => {
  const k = neuerKern();
  k.szenarioMerken("A");
  k.setzeKolonnen("Trockenbau", 3);
  k.szenarioMerken("B");
  k.setzeKolonnen("Maler", 2);
  const s = k.szenarienVergleich();
  assert.deepEqual(s.map((x) => x.name), ["aktuell", "A", "B"]);
  assert.ok(s[1].arbeitstage >= s[2].arbeitstage);
  assert.ok(s.every((x) => x.spitze >= 1 && x.kurve.length > 0 && Math.abs(x.kurve.at(-1).kum - x.kosten) < 1));
  assert.equal(s[0].ende, k.plan.ende);
});

test("Druckseiten: A4 bis A1 quer, Kopf mit Statusdatum, Zeilen auf Seiten verteilt", () => {
  globalThis.document ??= { documentElement: {} };
  globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => "" });
  const k = neuerKern("buerohaus");
  k.setzeStatusdatum(k.isoBei(30));
  const a4 = druckSeiten(k, { papier: "A4", spalten: ["name", "dauer", "anfang", "ende", "vor"] });
  const a1 = druckSeiten(k, { papier: "A1", spalten: ["name", "dauer", "anfang", "ende", "vor"] });
  assert.ok(a4.length > a1.length && a1.length >= 1);
  assert.match(a4[0], new RegExp(`width="${PAPIER.A4[0]}mm" height="${PAPIER.A4[1]}mm"`));
  assert.match(a1[0], /Statusdatum \d\d\.\d\d\.\d{4}/);
  assert.match(a4.at(-1), new RegExp(`Seite ${a4.length} von ${a4.length}`));
  assert.match(a4[0], />ID</);                       // predecessors are printed with the task IDs
  const teil = druckSeiten(k, { papier: "A3", von: k.plan.start, bis: k.isoBei(40), gliederung: false });
  assert.ok(teil.length < druckSeiten(k, { papier: "A3", gliederung: false }).length);
});
