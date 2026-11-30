// Layouts als Daten: Rahmen, Belegungen im Format bauablauf-layout/1, Auffangen fehlender Funktionen,
// Lesen und Schreiben von Layout-Dateien; die Kennzahlen, die früher im Layout gerechnet wurden,
// kommen aus dem Kern.   node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RAHMEN, EINGEBAUT, SEITEN, BAUSTEINE, FUNKTIONEN, LIEFERANT, LAYOUT_FORMAT, MASSE, blaetter, eintrag, festeBausteine,
         erreichteFunktionen, zusammensetzen, layoutLesen, layoutText, rahmenVon, rasterPruefen, gestaltungPruefen,
         PALETTEN, gestaltungLesen, gestaltungText, dateiFormat, alteSchluesselLesen } from "../app/layout-beschreibungen.js";
import { erzeugeKern } from "../app/kern.js";
import { setzeSprache } from "../app/texte.js";

const kopie = (x) => JSON.parse(JSON.stringify(x));

test("Rahmen: Blätter eindeutig, Vorgaben zeigen auf Blätter", () => {
  for (const id of Object.keys(RAHMEN)) {
    const r = rahmenVon({ rahmen: id }), b = blaetter(id);
    assert.equal(new Set(b).size, b.length, `${id}: Blattnamen doppelt`);
    for (const v of Object.values(r.vorgabe)) assert.ok(b.includes(v), `${id}: Vorgabe ${v} ist kein Blatt`);
  }
});

test("Eingebaute Layouts sind vollständig, ohne dass etwas aufgefangen wird", () => {
  for (const [id, d] of Object.entries(EINGEBAUT)) {
    assert.equal(d.format, LAYOUT_FORMAT);
    const { beschreibung, hinweise, aufgefangen } = zusammensetzen(d);
    assert.deepEqual(hinweise, [], `${id}: Hinweise`);
    assert.deepEqual(aufgefangen, [], `${id}: aufgefangen`);
    const f = erreichteFunktionen(beschreibung);
    assert.deepEqual(FUNKTIONEN.filter((x) => !f.has(x)), [], `${id} fehlt`);
    for (const s of beschreibung.fahrplan.stationen) assert.ok(SEITEN[s], `${id}: Seite ${s}`);
  }
});

test("Seiten nennen nur Komponenten; jede Funktion hat einen Lieferanten", () => {
  for (const [id, s] of Object.entries(SEITEN))
    for (const e of [...s.haupt, ...(s.seite || [])]) assert.ok(BAUSTEINE[eintrag(e).b]?.einmal, `Seite ${id}: ${eintrag(e).b}`);
  for (const f of FUNKTIONEN) if (f !== "schrittKennzahlen") assert.ok(BAUSTEINE[LIEFERANT[f]]?.liefert.includes(f), `Lieferant für ${f}`);
  assert.equal(LIEFERANT.abspielen, "abspielen", "lieber der kleine Knopf als die 3D-Leiste");
});

test("Eine leere Belegung fängt alles auf, in jedem Rahmen", () => {
  for (const rahmen of Object.keys(RAHMEN)) {
    const { beschreibung, aufgefangen } = zusammensetzen({ format: LAYOUT_FORMAT, rahmen, bereiche: {} });
    const f = erreichteFunktionen(beschreibung);
    assert.deepEqual(FUNKTIONEN.filter((x) => !f.has(x)), [], `${rahmen} fehlt`);
    assert.ok(beschreibung.fahrplan.stationen.includes("weitere"), `${rahmen}: Seite weitere`);
    assert.ok(aufgefangen.includes("terminplan") && aufgefangen.includes("fahrplan") && aufgefangen.includes("seite"));
    const fest = festeBausteine(beschreibung);
    assert.ok(fest.includes("menue") && fest.includes("layoutWechsel"), `${rahmen}: kleine Bausteine in „Weitere“`);
  }
});

test("Fehlt eine Gruppe, landet sie auf der Seite „Weitere“", () => {
  const d = kopie(EINGEBAUT.praesentation);
  d.bereiche.ansichten = ["ansichtKnoepfe", "3d-schalter"];   // ohne 3d-farbe; die 3D-Leisten sind hier aus
  const { beschreibung, aufgefangen } = zusammensetzen(d);
  assert.deepEqual(aufgefangen, ["3d-farbe"]);
  assert.deepEqual(beschreibung.seitenExtra.weitere.haupt, ["3d-farbe"]);
  // im Stapel sitzt die Farbe in der 3D-Leiste: nichts fehlt
  const s = kopie(EINGEBAUT.stapel);
  assert.deepEqual(zusammensetzen(s).aufgefangen, []);
  // setzt ein Layout die Gruppe woanders hin, zählt sie dort
  s.bereiche.fuss.push("tp-austausch");
  assert.deepEqual(zusammensetzen(s).aufgefangen, []);
  assert.ok(festeBausteine(zusammensetzen(s).beschreibung).includes("tp-austausch"));
});

test("Unbekanntes wird übersprungen, Doppeltes nur einmal gesetzt", () => {
  const { beschreibung, hinweise } = zusammensetzen({ format: LAYOUT_FORMAT, rahmen: "gibtsnicht",
    fahrplan: { stationen: ["terminplan", "gibtsnicht", "terminplan"] },
    bereiche: { links: ["ansicht", "zauberstab"], fuss: ["ansicht", "fahrplan"], nirgends: ["kennzahlen"] } });
  assert.equal(beschreibung.rahmen, "stapel");
  assert.deepEqual(hinweise.map((h) => `${h.art}:${h.wert}`).sort(),
    ["baustein:zauberstab", "bereich:nirgends", "doppelt:ansicht", "rahmen:gibtsnicht", "station:gibtsnicht"]);
  assert.deepEqual(beschreibung.fahrplan.stationen.filter((s) => s !== "weitere"), ["terminplan"]);
  const fest = festeBausteine(beschreibung);
  assert.equal(fest.filter((b) => b === "ansicht").length, 1);
  assert.ok(fest.includes("kennzahlen"), "aus dem unbekannten Bereich nach „Weitere“");
});

test("Layout-Datei schreiben und lesen", () => {
  const d = { ...kopie(EINGEBAUT.tisch), name: "Bauleitung Montag" };
  const text = layoutText(d);
  const r = layoutLesen(text);
  assert.equal(r.datei.name, "Bauleitung Montag");
  assert.deepEqual(r.datei.bereiche, d.bereiche);
  assert.deepEqual(r.datei.fahrplan, d.fahrplan);
  assert.deepEqual(r.hinweise, []);
  assert.throws(() => layoutLesen("{kein json"), (e) => e.schluessel === "layout.keinJson");
  assert.throws(() => layoutLesen(JSON.stringify({ format: "bauablauf-projekt/2" })), (e) => e.schluessel === "layout.keinLayout");
});

test("Fahrplan und Stationen: die Schlüssel `fahrplan` und `stationen` werden gelesen und geschrieben", () => {
  const { beschreibung, hinweise, aufgefangen } = zusammensetzen({ format: LAYOUT_FORMAT, rahmen: "tisch",
    fahrplan: { stationen: ["kosten", "takt"], stil: "liste", text: "schritt" }, bereiche: { rechts: ["fahrplan"], plan: ["seite"] } });
  assert.deepEqual(beschreibung.fahrplan.stationen.slice(0, 2), ["kosten", "takt"]);
  assert.equal(beschreibung.fahrplan.stil, "liste");
  assert.ok(!hinweise.some((h) => h.wert === "fahrplan"), "der Platz `fahrplan` ist bekannt");
  assert.ok(!aufgefangen.includes("fahrplan"), "der Platz sitzt, wo die Belegung ihn hinsetzt");
  assert.ok(!("navigation" in beschreibung));
  const text = layoutText({ ...kopie(EINGEBAUT.tisch), name: "x" });
  assert.ok(text.includes('"fahrplan"') && text.includes('"stationen"'));
  assert.ok(!text.includes('"navigation"') && !text.includes('"seiten"'), "die alten Schlüssel werden nicht mehr geschrieben");
});

test("Alte Schlüssel: `navigation` und `seiten` werden als `fahrplan` und `stationen` gelesen", () => {
  const altDatei = { format: LAYOUT_FORMAT, name: "Alt", rahmen: "tisch",
    navigation: { seiten: ["kosten", "takt"], stil: "liste", text: "schritt" },
    bereiche: { rechts: ["navigation"], plan: ["seite"] } };
  const { beschreibung, hinweise, aufgefangen } = zusammensetzen(altDatei);
  assert.deepEqual(beschreibung.fahrplan.stationen.slice(0, 2), ["kosten", "takt"], "die Stationen bleiben");
  assert.equal(beschreibung.fahrplan.stil, "liste");
  assert.ok(!hinweise.some((h) => h.wert === "navigation"), "der alte Platz ist bekannt");
  assert.ok(!aufgefangen.includes("fahrplan"), "der Fahrplan sitzt, wo die alte Datei ihn hinsetzt");
  // als Datei: gelesen mit den neuen Schlüsseln, geschrieben nur mit ihnen
  const r = layoutLesen(JSON.stringify(altDatei));
  assert.deepEqual(r.hinweise, []);
  assert.deepEqual(r.datei.fahrplan.stationen, ["kosten", "takt"]);
  assert.ok(!("navigation" in r.datei) && !("seiten" in r.datei.fahrplan));
  assert.deepEqual(r.datei.bereiche.rechts, ["fahrplan"]);
  const text = layoutText(r.datei);
  assert.ok(!text.includes('"navigation"') && !text.includes('"seiten"'));
  assert.deepEqual(altDatei.bereiche.rechts, ["navigation"], "die Eingabe bleibt unverändert");
  // der Bereich `seiten` im Rahmen „schlicht“ ist kein alter Schlüssel
  const schlicht = alteSchluesselLesen(kopie(EINGEBAUT.schlicht));
  assert.deepEqual(schlicht.bereiche.seiten, ["fahrplan"]);
  for (const [id, d] of Object.entries(EINGEBAUT)) assert.deepEqual(alteSchluesselLesen(d), d, `${id}: neue Schlüssel bleiben, wie sie sind`);
});

test("Alte und neue Schlüssel zugleich: der neue geht vor", () => {
  const d = alteSchluesselLesen({ format: LAYOUT_FORMAT, rahmen: "tisch",
    fahrplan: { stationen: ["takt"], stil: "pillen" }, navigation: { seiten: ["kosten"], stil: "liste" }, bereiche: {} });
  assert.deepEqual(d.fahrplan, { stationen: ["takt"], stil: "pillen" });
  assert.ok(!("navigation" in d));
  const innen = alteSchluesselLesen({ format: LAYOUT_FORMAT, rahmen: "tisch", fahrplan: { stationen: ["takt"], seiten: ["kosten"] }, bereiche: {} });
  assert.deepEqual(innen.fahrplan, { stationen: ["takt"] });
  const { beschreibung } = zusammensetzen({ format: LAYOUT_FORMAT, rahmen: "tisch",
    fahrplan: { stationen: ["takt"] }, navigation: { seiten: ["kosten"] }, bereiche: { rechts: ["fahrplan", "navigation"] } });
  assert.deepEqual(beschreibung.fahrplan.stationen.filter((s) => s !== "weitere"), ["takt"]);
  assert.equal(festeBausteine(beschreibung).filter((b) => b === "fahrplan").length, 1);
});

test("Die Beispiel-Datei ist gültig und vollständig", () => {
  const text = readFileSync(new URL("../app/beispiele/bauleitung.bauablauf-layout.json", import.meta.url), "utf8");
  const { datei, hinweise } = layoutLesen(text);
  assert.deepEqual(hinweise, []);
  assert.deepEqual(zusammensetzen(datei).aufgefangen, []);
});

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));

test("Kern: Gewerke bei der Arbeit und Kennzahl je Schritt", () => {
  setzeSprache("de");
  const k = erzeugeKern(analyse, { speichern: false });
  assert.deepEqual(k.gewerkeBei(0), [k.plan.vorgaenge.find((v) => v.tagAnfang === 0).gewerk]);
  assert.deepEqual(k.gewerkeBei(k.plan.arbeitstage + 5), []);
  const mitte = k.gewerkeBei(Math.floor(k.plan.arbeitstage / 2));
  assert.ok(mitte.length >= 1 && new Set(mitte).size === mitte.length);
  const z = k.schrittKennzahlen();
  assert.deepEqual(Object.keys(z).sort(), Object.keys(SEITEN).sort());
  assert.equal(z.modell, `${k.plan.wochen} Wo.`);
  assert.equal(z.terminplan, `${k.plan.vorgaenge.length} Vorg.`);
  assert.equal(z.filme, "0 Szen.");
  k.szenarioMerken("A");
  assert.equal(k.schrittKennzahlen().filme, "1 Szen.");
  k.setzeSprache("en");
  assert.equal(k.schrittKennzahlen().modell, `${k.plan.wochen} wk`);
  k.setzeSprache("de");
});

test("Eigenes Raster: Rechtecke, gleiche Spaltenzahl, Namen; Vorgaben aus erkennbaren Namen", () => {
  const ok = rasterPruefen({ spalten: "200px 1fr", zeilen: "auto 1fr", bereiche: ["kopf kopf", "rand haupt"] });
  assert.deepEqual(ok.namen, ["kopf", "rand", "haupt"]);
  assert.equal(rasterPruefen({ bereiche: ["a b", "a"] }).fehler, "spalten");
  assert.deepEqual(rasterPruefen({ bereiche: ["a b", "b a"] }), { fehler: "rechteck", wert: "a" });
  assert.equal(rasterPruefen({ bereiche: ["Kopf"] }).fehler, "name");
  assert.equal(rasterPruefen({ bereiche: "a a\nb c" }).namen.length, 3, "auch als Text mit Zeilen");
  assert.equal(rasterPruefen({ spalten: "1fr; color:red", bereiche: ["a b"] }).raster.spalten, "1fr 1fr", "kein CSS einschleusen");
  const R = rahmenVon({ rahmen: "raster", raster: { bereiche: ["oben oben", "haupt rand"] } });
  assert.deepEqual(R.vorgabe, { fahrplan: "oben", seite: "haupt", weitere: "rand" });
  const kaputt = zusammensetzen({ format: LAYOUT_FORMAT, rahmen: "raster", raster: { bereiche: ["a b", "b a"] }, bereiche: {} });
  assert.ok(kaputt.hinweise.some((h) => h.art === "raster"), "ungültig → Vorgabe-Raster mit Hinweis");
  assert.ok(blaetter("raster", null).includes("haupt"));
});

test("Ein eigenes Raster mit wenig Belegung fängt den Rest auf", () => {
  const { beschreibung, aufgefangen } = zusammensetzen({ format: LAYOUT_FORMAT, rahmen: "raster",
    raster: { spalten: "1fr", zeilen: "auto 1fr", bereiche: ["oben", "haupt"] }, bereiche: { haupt: ["seite"] }, fahrplan: { stationen: ["kosten"] } });
  assert.deepEqual(FUNKTIONEN.filter((x) => !erreichteFunktionen(beschreibung).has(x)), []);
  assert.ok(aufgefangen.includes("fahrplan") && aufgefangen.includes("terminplan"));
  assert.equal(beschreibung.raster.bereiche.join("|"), "oben|haupt");
});

test("Gestaltung: nur gültige Werte, Maße nur für ihren Rahmen", () => {
  const { gestaltung, hinweise } = gestaltungPruefen({ akzent: "#AA3300", schrift: "serif", groesse: 16,
    masse: { "ti-3d": 50, "seite-breite": 9999, "pr-unten": 120, unbekannt: 3 } }, "tisch");
  assert.deepEqual(gestaltung, { akzent: "#aa3300", schrift: "serif", groesse: 16, masse: { "ti-3d": 50 } });
  assert.deepEqual(hinweise.map((h) => h.wert).sort(), ["pr-unten", "seite-breite", "unbekannt"]);
  assert.deepEqual(gestaltungPruefen({ akzent: "red", schrift: "comic", groesse: 40 }, "stapel").hinweise.length, 3);
  for (const m of MASSE) assert.ok(m.vorgabe >= m.min && m.vorgabe <= m.max, m.id);
});

test("Gestaltung und Raster gehen mit in die Datei", () => {
  const d = { ...kopie(EINGEBAUT.raster), name: "R", gestaltung: { akzent: "#123456", masse: { "seite-breite": 400 } } };
  const r = layoutLesen(layoutText(d));
  assert.deepEqual(r.datei.raster, d.raster);
  assert.deepEqual(r.datei.gestaltung, d.gestaltung);
  assert.deepEqual(zusammensetzen(r.datei).beschreibung.gestaltung, { akzent: "#123456", masse: { "seite-breite": 400 } });
});

test("Paletten und Formen: nur bekannte; jede Palette setzt alle Grundfarben als #rrggbb", () => {
  assert.deepEqual(gestaltungPruefen({ palette: "papier", form: "eckig" }).gestaltung, { palette: "papier", form: "eckig" });
  assert.equal(gestaltungPruefen({ palette: "lila", form: "oval" }).hinweise.length, 2);
  for (const [id, p] of Object.entries(PALETTEN)) {
    for (const v of ["--bg", "--bg-2", "--bg-3", "--fg", "--fg-2", "--fg-3", "--line", "--line-strong", "--accent", "--viewer"])
      assert.match(p.farben[v], /^#[0-9a-f]{6}$/, `${id} ${v}`);
  }
  assert.equal(PALETTEN.dunkelgrau.dunkel, true);
});

test("studio-gestaltung/1: schreiben und lesen, ohne Maße; fremde Schriften, Unbekanntes", () => {
  const text = gestaltungText({ palette: "hellgrau", form: "eckig", akzent: "#112233", schrift: "serif", groesse: 15, masse: { "seite-breite": 400 } }, "Büro");
  const d = JSON.parse(text);
  assert.equal(d.format, "studio-gestaltung/1");
  assert.equal(d.masse, undefined);
  assert.equal(dateiFormat(text), "studio-gestaltung");
  const r = gestaltungLesen(text);
  assert.equal(r.name, "Büro");
  assert.deepEqual(r.gestaltung, { palette: "hellgrau", form: "eckig", akzent: "#112233", schrift: "serif", groesse: 15 });
  // aus LV-Studio: dessen Schrift wird zur nächsten eigenen, Fremdes fällt weg
  const lv = gestaltungLesen(JSON.stringify({ format: "studio-gestaltung/1", schrift: "tight", palette: "neon", tblFs: 14 }));
  assert.deepEqual(lv.gestaltung, { schrift: "system" });
  assert.equal(lv.hinweise.length, 1);
  assert.throws(() => gestaltungLesen("{"), (e) => e.schluessel === "layout.keinJson");
  assert.throws(() => gestaltungLesen(JSON.stringify({ format: "bauablauf-layout/1" })), (e) => e.schluessel === "gestaltung.keine");
  assert.equal(dateiFormat("kein json"), "");
});
