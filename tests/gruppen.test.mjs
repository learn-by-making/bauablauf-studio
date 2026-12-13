// Groups (Rohbau, Hülle, TGA, Innenausbau) of the work steps in the plan: each step has the group of
// app/gewerke.js (written from bauablauf/gewerke.py), also when the analysis' work steps carry none.
//   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planen } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";
import { STUFEN } from "../app/gewerke.js";

const lesen = (name) => JSON.parse(readFileSync(new URL(`../demo/analyse/${name}.json`, import.meta.url), "utf8"));
const gruppeJeGewerk = (plan) => {
  const m = new Map();
  for (const v of plan.vorgaenge) if (!v.zusatz) {
    assert.ok(!m.has(v.gewerk) || m.get(v.gewerk) === v.gruppe, `${v.gewerk}: eine Gruppe`);
    m.set(v.gewerk, v.gruppe);
  }
  return m;
};
const ERWARTET = { "Dachabdichtung": "Hülle", "Dachbegrünung": "Hülle", "Klempner": "Hülle", "Innenputz": "Innenausbau",
                   "Aufzug": "TGA", "Außenanlagen": "Hülle" };

test("Gruppen: die neuen Arbeitsstufen haben im Plan nach Vergabeeinheit die Gruppe ihrer Arbeit", () => {
  const gesehen = new Set();
  for (const name of ["ziegelhof", "kastanienhof"]) {
    const m = gruppeJeGewerk(planen(lesen(name), { start: "2027-03-01" }));
    for (const [g, gruppe] of Object.entries(ERWARTET)) if (m.has(g)) { assert.equal(m.get(g), gruppe, `${name}: ${g}`); gesehen.add(g); }
    // and every work step of the plan has the group of app/gewerke.js
    const stufe = new Map(STUFEN.map((s) => [s.name, s.gruppe]));
    for (const [g, gruppe] of m) assert.equal(gruppe, stufe.get(g), `${name}: ${g} wie app/gewerke.js`);
  }
  assert.deepEqual([...gesehen].sort(), Object.keys(ERWARTET).sort(), "alle sechs kommen in den zwei Beispielen vor");
});

test("Gruppen: die Kolonnen und Leistungswerte stehen je Gruppe in Arbeitsreihenfolge (Kastanienhof)", () => {
  const k = erzeugeKern(lesen("kastanienhof"), { speichern: false, sprache: "de" });
  const liste = k.schrittListe();
  assert.equal(liste.find((s) => s.name === "Aufzug").gruppe, "TGA");
  assert.equal(liste.find((s) => s.name === "Innenputz").gruppe, "Innenausbau");
  // the groups follow each other as blocks: no group comes back after another one began (except the final services)
  const folge = liste.map((s) => s.gruppe).filter((g, i, a) => g !== a[i - 1]);
  assert.deepEqual(folge, ["Rohbau", "Hülle", "TGA", "Innenausbau", "TGA", "Hülle"], folge.join(" › "));
});
