// Das Layout als Daten: der Rahmen Standard, seine Belegung, das Auffangen fehlender Funktionen; die
// Kennzahlen je Station kommen aus dem Kern.   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RAHMEN, STANDARD, PRAESENTATION, BUEHNE, SEITEN, BAUSTEINE, FUNKTIONEN, LIEFERANT, ALLE_STATIONEN, blaetter, eintrag, festeBausteine,
         erreichteFunktionen, zusammensetzen, rahmenVon } from "../app/layout-beschreibungen.js";
import { erzeugeKern } from "../app/kern.js";
import { setzeSprache } from "../app/texte.js";

const kopie = (x) => JSON.parse(JSON.stringify(x));
const fehlt = (b) => { const f = erreichteFunktionen(b); return FUNKTIONEN.filter((x) => !f.has(x)); };

test("Ein Layout (Standard) und der Präsentationsmodus; Blätter eindeutig, Vorgaben zeigen auf Blätter", () => {
  assert.deepEqual(Object.keys(RAHMEN), ["standard", "praesentation"]);
  for (const id of Object.keys(RAHMEN)) {
    const r = rahmenVon({ rahmen: id }), b = blaetter(id);
    assert.equal(new Set(b).size, b.length, `${id}: Blattnamen doppelt`);
    for (const v of Object.values(r.vorgabe)) assert.ok(b.includes(v), `${id}: Vorgabe ${v} ist kein Blatt`);
  }
  assert.equal(rahmenVon({ rahmen: "stapel" }).id, "standard", "ein alter Rahmen gilt als Standard");
});

test("Standard ist vollständig, ohne dass etwas aufgefangen wird: jede Funktion erreichbar", () => {
  const { beschreibung, hinweise, aufgefangen } = zusammensetzen(STANDARD);
  assert.deepEqual(hinweise, []);
  assert.deepEqual(aufgefangen, []);
  assert.deepEqual(fehlt(beschreibung), []);
  assert.deepEqual(beschreibung.stationen.liste, ALLE_STATIONEN);
  for (const s of beschreibung.stationen.liste) assert.ok(SEITEN[s], `Station ${s}`);
  assert.deepEqual(zusammensetzen().beschreibung, beschreibung, "ohne Angabe: Standard");
});

test("Präsentationsmodus: die Bühne hat alles der früheren Präsentation, Esc führt zu Standard; zusammen jede Funktion", () => {
  const { beschreibung, hinweise, aufgefangen } = zusammensetzen(PRAESENTATION);
  assert.deepEqual(hinweise, []);
  assert.deepEqual(aufgefangen, [], "nichts aufgefangen: der Rest ist in Standard");
  const f = erreichteFunktionen(beschreibung);
  assert.deepEqual(BUEHNE.filter((x) => !f.has(x)), []);
  assert.ok(festeBausteine(beschreibung).includes("zurueck"), "der Weg zurück");
  assert.ok(erreichteFunktionen(zusammensetzen(STANDARD).beschreibung).has("praesentation"), "der Weg hinein");
  assert.equal(beschreibung.optionen.ansicht.leisten, false, "die 3D-Ansicht ohne eigene Leisten");
  const zusammen = new Set([...f, ...erreichteFunktionen(zusammensetzen(STANDARD).beschreibung)]);
  assert.deepEqual(FUNKTIONEN.filter((x) => !zusammen.has(x)), []);
});

test("Stationen nennen nur Komponenten; jede Funktion hat einen Lieferanten", () => {
  for (const [id, s] of Object.entries(SEITEN))
    for (const e of [...s.haupt, ...(s.seite || [])]) assert.ok(BAUSTEINE[eintrag(e).b]?.einmal, `Station ${id}: ${eintrag(e).b}`);
  for (const f of FUNKTIONEN) if (f !== "stationKennzahlen") assert.ok(BAUSTEINE[LIEFERANT[f]]?.liefert.includes(f), `Lieferant für ${f}`);
  assert.equal(LIEFERANT.abspielen, "abspielen", "lieber der kleine Knopf als die 3D-Leiste");
});

test("Eine leere Belegung fängt alles auf", () => {
  const { beschreibung, aufgefangen } = zusammensetzen({ rahmen: "standard", bereiche: {} });
  assert.deepEqual(fehlt(beschreibung), []);
  assert.ok(beschreibung.stationen.liste.includes("weitere"), "Station weitere");
  assert.ok(aufgefangen.includes("terminplan") && aufgefangen.includes("stationen") && aufgefangen.includes("seite"));
  assert.ok(festeBausteine(beschreibung).includes("menue"), "kleine Bausteine in die Leiste");
});

test("Fehlt eine Gruppe, landet sie auf der Station „Weitere“", () => {
  const d = kopie(STANDARD);
  d.bereiche.leiste.push("3d-farbe", "3d-schalter");   // fest in der Leiste: zählen dort
  const b = zusammensetzen(d);
  assert.deepEqual(b.aufgefangen, []);
  assert.ok(festeBausteine(b.beschreibung).includes("3d-farbe"));
  // ohne die Leisten der 3D-Ansicht fehlen ihre Gruppen
  const ohne = zusammensetzen(STANDARD).beschreibung;
  ohne.optionen.ansicht = { leisten: false };
  assert.deepEqual(fehlt(ohne), ["ansichtWahl", "farbwahl", "3dSchalter", "legende"]);
});

test("Unbekanntes wird übersprungen, Doppeltes nur einmal gesetzt", () => {
  const { beschreibung, hinweise } = zusammensetzen({ rahmen: "gibtsnicht",
    stationen: { liste: ["terminplan", "gibtsnicht", "terminplan"] },
    bereiche: { links: ["ansicht", "zauberstab"], ort: ["ansicht", "stationen"], nirgends: ["kennzahlen"] } });
  assert.equal(beschreibung.rahmen, "standard");
  assert.deepEqual(hinweise.map((h) => `${h.art}:${h.wert}`).sort(),
    ["baustein:zauberstab", "bereich:nirgends", "doppelt:ansicht", "rahmen:gibtsnicht", "station:gibtsnicht"]);
  assert.deepEqual(beschreibung.stationen.liste.filter((s) => s !== "weitere"), ["terminplan"]);
  const fest = festeBausteine(beschreibung);
  assert.equal(fest.filter((b) => b === "ansicht").length, 1);
  assert.ok(fest.includes("kennzahlen"), "aus dem unbekannten Bereich in die Leiste");
});

test("Kein Wort „Fahrplan“, kein Layout-Wechsel, kein Gestalter mehr", () => {
  const quelle = ["layout-beschreibungen.js", "layouts.js", "bausteine.js", "hilfen.js", "tipps.js", "texte.js", "studio.html"]
    .map((f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8")).join("\n");
  for (const wort of ["Fahrplan", "fahrplan", "layoutWechsel", "gestalter.js", "Gestalter", "bauablauf-layout/1"])
    assert.ok(!quelle.includes(wort), wort);
});

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));

test("Kern: Gewerke bei der Arbeit und Kennzahl je Station", () => {
  setzeSprache("de");
  const k = erzeugeKern(analyse, { speichern: false });
  assert.deepEqual(k.gewerkeBei(0), [k.plan.vorgaenge.find((v) => v.tagAnfang === 0).gewerk]);
  assert.deepEqual(k.gewerkeBei(k.plan.arbeitstage + 5), []);
  const mitte = k.gewerkeBei(Math.floor(k.plan.arbeitstage / 2));
  assert.ok(mitte.length >= 1 && new Set(mitte).size === mitte.length);
  const z = k.schrittKennzahlen();
  // every station but Filme has a key figure (the scenarios live in the left bar)
  assert.deepEqual(Object.keys(z).sort(), Object.keys(SEITEN).filter((s) => s !== "filme").sort());
  assert.equal(z.modell, `${k.plan.wochen} Wo.`);
  assert.equal(z.terminplan, `${k.plan.vorgaenge.length} Vorg.`);
  k.szenarioMerken("A");
  assert.equal(k.schrittKennzahlen().filme, undefined);
  k.setzeSprache("en");
  assert.equal(k.schrittKennzahlen().modell, `${k.plan.wochen} wk`);
  k.setzeSprache("de");
});
