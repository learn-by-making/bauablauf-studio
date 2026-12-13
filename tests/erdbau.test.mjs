// Erdbau (app/engine.js erdbauVon): which elements are earthworks, from the Einordnung (the cost group of the
// element's catalogue row, else its own), not from names. The drawing view hides them.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erdbauVon } from "../app/engine.js";

const analyse = (name) => JSON.parse(readFileSync(new URL(`../demo/analyse/${name}.json`, import.meta.url), "utf8"));
const namen = (a) => a.elemente.filter((e) => erdbauVon(a).has(e.id)).map((e) => e.name).sort();

test("Ziegelhof and Kastanienhof: the excavation and the backfill are Erdbau, nothing else", () => {
  for (const name of ["ziegelhof", "kastanienhof"]) {
    assert.deepEqual(namen(analyse(name)), ["Baugrube", "Verfüllung Arbeitsraum"], name);
  }
  assert.equal(erdbauVon(analyse("eichenhain")).size, 0);
});

test("the rule is the cost group 310 (Baugrube/Erdbau) of the catalogue row, else of the element; a name does not count", () => {
  const a = {
    katalog: [{ id: "erd.baugrube", kg: "311" }, { id: "beton.wand", kg: "331 (außen, tragend) / 341" }],
    elemente: [
      { id: "1", name: "Grube", kg: "300", art: "erd.baugrube" },  // the row decides
      { id: "2", name: "Baugrube", kg: "331", art: "beton.wand" },  // the name does not
      { id: "3", name: "Aushub", kg: "312" },  // without a row: its own cost group
      { id: "4", name: "Wand", kg: "331" },
      { id: "5", name: "Verbau", kg: "312", art: "beton.wand" },  // a row wins over the element's own
    ],
  };
  assert.deepEqual([...erdbauVon(a)].sort(), ["1", "3"]);
  assert.equal(erdbauVon({ elemente: [] }).size, 0);
});
