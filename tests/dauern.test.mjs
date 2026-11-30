// Realistic durations of the sketch (T7): fit-out rates as the Ziegelhof demo's termine.py, default drying gaps,
// commissioning and defects as Zusatzvorgänge, the lift after the roof, the foundations after the excavation.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planen, regelnVon, NACH, STANDARD_ABSTAENDE, ZUSATZ_STANDARD, LEISTUNG } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";

const lesen = (pfad) => JSON.parse(readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8"));
const ziegelhof = lesen("demo/analyse/ziegelhof.json"), eichenhain = lesen("demo/analyse/eichenhain.json");
const kast = lesen("tests/fixtures/kastanienhof_teil.json");
const START = "2027-03-01";
const kalendertage = (von, bis) => (new Date(bis) - new Date(von)) / 864e5;
const nachSchluessel = (p) => new Map(p.vorgaenge.map((v) => [v.schluessel, v]));
const katalogZeile = (id) => ziegelhof.katalog.find((r) => r.id === id);

test("Dauern: Ausbau-Leistungen wie termine.py, im Katalog und ohne Katalog", () => {
  for (const [id, wert] of [["putz.innen", 35], ["trockenbau.wand", 25], ["estrich.estrich", 90], ["trockenbau.unterdecke", 30],
    ["fliesen.boden", 20], ["maler.wand", 50], ["bodenbelag.elastisch", 25], ["tischler.innentuer", 5]]) {
    const r = katalogZeile(id);
    if (r) assert.equal(r.leistung, wert, id);
  }
  assert.equal(katalogZeile("aufzug").leistung, Math.round(10000 / 45) / 10000);   // 45 working days per lift
  assert.deepEqual([LEISTUNG.Trockenbau["m²"], LEISTUNG.Estrich["m²"], LEISTUNG.Fliesen["m²"], LEISTUNG.Unterdecken["m²"],
    LEISTUNG.Maler["m²"], LEISTUNG.Bodenbelag["m²"], LEISTUNG["Innentüren"].St], [25, 90, 20, 30, 50, 25, 5]);
});

test("Dauern: die Standard-Abstände stehen in den Regeln als Vorgabe, Katalog und Engine stimmen überein", () => {
  const r = regelnVon({}, NACH);
  assert.deepEqual(r.Fliesen, [{ vor: "Estrich", typ: "EA", abstand: 28, einheit: "KT" }]);
  assert.deepEqual(r.Bodenbelag.find((x) => x.vor === "Estrich"), { vor: "Estrich", typ: "EA", abstand: 42, einheit: "KT" });
  assert.deepEqual(r.Maler.find((x) => x.vor === "Innenputz"), { vor: "Innenputz", typ: "EA", abstand: 14, einheit: "KT" });
  // every gap's predecessor is a default predecessor, in NACH (where the step exists there) and in the catalogue's work steps
  const stufen = Object.fromEntries(ziegelhof.stufen.map((s) => [s.name, s.nach]));
  for (const [nach, vor] of Object.entries(STANDARD_ABSTAENDE)) {
    for (const v of Object.keys(vor)) {
      assert.ok(stufen[nach].includes(v), `Katalog: ${v} → ${nach}`);
      if (NACH[nach]) assert.ok(NACH[nach].includes(v), `NACH: ${v} → ${nach}`);
    }
  }
  // the rules panel: defaults, not the user's changes
  const k = erzeugeKern(ziegelhof, { speichern: false });
  const { regeln, geaendert } = k.regeln();
  assert.deepEqual(geaendert, []);
  assert.deepEqual(regeln.Unterdecken.find((x) => x.vor === "Estrich"), { vor: "Estrich", typ: "EA", abstand: 7, einheit: "KT" });
});

for (const [name, analyse] of [["Ziegelhof (Katalog)", ziegelhof], ["Eichenhain (ohne Katalog)", eichenhain]]) {
  test(`Dauern: Fliesen beginnen frühestens 28 Kalendertage nach ihrem Estrich — ${name}`, () => {
    const p = planen(analyse, { start: START }), nach = nachSchluessel(p);
    const fliesen = p.vorgaenge.filter((v) => v.gewerk === "Fliesen");
    assert.ok(fliesen.length);
    let geprueft = 0;
    for (const f of fliesen) {
      for (const l of f.links.filter((x) => nach.get(x.von).gewerk === "Estrich")) {
        assert.equal(l.einheit, "KT");
        assert.equal(l.abstand, 28);
        assert.ok(kalendertage(nach.get(l.von).ende, f.start) > 28, `${f.name}: ${kalendertage(nach.get(l.von).ende, f.start)} Kalendertage`);
        geprueft++;
      }
    }
    assert.ok(geprueft > 0, "at least one tile task follows a screed");
  });
}

test("Dauern: der Aufzug beginnt nach der letzten Dachabdichtung seines Gebäudes, 45 AT je Aufzug", () => {
  const p = planen(ziegelhof, { start: START });
  const aufzug = p.vorgaenge.filter((v) => v.gewerk === "Aufzug");
  assert.ok(aufzug.length);
  for (const a of aufzug) {
    const dach = p.vorgaenge.filter((v) => v.gebaeude === a.gebaeude && (v.gewerk === "Dachabdichtung" || v.gewerk === "Dach"));
    assert.ok(dach.length);
    assert.ok(dach.every((d) => d.tagEnde < a.tagAnfang), `${a.name} beginnt ${a.start}, Dach endet ${dach.map((d) => d.ende)}`);
    // 1 / round(1 / 45, 4) = 45.05 working days per lift, rounded up to whole days
    const n = Math.round(a.mengeGesamt);
    assert.ok(n >= 1 && a.dauer >= 45 * n && a.dauer <= 46 * n, `${a.name}: ${a.dauer} AT für ${n} Aufzüge`);
  }
});

test("Dauern: jede Gründung beginnt nach den Erdarbeiten ihres Gebäudes, in jedem Abschnitt (Kastanienhof)", () => {
  const p = planen(kast, { start: START });
  const erd = p.vorgaenge.filter((v) => v.gewerk === "Erdarbeiten"), gruendung = p.vorgaenge.filter((v) => v.gewerk === "Gründung");
  assert.ok(erd.length && gruendung.length > 1);
  // the excavation is one element in one section; the foundations lie in all of them
  assert.ok(new Set(gruendung.map((v) => v.abschnitt)).size > new Set(erd.map((v) => v.abschnitt)).size);
  const ende = Math.max(...erd.map((v) => v.tagEnde));
  for (const g of gruendung) assert.ok(g.tagAnfang > ende, `${g.name} beginnt ${g.start}, Erdarbeiten enden ${erd.map((v) => v.ende)}`);
});

test("Dauern: Inbetriebnahme nach der Endmontage; Endreinigung → Mängel → Abnahme am Ende", () => {
  assert.deepEqual(ZUSATZ_STANDARD.map((e) => e.id),
    ["baustelleneinrichtung", "geruest-auf", "geruest-vorhalten", "geruest-ab", "inbetriebnahme", "endreinigung", "maengel", "abnahme"]);
  for (const analyse of [ziegelhof, eichenhain]) {
    const p = planen(analyse, { start: START });
    const z = (id) => p.vorgaenge.find((v) => v.zusatz === id);
    const ib = z("inbetriebnahme"), rein = z("endreinigung"), m = z("maengel"), ab = z("abnahme");
    assert.equal(ib.dauer, 15);
    assert.equal(m.dauer, 15);
    assert.equal(ib.gewerk, "TGA");
    assert.equal(m.gewerk, "Alle Gewerke");
    assert.ok(p.vorgaenge.filter((v) => v.gewerk === "Haustechnik Endmontage").every((v) => v.tagEnde < ib.tagAnfang));
    assert.ok(rein.links.some((l) => l.von === ib.schluessel), "Endreinigung folgt der Inbetriebnahme");
    assert.deepEqual(m.links.map((l) => l.von), [rein.schluessel]);
    assert.deepEqual(ab.links.map((l) => l.von), [m.schluessel]);
    assert.equal(p.ende, ab.ende);
    // the last four rows
    assert.deepEqual(p.vorgaenge.slice(-4).map((v) => v.zusatz), ["inbetriebnahme", "endreinigung", "maengel", "abnahme"]);
  }
});

test("Dauern: eine Regel der Nutzerin für Fliesen ersetzt den Standard-Abstand", () => {
  const k = erzeugeKern(ziegelhof, { speichern: false });
  const ende0 = k.plan.ende;
  k.setzeRegel("Fliesen", [{ vor: "Estrich", typ: "EA", abstand: 0, einheit: "AT" }]);
  assert.deepEqual(k.regeln().geaendert, ["Fliesen"]);
  const nach = nachSchluessel(k.plan);
  const links = k.plan.vorgaenge.filter((v) => v.gewerk === "Fliesen").flatMap((v) => v.links.filter((l) => nach.get(l.von).gewerk === "Estrich"));
  assert.ok(links.length);
  assert.ok(links.every((l) => l.abstand === 0 && l.einheit !== "KT"));
  assert.ok(k.plan.ende <= ende0);
  k.setzeRegel("Fliesen", null);   // back to the default
  assert.equal(k.plan.ende, ende0);
});

test("Dauern: eine Projektdatei mit eigener Liste der Zusatzvorgänge behält sie (ohne die neuen)", () => {
  const alt = ZUSATZ_STANDARD.filter((e) => e.id !== "inbetriebnahme" && e.id !== "maengel");
  const p = planen(eichenhain, { start: START, zusatz: alt });
  assert.deepEqual(p.vorgaenge.filter((v) => v.zusatz).map((v) => v.zusatz), alt.map((e) => e.id));
});
