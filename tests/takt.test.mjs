// Algorithmic planning: the trade sequence as rules (lags in calendar days), conflicts, crew load.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { terminieren, erzeugeKalender, regelnVon, NACH, konfliktePruefen, auslastung, msProjectLesen } from "../app/engine.js";
import { vorgaengerLesen, vorgaengerText } from "../app/tabelle.js";
import { erzeugeKern } from "../app/kern.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = () => erzeugeKern(analyse, { speichern: false, sprache: "de" });
const MOFR = erzeugeKalender({ bundesland: "", schliesszeiten: [] });

test("Regeln: Vorgabe = NACH, eigene Regel ersetzt die Vorgänger eines Gewerks", () => {
  const r = regelnVon({});
  assert.deepEqual(r.Estrich, [{ vor: "Trockenbau", typ: "EA", abstand: 0, einheit: "AT" }]);
  assert.equal(Object.keys(r).length, Object.keys(NACH).length);
  const e = regelnVon({ Bodenbelag: [{ vor: "Estrich", abstand: "21", einheit: "KT", typ: "XX" }] });
  assert.deepEqual(e.Bodenbelag, [{ vor: "Estrich", typ: "EA", abstand: 21, einheit: "KT" }]);
});

test("Abstand in Kalendertagen: über das Wochenende gezählt", () => {
  const v = [{ schluessel: "A", dauer: 5, links: [] },
    { schluessel: "B", dauer: 2, links: [{ von: "A", typ: "EA", abstand: 7, einheit: "KT" }] },
    { schluessel: "C", dauer: 2, links: [{ von: "A", typ: "EA", abstand: 7 }] }];
  terminieren(v, "2027-03-01", MOFR);
  assert.equal(v[0].ende, "2027-03-05");
  assert.equal(v[1].start, "2027-03-15");    // Fri 5 + 7 calendar days = Fri 12 → start Mon 15
  assert.equal(v[1].links[0].abstandAT, 5);  // = 5 working days here
  assert.equal(v[2].start, "2027-03-17");    // 7 working days
});

test("Kern: Regel „Estrich → Bodenbelag EA + 21 KT“ gilt für alle Abschnitte und Geschosse", () => {
  const k = neuerKern();
  const ende0 = k.plan.ende;
  const r = k.regeln().regeln;
  // the default (T7): Estrich → Bodenbelag EA + 42 KT for drying, not a change of the user's
  assert.deepEqual(r.Bodenbelag, [{ vor: "Maler", typ: "EA", abstand: 0, einheit: "AT" }, { vor: "Estrich", typ: "EA", abstand: 42, einheit: "KT" }]);
  assert.deepEqual(k.regeln().geaendert, []);
  k.setzeRegel("Bodenbelag", [r.Bodenbelag[0], { vor: "Estrich", typ: "EA", abstand: 21, einheit: "KT" }]);
  assert.deepEqual(k.regeln().geaendert, ["Bodenbelag"]);
  const nach = new Map(k.plan.vorgaenge.map((v) => [v.schluessel, v]));
  const boden = k.plan.vorgaenge.filter((v) => v.gewerk === "Bodenbelag");
  assert.ok(boden.length > 1);
  for (const b of boden) {
    const l = b.links.find((x) => nach.get(x.von).gewerk === "Estrich");
    assert.ok(l && l.einheit === "KT" && l.abstand === 21);
    const e = nach.get(l.von);
    const tage = (new Date(b.start) - new Date(e.ende)) / 864e5;
    assert.ok(tage >= 22, `${b.name}: ${tage} Kalendertage nach dem Estrich`);
  }
  assert.ok(k.plan.ende <= ende0);   // a shorter gap than the default
  assert.throws(() => k.setzeRegel("Maler", [{ vor: "Maler" }]), /eigener Vorgänger/);
  // the predecessor text shows and reads calendar days
  const u = k.umgebung();
  assert.match(vorgaengerText(boden[0], u), /\+21 KT/);
  assert.deepEqual(vorgaengerLesen("3EA+21KT", u)[0].einheit, "KT");
  // MS Project XML: elapsed days (LagFormat 8) there and back
  const xml = k.exportMsProject();
  assert.match(xml, /<LinkLag>302400<\/LinkLag><LagFormat>8<\/LagFormat>/);
  assert.deepEqual(msProjectLesen(xml, k.plan).aenderungen, {});
  k.regelnZuruecksetzen();
  assert.equal(k.plan.ende, ende0);
  // saved with the project
  k.setzeRegel("Maler", [{ vor: "Trockenbau", typ: "EA", abstand: 3, einheit: "AT" }]);
  const b2 = neuerKern(); b2.projektOeffnen(k.exportProjekt());
  assert.deepEqual(b2.zustand.regeln, k.zustand.regeln);
});

test("Konflikte: gleicher Ort, Abstand nicht eingehalten, Kolonne doppelt belegt", () => {
  const v = (s, gewerk, a, e, links = [], extra = {}) => ({ schluessel: s, gewerk, gruppe: gewerk, abschnitt: "BA1", geschoss: "EG", tagAnfang: a, tagEnde: e, links, stand: "offen", ...extra });
  const plan = { vorgaenge: [
    v("A", "Estrich", 0, 4), v("B", "Fliesen", 3, 6),                                             // same spot, overlapping
    v("C", "Bodenbelag", 6, 8, [{ von: "A", typ: "EA", abstand: 10, einheit: "KT", abstandAT: 8 }]),  // lag not kept
    v("D", "Maler", 10, 14, [], { geschoss: "OG" }), v("E", "Maler", 12, 16, [], { geschoss: "1.OG" })] };
  const k = konfliktePruefen(plan, { kolonnen: { Maler: 1 } });
  const arten = k.map((x) => x.art).sort();
  assert.deepEqual(arten, ["abstand", "kolonne", "ort", "ort"]);
  const ort = k.find((x) => x.art === "ort" && x.vorgaenge.includes("B"));
  assert.deepEqual([ort.von, ort.bis, ort.tage, ort.schwere], [3, 4, 2, "warnung"]);
  const ab = k.find((x) => x.art === "abstand");
  assert.deepEqual([ab.soll, ab.ist, ab.einheit], [10, 1, "KT"]);
  const ko = k.find((x) => x.art === "kolonne");
  assert.deepEqual([ko.von, ko.bis, ko.soll], [12, 14, 1]);
  assert.equal(konfliktePruefen(plan, { kolonnen: { Maler: 2 } }).filter((x) => x.art === "kolonne").length, 0);
});

test("Auslastung je Gewerk und Woche, Spitze, Konflikte im Kern", () => {
  const k = neuerKern();
  const a = k.auslastung;
  assert.ok(a.wochen.length >= k.plan.wochen);
  assert.ok(a.spitze >= 1 && a.gewerke.every((g) => g.werte.length === a.wochen.length));
  k.setzeKolonnen("Trockenbau", 2);
  assert.equal(k.auslastung.gewerke.find((g) => g.gewerk === "Trockenbau").kolonnen, 2);
  assert.ok(Array.isArray(k.konflikte));
  assert.ok(k.konflikte.every((x) => ["ort", "abstand", "kolonne"].includes(x.art)));
  // a plan of the engine never books more packages than crews (the takt links see to that)
  assert.equal(k.konflikte.filter((x) => x.art === "kolonne").length, 0);
  const plan0 = { arbeitstage: 3, start: "2027-03-01", ende: "2027-03-03",
    vorgaenge: [{ gewerk: "X", gruppe: "", tagAnfang: 0, tagEnde: 2 }, { gewerk: "X", gruppe: "", tagAnfang: 1, tagEnde: 1 }] };
  assert.deepEqual(auslastung(plan0, { kalender: MOFR }).gewerke[0].werte, [2]);
});
