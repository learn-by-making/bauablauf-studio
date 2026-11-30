// Exchange with LV-Studio (lv-studio-v2/docs/bauablauf-4d-anschluss.md, "Soll-Ist und Kosten"):
// lvstudio-lv/1 with lvs[].auftrag and mengenzeilen[].anteil, the baseline in bauablauf-plan/1,
// the Leistungsmeldung in bauablauf-kosten/1, and lvstudio-fruehester-beginn/1.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { planen } from "../app/engine.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = () => erzeugeKern(analyse, { speichern: false });
const losVon = (oz) => oz.split(".")[0];

test("lvstudio-lv/1: Auftrag je Los und Mengenanteile je Bauteil", () => {
  const k = neuerKern();
  // a position whose elements lie in several tasks; task A gets 75 % of it by LV-Studio's lines
  const pos0 = analyse.positionen.find((p) => new Set(p.elemente.map((id) => k.vorgangVonElement(id)?.schluessel)).size > 1);
  const A = k.vorgangVonElement(pos0.elemente[0]).schluessel;
  const inA = pos0.elemente.filter((id) => k.vorgangVonElement(id).schluessel === A), sonst = pos0.elemente.filter((id) => !inA.includes(id));
  const menge = (ids) => ids.reduce((s, id) => s + analyse.elemente.find((e) => e.id === id).menge, 0);
  const wertVorher = k.kosten.vorgaenge.find((v) => v.schluessel === A).wert;
  const altAnteil = menge(inA) / menge(pos0.elemente);
  const lv = { format: "lvstudio-lv/1", lvs: [{ name: "Rohbau", los: losVon(pos0.oz),
    auftrag: { auftragnehmer: "Musterbau GmbH", datum: "2027-02-15", quelle: "Musterbau GmbH (aus dem Preisspiegel)" },
    positionen: [{ oz: pos0.oz, einheit: pos0.einheit, menge: pos0.menge, einheitspreis: 250,
      auftragspreis: { wert: 260, quelle: "x84", datei: "Preisspiegel", bieter: "Musterbau GmbH" },
      mengenzeilen: [
        ...inA.map((id) => ({ bezug: "bauteil", elementId: id, anteil: 0.75 / inA.length })),
        ...sonst.map((id) => ({ bezug: "bauteil", elementId: id, anteil: 0.25 / sonst.length })),
        { bezug: "frei", id: "Zulage", menge: 1, anteil: 0.004 }] }] }] };
  const r = k.lvStudioImportieren(JSON.stringify(lv), "lv.json");
  assert.deepEqual([r.zugeordnet, r.auftraege, r.mitAnteilen, r.ohneBauteil], [1, 1, 1, 1]);
  const ko = k.kosten;
  const pos = ko.positionen.find((p) => p.oz === pos0.oz);
  assert.deepEqual([pos.ep, pos.quelle, pos.verteilung], [260, "lvstudio", "lvstudio"]);
  // task A now carries 75 % of the position (of the shares on known elements)
  const neuA = ko.vorgaenge.find((v) => v.schluessel === A).wert;
  const soll = wertVorher - pos0.menge * pos0.ep * altAnteil + pos0.menge * 260 * 0.75;
  assert.ok(Math.abs(neuA - soll) < 0.05, `${neuA} ≠ ${soll}`);
  assert.ok(ko.positionen.some((p) => p.art === "position" && p.verteilung === "modell"));
  const los = ko.lose.find((l) => l.los === losVon(pos0.oz));
  assert.deepEqual([los.auftragnehmer, los.auftragDatum], ["Musterbau GmbH", "2027-02-15"]);
  // the project file keeps both; removing the LV-Studio prices removes them too
  const b2 = neuerKern();
  b2.projektOeffnen(k.exportProjekt());
  assert.equal(b2.zustand.lvAuftraege[losVon(pos0.oz)].auftragnehmer, "Musterbau GmbH");
  assert.equal(Object.keys(b2.zustand.lvPreise[pos0.oz].anteile).length, pos0.elemente.length);
  k.lvPreiseEntfernen();
  assert.deepEqual([k.zustand.lvPreise, k.zustand.lvAuftraege], [{}, {}]);
  assert.equal(k.kosten.positionen.find((p) => p.oz === pos0.oz).verteilung, "modell");
});

test("bauablauf-kosten/1: Leistungsmeldung mit Soll-Menge nach dem Basisplan", () => {
  const k = neuerKern();
  k.basisplanFestlegen("Vertrag");
  k.setzeStatusdatum(k.isoBei(45));
  const ko = k.kosten;
  assert.equal(ko.basisplan, "Vertrag");
  for (const lm of ko.leistungsmeldung) {
    const p = ko.positionen.find((x) => x.oz === lm.oz);
    assert.deepEqual([lm.los, lm.sollMenge, lm.istMenge, lm.betrag], [p.los, p.sollMenge, p.istMenge, p.ev]);
  }
  assert.ok(ko.leistungsmeldung.some((lm) => lm.sollMenge > 0));
  const t = k.kostenTabellen().leistungsmeldung;
  assert.deepEqual(t.kopf.slice(4, 7), ["LV-Menge", "Soll-Menge bis Stichtag (Basisplan)", "Menge bis Stichtag"]);
});

test("bauablauf-plan/1: Basisplan je Vorgang (basisStart, basisEnde)", () => {
  const k = neuerKern();
  let p = JSON.parse(k.exportPlanJson());
  assert.equal(p.basisplan, null);
  assert.ok(p.vorgaenge.every((v) => v.basisStart === null && v.basisEnde === null));
  k.basisplanFestlegen("Vertrag");
  k.setzeKolonnen("Trockenbau", 3);  // the current plan moves, the baseline stays
  p = JSON.parse(k.exportPlanJson());
  assert.equal(p.format, "bauablauf-plan/1");
  assert.equal(p.basisplan, "Vertrag");
  const basis = k.zustand.basisplaene[0].vorgaenge;
  for (const v of p.vorgaenge) assert.deepEqual([v.basisStart, v.basisEnde], [basis[v.schluessel].start, basis[v.schluessel].ende]);
  assert.equal(p.basisEnde, Object.values(basis).reduce((m, b) => (b.ende > m ? b.ende : m), ""));
  // the engine alone (app/cli.mjs with a project file) writes the same
  const e = planen(analyse, JSON.parse(k.exportProjekt()).zustand);
  assert.deepEqual(e.vorgaenge.map((v) => v.basisStart), p.vorgaenge.map((v) => v.basisStart));
});

test("lvstudio-fruehester-beginn/1: Anfang nicht früher als, je Los", () => {
  const k = neuerKern();
  const imLos = (los) => new Set(analyse.positionen.filter((p) => p.oz.startsWith(`${los}.`)).flatMap((p) => p.elemente));
  const los7 = imLos(7);
  const trockenbau = k.plan.vorgaenge.filter((v) => v.elemente.some((id) => los7.has(id)));
  assert.ok(trockenbau.length > 0);
  const frueh = trockenbau.map((v) => v.start).sort()[0];
  const spaet = "2027-09-01";
  assert.ok(frueh < spaet);
  const datei = { format: "lvstudio-fruehester-beginn/1", erzeugt: "2026-10-30", werkzeug: "LV-Studio", lose: [
    { gewerk: "Trockenbau", los: "7", zuschlag: "2027-08-11", vorlaufTage: 21, nichtVor: spaet },
    { gewerk: "Lüftung", los: "12", zuschlag: "2027-01-01", vorlaufTage: 0, nichtVor: "2027-01-01" },  // Los not in the model: by trade
    { gewerk: "Aufzug", los: "13", zuschlag: "2027-01-01", vorlaufTage: 0, nichtVor: "2027-01-01" },
    { gewerk: "Ohne Datum", los: "14", zuschlag: null, vorlaufTage: 21 }] };
  const r = k.fruehesterBeginnImportieren(JSON.stringify(datei), "fb.json");
  assert.equal(r.lose, 3);
  assert.deepEqual(r.ohneTreffer, ["Los 13"]);
  assert.ok(r.spaeter > 0);
  for (const v of k.plan.vorgaenge.filter((x) => x.elemente.some((id) => los7.has(id)))) {
    assert.ok(v.start >= spaet, `${v.name} ${v.start}`);
    assert.equal(v.nichtVor, spaet);
    assert.deepEqual([v.nichtVorLv.los, v.nichtVorLv.vorlaufTage], ["7", 21]);
  }
  const lueftung = k.plan.vorgaenge.filter((v) => v.gewerk === "Lüftung");
  assert.ok(lueftung.length && lueftung.every((v) => v.nichtVor === "2027-01-01" && v.nichtVorLv.los === "12"));
  // the user's own later date wins over LV-Studio's
  const v0 = k.plan.vorgaenge.find((v) => v.nichtVorLv?.los === "7");
  k.aendereVorgang(v0.schluessel, { nichtVor: "2027-10-04" });
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === v0.schluessel).nichtVor, "2027-10-04");
  assert.equal(k.plan.vorgaenge.find((v) => v.schluessel === v0.schluessel).nichtVorLv, null);
  // MS Project gets the constraint; the project file keeps the file; undo and remove work
  assert.match(k.exportMsProject(), new RegExp(`<ConstraintDate>${spaet}T08:00:00</ConstraintDate>`));
  const b = neuerKern();
  b.projektOeffnen(k.exportProjekt());
  assert.equal(b.zustand.fruehesterBeginn.lose.length, 3);
  assert.ok(b.plan.vorgaenge.some((v) => v.nichtVorLv?.los === "7"));
  k.fruehesterBeginnEntfernen();
  assert.ok(k.plan.vorgaenge.every((v) => !v.nichtVorLv));
  k.rueckgaengig();
  assert.ok(k.plan.vorgaenge.some((v) => v.nichtVorLv));
  assert.throws(() => k.fruehesterBeginnImportieren('{"format":"lvstudio-lv/1","lvs":[]}'), /lvstudio-fruehester-beginn\/1/);
  assert.throws(() => k.fruehesterBeginnImportieren('{"format":"lvstudio-fruehester-beginn/1","lose":[]}'), /kein Los|no lot/);
});

test("bauablauf-plan/1: Lose je Vorgang (aus den Positionen seiner Bauteile)", () => {
  const k = neuerKern();
  const plan = JSON.parse(k.exportPlanJson());
  const erwartet = (v) => [...new Set(analyse.positionen.filter((p) => p.elemente.some((id) => v.elemente.includes(id))).map((p) => losVon(p.oz)))]
    .sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  for (const v of plan.vorgaenge) assert.deepEqual(v.lose, erwartet(v), v.name);
  assert.ok(plan.vorgaenge.filter((v) => v.lose.length).length > plan.vorgaenge.length / 2, "most tasks have a Los");
});
