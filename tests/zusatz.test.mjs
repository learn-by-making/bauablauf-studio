// Tasks without building elements (Zusatzvorgänge) and the slab convention by geometry.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { planen, msProjectXml, ZUSATZ_STANDARD } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";

const lesen = (name) => JSON.parse(readFileSync(new URL(`../demo/analyse/${name}.json`, import.meta.url), "utf8"));
const eichenhain = lesen("eichenhain"), ziegelhof = lesen("ziegelhof");
const neuerKern = (analyse = eichenhain) => erzeugeKern(analyse, { speichern: false, sprache: "de" });
const zusatzTeil = (p) => p.vorgaenge.filter((v) => v.zusatz);
// the element tasks of a plan: keys, dates and links, as one short fingerprint
const fingerabdruck = (p) => createHash("sha1").update(p.vorgaenge.filter((v) => !v.zusatz)
  .map((v) => `${v.schluessel} ${v.start} ${v.ende} ${v.links.map((l) => l.von + l.typ).join(",")}`).join("\n")).digest("hex").slice(0, 12);

test("Zusatzvorgänge: die Vorgabe steht im Plan, ohne Bauteile, mit Schlüssel zusatz|<id>", () => {
  const p = planen(eichenhain, { start: "2027-03-01" });
  const z = zusatzTeil(p);
  assert.deepEqual(z.map((v) => v.schluessel), ZUSATZ_STANDARD.map((e) => `zusatz|${e.id}`));
  assert.ok(z.every((v) => !v.elemente.length && !v.mengeGesamt && !v.abschnitt));
  const be = z[0], geruest = z.find((v) => v.zusatz === "geruest-auf"), vorhalten = z.find((v) => v.zusatz === "geruest-vorhalten");
  const ab = z.find((v) => v.zusatz === "geruest-ab"), rein = z.find((v) => v.zusatz === "endreinigung"), abnahme = z.at(-1);
  // Baustelleneinrichtung first: nothing starts before it ends
  assert.equal(be.start, "2027-03-01");
  assert.ok(p.vorgaenge.filter((v) => v !== be).every((v) => v.tagAnfang > be.tagEnde));
  // the scaffold: storey by storey with the walls (from the lowest storey's to 5 days after the top one's),
  // standing until it comes down
  const fassade = p.vorgaenge.filter((v) => v.gewerk === "Fassade und Fenster");
  const waende = p.vorgaenge.filter((v) => v.gewerk === "Rohbau Wände und Stützen");
  assert.equal(geruest.tagAnfang, Math.max(...waende.filter((v) => v.geschoss === "Erdgeschoss").map((v) => v.tagEnde)) + 1);
  assert.equal(geruest.tagEnde, Math.max(...waende.filter((v) => v.geschoss === "3. Obergeschoss").map((v) => v.tagEnde)) + 5);
  assert.equal(geruest.dauer, geruest.tagEnde - geruest.tagAnfang + 1);   // its length follows the plan
  assert.equal(vorhalten.tagAnfang, geruest.tagEnde + 1);
  assert.equal(vorhalten.tagEnde, ab.tagAnfang - 1);
  assert.equal(vorhalten.dauer, ab.tagAnfang - geruest.tagEnde - 1);   // its length follows the plan
  assert.ok(fassade.every((v) => v.tagEnde < ab.tagAnfang));
  // commissioning after the services' final assembly; final cleaning after every other task, then the defects, then
  // the handover, the end of the plan
  const inbetrieb = z.find((v) => v.zusatz === "inbetriebnahme"), maengel = z.find((v) => v.zusatz === "maengel");
  assert.ok(p.vorgaenge.filter((v) => v.gewerk === "Haustechnik Endmontage").every((v) => v.tagEnde < inbetrieb.tagAnfang));
  assert.ok(p.vorgaenge.filter((v) => v !== rein && v !== maengel && v !== abnahme).every((v) => v.tagEnde < rein.tagAnfang));
  assert.equal(maengel.tagAnfang, rein.tagEnde + 1);
  assert.equal(abnahme.tagAnfang, maengel.tagEnde + 1);
  assert.equal(p.ende, abnahme.ende);
  assert.ok(abnahme.kritisch && be.kritisch);
  // ordinary tasks in MS Project and in the section list (they are no section)
  const xml = msProjectXml(p);
  assert.ok(xml.includes("bauablauf:zusatz|geruest-vorhalten") && xml.includes("<Name>Zusatzvorgänge</Name>"));
  assert.ok(!p.abschnitte.includes(""));
});

test("Zusatzvorgänge: Decken-Modell (Eichenhain) ohne Zusatzvorgänge wie bisher", () => {
  // the fingerprint of the plan as before the additional tasks (updated for the fit-out rates as termine.py and the drying gaps;
  // without the trade Schalenbau the redundant link from the walls to the façade and the roof is gone, dates unchanged;
  // the windows wait for the slab two storeys above: they and the services rough-in after them start later, end unchanged)
  assert.equal(fingerabdruck(planen(eichenhain, { start: "2027-03-01", zusatz: [] })), "f9510f25f1d0");
  const k = neuerKern();
  k.gemeinsam(() => { for (const e of k.zusatz()) k.setzeZusatz(e.id, { aus: true }); });
  assert.equal(zusatzTeil(k.plan).length, 0);
  assert.equal(fingerabdruck(k.plan), "f9510f25f1d0");
  assert.equal(k.plan.ende, "2028-02-02");
  // with them, the element tasks are the same ones, only later
  const mit = planen(eichenhain, { start: "2027-03-01" }), ohne = planen(eichenhain, { start: "2027-03-01", zusatz: [] });
  assert.deepEqual(mit.vorgaenge.filter((v) => !v.zusatz).map((v) => v.schluessel), ohne.vorgaenge.map((v) => v.schluessel));
});

test("Zusatzvorgänge ändern, ausschalten, zurücksetzen, rückgängig", () => {
  const k = neuerKern();
  const v = (id) => k.plan.vorgaenge.find((x) => x.zusatz === id);
  // the scaffold's dauer is its lag after the top storey
  const ende5 = v("geruest-auf").tagEnde;
  k.setzeZusatz("geruest-auf", { dauer: 12, gewerk: "Rohbau" });
  assert.equal(v("geruest-auf").tagEnde, ende5 + 7);
  assert.equal(v("geruest-auf").gewerk, "Rohbau");
  // the duration from the table goes into the entry, so the dialog and the Gantt agree
  k.aendereVorgang("zusatz|geruest-ab", { dauer: 7 });
  assert.equal(k.zusatz().find((e) => e.id === "geruest-ab").dauer, 7);
  assert.equal(v("geruest-ab").dauer, 7);
  assert.equal(k.zustand.aenderungen["zusatz|geruest-ab"], undefined);
  // scaffold off: its standing time goes too
  k.setzeZusatz("geruest-auf", { aus: true });
  assert.ok(!v("geruest-auf") && !v("geruest-vorhalten") && v("geruest-ab"));
  k.rueckgaengig();
  assert.ok(v("geruest-auf") && v("geruest-vorhalten"));
  // a new one, then removed
  k.setzeZusatz("bauwasser", { name: "Bauwasser und Baustrom abbauen", dauer: 2, anker: "ende" });
  assert.equal(k.plan.vorgaenge.at(-1).name, "Bauwasser und Baustrom abbauen");
  k.setzeZusatz("bauwasser", null);
  assert.ok(!v("bauwasser"));
  assert.throws(() => k.setzeZusatz("x", { anker: "irgendwann" }), /Lage im Plan/);
  assert.throws(() => k.setzeZusatz("x y", {}), /Kennung/);
  k.zusatzZuruecksetzen();
  assert.deepEqual(k.zusatz().map((e) => [e.id, e.dauer, e.aus]), ZUSATZ_STANDARD.map((e) => [e.id, e.dauer, false]));
});

test("Zusatzvorgänge: Projektdatei speichern und öffnen; eine /2-Datei ohne das Feld bekommt die Vorgabe", () => {
  const k = neuerKern();
  k.setzeZusatz("endreinigung", { aus: true });
  k.setzeZusatz("baustelleneinrichtung", { dauer: 8 });
  const text = k.exportProjekt(), d = JSON.parse(text);
  assert.equal(d.format, "bauablauf-projekt/3");
  const k2 = neuerKern();
  assert.equal(k2.projektOeffnen(text).geoeffnet, true);
  assert.deepEqual(k2.zustand.zusatz, k.zustand.zusatz);
  assert.equal(k2.plan.ende, k.plan.ende);
  assert.ok(!k2.plan.vorgaenge.some((v) => v.zusatz === "endreinigung"));
  // an older file: no field → the default list
  delete d.zustand.zusatz;
  const k3 = neuerKern();
  assert.equal(k3.projektOeffnen(JSON.stringify(d)).geoeffnet, true);
  assert.deepEqual(k3.zusatz().map((e) => e.id), ZUSATZ_STANDARD.map((e) => e.id));
  assert.equal(zusatzTeil(k3.plan).length, ZUSATZ_STANDARD.length);
});

test("Zusatzvorgänge: ohne Fassade kein Gerüst", () => {
  const ohneFassade = { ...eichenhain, elemente: eichenhain.elemente.filter((e) => !e.gewerk.startsWith("Fassade")) };
  const ids = zusatzTeil(planen(ohneFassade, { start: "2027-03-01" })).map((v) => v.zusatz);
  assert.deepEqual(ids, ["baustelleneinrichtung", "inbetriebnahme", "endreinigung", "maengel", "abnahme"]);
});

test("Zusatzvorgänge: das Gerüst wächst auf dem Ziegelhof mit dem Rohbau", () => {
  const p = planen(ziegelhof, { start: "2027-03-01" });
  const geruest = p.vorgaenge.find((v) => v.zusatz === "geruest-auf");
  const oben = p.vorgaenge.filter((v) => v.geschoss === "3. Obergeschoss" && v.gewerk.startsWith("Rohbau"));
  assert.ok(oben.length);
  assert.ok(geruest.tagAnfang < Math.min(...oben.map((v) => v.tagAnfang)), "starts before the Rohbau of the top storey begins");
  assert.ok(geruest.tagEnde > Math.max(...oben.filter((v) => v.gewerk === "Rohbau Wände und Stützen").map((v) => v.tagEnde)), "ends after it");
  // anchored with "mit:" in the default; switched off, its standing time goes too, the dismantling stays
  assert.equal(ZUSATZ_STANDARD.find((e) => e.id === "geruest-auf").anker, "mit:Rohbau Wände und Stützen");
  const ohne = planen(ziegelhof, { start: "2027-03-01", zusatz: ZUSATZ_STANDARD.map((e) => (e.id === "geruest-auf" ? { ...e, aus: true } : e)) });
  assert.deepEqual(zusatzTeil(ohne).map((v) => v.zusatz).filter((id) => id.startsWith("geruest")), ["geruest-ab"]);
});

test("Zusatzvorgänge: eine Position in oz wird mit dem Fortschritt des Vorgangs erbracht", () => {
  const k = neuerKern(ziegelhof);
  const pos = ziegelhof.positionen.find((p) => p.oz === "02.01.0010");
  assert.ok(pos, "Baustelleneinrichtung Rohbau in the LV");
  k.gemeinsam(() => {
    k.setzePreis("position", pos.oz, 1000);
    k.setzeZusatz("baustelleneinrichtung", { oz: [pos.oz] });
  });
  const be = k.plan.vorgaenge.find((v) => v.zusatz === "baustelleneinrichtung");
  assert.deepEqual(be.lose, [pos.oz.split(".")[0]]);
  const zeile = () => k.kosten.positionen.find((p) => p.oz === pos.oz);
  const linie = () => k.kosten.vorgaenge.find((v) => v.schluessel === be.schluessel);
  assert.ok(linie().wert > 0 && Math.abs(linie().wert - zeile().wert) < 0.01, "the task carries the position's value");
  k.gemeinsam(() => { k.setzeStatusdatum(be.ende); k.setzeIst(be.schluessel, { anfang: be.start, ende: be.ende }); });
  assert.equal(zeile().ev, zeile().wert);
  assert.equal(linie().ev, zeile().wert);
});
