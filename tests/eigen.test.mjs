// An own schedule with element links (T3): the model's IfcWorkSchedule read by the analysis (Ziegelhof: the tasks of
// ziegelhof/termine.py), planned by the app with its calendar, actuals and baselines, switchable to the sketch.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { planen } from "../app/engine.js";

const lesen = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");
const ziegelhof = JSON.parse(lesen("demo/analyse/ziegelhof.json"));
const eichenhain = JSON.parse(lesen("demo/analyse/eichenhain.json"));
const ifc = lesen("demo/ziegelhof/Buerohaus_Ziegelhof.ifc");
const kern = (a = ziegelhof) => erzeugeKern(a, { speichern: false, sprache: "de" });
const MOFR = { bundesland: "", schliesszeiten: [] };

test("Ziegelhof: der Terminplan des Modells kommt vollständig an", () => {
  const [tp] = ziegelhof.terminplaene;
  const eltern = new Set(tp.vorgaenge.map((v) => v.eltern).filter(Boolean));
  const aufgaben = tp.vorgaenge.filter((v) => !eltern.has(v.id));
  // every IfcTask of the IFC, the summary tasks (project, phases and storeys) apart
  assert.equal(tp.vorgaenge.length, (ifc.match(/=IFCTASK\(/g) || []).length);
  assert.equal(aufgaben.length, tp.vorgaenge.length - eltern.size);
  assert.ok(aufgaben.length >= 150, `${aufgaben.length} tasks`);
  assert.equal(tp.start, "2027-03-01");
  // every planned element in exactly one task; the furniture (not planned) is counted, not linked
  const ids = aufgaben.flatMap((v) => v.elemente);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, ziegelhof.elemente.length);
  assert.deepEqual(ziegelhof.modellpruefung.terminplan.verworfen, { "nicht eingeplant (Ausstattung/Möblierung (KG 610))": 10 });
  assert.equal(ziegelhof.modellpruefung.terminplan.elemente_verknuepft, ziegelhof.elemente.length);
});

test("Ziegelhof: aus dem Modell geplant, mit den Terminen des IFC (Mo–Fr)", () => {
  const k = kern();
  assert.deepEqual(k.terminplaeneImModell().map((p) => p.vorgaenge), [155]);
  assert.equal(k.zustand.kalender.bundesland, "BE");
  k.terminplanAusModell(0);
  assert.equal(k.quelle, "eigen");
  // the IFC's work calendar (5-Tage-Woche, no exceptions) comes with it: Monday–Friday without public holidays
  assert.deepEqual(ziegelhof.terminplaene[0].kalender, { name: "5-Tage-Woche", wochentage: [1, 2, 3, 4, 5], ausnahmen: [] });
  assert.deepEqual(k.zustand.kalender, { bundesland: "", schliesszeiten: [] });
  const p = k.plan, [tp] = ziegelhof.terminplaene;
  assert.equal(p.quelle, "eigen");
  assert.equal(p.vorgaenge.length, 155);
  assert.equal(p.start, "2027-03-01");
  assert.deepEqual(p.ohneVorgang, []);
  for (const v of p.vorgaenge) {
    assert.equal(v.start, v.datei.start, `${v.schluessel} Anfang`);
    assert.equal(v.ende, v.datei.ende, `${v.schluessel} Ende`);
  }
  assert.equal(p.ende, tp.vorgaenge.reduce((m, v) => (v.ende > m ? v.ende : m), ""));
  // the task keeps the file's id; trade and Vergabeeinheit from its elements; the outline from the summary tasks
  const fu = p.vorgaenge.find((v) => v.schluessel === "FU");
  assert.equal(fu.gewerk, "Gründung");
  assert.equal(fu.geschoss, "Untergeschoss");
  assert.match(fu.ve, /Betonarbeiten/);
  assert.deepEqual(fu.pfad, ["Baugrube, Gründung und Rohbau UG"]);
  const be = p.vorgaenge.find((v) => v.schluessel === "BE");
  assert.equal(be.elemente.length, 0);
  assert.equal(be.gewerk, "Baustelle");
  // no Zusatzvorgänge of the sketch: the model has its own site set-up and scaffold
  assert.ok(!p.vorgaenge.some((v) => v.zusatz));
  // costs, the calendar's holidays and MS Project work on it as on the sketch
  assert.ok(k.kosten.summen.wert > 0);
  assert.equal(k.kosten.summen.ohneVorgang, 0);
  assert.match(k.exportMsProject(), /<Name>Baugrube ausheben<\/Name>/);
  k.setzeBundesland("BE");
  assert.ok(k.plan.ende > p.ende, "public holidays push the end");
  // each side keeps its calendar: the sketch has its own (BE) back, the model schedule the one set on it
  k.setzeBundesland("BY");
  k.quelleWaehlen("skizze");
  assert.equal(k.zustand.kalender.bundesland, "BE");
  k.quelleWaehlen("eigen");
  assert.equal(k.zustand.kalender.bundesland, "BY");
  const k2 = kern();
  assert.equal(k2.projektOeffnen(k.exportProjekt()).geoeffnet, true);
  k2.quelleWaehlen("skizze");
  assert.equal(k2.zustand.kalender.bundesland, "BE");
});

test("Skizze und Modell: Umschalten hin und zurück behält Ist-Werte und Basispläne beider Seiten", () => {
  const k = kern();
  const skizze = k.plan.vorgaenge[2].schluessel;
  k.setzeIst(skizze, { anfang: "2027-03-01", prozent: 30 });
  k.basisplanFestlegen("Skizze");
  const r = k.terminplanAusModell(0);
  assert.equal(r.geaendert, true);
  assert.ok(r.warnung, "the first switch with facts warns");
  assert.deepEqual(k.zustand.ist, {});
  assert.equal(k.basisplaene.length, 0);
  k.setzeIst("AUS", { anfang: "2027-03-08", ende: "2027-03-17" });
  k.basisplanFestlegen("Modell");
  k.aendereVorgang("FU", { dauer: 7 });
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === "FU").dauer, 7);
  k.quelleWaehlen("skizze");
  assert.equal(k.quelle, "skizze");
  assert.deepEqual(Object.keys(k.zustand.ist), [skizze]);
  assert.deepEqual(k.basisplaene.map((b) => b.name), ["Skizze"]);
  k.quelleWaehlen("eigen");
  assert.deepEqual(Object.keys(k.zustand.ist), ["AUS"]);
  assert.deepEqual(k.basisplaene.map((b) => b.name), ["Modell"]);
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === "FU").dauer, 7);
  // undoable, one step each
  k.rueckgaengig();
  assert.equal(k.quelle, "skizze");
});

test("Projektdatei /3: Quelle, eigener Terminplan und die Ablage der Skizze gehen hin und zurück", () => {
  const k = kern();
  k.setzeIst(k.plan.vorgaenge[0].schluessel, { prozent: 50, anfang: "2027-03-01" });
  k.terminplanAusModell(0);
  k.setzeIst("BE", { anfang: "2027-03-01", ende: "2027-03-05" });
  const d = JSON.parse(k.exportProjekt());
  assert.equal(d.format, "bauablauf-projekt/3");
  assert.equal(d.zustand.quelle, "eigen");
  assert.equal(d.zustand.eigen.vorgaenge.length, ziegelhof.terminplaene[0].vorgaenge.length);
  assert.equal(d.zustand.eigen.herkunft, "modell");
  assert.ok(d.zustand.ablage.vergabe.ist);
  const k2 = kern();
  assert.equal(k2.projektOeffnen(JSON.stringify(d)).geoeffnet, true);
  assert.equal(k2.quelle, "eigen");
  assert.deepEqual(k2.zustand.ist, k.zustand.ist);
  assert.equal(k2.plan.ende, k.plan.ende);
  k2.quelleWaehlen("skizze");
  assert.equal(Object.keys(k2.zustand.ist).length, 1);
});

test("Projektdatei /2 öffnet als Skizze", () => {
  const k = kern();
  k.setzeIst(k.plan.vorgaenge[0].schluessel, { prozent: 50, anfang: "2027-03-01" });
  const d = JSON.parse(k.exportProjekt());
  d.format = "bauablauf-projekt/2";
  delete d.zustand.quelle; delete d.zustand.eigen;
  const k2 = kern();
  assert.equal(k2.projektOeffnen(JSON.stringify(d)).geoeffnet, true);
  assert.equal(k2.quelle, "skizze");
  assert.equal(k2.zustand.eigen, null);
  assert.deepEqual(k2.zustand.ist, k.zustand.ist);
  // a file that names "eigen" without its tasks plans the sketch
  const k3 = kern();
  k3.projektOeffnen(JSON.stringify({ ...d, format: "bauablauf-projekt/3", zustand: { ...d.zustand, quelle: "eigen" } }));
  assert.equal(k3.quelle, "skizze");
});

test("Ein Modell ohne Terminplan bietet nichts an", () => {
  assert.equal(eichenhain.terminplaene, undefined);
  const k = kern(eichenhain);
  assert.deepEqual(k.terminplaeneImModell(), []);
  assert.equal(k.quelle, "skizze");
  assert.throws(() => k.quelleWaehlen("eigen"), /keinen Terminplan/);
  assert.throws(() => k.terminplanAusModell(0), /keinen Terminplan/);
  assert.equal(k.plan.quelle, "skizze");
});

test("Eigener Terminplan: Sammelvorgänge geben ihre Verknüpfungen weiter, ein Zyklus wird zurückgenommen", () => {
  const [a, b] = eichenhain.elemente;
  const eigen = { name: "Test", herkunft: "test", vorgaenge: [
    { id: "S1", name: "Phase 1", sammel: true, eltern: null, vor: [], elemente: [] },
    { id: "A", name: "A", dauer: 3, eltern: "S1", vor: [], elemente: [a.id, b.id] },
    { id: "S2", name: "Phase 2", sammel: true, eltern: null, vor: [{ von: "S1", typ: "EA", abstand: 2, einheit: "AT" }], elemente: [] },
    { id: "B", name: "B", dauer: 2, eltern: "S2", vor: [], elemente: [b.id] },  // b is A's already: the first task keeps it
  ] };
  const p = planen(eichenhain, { start: "2027-03-01", optionen: {}, kalender: MOFR, quelle: "eigen", eigen });
  assert.deepEqual(p.vorgaenge.map((v) => v.schluessel), ["A", "B"]);
  const B = p.vorgaenge[1];
  assert.deepEqual(B.links.map((l) => [l.von, l.typ, l.abstand]), [["A", "EA", 2]]);
  assert.equal(B.start, "2027-03-08");  // A Mon–Wed, two days lag, B from Monday
  assert.deepEqual(B.elemente, []);
  assert.deepEqual(B.pfad, ["Phase 2"]);
  assert.equal(p.ohneVorgang.length, eichenhain.elemente.length - 2);
  const k = kern(eichenhain);
  const zyklus = { ...eigen, vorgaenge: [...eigen.vorgaenge.slice(0, 2).map((v) => (v.id === "A" ? { ...v, vor: [{ von: "B" }] } : v)), ...eigen.vorgaenge.slice(2)] };
  const d = JSON.parse(k.exportProjekt());
  d.zustand = { ...d.zustand, quelle: "eigen", eigen: zyklus };
  const r = k.projektOeffnen(JSON.stringify(d));
  assert.equal(r.geoeffnet, false);
  assert.equal(k.quelle, "skizze");
});
