// Gliederung: tasks by Vergabeeinheit (work step × Vergabeeinheit, from the catalogue), by cost group (rough) or by
// trade (the 17 trades; the only one without a catalogue). Package T2b.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planen } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";

const lesen = (name) => JSON.parse(readFileSync(new URL(`../demo/analyse/${name}.json`, import.meta.url), "utf8"));
const ziegelhof = lesen("ziegelhof"), eichenhain = lesen("eichenhain");
const EIN_ABSCHNITT = { [ziegelhof.gebaeude[0].gebaeude]: "1" };
const szenario = (gliederung, mehr = {}) => ({ start: "2027-03-01", optionen: EIN_ABSCHNITT, kolonnen: {}, gliederung, ...mehr });
const ohneVerlust = (plan, analyse) => {
  const imPlan = plan.vorgaenge.flatMap((v) => v.elemente);
  assert.equal(new Set(imPlan).size, imPlan.length, "no element in two tasks");
  assert.equal(analyse.elemente.filter((e) => !imPlan.includes(e.id)).length, 0, "no element lost");
};

test("Gliederung nach Vergabeeinheit: jeder Vorgang hat eine Vergabeeinheit, alle Lose des LV kommen vor", () => {
  const p = planen(ziegelhof, szenario(undefined));   // the default with a catalogue
  assert.equal(p.gliederung, "vergabe");
  assert.ok(p.vorgaenge.every((v) => typeof v.ve === "string" && v.ve), "every task carries ve");
  ohneVerlust(p, ziegelhof);
  // one Vergabeeinheit per task: all its elements have it
  const veVon = new Map(ziegelhof.elemente.map((e) => [e.id, e.ve]));
  for (const v of p.vorgaenge) assert.ok(v.elemente.every((id) => veVon.get(id) === v.ve), v.name);
  // every Los of the LV that has elements: its elements' Vergabeeinheiten are in the plan; the scaffold (LV 07) is
  // awarded as Gerüstarbeiten (the Zusatzvorgänge)
  const imPlan = new Set(p.vorgaenge.map((v) => v.ve));
  const lose = ziegelhof.positionen.filter((x) => (x.elemente || []).some((id) => veVon.has(id)));
  const losNamen = new Set(lose.map((x) => x.los));
  assert.equal(losNamen.size, 24);
  for (const los of losNamen) {
    const ves = new Set(lose.filter((x) => x.los === los).flatMap((x) => x.elemente.filter((id) => veVon.has(id)).map((id) => veVon.get(id))));
    assert.ok([...ves].every((ve) => imPlan.has(ve)), los);
  }
  assert.ok(imPlan.has("Gerüstarbeiten"));
  assert.equal(new Set(p.vorgaenge.filter((v) => !v.zusatz).map((v) => v.ve)).size, new Set(ziegelhof.elemente.map((e) => e.ve)).size);
  // the work steps the trades held together are on their own now (W5: WDVS, plaster, sealing, railings, lift)
  const schritte = new Set(p.vorgaenge.map((v) => v.gewerk));
  for (const s of ["WDVS / Außenputz", "Innenputz", "Abdichtung (Bauwerk)", "Dachabdichtung", "Metallbau (Geländer)", "Aufzug"]) assert.ok(schritte.has(s), s);
  // a work step done by several Vergabeeinheiten: one task each, named with its Vergabeeinheit, crews of their own
  const endmontage = p.vorgaenge.filter((v) => v.gewerk === "Haustechnik Endmontage" && v.geschoss === "Erdgeschoss");
  assert.ok(endmontage.length >= 3 && new Set(endmontage.map((v) => v.ve)).size === endmontage.length);
  assert.ok(endmontage.every((v) => v.name.includes("(")));
  // the order from the work steps: the plaster after the services rough-in and under the sealed roof, the screed after it
  const nach = new Map(p.vorgaenge.map((v) => [v.schluessel, v]));
  const putz = p.vorgaenge.find((v) => v.gewerk === "Innenputz" && v.geschoss === "Erdgeschoss" && v.ve.includes("Putz"));
  const estrich = p.vorgaenge.find((v) => v.gewerk === "Estrich" && v.geschoss === "Erdgeschoss");
  assert.ok(putz.links.some((l) => nach.get(l.von).gewerk === "Dachabdichtung"));
  assert.ok(estrich.tagAnfang > putz.tagEnde);
});

test("Gliederung nach Kostengruppe: ein Vorgang je Geschoss und Kostengruppe, Ende nah am Vergabe-Plan", () => {
  const ve = planen(ziegelhof, szenario("vergabe")), kg = planen(ziegelhof, szenario("kg"));
  assert.equal(kg.gliederung, "kg");
  ohneVerlust(kg, ziegelhof);
  const elemente = kg.vorgaenge.filter((v) => !v.zusatz);
  const paare = elemente.map((v) => `${v.geschoss}|${v.kg}`);
  assert.equal(new Set(paare).size, paare.length, "one task per storey and cost group");
  const erwartet = new Set(ziegelhof.elemente.map((e) => `${e.geschoss}|${/\d{3}/.exec(e.kg)[0]}`));
  assert.deepEqual(new Set(paare), erwartet);
  assert.ok(elemente.every((v) => v.gewerk === `KG ${v.kg}` && v.stufen.length > 0));
  const abw = Math.abs(kg.arbeitstage - ve.arbeitstage) / ve.arbeitstage;
  assert.ok(abw <= 0.15, `KG ${kg.arbeitstage} AT, Vergabe ${ve.arbeitstage} AT (${(abw * 100).toFixed(1)} %)`);
  // the scaffold still rises with the Rohbau (the packages that hold the work step "Rohbau Wände und Stützen")
  assert.ok(kg.vorgaenge.some((v) => v.zusatz === "geruest-auf"));
  // 2nd level: 331, 332 … become 330
  const kg2 = planen(ziegelhof, szenario("kg", { kgEbene: 2 }));
  assert.ok(kg2.vorgaenge.filter((v) => !v.zusatz).every((v) => /0$/.test(v.kg)));
  assert.ok(kg2.vorgaenge.length < kg.vorgaenge.length);
  ohneVerlust(kg2, ziegelhof);
});

test("Gliederung wechseln und zurück: Ist-Werte, Änderungen und Basispläne bleiben je Gliederung", () => {
  const k = erzeugeKern(ziegelhof, { speichern: false, sprache: "de" });
  assert.equal(k.gliederung, "vergabe");
  assert.deepEqual(k.gliederungen(), ["vergabe", "kg", "gewerk"]);
  const hinweise = [];
  k.on("hinweis", (h) => hinweise.push(h));
  const v = k.plan.vorgaenge.find((x) => x.gewerk === "Gründung");
  k.setzeIst(v.schluessel, { anfang: k.plan.start, prozent: 40 });
  k.aendereVorgang(v.schluessel, { dauer: 9 });
  k.basisplanFestlegen("Vertrag");
  const vorher = JSON.stringify({ ist: k.zustand.ist, a: k.zustand.aenderungen, b: k.basisplaene });
  const r = k.setzeGliederung("gewerk");
  assert.equal(r.geaendert, true);
  assert.match(r.warnung, /aufbewahrt/);
  assert.equal(hinweise.length, 1);
  assert.equal(k.gliederung, "gewerk");
  assert.ok(k.plan.vorgaenge.every((x) => !x.ve));
  assert.deepEqual(k.zustand.ist, {});
  assert.deepEqual(k.basisplaene, []);
  // once: the next switch with facts warns no more
  k.setzeIst(k.plan.vorgaenge[0].schluessel, { anfang: k.plan.start, prozent: 10 });
  assert.equal(k.setzeGliederung("kg").warnung, null);
  assert.equal(k.gliederung, "kg");
  k.setzeGliederung("vergabe");
  assert.equal(JSON.stringify({ ist: k.zustand.ist, a: k.zustand.aenderungen, b: k.basisplaene }), vorher);
  assert.equal(k.plan.vorgaenge.find((x) => x.schluessel === v.schluessel).dauer, 9);
  // the trade plan's actual is kept too
  k.setzeGliederung("gewerk");
  assert.equal(Object.keys(k.zustand.ist).length, 1);
  // undoable, and in the project file
  k.rueckgaengig();
  assert.equal(k.gliederung, "vergabe");
  const k2 = erzeugeKern(ziegelhof, { speichern: false });
  assert.equal(k2.projektOeffnen(k.exportProjekt()).geoeffnet, true);
  assert.equal(k2.gliederung, "vergabe");
  assert.deepEqual(k2.zustand.ablage, JSON.parse(JSON.stringify(k.zustand.ablage)));
  k2.setzeGliederung("gewerk");
  assert.equal(Object.keys(k2.zustand.ist).length, 1);
});

test("Gliederung: Leistung und Regeln je Arbeitsschritt, Kolonnen je Vergabeeinheit", () => {
  const k = erzeugeKern(ziegelhof, { speichern: false });
  const schritte = k.schrittListe().map((s) => s.name);
  assert.ok(schritte.includes("Innenputz") && schritte.includes("Trockenbau"));
  assert.ok(k.regeln().regeln.Innenputz.some((r) => r.vor === "Lüftung"));
  // the default rate is the catalogue row's; an override per work step and unit changes the duration
  assert.equal(k.leistungVon("Innenputz", "m²").vorgabe, ziegelhof.katalog.find((r) => r.id === "putz.innen").leistung);
  const putz = () => k.plan.vorgaenge.filter((v) => v.gewerk === "Innenputz").reduce((s, v) => s + v.dauer, 0);
  const vorher = putz();
  k.setzeLeistung("Innenputz", "m²", 20);
  assert.ok(putz() > vorher);
  // crews per work step; each Vergabeeinheit of a step has its own (no false crew conflicts)
  assert.ok(!k.konflikte.some((x) => x.art === "kolonne" && x.gewerke[0].startsWith("Haustechnik Endmontage")));
  assert.ok(k.auslastung.gewerke.some((g) => g.ve && g.schritt === "Haustechnik Endmontage"));
  assert.ok(k.gewerkListe().some((g) => g.name === "WDVS / Außenputz"));
});

test("Gliederung: ohne Katalog plant Eichenhain wie bisher, nur nach Gewerk", () => {
  const s = { start: "2027-03-01", optionen: {}, kolonnen: {} };
  const ohne = planen(eichenhain, s);
  assert.equal(ohne.gliederung, "gewerk");
  for (const g of ["vergabe", "kg", "gewerk"]) {
    const p = planen(eichenhain, { ...s, gliederung: g });
    assert.deepEqual({ ...p, szenario: null }, { ...ohne, szenario: null }, g);
  }
  assert.ok(ohne.vorgaenge.every((v) => v.ve === undefined && v.kg === undefined));
  const k = erzeugeKern(eichenhain, { speichern: false });
  assert.equal(k.gliederung, "gewerk");
  assert.deepEqual(k.gliederungen(), ["gewerk"]);
  assert.equal(k.setzeGliederung("vergabe").geaendert, false);
  // the stored analysis: the first key is still section|storey|trade
  assert.equal(ohne.vorgaenge[0].schluessel.split("|").length, 3);
});

test("Modellprüfung: Bauteile mit unsicherer Zuordnung, nach Typ, zum Auswählen", () => {
  const k = erzeugeKern(ziegelhof, { speichern: false, sprache: "de" });
  const liste = k.unsicher();
  const n = liste.reduce((s, g) => s + g.elemente.length, 0);
  assert.equal(n, ziegelhof.elemente.filter((e) => e.art_sicherheit !== "hoch").length);
  assert.ok(liste.length > 0 && liste.every((g) => g.typ && g.elemente.length > 0));
  k.waehle({ elemente: liste[0].elemente, quelle: "modellpruefung" });
  assert.equal(k.auswahl.direkt.size, liste[0].elemente.length);
  // without a catalogue: the trade's confidence
  const e = erzeugeKern(eichenhain, { speichern: false });
  assert.equal(e.unsicher().reduce((s, g) => s + g.elemente.length, 0), eichenhain.elemente.filter((x) => x.sicherheit && x.sicherheit !== "hoch").length);
});
