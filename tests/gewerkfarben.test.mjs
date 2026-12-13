// Gewerkfarben: the one place for the colour of a work step (app/gewerkfarben.js, kern.farbeVon), own colours
// per project (kern state, undoable, saved in the project file), the colour in plan.json.   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { planJson } from "../app/planweg.js";
import { farbenVon, standardFarbe, OHNE_FARBE } from "../app/gewerkfarben.js";
import { STUFEN } from "../app/gewerke.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = () => erzeugeKern(analyse, { speichern: false, pfade: { ifc: "C:\\x\\Buerohaus_Eichenhain.ifc" } });
const STANDARD = STUFEN.find((s) => s.name === "Trockenbau").farbe;

test("Eine Stelle: ohne eigene Farbe die aus gewerke.js, auch mit dem Zusatz einer Vergabeeinheit", () => {
  const k = neuerKern();
  assert.equal(k.farbeVon("Trockenbau"), STANDARD);
  assert.equal(k.farbeVon("Trockenbau (Los 5)"), STANDARD);
  assert.equal(k.plan.farben.Trockenbau, STANDARD);
  assert.equal(standardFarbe("Trockenbau"), STANDARD);
});

test("Eigene Farbe gewinnt, überall: plan.farben, kern.farbeVon, die Liste der Einstellungen", () => {
  const k = neuerKern();
  k.setzeGewerkfarbe("Trockenbau", "#123456");
  assert.equal(k.farbeVon("Trockenbau"), "#123456");
  assert.equal(k.farbeVon("Trockenbau (Los 5)"), "#123456");
  assert.equal(k.plan.farben.Trockenbau, "#123456");
  const zeile = k.gewerkfarben().find((g) => g.name === "Trockenbau");
  assert.deepEqual(zeile, { name: "Trockenbau", farbe: "#123456", standard: STANDARD, eigen: true });
  assert.equal(k.gewerkfarben().find((g) => g.name === "Estrich").eigen, false);
  k.setzeGewerkfarbe("Estrich", "#ABCDEF");
  assert.equal(k.farbeVon("Estrich"), "#abcdef", "klein geschrieben");
});

test("Zurücksetzen gibt die Standardfarbe: je Zeile, alle; die Standardfarbe selbst wird nicht gemerkt", () => {
  const k = neuerKern();
  k.setzeGewerkfarbe("Trockenbau", "#123456"); k.setzeGewerkfarbe("Estrich", "#654321");
  k.setzeGewerkfarbe("Trockenbau", null);
  assert.equal(k.farbeVon("Trockenbau"), STANDARD);
  assert.equal(k.farbeVon("Estrich"), "#654321");
  k.gewerkfarbenZuruecksetzen();
  assert.deepEqual(k.zustand.gewerkfarben, {});
  assert.equal(k.farbeVon("Estrich"), STUFEN.find((s) => s.name === "Estrich").farbe);
  k.setzeGewerkfarbe("Trockenbau", STANDARD);
  assert.deepEqual(k.zustand.gewerkfarben, {});
  k.setzeGewerkfarbe("Trockenbau", "rot");
  assert.deepEqual(k.zustand.gewerkfarben, {}, "keine Farbe: nichts geändert");
});

test("Rückgängig nimmt eine Farbänderung zurück, Wiederholen bringt sie wieder", () => {
  const k = neuerKern();
  k.setzeGewerkfarbe("Trockenbau", "#123456");
  k.setzeGewerkfarbe("Trockenbau", "#222222");
  k.rueckgaengig();
  assert.equal(k.farbeVon("Trockenbau"), "#123456");
  k.rueckgaengig();
  assert.equal(k.farbeVon("Trockenbau"), STANDARD);
  k.wiederholen();
  assert.equal(k.farbeVon("Trockenbau"), "#123456");
});

test("Speichern und öffnen erhält die eigenen Farben; eine Datei ohne das Feld öffnet wie bisher", () => {
  const k = neuerKern();
  k.setzeGewerkfarbe("Trockenbau", "#123456");
  const text = k.exportProjekt();
  assert.equal(JSON.parse(text).zustand.gewerkfarben.Trockenbau, "#123456");
  const k2 = neuerKern();
  assert.equal(k2.projektOeffnen(text).geoeffnet, true);
  assert.equal(k2.farbeVon("Trockenbau"), "#123456");
  const alt = JSON.parse(text);
  delete alt.zustand.gewerkfarben;
  const k3 = neuerKern();
  k3.setzeGewerkfarbe("Estrich", "#654321");
  const r = k3.projektOeffnen(JSON.stringify(alt));
  assert.equal(r.geoeffnet, true);
  assert.equal(k3.fehler, null);
  assert.deepEqual(k3.zustand.gewerkfarben, {});
  assert.equal(k3.farbeVon("Trockenbau"), STANDARD);
  const kaputt = JSON.parse(text);
  kaputt.zustand.gewerkfarben = { Trockenbau: "rot", Estrich: "#654321", Maler: 7 };
  const k4 = neuerKern();
  k4.projektOeffnen(JSON.stringify(kaputt));
  assert.deepEqual(k4.zustand.gewerkfarben, { Estrich: "#654321" }, "nur gültige Farben");
});

test("Ein gemerktes Szenario laden lässt die Farben, wie sie sind: sie gehören zum Projekt", () => {
  const k = neuerKern();
  k.szenarioMerken("A");
  k.setzeGewerkfarbe("Trockenbau", "#123456");
  k.szenarioLaden(0);
  assert.equal(k.farbeVon("Trockenbau"), "#123456");
});

test("plan.json trägt die geltende Farbe je Stufe", () => {
  const k = neuerKern();
  k.setzeGewerkfarbe("Trockenbau", "#123456");
  const p = JSON.parse(planJson(analyse, k.zustand));
  assert.equal(p.farben.Trockenbau, "#123456");
  assert.equal(p.farben.Estrich, STUFEN.find((s) => s.name === "Estrich").farbe);
  for (const v of p.vorgaenge) assert.ok(/^#[0-9a-f]{6}$/.test(p.farben[v.gewerk]), v.gewerk);
});

test("Namen ohne Gewerkfarbe (Zusatzvorgänge, Kostengruppen) bekommen eine Farbe, die im Plan sonst keiner hat", () => {
  const k = neuerKern();
  const f = k.plan.farben, werte = Object.values(f);
  assert.ok(f.Baustelle && f["Gerüstarbeiten"], "die Zusatzvorgänge haben eine Farbe");
  assert.equal(new Set(werte).size, werte.length, JSON.stringify(f));
  assert.notEqual(f.Baustelle, f["Gründung"]);
  // the plan's list first (in its order), the names without a colour of their own take the next free one
  const g = farbenVon(["Gründung", "KG 331", "KG 332"], {});
  assert.equal(g["Gründung"], standardFarbe("Gründung"));
  assert.ok(g["KG 331"] !== g["Gründung"] && g["KG 332"] !== g["Gründung"] && g["KG 331"] !== g["KG 332"]);
  assert.equal(farbenVon(["KG 331"], { "KG 331": "#010203" })["KG 331"], "#010203", "eine eigene Farbe auch für eine Kostengruppe");
  const viele = farbenVon(Array.from({ length: 60 }, (_, i) => `KG ${300 + i}`), {});
  assert.equal(new Set(Object.values(viele)).size, 60, "auch mehr Namen als Ersatzfarben: jede einmal");
});

test("Ein Name, den der Plan nicht hat: eine Arbeitsstufe ihre Standardfarbe, sonst ein neutrales Grau, das kein Gewerk hat", () => {
  const k = neuerKern();
  assert.equal(k.farbeVon("Irgendwas"), OHNE_FARBE);
  assert.ok(!Object.values(k.plan.farben).includes(OHNE_FARBE));
  assert.ok(!STUFEN.some((s) => s.farbe === OHNE_FARBE));
  const fremd = STUFEN.find((s) => !k.plan.farben[s.name]);
  if (fremd) assert.equal(k.farbeVon(fremd.name), fremd.farbe);
});

test("Eine Zeile der Einstellungen ist stimmig: gezeigt wird die geltende Farbe, „standard“ ist, was Zurücksetzen jetzt gäbe", () => {
  const k = neuerKern();
  const ohne = Object.keys(k.plan.farben).filter((n) => !standardFarbe(n));
  assert.ok(ohne.length >= 2, "Zusatzvorgänge ohne Gewerkfarbe");
  // an own colour equal to a fallback colour of another name moves that name's fallback
  k.setzeGewerkfarbe("Trockenbau", k.plan.farben[ohne[0]]);
  for (const z of k.gewerkfarben()) {
    assert.equal(z.farbe, k.farbeVon(z.name), z.name);
    if (!z.eigen) assert.equal(z.standard, z.farbe, `${z.name}: ohne eigene Farbe ist die geltende die Standardfarbe`);
  }
  const z = k.gewerkfarben().find((g) => g.name === "Trockenbau");
  k.setzeGewerkfarbe("Trockenbau", null);
  assert.equal(k.farbeVon("Trockenbau"), z.standard, "Zurücksetzen gibt, was die Zeile als Standard nennt");
});

test("Die Einstellungen zeigen nur die Arbeitsstufen des Plans, keine Zusatzvorgänge (Ziegelhof: 27 statt 33 Zeilen)", () => {
  const z = JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8"));
  for (const k of [neuerKern(), erzeugeKern(z, { speichern: false })]) {
    const zeilen = k.gewerkfarben().map((g) => g.name);
    const zusatz = [...new Set(k.plan.vorgaenge.filter((v) => v.zusatz).map((v) => v.gewerk))];
    assert.ok(zusatz.includes("Baustelle"), "der Plan hat Zusatzvorgänge");
    assert.deepEqual(zeilen, k.gewerkListe().map((g) => g.name), "die Arbeitsstufen des Plans, in seiner Reihenfolge");
    assert.deepEqual(zeilen.filter((n) => zusatz.includes(n)), [], "kein Zusatzvorgang");
  }
  assert.equal(erzeugeKern(z, { speichern: false }).gewerkfarben().length, 27);
  const kh = JSON.parse(readFileSync(new URL("../demo/analyse/kastanienhof.json", import.meta.url), "utf8"));
  assert.equal(erzeugeKern(kh, { speichern: false }).gewerkfarben().length, 30);
});

const ziegelhof = () => erzeugeKern(JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8")), { speichern: false });
const namen = (k) => k.gewerkfarben().map((g) => g.name);

test("Eigener Terminplan: jede Vorgangsart des Plans hat eine Zeile, auch Vorgänge ohne Bauteile („Tischler“, „Baustelle“, „Gerüst“)", () => {
  const k = ziegelhof();
  k.terminplanAusModell(0);
  assert.equal(k.plan.quelle, "eigen");
  assert.deepEqual(namen(k), Object.keys(k.plan.farben), "jede Farbe, die der Plan zeichnet");
  for (const n of ["Tischler", "Heizung", "Reinigung", "Baustelle", "Gerüst"]) assert.ok(namen(k).includes(n), n);
});

test("Eigener Terminplan nach Gliederung „gewerk“: ebenso jede Vorgangsart, nicht die Liste der gemerkten Gliederung", () => {
  const k = ziegelhof();
  k.setzeGliederung("gewerk");
  k.terminplanAusModell(0);
  assert.deepEqual(namen(k), Object.keys(k.plan.farben));
  assert.ok(namen(k).length > 15, String(namen(k).length));
});

test("Eine eigene Farbe auf einem Zusatzvorgang steht in der Liste, lässt sich ändern und zurücksetzen", () => {
  const k = ziegelhof();
  assert.ok(!namen(k).includes("Baustelle"));
  k.setzeGewerkfarbe("Baustelle", "#123456");
  const zeile = k.gewerkfarben().find((g) => g.name === "Baustelle");
  assert.deepEqual([zeile?.farbe, zeile?.eigen], ["#123456", true]);
  k.setzeGewerkfarbe("Baustelle", null);
  assert.ok(!namen(k).includes("Baustelle"), "zurückgesetzt: wieder nur die Arbeitsstufen");
});

test("„Alle zurücksetzen“ auch für eigene Farben, die der Plan gerade nicht zeigt", () => {
  const k = neuerKern();
  const d = JSON.parse(k.exportProjekt());
  d.zustand.gewerkfarben = { "Nicht im Plan": "#111111" };
  const k2 = neuerKern();
  k2.projektOeffnen(JSON.stringify(d));
  assert.equal(k2.gewerkfarben().some((g) => g.eigen), false, "keine Zeile ist eigen");
  assert.equal(k2.eigeneGewerkfarben, 1, "aber eine eigene Farbe ist gespeichert");
  k2.gewerkfarbenZuruecksetzen();
  assert.deepEqual(k2.zustand.gewerkfarben, {});
  assert.equal(k2.eigeneGewerkfarben, 0);
});

test("Projektdateien /1 und /2 öffnen ohne Fehler, ohne eigene Farben", () => {
  const k = neuerKern();
  const s = k.plan.vorgaenge[0].schluessel;
  const eins = { format: "bauablauf-projekt/1", modell: { projekt: analyse.projekt }, zustand: { start: "2027-04-01", aenderungen: { [s]: { dauer: 9 } } } };
  const zwei = JSON.parse(k.exportProjekt());
  zwei.format = "bauablauf-projekt/2"; delete zwei.zustand.quelle; delete zwei.zustand.eigen; delete zwei.zustand.gewerkfarben;
  for (const d of [eins, zwei]) {
    const k2 = neuerKern();
    k2.setzeGewerkfarbe("Estrich", "#654321");
    assert.equal(k2.projektOeffnen(JSON.stringify(d), { trotzdem: true }).geoeffnet, true, d.format);
    assert.equal(k2.fehler, null);
    assert.deepEqual(k2.zustand.gewerkfarben, {}, d.format);
    assert.equal(k2.farbeVon("Trockenbau"), STANDARD);
  }
});
