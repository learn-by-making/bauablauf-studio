// Builds tests/fixtures/kastanienhof_teil.json (tests/teilen.test.mjs) from the Kastanienhof demo app: only the slabs,
// foundations, walls and columns of UG and EG, without geometry and text fields, so the file stays small.
//   node scripts/fixture_kastanienhof.mjs demo/kastanienhof/Bauablauf-Studio_Buerohaus_Kastanienhof.html tests/fixtures/kastanienhof_teil.json
// GPL-3.0-or-later, part of bauablauf-4d.
import { readFileSync, writeFileSync } from "node:fs";
const [quelle, ziel] = process.argv.slice(2);
const h = readFileSync(quelle, "utf8");
const a = JSON.parse(h.match(/<script type="application\/json" id="analyse"[^>]*>([\s\S]*?)<\/script>/)[1]);
const GEWERKE = new Set(["Rohbau Decken", "Gründung", "Rohbau Wände und Stützen"]);
const GESCHOSSE = new Set(["Untergeschoss", "Erdgeschoss"]);
const r3 = (x) => Math.round(x * 1000) / 1000;
const elemente = a.elemente.filter((e) => GEWERKE.has(e.gewerk) && GESCHOSSE.has(e.geschoss)).map((e) => {
  const rest = Object.fromEntries(["id", "klasse", "typ", "name", "gebaeude", "geschoss", "hoehe", "menge", "einheit", "gewerk", "kg", "art", "ve"].map((k) => [k, e[k]]));
  return { ...rest, min: e.min.map(r3), max: e.max.map(r3) };
});
const arten = new Set(elemente.map((e) => e.art));
const out = {
  format: a.format, projekt: a.projekt, ursprung: a.ursprung,
  gewerke: a.gewerke, gebaeude: a.gebaeude, geschosse: a.geschosse.filter((g) => GESCHOSSE.has(g.name)),
  elemente, positionen: [], katalog: a.katalog.filter((r) => arten.has(r.id)), stufen: a.stufen,
};
writeFileSync(ziel, JSON.stringify(out, null, 0) + "\n");
console.log(elemente.length, "elements");
