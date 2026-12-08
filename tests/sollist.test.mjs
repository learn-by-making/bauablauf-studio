// Soll-Ist: actuals and the status date in the critical path, variances, several baselines,
// the project file migration, the import of actuals (CSV and MS Project XML).
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { terminieren, erzeugeKalender, abweichung, msProjectXml, msProjectLesen } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";
import { PROJEKT_FORMAT } from "../app/planweg.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = (opt = {}) => erzeugeKern(analyse, { speichern: false, pfade: { ifc: "C:\\x\\Buerohaus_Eichenhain.ifc" }, ...opt });

// A → B → C (finish-start), 5 working days each, Mon–Fri without holidays, from Mon 1 March 2027
const MOFR = erzeugeKalender({ bundesland: "", schliesszeiten: [] });
function kette(ist = {}, statusdatum = null) {
  const v = ["A", "B", "C"].map((s, i) => ({ schluessel: s, name: s, dauer: 5, links: i ? [{ von: "ABC"[i - 1], typ: "EA", abstand: 0 }] : [],
    fortschritt: 0, istAnfang: null, istEnde: null, rest: null, ...(ist[s] || {}) }));
  terminieren(v, "2027-03-01", MOFR, { statusdatum });
  return Object.fromEntries(v.map((x) => [x.schluessel, x]));
}
const tage = (x) => [x.tagAnfang, x.tagEnde];

test("Statusdatum: nicht begonnene Arbeit wird danach neu geplant, Nachfolger und Ende folgen", () => {
  const ohne = kette();
  assert.deepEqual([tage(ohne.A), tage(ohne.B), tage(ohne.C)], [[0, 4], [5, 9], [10, 14]]);
  // status date Friday 5 March, A has not started: it starts Monday 8 March, everything moves a week
  const spaet = kette({}, "2027-03-05");
  assert.deepEqual([tage(spaet.A), tage(spaet.B), tage(spaet.C)], [[5, 9], [10, 14], [15, 19]]);
  assert.equal(spaet.A.start, "2027-03-08");
  assert.equal(spaet.C.ende, "2027-03-26");
  assert.ok(spaet.A.kritisch && spaet.C.kritisch);
});

test("Statusdatum: begonnener Vorgang, Restarbeit ab dem Tag danach (aus % oder Restdauer)", () => {
  // started on 1 March, 40 % done at the status date 5 March → 3 days left from Monday
  const k = kette({ A: { istAnfang: "2027-03-01", fortschritt: 40 } }, "2027-03-05");
  assert.equal(k.A.stand, "laufend");
  assert.deepEqual(tage(k.A), [0, 7]);
  assert.equal(k.A.restDauer, 3);
  assert.equal(k.A.weiter, "2027-03-08");
  assert.deepEqual(tage(k.B), [8, 12]);
  assert.equal(k.C.ende, "2027-03-24");
  // an explicit remaining duration wins over the %
  const r = kette({ A: { istAnfang: "2027-03-01", fortschritt: 40, rest: 1 } }, "2027-03-05");
  assert.deepEqual(tage(r.A), [0, 5]);
  assert.deepEqual(tage(r.C), [11, 15]);
  // without a status date it runs its duration from the actual start
  const o = kette({ A: { istAnfang: "2027-03-03", fortschritt: 40 } });
  assert.deepEqual(tage(o.A), [2, 6]);
});

test("Ist-Ende: fertiger Vorgang ist fest, nicht kritisch, Nachfolger nach seinem Ist-Ende", () => {
  const k = kette({ A: { istAnfang: "2027-03-01", istEnde: "2027-03-03" } });
  assert.equal(k.A.stand, "fertig");
  assert.deepEqual(tage(k.A), [0, 2]);
  assert.equal(k.A.dauerAktuell, 3);
  assert.equal(k.A.kritisch, false);
  assert.equal(k.A.puffer, 0);
  assert.deepEqual(tage(k.B), [3, 7]);
  // done ahead of its predecessor: stays where it was, and frees its successor
  const s = kette({ A: { istAnfang: "2027-03-01", fortschritt: 20 }, B: { istAnfang: "2027-03-02", istEnde: "2027-03-04" } }, "2027-03-05");
  assert.deepEqual(tage(s.B), [1, 3]);
  assert.equal(s.C.tagAnfang, 5);                // after the status date, not after A
  // an Ist-Ende on a Saturday ends on the Friday before: the successor starts Monday
  const sa = kette({ A: { istAnfang: "2027-03-01", istEnde: "2027-03-06" } });
  assert.equal(sa.A.ende, "2027-03-06");
  assert.equal(sa.B.start, "2027-03-08");
});

test("Abweichung und Ampel gegen einen Basisplan", () => {
  const tagBei = (iso) => MOFR.zuTag("2027-03-01", iso);
  const basis = { start: "2027-03-01", ende: "2027-03-05", dauer: 5 };
  const k = kette({ A: { istAnfang: "2027-03-02", fortschritt: 20 } }, "2027-03-05");
  const a = abweichung(k.A, basis, tagBei, "2027-03-05");
  assert.deepEqual(a, { anfang: 1, ende: 4, dauer: 3, ampel: "verspaetet" });
  const f = kette({ A: { istAnfang: "2027-03-01", istEnde: "2027-03-04" } });
  assert.deepEqual(abweichung(f.A, basis, tagBei), { anfang: 0, ende: -1, dauer: -1, ampel: "fertig" });
  const voraus = kette({}, null);
  assert.equal(abweichung(voraus.B, { start: "2027-03-15", ende: "2027-03-19", dauer: 5 }, tagBei).ampel, "voraus");
  assert.equal(abweichung(voraus.A, basis, tagBei).ampel, "plan");
  // not started although the baseline says it should have by the status date
  const offen = kette({}, "2027-03-01");
  assert.equal(abweichung(offen.A, basis, tagBei, "2027-03-01").ampel, "verspaetet");
  assert.equal(abweichung(offen.A, null, tagBei).ampel, null);
});

test("Kern: Ist-Daten, Statusdatum, Verspätung schiebt das Bauende", () => {
  const k = neuerKern();
  const ende0 = k.plan.ende;
  k.basisplanFestlegen("Vertragsterminplan");
  assert.equal(k.plan.abwEnde, 0);
  const erster = k.plan.vorgaenge.find((v) => v.kritisch);
  // the first critical task started 3 days late and is 20 % done at the status date
  const status = k.isoBei(erster.tagAnfang + 4);
  k.setzeStatusdatum(status);
  k.setzeIst(erster.schluessel, { anfang: k.isoBei(erster.tagAnfang + 3), prozent: 20 });
  const v = k.plan.vorgaenge.find((x) => x.schluessel === erster.schluessel);
  assert.equal(v.stand, "laufend");
  assert.equal(v.abw.ampel, "verspaetet");
  assert.ok(v.abw.ende > 0);
  assert.ok(k.plan.ende > ende0, "Bauende verschiebt sich");
  assert.equal(k.plan.abwEnde, k.tagBei(k.plan.ende) - k.tagBei(ende0));
  assert.ok(k.plan.verschoben > 1, "Nachfolger verschoben (Folge), aber nicht verspätet");
  assert.ok(k.plan.vorgaenge.filter((x) => x.abw?.ampel === "verspaetet").every((x) => x.stand !== "offen" || k.tagBei(x.basis.start) <= k.tagBei(status)), "verspätet nur, was fällig ist");
  // 100 % sets the Ist-Ende (at most the status date); the task is then fixed
  k.setzeIst(erster.schluessel, { prozent: 100 });
  const f = k.plan.vorgaenge.find((x) => x.schluessel === erster.schluessel);
  assert.equal(f.stand, "fertig");
  assert.equal(k.zustand.ist[erster.schluessel].ende, status);
  // checks: after the status date, finish before start, % range — nothing changes
  const vorher = JSON.stringify(k.zustand.ist);
  assert.throws(() => k.setzeIst(erster.schluessel, { ende: "2030-01-01" }), /nach dem Statusdatum/);
  assert.throws(() => k.setzeIst(erster.schluessel, { anfang: status, ende: k.isoBei(erster.tagAnfang) }), /vor dem Ist-Anfang/);
  assert.throws(() => k.setzeIst(erster.schluessel, { prozent: 140 }), /zwischen 0 und 100/);
  assert.equal(JSON.stringify(k.zustand.ist), vorher);
  // clearing the Ist-Anfang = not started
  k.setzeIst(erster.schluessel, { anfang: null });
  assert.equal(k.zustand.ist[erster.schluessel], undefined);
  k.rueckgaengig();
  assert.ok(k.zustand.ist[erster.schluessel].ende);
});

test("Kern: Fortschritt nach Menge und % bleiben gleich", () => {
  const k = neuerKern();
  const v = k.plan.vorgaenge.find((x) => x.gewerk === "Trockenbau");
  k.setzeIst(v.schluessel, { menge: v.mengeGesamt / 4 });
  let w = k.plan.vorgaenge.find((x) => x.schluessel === v.schluessel);
  assert.equal(Math.round(w.fortschritt), 25);
  assert.ok(Math.abs(w.mengeIst - v.mengeGesamt / 4) < 0.01);
  assert.equal(k.zustand.ist[v.schluessel].anfang, v.start);   // started: Ist-Anfang from the plan
  k.setzeIst(v.schluessel, { prozent: 50 });
  w = k.plan.vorgaenge.find((x) => x.schluessel === v.schluessel);
  assert.ok(Math.abs(w.mengeIst - v.mengeGesamt / 2) < 0.01);
  assert.throws(() => k.setzeIst(v.schluessel, { menge: v.mengeGesamt * 2 }), /Menge zwischen 0/);
  // % complete from aendereVorgang still works (old API)
  k.aendereVorgang(v.schluessel, { fortschritt: 10 });
  assert.equal(k.zustand.ist[v.schluessel].prozent, 10);
});

test("Mehrere Basispläne: speichern, wählen, löschen", () => {
  const k = neuerKern();
  k.basisplanFestlegen("Vertragsterminplan");
  const t = k.plan.vorgaenge.find((v) => v.gewerk === "Trockenbau");
  k.aendereVorgang(t.schluessel, { dauer: t.dauer + 10 });
  k.basisplanFestlegen("Stand Monat 3");
  assert.deepEqual(k.basisplaene.map((b) => b.name), ["Vertragsterminplan", "Stand Monat 3"]);
  assert.equal(k.basisplan.name, "Stand Monat 3");
  let w = k.plan.vorgaenge.find((v) => v.schluessel === t.schluessel);
  assert.equal(w.abw.dauer, 0);
  k.basisplanWaehlen(0);
  w = k.plan.vorgaenge.find((v) => v.schluessel === t.schluessel);
  assert.equal(w.abw.dauer, 10);
  assert.equal(w.basis.dauer, t.dauer);
  assert.equal(k.plan.basisplan, "Vertragsterminplan");
  // the same name replaces it
  k.basisplanFestlegen("Vertragsterminplan");
  assert.equal(k.basisplaene.length, 2);
  assert.equal(k.zustand.basisAktiv, 0);
  k.basisplanWaehlen(null);
  assert.equal(k.plan.vorgaenge[0].basis, null);
  k.basisplanWaehlen(1);
  k.basisplanLoeschen(0);
  assert.deepEqual(k.basisplaene.map((b) => b.name), ["Stand Monat 3"]);
  assert.equal(k.zustand.basisAktiv, 0);
  k.basisplanLoeschen();
  assert.equal(k.basisplan, null);
});

test("Projektdatei: bauablauf-projekt/1 wird nach /2 übernommen", () => {
  const a = neuerKern();
  const v = a.plan.vorgaenge[3];
  const altBasis = Object.fromEntries(a.plan.vorgaenge.map((x) => [x.schluessel, { start: x.start, ende: x.ende, dauer: x.dauer, tagAnfang: x.tagAnfang, tagEnde: x.tagEnde }]));
  const alt = { format: "bauablauf-projekt/1", modell: { projekt: analyse.projekt },
    zustand: { start: "2027-03-01", aenderungen: { [v.schluessel]: { dauer: v.dauer + 2, fortschritt: 40 } }, basisplan: altBasis } };
  const k = neuerKern();
  assert.equal(k.projektOeffnen(JSON.stringify(alt)).geoeffnet, true);
  assert.deepEqual(k.zustand.aenderungen, { [v.schluessel]: { dauer: v.dauer + 2 } });
  assert.deepEqual(k.zustand.ist[v.schluessel], { prozent: 40 });
  assert.equal(k.basisplaene.length, 1);
  assert.equal(k.basisplaene[0].name, "Basisplan");
  assert.equal(k.zustand.basisAktiv, 0);
  assert.ok(!("basisplan" in k.zustand));
  const w = k.plan.vorgaenge.find((x) => x.schluessel === v.schluessel);
  assert.equal(w.fortschritt, 40);
  assert.equal(w.abw.dauer, 2);
  const neu = JSON.parse(k.exportProjekt());
  assert.equal(neu.format, PROJEKT_FORMAT);
  assert.equal(PROJEKT_FORMAT, "bauablauf-projekt/3");
});

test("Projektdatei /2: Ist-Daten, Statusdatum, eigene Spalten, Spaltensätze bleiben erhalten", () => {
  const a = neuerKern();
  const [v1, v2] = a.plan.vorgaenge;
  a.setzeStatusdatum("2027-03-19");
  a.setzeIst(v1.schluessel, { anfang: "2027-03-01", ende: "2027-03-10" });
  a.spaltensatzWaehlen("sollist");
  const id = a.feldAnlegen({ name: "Nachunternehmer", typ: "auswahl", optionen: "Müller GmbH; Schmidt Bau" });
  a.setzeFeld([v1.schluessel, v2.schluessel], id, "schmidt bau");
  a.setzeSpaltenbreite("name", 300);
  a.spaltensatzMerken("Bauleitung");
  a.basisplanFestlegen("Vertrag");
  const b = neuerKern();
  assert.equal(b.projektOeffnen(a.exportProjekt()).geoeffnet, true);
  assert.deepEqual(b.zustand, a.zustand);
  assert.equal(b.zustand.feldwerte[v2.schluessel][id], "Schmidt Bau");
  assert.deepEqual(b.tabelle, a.tabelle);
  assert.equal(b.tabelle.satz, "Bauleitung");
  assert.equal(b.tabelle.breiten.name, 300);
  assert.ok(b.tabelle.spalten.includes(`f:${id}`));
  assert.equal(b.plan.ende, a.plan.ende);
  // a scenario keeps the plan variant, the facts (actuals, baselines, own columns) stay
  b.szenarioMerken("A");
  b.setzeKolonnen("Trockenbau", 3);
  b.setzeIst(v2.schluessel, { prozent: 30 });
  b.szenarioLaden(0);
  assert.equal(b.zustand.kolonnen.Trockenbau, undefined);
  assert.equal(b.zustand.ist[v2.schluessel].prozent, 30);
});

test("Ist-Daten importieren: CSV mit Kopfzeile, Vorschau, Bauteil-GlobalId", () => {
  const k = neuerKern();
  k.setzeStatusdatum("2027-05-14");
  const [v1, v2, v3] = k.plan.vorgaenge;
  const el = v3.elemente[0];
  const csv = `Vorgang-Nr;Ist-Anfang;Ist-Ende;Menge/%\r\n${v1.id};01.03.2027;12.03.2027;\r\n${v2.name};2027-03-15;;50 %\r\n`
    + `${el};;20.04.27;\r\nV999;01.03.2027;;\r\n${v1.id};01.03.2027;01.06.2027;\r\n`;
  const vorschau = k.istImportVorschau(csv);
  assert.equal(vorschau.kopf, true);
  assert.equal(vorschau.zeilen.length, 5);
  const [z1, z2, z3, z4, z5] = vorschau.zeilen;
  assert.deepEqual(z1.nachher, { anfang: "2027-03-01", ende: "2027-03-12", prozent: 100 });
  assert.equal(z2.vorgang.schluessel, v2.schluessel);
  assert.equal(z2.nachher.prozent, 50);
  assert.equal(z3.ziel.art, "element");
  assert.equal(z3.vorgang.schluessel, v3.schluessel);
  assert.equal(z3.nachher.anfang, "2027-04-20");
  assert.match(z4.fehler, /V999/);
  assert.match(z5.fehler, /nach dem Statusdatum/);
  assert.deepEqual(k.zustand.ist, {}, "Vorschau ändert nichts");
  const r = k.istImportieren(csv);
  assert.deepEqual(r, { zeilen: 5, fehler: 2 });
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === v1.schluessel).stand, "fertig");
  assert.equal(k.zustand.istElemente[el].ende, "2027-04-20");
  k.rueckgaengig();                                   // one undo step for the whole import
  assert.deepEqual(k.zustand.ist, {});
  // without a header: Vorgang; Ist-Anfang; Ist-Ende; Menge
  const ohne = k.istImportVorschau(`${v2.id}\t15.03.2027\t\t${(v2.mengeGesamt / 2).toLocaleString("de-DE")}`);
  assert.equal(ohne.kopf, false);
  assert.equal(Math.round(ohne.zeilen[0].nachher.prozent), 50);
});

test("Rückmeldung je Bauteil: fertig, begonnen, zurücksetzen", () => {
  const k = neuerKern();
  const v = k.plan.vorgaenge.find((x) => x.elemente.length >= 4);
  const [a, b] = v.elemente;
  assert.equal(k.elementeMelden([a], { art: "begonnen", datum: "2027-03-02" }), 1);
  assert.deepEqual(k.zustand.ist[v.schluessel], { anfang: "2027-03-02" });
  k.elementeMelden([a, b], { art: "fertig", datum: "2027-03-05" });
  const ist = k.zustand.ist[v.schluessel];
  assert.equal(ist.anfang, "2027-03-02");
  assert.ok(ist.prozent > 0 && ist.prozent < 100);
  k.elementeMelden(v.elemente, { art: "fertig", datum: "2027-03-12" });
  assert.deepEqual(k.zustand.ist[v.schluessel], { anfang: "2027-03-02", ende: "2027-03-12", prozent: 100 });
  k.elementeMelden(v.elemente, { art: "offen" });
  assert.equal(k.zustand.ist[v.schluessel], undefined);
  k.setzeStatusdatum("2027-03-10");
  assert.throws(() => k.elementeMelden([a], { art: "fertig", datum: "2027-03-12" }), /nach dem Statusdatum/);
  // Soll/Ist at the status date: the reported task is ahead or on time, unstarted ones open or late
  k.basisplanFestlegen("B");
  const m = k.sollIstBei(k.tagBei("2027-03-10") + 1);
  assert.equal(m.size, k.plan.vorgaenge.length);
  assert.ok([...m.values()].every((x) => ["fertig", "plan", "verspaetet", "voraus", "offen"].includes(x.stand)));
});

test("MS Project XML: Ist-Daten und Statusdatum hin und zurück", () => {
  const a = neuerKern();
  const [v1, v2, v3] = a.plan.vorgaenge;
  a.setzeStatusdatum("2027-03-19");
  a.setzeIst(v1.schluessel, { anfang: "2027-03-01", ende: "2027-03-12" });
  a.setzeIst(v2.schluessel, { anfang: "2027-03-15", prozent: 40 });
  a.setzeIst(v3.schluessel, { anfang: "2027-03-16", prozent: 10, rest: 9 });
  const xml = a.exportMsProject();
  assert.match(xml, /<StatusDate>2027-03-19T17:00:00<\/StatusDate>/);
  assert.match(xml, /<ActualStart>2027-03-01T08:00:00<\/ActualStart><ActualFinish>2027-03-12T17:00:00<\/ActualFinish>/);
  assert.match(xml, /<Stop>2027-03-19T17:00:00<\/Stop><Resume>2027-03-22T08:00:00<\/Resume>/);
  const r = msProjectLesen(xml, a.plan);
  assert.equal(r.statusdatum, "2027-03-19");
  assert.equal(r.gefunden, a.plan.vorgaenge.length);
  assert.deepEqual(r.aenderungen, {});
  assert.deepEqual(r.ist[v1.schluessel], { anfang: "2027-03-01", ende: "2027-03-12", prozent: 100 });
  assert.deepEqual(r.ist[v2.schluessel], { anfang: "2027-03-15", prozent: 40 });
  assert.deepEqual(r.ist[v3.schluessel], { anfang: "2027-03-16", prozent: 10, rest: 9 });
  // into a fresh core: same actuals, same status date, same plan
  const b = neuerKern();
  const e = b.importMsProject(xml);
  assert.equal(e.statusdatum, "2027-03-19");
  assert.deepEqual(b.zustand.ist, a.zustand.ist);
  assert.equal(b.zustand.statusdatum, "2027-03-19");
  assert.equal(b.plan.ende, a.plan.ende);
  // a file without actuals keeps ours
  const ohne = msProjectXml({ ...b.plan, statusdatum: null, vorgaenge: b.plan.vorgaenge.map((v) => ({ ...v, stand: "offen", fortschritt: 0 })) });
  b.importMsProject(ohne);
  assert.deepEqual(b.zustand.ist, a.zustand.ist);
  assert.throws(() => b.importMsProject("<x/>"), /Keine gültige XML-Datei/);
});
