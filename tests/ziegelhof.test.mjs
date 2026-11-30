// Demo "Bürohaus Ziegelhof": the app's plan, the project file "Stand Monat 4", the door and room lists.
// Needs demo/ (scripts/erzeugen.py, kosten.py and analyse.py for ziegelhof, then scripts/stand_ziegelhof.mjs).
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { tabelleLesen } from "../app/tabelle.js";
import { DATEI, START, STATUS, BASISPLAN, neuerKern, szenario } from "../scripts/stand_ziegelhof.mjs";

const lesen = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");
const analyse = JSON.parse(lesen("demo/analyse/ziegelhof.json"));
const ifc = lesen("demo/ziegelhof/Buerohaus_Ziegelhof.ifc");
const anzahl = (klasse) => (ifc.match(new RegExp(`=${klasse}\\(`, "g")) || []).length;
const monate = (a, b) => (new Date(b) - new Date(a)) / 864e5 / 30.44;
const csvZeilen = (pfad) => tabelleLesen(lesen(pfad), ";").slice(1).filter((z) => z.some((c) => String(c).trim()));

test("Ziegelhof: der Plan entsteht, jedes Element hat ein Gewerk und einen Vorgang", () => {
  const k = erzeugeKern(analyse, { speichern: false });
  assert.ok(k.plan.vorgaenge.length > 0);
  const gewerke = new Set(analyse.gewerke.map((g) => g.name));
  assert.ok(analyse.elemente.every((e) => gewerke.has(e.gewerk)), "every element has a trade of the list");
  const mitSzenario = neuerKern(analyse);
  assert.ok(szenario(mitSzenario).key("DE-1OG"));  // the model's schedule (termine.py), see tests/eigen.test.mjs
  for (const plan of [k.plan, mitSzenario.plan]) {
    const imPlan = new Set(plan.vorgaenge.flatMap((v) => v.elemente));
    assert.equal(analyse.elemente.filter((e) => !imPlan.has(e.id)).length, 0, "every element is in a task");
  }
});

test("Ziegelhof: Beginn 1. März 2027, Ende nach 16 bis 20 Monaten (App und termine.py im IFC)", () => {
  const k = neuerKern(analyse);
  szenario(k);
  assert.equal(k.plan.start, START);
  // on the model's schedule (termine.py): the Baustelleneinrichtung on the first day, the Baugrube after it, the
  // Gründung after the Baugrube
  assert.equal(k.quelle, "eigen");
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === "BE").start, START);
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === "AUS").start, "2027-03-08");
  assert.equal(k.plan.vorgaenge.find((v) => v.gewerk === "Gründung").start, "2027-03-18");
  // the app's plan ends near termine.py (the IFC's work schedule; its last week is the last row of the cash flow)
  const abstand = (new Date(k.plan.ende) - new Date(csvZeilen("demo/ziegelhof/Buerohaus_Ziegelhof_Mittelabfluss.csv").at(-1)[1])) / 864e5;
  assert.ok(Math.abs(abstand) <= 21, `app ${k.plan.ende}, ${abstand} days after the last week of termine.py`);
  const m = monate(k.plan.start, k.plan.ende);
  assert.ok(m >= 16 && m <= 20, `app plan: ${m.toFixed(1)} months`);
  // termine.py, as written into the IFC: the weekly cash flow covers the whole schedule
  const wochen = csvZeilen("demo/ziegelhof/Buerohaus_Ziegelhof_Mittelabfluss.csv");
  assert.equal(wochen[0][1], START);
  const mi = monate(START, wochen.at(-1)[1]);
  assert.ok(mi >= 15.8 && mi <= 20, `termine.py: ${mi.toFixed(1)} months`);
  assert.match(ifc, /IFCWORKSCHEDULE\('[^']+',[^,]*,'Terminplan'/);
});

test("Ziegelhof: Projektdatei „Stand Monat 4“ öffnet mit Basisplan, Statusdatum, Ist-Werten und Ist-Kosten", () => {
  const text = lesen(DATEI);
  const d = JSON.parse(text);
  assert.equal(d.format, "bauablauf-projekt/3");
  const k = neuerKern(analyse);
  const r = k.projektOeffnen(text);
  assert.equal(r.geoeffnet, true, JSON.stringify(r.abweichungen));
  assert.deepEqual(k.basisplaene.map((b) => b.name), [BASISPLAN]);
  assert.equal(k.basisplan.name, BASISPLAN);
  assert.equal(k.zustand.statusdatum, STATUS);
  assert.equal(k.plan.statusdatum, STATUS);
  assert.deepEqual(k.zustand.ist, d.zustand.ist);
  assert.deepEqual(k.zustand.istKosten, d.zustand.istKosten);
  assert.ok(Object.keys(k.zustand.ist).length >= 20);
  // monthly Abschlagsrechnungen per Los, the last at the status date
  assert.deepEqual([...new Set(k.zustand.istKosten.map((x) => x.datum))], ["2027-03-31", "2027-04-30", "2027-05-31", STATUS]);
  assert.ok(k.zustand.istKosten.every((x) => x.ziel?.art === "los"));
  // LV prices per OZ, so planned and earned value are in euros
  assert.equal(Object.keys(k.zustand.preise.positionen).length, analyse.positionen.length);
  const ko = k.kosten;
  assert.equal(ko.stichtag, STATUS);
  assert.equal(ko.basisplan, BASISPLAN);
  assert.equal(ko.summen.acOhneZiel, 0);
  assert.ok(ko.summen.spi >= 0.9 && ko.summen.spi <= 0.97, `SPI ${ko.summen.spi}`);
  assert.ok(ko.summen.cpi >= 0.95 && ko.summen.cpi <= 0.99, `CPI ${ko.summen.cpi}`);
  // the story: the slab over the 1. OG (DE-1OG of termine.py) finished eight working days after the baseline
  assert.equal(k.quelle, "eigen");
  const decke = k.plan.vorgaenge.find((v) => v.schluessel === "DE-1OG");
  assert.equal(decke.stand, "fertig");
  assert.equal(k.kalender.zuTag(START, decke.ende) - k.kalender.zuTag(START, decke.basis.ende), 8);
  // work after the status date is rescheduled after it
  assert.ok(k.plan.vorgaenge.filter((v) => v.stand === "offen").every((v) => v.start > STATUS));
});

test("Ziegelhof: Tür- und Raumliste haben so viele Zeilen, wie das Modell Türen und Räume hat", () => {
  const tueren = csvZeilen("demo/ziegelhof/Buerohaus_Ziegelhof_Tuerliste.csv");
  const raeume = csvZeilen("demo/ziegelhof/Buerohaus_Ziegelhof_Raumliste.csv");
  assert.equal(tueren.length, anzahl("IFCDOOR"));
  assert.equal(raeume.length, anzahl("IFCSPACE"));
  assert.ok(tueren.length > 90 && raeume.length > 100);
  const kopf = tabelleLesen(lesen("demo/ziegelhof/Buerohaus_Ziegelhof_Tuerliste.csv"), ";")[0];
  assert.deepEqual(kopf.slice(0, 4), ["Tür-Nr.", "Raum (von)", "Raum (nach)", "Geschoss"]);
  assert.ok(tueren.every((z) => z[kopf.indexOf("OZ")]), "every door has its LV position");
});

test("Ziegelhof: die LV-Mengen der Analyse sind die des LV (keine Länge doppelt)", () => {
  const lv = new Map(csvZeilen("demo/ziegelhof/Buerohaus_Ziegelhof_LV.csv").map((z) => [z[2], Number(String(z[6]).replace(",", "."))]));
  for (const p of analyse.positionen) {
    if (!lv.has(p.oz)) continue;
    assert.ok(Math.abs(p.menge - lv.get(p.oz)) < 0.01, `${p.oz}: Analyse ${p.menge}, LV ${lv.get(p.oz)}`);
  }
});
