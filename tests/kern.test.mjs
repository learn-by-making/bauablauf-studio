// Core without a browser: output rates, calendar commands, project file round trip, undo,
// language.   node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { PROJEKT_FORMAT } from "../app/planweg.js";
import { planen } from "../app/engine.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = (opt = {}) => erzeugeKern(analyse, { speichern: false, pfade: { ifc: "C:\\x\\Buerohaus_Eichenhain.ifc" }, ...opt });
/** the plan as before the Zusatzvorgänge (for the tests that pin dates) */
const ohneZusatz = (k) => { k.gemeinsam(() => { for (const e of k.zusatz()) k.setzeZusatz(e.id, { aus: true }); }); return k; };

test("Kern läuft ohne Browser, Vorgabe Berlin", () => {
  const k = ohneZusatz(neuerKern());
  assert.equal(k.fehler, null);
  assert.equal(k.zustand.kalender.bundesland, "BE");
  assert.equal(k.plan.ende, "2028-02-02");   // with the fit-out rates as termine.py and the drying gaps; before them 2027-09-13
  assert.equal(k.isoBei(0), "2027-03-01");
  assert.equal(k.tagBei("2027-03-09"), 5);    // 8 March is Frauentag in Berlin
  assert.equal(k.freiGrund("2027-03-26"), "Karfreitag");
});

test("Kalender-Befehle planen neu und sind rückgängig machbar", () => {
  const k = ohneZusatz(neuerKern());
  k.setzeBundesland("");
  assert.equal(k.plan.ende, "2028-01-26");
  k.schliesszeitHinzufuegen({ von: "2027-08-02", bis: "2027-08-13", name: "Betriebsferien" });
  assert.equal(k.zustand.kalender.schliesszeiten.length, 1);
  assert.equal(k.plan.ende, "2028-02-09");
  k.rueckgaengig();
  assert.equal(k.plan.ende, "2028-01-26");
  k.wiederholen();
  k.schliesszeitEntfernen(0);
  assert.equal(k.zustand.kalender.schliesszeiten.length, 0);
  k.setzeBundesland("XX");                     // unknown: ignored
  assert.equal(k.zustand.kalender.bundesland, "");
});

test("Leistungswerte: Befehl ändert die Dauer, Vorgabe stellt zurück", () => {
  const k = neuerKern();
  const tb = () => k.plan.vorgaenge.filter((v) => v.gewerk === "Trockenbau").reduce((s, v) => s + v.dauer, 0);
  const vorher = tb();
  assert.deepEqual(k.leistungVon("Trockenbau", "m²"), { wert: 25, vorgabe: 25, geaendert: false });   // rate as termine.py, before 45
  k.setzeLeistung("Trockenbau", "m²", 90);
  assert.deepEqual(k.leistungVon("Trockenbau", "m²"), { wert: 90, vorgabe: 25, geaendert: true });
  assert.ok(tb() < vorher);
  k.setzeLeistung("Trockenbau", "m²", 25);    // the default again: no override kept
  assert.deepEqual(k.zustand.leistung, {});
  k.setzeLeistung("Trockenbau", "m²", 30);
  k.setzeLeistung("Estrich", "m²", 600);
  k.leistungZuruecksetzen("Trockenbau");
  assert.deepEqual(Object.keys(k.zustand.leistung), ["Estrich"]);
  k.leistungZuruecksetzen();
  assert.equal(tb(), vorher);
  assert.deepEqual(k.einheitenVon("Fassade und Fenster").sort(), ["St", "m²"]);
});

test("Projektdatei: speichern und in einem neuen Kern öffnen", () => {
  const a = neuerKern();
  a.setzeStart("2027-04-05");
  a.setzeKolonnen("Trockenbau", 2);
  a.setzeReihenfolge("abschnittsweise");
  a.setzeLeistung("Estrich", "m²", 400);
  a.setzeBundesland("BY");
  a.schliesszeitHinzufuegen({ von: "2027-12-24", bis: "2028-01-01", name: "Weihnachten" });
  const v = a.plan.vorgaenge[5];
  a.aendereVorgang(v.schluessel, { dauer: v.dauer + 3, fortschritt: 40 });
  a.basisplanFestlegen();
  a.szenarioMerken("Variante A");
  a.setzeZeit(a.plan.arbeitstage / 2);
  const text = a.exportProjekt();
  const d = JSON.parse(text);
  assert.equal(d.format, PROJEKT_FORMAT);
  assert.deepEqual(d.modell, { projekt: analyse.projekt, ifc: "Buerohaus_Eichenhain.ifc", elemente: analyse.elemente.length });

  const b = neuerKern();
  const r = b.projektOeffnen(text);
  assert.equal(r.geoeffnet, true);
  assert.deepEqual(b.zustand, a.zustand);
  assert.equal(b.plan.ende, a.plan.ende);
  assert.equal(b.plan.vorgaenge[5].dauer, v.dauer + 3);
  assert.equal(b.szenarien.length, 1);
  assert.equal(b.szenarien[0].name, "Variante A");
  assert.ok(Math.abs(b.zeit - a.zeit) <= 1);
  // undo brings back the state from before opening, scenarios included
  b.rueckgaengig();
  assert.equal(b.zustand.start, "2027-03-01");
  assert.equal(b.szenarien.length, 0);
  b.wiederholen();
  assert.equal(b.zustand.start, "2027-04-05");
  assert.equal(b.szenarien.length, 1);
});

test("Projektdatei: alte Datei ohne neue Felder wird ergänzt", () => {
  const k = neuerKern();
  const alt = { format: "bauablauf-projekt/1", modell: { projekt: analyse.projekt },
    zustand: { start: "2027-05-03", kolonnen: { Maler: 2, Estrich: "x" }, optionen: { "Gibt es nicht": "q" }, unbekannt: 1 } };
  const r = k.projektOeffnen(JSON.stringify(alt));
  assert.equal(r.geoeffnet, true);
  assert.equal(k.zustand.start, "2027-05-03");
  assert.deepEqual(k.zustand.kolonnen, { Maler: 2 });
  assert.equal(k.zustand.kalender.bundesland, "BE");
  assert.deepEqual(k.zustand.leistung, {});
  assert.equal(k.zustand.reihenfolge, "geschossweise");
  assert.ok(!("Gibt es nicht" in k.zustand.optionen));
});

test("Projektdatei: falsche Dateien und anderes Modell", () => {
  const k = neuerKern();
  assert.throws(() => k.projektOeffnen("kein json"), /keine JSON-Datei/);
  assert.throws(() => k.projektOeffnen(JSON.stringify({ format: "bauablauf-plan/1" })), /Plan-Export/);
  assert.throws(() => k.projektOeffnen(JSON.stringify({ format: "etwas/1", zustand: {} })), /keine Bauablauf-Projektdatei/);
  assert.throws(() => k.projektOeffnen(JSON.stringify({ format: "bauablauf-projekt/4", zustand: {} })), /neuere Format 4/);
  const fremd = JSON.stringify({ format: "bauablauf-projekt/1", modell: { projekt: "Anderes Haus", ifc: "Anderes.ifc", elemente: 3 },
    zustand: { start: "2027-06-01" } });
  const r = k.projektOeffnen(fremd);
  assert.equal(r.geoeffnet, false);
  assert.equal(r.abweichungen.length, 3);
  assert.equal(k.zustand.start, "2027-03-01");           // unchanged
  assert.equal(k.projektOeffnen(fremd, { trotzdem: true }).geoeffnet, true);
  assert.equal(k.zustand.start, "2027-06-01");
});

test("Englisch: Meldungen aus Kern und Engine übersetzt", () => {
  const k = neuerKern({ sprache: "en" });
  assert.equal(k.sprache, "en");
  assert.throws(() => k.projektOeffnen("{"), /not a JSON file/);
  // a cycle is reported in English and taken back
  const [a, b] = k.plan.vorgaenge;
  let meldung = "";
  k.on("fehler", (m) => { meldung = m; });
  k.aendereVorgang(a.schluessel, { vor: [{ von: b.schluessel, typ: "EA", abstand: 0 }] });
  assert.match(meldung, /^Cycle in the predecessors/);
  assert.equal(k.fehler, null);
  assert.equal(k.datumBei(0, { day: "numeric", month: "long", year: "numeric" }), "1 March 2027");
  k.setzeSprache("de");
  assert.equal(k.datumBei(0, { day: "numeric", month: "long", year: "numeric" }), "1. März 2027");
});

// slabs by geometry: the Ziegelhof files a slab under the storey it carries (Eichenhain: under the one below,
// tests/zusatz.test.mjs checks that its plan stays as it was)
const ziegelhof = JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8"));
test("Decken nach Geometrie: im Ziegelhof beginnt keine Wand vor der Decke, auf der sie steht", () => {
  // by trade and by Vergabeeinheit (the slabs are the work step "Rohbau Decken" of the Betonarbeiten)
  for (const [gliederung, ve] of [["gewerk", ""], ["vergabe", "|DIN 18331 Betonarbeiten"]]) for (const optionen of [{}, { [ziegelhof.gebaeude[0].gebaeude]: "1" }]) {
    const p = planen(ziegelhof, { start: "2027-03-01", optionen, zusatz: [], gliederung });
    const boeden = p.vorgaenge.filter((v) => v.teil === "boden");
    assert.deepEqual([...new Set(boeden.map((v) => v.geschoss))], ["Erdgeschoss", "1. Obergeschoss", "2. Obergeschoss", "3. Obergeschoss"]);
    // the slab under the EG is the "Decke über UG" of the model, and it comes after the UG walls
    const ug = ziegelhof.elemente.find((e) => e.name === "Decke über UG");
    assert.ok(boeden.some((v) => v.elemente.includes(ug.id)));
    for (const w of p.vorgaenge.filter((v) => v.gewerk === "Rohbau Wände und Stützen" && v.geschossIndex > 0)) {
      // the slab it stands on: its section's (slabs are split by section), else the other sections'
      const hier = boeden.filter((v) => v.geschoss === w.geschoss), eigene = hier.filter((v) => v.abschnitt === w.abschnitt);
      for (const b of eigene.length ? eigene : hier) assert.ok(w.tagAnfang > b.tagEnde, `${w.name} vor ${b.name}`);
      for (const b of boeden.filter((v) => v.geschossIndex === w.geschossIndex + 1)) assert.ok(b.tagAnfang > w.tagAnfang, `${b.name} vor ${w.name}`);
    }
    // a split adds a suffix only where a storey has both parts; the stairs keep the old key
    const eg = p.vorgaenge.filter((v) => v.geschoss === "Erdgeschoss" && v.gewerk === "Rohbau Decken" && v.abschnitt.endsWith("BA1"));
    assert.deepEqual(eg.map((v) => v.schluessel.split("|").slice(2).join("|")).sort(), [`Rohbau Decken${ve}`, `Rohbau Decken${ve}|boden`]);
    // the lowest storey has no floor slab (the ground slab belongs to the Gründung)
    assert.ok(!p.vorgaenge.some((v) => v.teil === "boden" && v.geschossIndex === 0));
  }
});
