// Costs (5D): price sources and their priority, completeness, earned value, actual costs,
// cash flow per week, LV-Studio prices, and scripts/tabellen.py writing the same CSV as the app.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { erzeugeKern } from "../app/kern.js";

const lesen = (n) => JSON.parse(readFileSync(new URL(`../demo/analyse/${n}.json`, import.meta.url), "utf8"));
const analyse = lesen("eichenhain");
const neuerKern = (a = analyse, opt = {}) => erzeugeKern(a, { speichern: false, ...opt });

// a model where some elements are in no position and one position has no price
function lueckenhaft() {
  const a = JSON.parse(JSON.stringify(analyse));
  a.positionen = a.positionen.filter((p) => !p.oz.startsWith("9."));
  const raus = a.positionen.splice(a.positionen.findIndex((p) => p.oz === "4.01.0010"), 1)[0];  // its elements: no position
  a.positionen.find((p) => p.oz === "1.02.0010").ep = null;
  return { a, raus };
}

test("Kosten: Summe aus Menge × EP, alles mit Preis aus dem IFC-Kostenplan", () => {
  const k = neuerKern();
  const ko = k.kosten;
  assert.equal(ko.format, "bauablauf-kosten/1");
  const soll = analyse.positionen.reduce((s, p) => s + p.menge * p.ep, 0);
  assert.ok(Math.abs(ko.summen.wert - soll) < 1);
  assert.deepEqual(ko.vollstaendigkeit.quellen, { ifc: analyse.positionen.length });
  assert.equal(ko.vollstaendigkeit.elementeOhnePreis, 0);
  // without a baseline the plan is the "Soll"; nothing earned yet
  assert.equal(ko.summen.ev, 0);
  // tasks add up to the positions (all elements belong to a task)
  assert.ok(Math.abs(ko.vorgaenge.reduce((s, v) => s + v.wert, 0) - ko.summen.wert) < 1);
  // the cumulative weekly baseline ends at the total
  assert.ok(Math.abs(ko.wochen.at(-1).sollBasisKum - ko.summen.wert) < 1);
});

test("Preisquellen: LV-Studio › IFC › Preistabelle › Kennwert; ohne Preis wird gezählt", () => {
  const { a, raus } = lueckenhaft();
  const k = neuerKern(a);
  let ko = k.kosten;
  const stuetze = ko.positionen.find((p) => p.oz === "1.02.0010");
  assert.equal(stuetze.quelle, "");
  assert.equal(stuetze.wert, 0);
  assert.ok(ko.vollstaendigkeit.elementeOhnePreis >= raus.elemente.length);
  const kanal = ko.positionen.find((p) => p.art === "gewerk" && p.kurztext === "Lüftung");
  assert.ok(kanal && kanal.quelle === "" && kanal.einheit === "m");
  // the user's table: a price for the position, a benchmark for the trade
  assert.ok(k.preisZeilen().some((r) => r.art === "position" && r.schluessel === "1.02.0010"));
  k.setzePreis("position", "1.02.0010", 700);
  k.setzePreis("gewerk", "Lüftung|m", "250,5");
  ko = k.kosten;
  assert.equal(ko.positionen.find((p) => p.oz === "1.02.0010").quelle, "position");
  const l = ko.positionen.find((p) => p.id === "gewerk:Lüftung|m");
  assert.equal(l.quelle, "gewerk");
  assert.equal(l.ep, 250.5);
  assert.ok(Math.abs(l.wert - raus.elemente.length * 0 - l.menge * 250.5) < 0.01);
  // LV-Studio's awarded price goes before the IFC cost schedule
  const lv = { format: "lvstudio-lv/1", lvs: [{ positionen: [
    { oz: "1.01.0010", einheitspreis: 250, auftragspreis: { wert: 262.5, quelle: "x86", datei: "Los1.X86" } },
    { oz: "1.02.0010", einheitspreis: 690, auftragspreis: null },
    { oz: "7.77.0010", einheitspreis: 1, auftragspreis: null }] }], hinweise: ["X86: Entwurf"] };
  const r = k.lvStudioImportieren(JSON.stringify(lv), "lv.json");
  assert.deepEqual(r, { zugeordnet: 2, ohneTreffer: ["7.77.0010"], auftraege: 0, mitAnteilen: 0, ohneBauteil: 0, hinweise: ["X86: Entwurf"] });
  ko = k.kosten;
  const platte = ko.positionen.find((p) => p.oz === "1.01.0010");
  assert.deepEqual([platte.ep, platte.quelle], [262.5, "lvstudio"]);
  assert.deepEqual([ko.positionen.find((p) => p.oz === "1.02.0010").ep, ko.positionen.find((p) => p.oz === "1.02.0010").quelle], [690, "lvstudio"]);
  assert.throws(() => k.lvStudioImportieren('{"format":"lvstudio-positionen/1"}'), /lvstudio-lv\/1/);
  // the price table goes to CSV and back
  const csv = k.preiseCsv();
  const b = neuerKern(a);
  const g = b.preiseImportieren(csv);
  assert.equal(g.fehler.length, 0);
  assert.equal(b.zustand.preise.gewerk["Lüftung|m"], 250.5);
  assert.equal(b.zustand.preise.positionen["1.02.0010"], 700);
});

test("Erbrachter Wert, Ist-Kosten und Leistungsmeldung zum Statusdatum", () => {
  const k = neuerKern();
  k.basisplanFestlegen("Vertrag");
  const st = k.isoBei(45);
  k.setzeStatusdatum(st);
  const fertig = k.plan.vorgaenge.filter((v) => v.basis.ende <= st);
  k.gemeinsam(() => fertig.forEach((v) => k.setzeIst(v.schluessel, { ende: v.basis.ende })));
  const r = k.istKostenImportieren("Datum\tBetrag\tfür\tText\n31.03.2027\t100.000,00\tLos 1\t1. AZ\n15.04.2027\t5000\t1.01.0010\tNachtrag\n"
    + `20.04.2027\t2000\t${fertig[0].id}\tRegie\n01.04.2027\t1\tLos 99\t?\n01.04.2027\tabc\tLos 1\t?\n`);
  assert.equal(r.gesetzt, 4);
  assert.equal(r.fehler.length, 1);
  const ko = k.kosten;
  assert.equal(ko.stichtag, st);
  const evSoll = fertig.reduce((s, v) => s + ko.vorgaenge.find((x) => x.schluessel === v.schluessel).wert, 0);
  assert.ok(Math.abs(ko.summen.ev - evSoll) < 1, "finished tasks earn their whole value");
  assert.equal(ko.summen.ac, 107001);
  assert.equal(ko.summen.acOhneZiel, 1);                 // "Los 99" has no positions
  assert.ok(ko.positionen.find((p) => p.oz === "1.01.0010").ac > 5000);
  assert.ok(Math.abs(ko.positionen.reduce((s, p) => s + p.ac, 0) - 107000) < 0.1);
  assert.equal(ko.summen.cpi, Math.round(ko.summen.ev / ko.summen.ac * 1000) / 1000);
  const lm = ko.leistungsmeldung.find((p) => p.oz === "1.01.0010");
  assert.deepEqual([lm.los, lm.prozent, lm.betrag], ["1", 100, lm.menge * lm.ep]);
  // the weekly earned value stops at the status date, the actual cost goes on as entered
  const nach = ko.wochen.filter((w) => w.von > st);
  assert.ok(nach.every((w) => w.ev === null && w.evKum === null));
  assert.equal(ko.wochen.at(-1).acKum, 107001);
  // the project file carries the evaluation (for scripts/tabellen.py); undo keeps working
  assert.equal(JSON.parse(k.exportProjekt()).auswertung.summen.ev, ko.summen.ev);
  assert.equal(JSON.parse(k.exportPlanJson()).kosten.format, "bauablauf-kosten/1");
  k.rueckgaengig();
  assert.equal(k.zustand.istKosten.length, 0);
});

test("CSV-Tabellen: Spalten, deutsches Zahlenformat, Kostenspalten im Terminplan", () => {
  const k = neuerKern(analyse, { sprache: "de" });
  const csv = k.kostenCsv("positionen");
  assert.ok(csv.startsWith("\ufeffLos;OZ;Kurztext;Einheit;EP;Preisquelle;Menge gesamt;"));
  assert.match(csv, /\r\n1;1\.01\.0010;Bodenplatte C30\/37, d=40 cm;m³;255,00;IFC-Kostenplan;259,200;/);
  const lm = k.kostenTabellen().leistungsmeldung;
  assert.deepEqual(lm.kopf.slice(0, 2), ["Los", "OZ"]);
  k.setzeSprache("en");
  assert.ok(k.kostenCsv("wochen").startsWith("\ufeffWeek;from;to;Planned (baseline);"));
  k.setzeSprache("de");
  k.spaltensatzWaehlen("kosten");
  const v = k.plan.vorgaenge[0];
  assert.ok(k.spalte("kostenWert").text(v, k.umgebung()).endsWith("€"));
  assert.match(k.zellenText([v.schluessel], ["kostenWert"]), /^\d+(,\d+)?$/);
});

test("Kosten-JSON: trägt die Spalten jeder Tabelle (Schlüssel, Titel, Art), wie die App sie schreibt", () => {
  const k = neuerKern(analyse, { sprache: "de" });
  const tab = k.kosten.tabellen;
  assert.deepEqual(Object.keys(tab), Object.keys(k.KOSTEN_TABELLEN));
  for (const [name, def] of Object.entries(tab)) {
    assert.equal(def.datei, k.KOSTEN_TABELLEN[name].datei);
    assert.ok(def.spalten.every((s) => s.schluessel && s.titel.de && s.titel.en && "tdmqpr".includes(s.art)), name);
    assert.deepEqual(def.spalten.map((s) => s.titel.de), k.kostenTabellen()[name].kopf, name);
  }
  assert.deepEqual(tab.gewerke.spalten.map((s) => s.schluessel), ["gruppe", "wert", "pv", "ev", "ac", "abwTermin", "abwKosten", "ohnePreis"]);
  assert.deepEqual(JSON.parse(k.exportProjekt()).auswertung.tabellen, tab);
  assert.deepEqual(JSON.parse(k.exportPlanJson()).kosten.tabellen, tab);
});

test("scripts/tabellen.py: liest die Spalten aus der Datei und formatiert nur (auch Art r), ohne Spalten eine Meldung", (t) => {
  const py = ["python", "python3", "py"].find((p) => spawnSync(p, ["--version"]).status === 0);
  if (!py) { t.skip("kein Python"); return; }
  const ordner = mkdtempSync(join(tmpdir(), "bauablauf-tabellen-"));
  const skript = fileURLToPath(new URL("../scripts/tabellen.py", import.meta.url));
  try {
    const kosten = { format: "bauablauf-kosten/1", stichtag: "2027-05-03", summen: {},
      tabellen: { probe: { datei: "Probe", spalten: [{ schluessel: "name", titel: { de: "Name", en: "Name" }, art: "t" },
        { schluessel: "spi", titel: { de: "Termin-Index", en: "Schedule index" }, art: "r" }] } },
      probe: [{ name: "a", spi: 1.23456 }, { name: "b", spi: null }] };
    writeFileSync(join(ordner, "plan.json"), JSON.stringify({ kosten }));
    let r = spawnSync(py, [skript, join(ordner, "plan.json"), join(ordner, "de")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(readdirSync(join(ordner, "de")), ["Probe.csv"]);
    assert.equal(readFileSync(join(ordner, "de", "Probe.csv"), "utf8"), "﻿Name;Termin-Index\r\na;1,235\r\nb;\r\n");
    r = spawnSync(py, [skript, join(ordner, "plan.json"), join(ordner, "en"), "--sprache=en"], { encoding: "utf8" });
    assert.equal(readFileSync(join(ordner, "en", "Probe.csv"), "utf8"), "﻿Name;Schedule index\r\na;1.235\r\nb;\r\n");
    delete kosten.tabellen;
    writeFileSync(join(ordner, "alt.json"), JSON.stringify({ kosten }));
    r = spawnSync(py, [skript, join(ordner, "alt.json"), join(ordner, "alt")], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /Spalten/);
  } finally { rmSync(ordner, { recursive: true, force: true }); }
});

test("scripts/tabellen.py schreibt dieselben CSV-Dateien wie die App", (t) => {
  const py = ["python", "python3", "py"].find((p) => spawnSync(p, ["--version"]).status === 0);
  if (!py) { t.skip("kein Python"); return; }
  const k = neuerKern(lueckenhaft().a, { sprache: "de", pfade: { ifc: "C:\\x\\Buerohaus_Eichenhain.ifc" } });
  k.basisplanFestlegen("Vertrag");
  k.setzeStatusdatum(k.isoBei(40));
  const f = k.plan.vorgaenge.filter((v) => v.basis.ende <= k.zustand.statusdatum);
  k.gemeinsam(() => f.forEach((v, i) => k.setzeIst(v.schluessel, i % 2 ? { ende: v.basis.ende } : { anfang: v.basis.start, prozent: 37.5 })));
  k.setzePreis("gewerk", "Lüftung|m", 123.45);
  k.istKostenHinzufuegen({ datum: "2027-04-01", betrag: 54321.09, ziel: "Los 2", text: 'Abschlag "Fassade"; 1' });
  const ordner = mkdtempSync(join(tmpdir(), "bauablauf-tabellen-"));
  try {
    for (const [sprache, datei] of [["de", "projekt.bauablauf.json"], ["en", "plan.json"]]) {
      k.setzeSprache(sprache);
      writeFileSync(join(ordner, datei), sprache === "de" ? k.exportProjekt() : k.exportPlanJson());
      const aus = join(ordner, sprache);
      const r = spawnSync(py, [fileURLToPath(new URL("../scripts/tabellen.py", import.meta.url)), join(ordner, datei), aus, `--sprache=${sprache}`], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const dateien = readdirSync(aus);
      assert.equal(dateien.length, 8);
      for (const [name, def] of Object.entries(k.KOSTEN_TABELLEN)) {
        const datei2 = dateien.find((d) => d.endsWith(`${def.datei}.csv`));
        assert.ok(datei2, def.datei);
        assert.equal(readFileSync(join(aus, datei2), "utf8"), k.kostenCsv(name), `${sprache} ${name}`);
      }
    }
  } finally { k.setzeSprache("de"); rmSync(ordner, { recursive: true, force: true }); }
});
