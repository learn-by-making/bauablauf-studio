// Layouts als Daten. Ein RAHMEN legt die Bereiche fest (Namen, Verschachtelung, CSS-Klassen in
// studio.html); eine BELEGUNG im Dateiformat bauablauf-layout/1 sagt, welche Bausteine in welchem
// Bereich sitzen. Die eingebauten Layouts sind selbst Belegungen (EINGEBAUT), eigene Layouts
// kommen aus Dateien oder dem Gestalter. zusammensetzen() macht aus einer Belegung die
// Beschreibung, die layouts.js baut; was fehlt, fängt es auf („Weitere“). Kein DOM, keine Logik
// der App: tests/layouts.test.mjs prüft alles hier in Node. Doku: app/LAYOUTS.md.
//
// Ein Eintrag in einem Bereich ist
//   "id"                                ein Baustein aus BAUSTEINE
//   { b: "id", als, offen, klasse, … }  derselbe mit Optionen (als: "kasten" | "fach" | "klappe")
// Zwei Plätze sind besonders: "fahrplan" (die Knöpfe der Stationen) und "seite" (dort erscheint die
// gewählte Station). Ein Baustein, den das Layout fest in einen Bereich steckt, fehlt auf den Stationen.

export const LAYOUT_FORMAT = "bauablauf-layout/1";

/** Was ein Baustein dem Nutzer bietet. `einmal`: gibt es nur einmal, wandert zwischen den Orten.
 *  `enthaelt`: Gruppen, die in der Komponente sitzen, solange das Layout sie nicht woanders hinsetzt;
 *  `schalter`: die Option der Komponente, die diese Gruppe an ihrem Platz zeigt. `titel`: Textschlüssel
 *  für Kasten, Fach und Klappe. Der Name für den Gestalter steht in texte.js unter bs.<id>. */
export const BAUSTEINE = {
  ansicht:          { einmal: true, liefert: ["3d", "rueckmeldung"], enthaelt: ["3d-legende", "3d-ansichtwahl", "3d-farbe", "3d-schalter", "3d-zeitregler"] },
  "3d-legende":     { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["legende"] },
  "3d-ansichtwahl": { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["ansichtWahl"] },
  "3d-farbe":       { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["farbwahl"] },
  "3d-schalter":    { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["3dSchalter"] },
  "3d-zeitregler":  { einmal: true, gruppe: "ansicht", schalter: "zeitleiste", liefert: ["abspielen"] },
  terminplan:       { einmal: true, titel: "ti.terminplan", liefert: ["terminplan"], enthaelt: ["tp-sollist", "tp-spalten", "tp-austausch", "tp-bearbeiten"] },
  "tp-sollist":     { einmal: true, gruppe: "terminplan", liefert: ["sollIst"] },
  "tp-spalten":     { einmal: true, gruppe: "terminplan", liefert: ["spalten"] },
  "tp-austausch":   { einmal: true, gruppe: "terminplan", liefert: ["istImport", "csv", "drucken", "msProject", "fruehesterBeginn"] },
  "tp-bearbeiten":  { einmal: true, gruppe: "terminplan", liefert: ["rueckgaengig"] },
  mengen:           { einmal: true, titel: "ti.mengen", liefert: ["mengen"] },
  kosten:           { einmal: true, titel: "ti.kosten", liefert: ["kosten"] },
  takt:             { einmal: true, titel: "ti.takt", liefert: ["linienplan", "auslastung"] },
  regeln:           { einmal: true, titel: "box.regeln", liefert: ["regeln"] },
  konflikte:        { einmal: true, titel: "box.konflikte", liefert: ["konflikte"] },
  zeitleiste:       { einmal: true, liefert: ["zeitleiste"] },
  abschnitte:       { einmal: true, titel: "box.abschnitte", liefert: ["abschnitte"] },
  kolonnen:         { einmal: true, titel: "box.kolonnen", liefert: ["kolonnen"] },
  leistung:         { einmal: true, titel: "box.leistung", liefert: ["leistung"] },
  kalender:         { einmal: true, titel: "box.kalender", liefert: ["kalender"] },
  szenarien:        { einmal: true, titel: "box.szenarien", liefert: ["szenarien"] },
  filme:            { einmal: true, titel: "box.filme", liefert: ["filme"] },
  // klein, an jedem Ort neu gebaut
  kennzahlen:     { liefert: ["kennzahlen"] },
  stand:          { liefert: ["stand"] },
  menue:          { liefert: ["projekt", "sprache", "einstellungen"] },
  anleitung:      { liefert: ["anleitung"] },
  layoutWechsel:  { liefert: ["layoutWechsel"] },
  ansichtKnoepfe: { liefert: ["ansichtWahl"] },
  abspielen:      { liefert: ["abspielen"] },
  marke:          { liefert: [] },
  projektname:    { liefert: [] },
  seitenname:     { liefert: [] },
  springe:        { liefert: [] },   // Knopf, der eine Seite zeigt ({ b: "springe", seite, text })
  umschalter:     { liefert: [] },   // Knopf, der einen verborgenen Bereich zeigt ({ b: "umschalter", ziel, text })
};
/** die zwei besonderen Plätze */
export const PLAETZE = ["fahrplan", "seite"];

/** Was jedes Layout erreichen muss (fest oder über eine Seite). */
export const FUNKTIONEN = ["3d", "ansichtWahl", "farbwahl", "3dSchalter", "legende", "abspielen", "rueckmeldung", "zeitleiste", "stand",
  "terminplan", "sollIst", "spalten", "rueckgaengig", "istImport", "csv", "drucken", "msProject", "fruehesterBeginn", "mengen",
  "linienplan", "auslastung", "regeln", "konflikte", "kosten", "abschnitte", "kolonnen", "leistung", "kalender", "szenarien", "filme",
  "kennzahlen", "schrittKennzahlen", "projekt", "sprache", "einstellungen", "anleitung", "layoutWechsel"];

/** Wer eine fehlende Funktion beim Auffangen bringt: lieber ein kleiner Baustein als eine Komponente. */
export const LIEFERANT = Object.fromEntries(FUNKTIONEN.map((f) => {
  const alle = Object.entries(BAUSTEINE).filter(([, d]) => d.liefert.includes(f)).map(([id]) => id);
  return [f, alle.find((id) => !BAUSTEINE[id].einmal) || alle.find((id) => !BAUSTEINE[id].gruppe) || alle[0]];
}));

/** Die Seiten (heute „Schritte“): was eine Seite zeigt, gleich für alle Layouts. `raster`: CSS-Klasse
 *  raster-<raster>; mit `seite` zweispaltig (haupt | seite). `ansicht3d`: Ansicht, solange die Seite zu sehen ist. */
export const SEITEN = {
  modell:     { raster: "modell", haupt: ["ansicht", "zeitleiste"] },
  abschnitte: { raster: "seite", haupt: ["ansicht"],
                seite: [{ b: "abschnitte", als: "kasten" }, { b: "kolonnen", als: "kasten" }, { b: "kalender", als: "kasten" }, { b: "leistung", als: "fach" }] },
  terminplan: { haupt: ["terminplan"] },
  takt:       { raster: "seite", haupt: ["takt"], seite: [{ b: "konflikte", als: "kasten" }, { b: "regeln", als: "kasten" }, { b: "kolonnen", als: "fach" }] },
  mengen:     { raster: "seite breit", haupt: ["mengen"], seite: ["ansicht"] },
  kosten:     { haupt: ["kosten"] },
  filme:      { raster: "seite", haupt: ["ansicht"], seite: [{ b: "szenarien", als: "kasten" }, { b: "filme", als: "kasten" }], ansicht3d: "collage" },
};
const ALLE = ["modell", "abschnitte", "terminplan", "takt", "mengen", "kosten", "filme"];

/** Die Rahmen: Bereiche mit Unterbereichen (`bereiche`) oder Bausteinen (Blätter). Ein Bereich wird
 *  <tag class="<klasse>-<name>">. `vorgabe`: wohin Fahrplan, Seite und Aufgefangenes kommen, wenn
 *  eine Belegung sie nicht setzt. `optionen`: für Komponenten (3D ohne eigene Leisten …). */
export const RAHMEN = {
  stapel: { klasse: "st", vorgabe: { fahrplan: "mitte", seite: "flaeche", weitere: "rechts" }, bauplan: [
    { bereich: "kopf", tag: "header", bereiche: [{ bereich: "links" }, { bereich: "mitte" }, { bereich: "rechts" }] },
    { bereich: "flaeche", tag: "main" },
    { bereich: "fuss", tag: "footer" }] },
  reiter: { klasse: "rt", vorgabe: { fahrplan: "reiter", seite: "flaeche", weitere: "rechts" }, bauplan: [
    { bereich: "kopf", tag: "header", bereiche: [{ bereich: "links" }, { bereich: "rechts" }] },
    { bereich: "reiter" },
    { bereich: "blatt", tag: "main", bereiche: [{ bereich: "flaeche" }, { bereich: "wort" }] }] },
  tisch: { klasse: "ti", vorgabe: { fahrplan: "rechts", seite: "plan", weitere: "faecher" }, bauplan: [
    { bereich: "kopf", tag: "header", bereiche: [{ bereich: "links" }, { bereich: "rechts" }] },
    { bereich: "raster", bereiche: [
      { bereich: "3d", tag: "section" }, { bereich: "plan", tag: "section" },
      { bereich: "werkzeuge", tag: "aside", bereiche: [{ bereich: "menue" }, { bereich: "faecher" }] },
      { bereich: "zeit", tag: "section" }] }] },
  praesentation: { klasse: "pr", vorgabe: { fahrplan: "schublade-kopf", seite: "schublade-seite", weitere: "ecke" },
    optionen: { ansicht: { leisten: false, zeitleiste: false } }, bauplan: [
    { bereich: "buehne" }, { bereich: "titel" }, { bereich: "ansichten", tag: "nav" }, { bereich: "unten" }, { bereich: "ecke" },
    { bereich: "schublade", tag: "aside", verborgen: true, bereiche: [{ bereich: "schublade-kopf" }, { bereich: "schublade-seite" }] }] },
  schlicht: { klasse: "sl", vorgabe: { fahrplan: "seiten", seite: "flaeche", weitere: "kopf" }, bauplan: [
    { bereich: "kopf", tag: "header" }, { bereich: "seiten" }, { bereich: "flaeche", tag: "main" }, { bereich: "fuss", tag: "footer" }] },
  // eigenes Raster: Spalten, Zeilen und benannte Bereiche aus der Belegung (`raster`), wie CSS grid-template-areas
  raster: { klasse: "ra", frei: true },
};

/** Ein eigenes Raster, wenn die Belegung keines (oder ein ungültiges) mitbringt. */
export const RASTER_VORGABE = { spalten: "1fr 340px", zeilen: "auto 1fr 170px", bereiche: ["kopf kopf", "haupt rand", "fuss rand"] };

/** Prüft ein eigenes Raster → { raster, namen } oder { fehler }. Jeder Name muss ein Rechteck bilden. */
export function rasterPruefen(r) {
  const zeilen = (Array.isArray(r?.bereiche) ? r.bereiche : String(r?.bereiche || "").split("\n")).map((z) => String(z).trim().split(/\s+/).filter(Boolean)).filter((z) => z.length);
  if (!zeilen.length) return { fehler: "leer" };
  if (zeilen.some((z) => z.length !== zeilen[0].length)) return { fehler: "spalten" };
  const namen = [...new Set(zeilen.flat())];
  if (namen.some((n) => n !== "." && !/^[a-z][a-z0-9-]*$/.test(n))) return { fehler: "name" };
  for (const n of namen) {
    if (n === ".") continue;
    const zellen = zeilen.flatMap((z, i) => z.map((x, j) => (x === n ? [i, j] : null)).filter(Boolean));
    const is = zellen.map((c) => c[0]), js = zellen.map((c) => c[1]);
    const flaeche = (Math.max(...is) - Math.min(...is) + 1) * (Math.max(...js) - Math.min(...js) + 1);
    if (flaeche !== zellen.length) return { fehler: "rechteck", wert: n };
  }
  const ok = (s, v) => (typeof s === "string" && /^[\w\s().,%+\-*/]+$/.test(s) && s.trim() ? s.trim() : v);
  return { raster: { spalten: ok(r.spalten, zeilen[0].map(() => "1fr").join(" ")), zeilen: ok(r.zeilen, zeilen.map(() => "auto").join(" ")),
    bereiche: zeilen.map((z) => z.join(" ")) }, namen: namen.filter((n) => n !== "."), zellen: Object.fromEntries(namen.map((n) => [n, zeilen.flat().filter((x) => x === n).length])) };
}

/** Der wirksame Rahmen einer Belegung; beim eigenen Raster aus `datei.raster` gebaut.
 *  → { id, klasse, vorgabe, bauplan, optionen, raster?, hinweis? } */
export function rahmenVon(datei) {
  const id = RAHMEN[datei?.rahmen] ? datei.rahmen : "stapel";
  const R = RAHMEN[id];
  if (!R.frei) return { id, ...R };
  let p = rasterPruefen(datei?.raster), hinweis = null;
  if (p.fehler) { hinweis = { art: "raster", wert: p.wert || p.fehler }; p = rasterPruefen(RASTER_VORGABE); }
  // Vorgaben: erkennbare Namen zuerst, sonst die Größe (Zellen); der Fahrplan in den ersten Bereich
  const n = p.namen, groesste = (ohne) => [...n].filter((x) => !ohne.includes(x)).sort((a, b) => p.zellen[b] - p.zellen[a])[0];
  const seite = ["haupt", "flaeche", "seite", "inhalt"].find((x) => n.includes(x)) || groesste(n.length > 1 ? [n[0]] : []);
  const fahrplan = n[0] !== seite ? n[0] : n[1] || n[0];
  const weitere = ["rand", "werkzeuge", "seitenleiste", "fuss"].find((x) => n.includes(x)) || groesste([seite, fahrplan]) || fahrplan;
  return { id, klasse: R.klasse, raster: p.raster, hinweis,
    vorgabe: { fahrplan, seite, weitere },
    bauplan: p.namen.map((n) => ({ bereich: n, flaeche: n })) };
}

/** Maße, die der Gestalter als Regler anbietet: CSS-Variable, Vorgabe, Einheit, Grenzen. `rahmen`: nur dort. */
export const MASSE = [
  { id: "seite-breite", css: "--seite-breite", vorgabe: 340, einheit: "px", min: 240, max: 560 },
  { id: "seite-breit", css: "--seite-breit", vorgabe: 38, einheit: "%", min: 20, max: 60 },
  { id: "modell-zeit", css: "--modell-zeit", vorgabe: 240, einheit: "px", min: 120, max: 480 },
  { id: "ti-3d", css: "--ti-3d", vorgabe: 38, einheit: "%", min: 20, max: 70, rahmen: "tisch" },
  { id: "ti-werkzeuge", css: "--ti-werkzeuge", vorgabe: 300, einheit: "px", min: 220, max: 520, rahmen: "tisch" },
  { id: "ti-zeit", css: "--ti-zeit", vorgabe: 170, einheit: "px", min: 100, max: 400, rahmen: "tisch" },
  { id: "pr-unten", css: "--pr-unten", vorgabe: 150, einheit: "px", min: 80, max: 320, rahmen: "praesentation" },
  { id: "pr-schublade", css: "--pr-schublade", vorgabe: 72, einheit: "vw", min: 40, max: 95, rahmen: "praesentation" },
  { id: "rt-wort", css: "--rt-wort", vorgabe: 3.2, einheit: "rem", min: 0, max: 6, schritt: 0.2, rahmen: "reiter" },
];
/** Schriften (Font-Stapel ohne Internet); "" = die des Rahmens */
export const SCHRIFTEN = {
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  calibri: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", serif',
  mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
};

/** Schriften aus LV-Studio (studio-gestaltung/1), die es hier nicht gibt → die nächste eigene. */
export const SCHRIFT_FREMD = { tight: "system", inter: "system", helv: "system" };

/** zwei Farben #rrggbb mischen: t = Anteil von b */
const mische = (a, b, t) => "#" + [1, 3, 5].map((i) =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
/** eine Palette aus wenigen Farben (Namen wie in LV-Studios Reiter) → alle Grundfarben als CSS-Variablen */
function palette({ rahmen, blatt, reiter, tinte, linie, akzent, dunkel = false }) {
  return { dunkel, farben: {
    "--rahmen": rahmen, "--papier": blatt, "--bg": blatt, "--bg-2": mische(blatt, reiter, 0.45), "--bg-3": reiter,
    "--fg": tinte, "--fg-2": mische(tinte, blatt, 0.2), "--fg-3": mische(tinte, blatt, 0.42),
    "--line": mische(linie, blatt, 0.65), "--line-strong": mische(linie, blatt, 0.3),
    "--accent": akzent, "--link": akzent, "--status": akzent, "--sel": mische(akzent, blatt, 0.85), "--viewer": mische(reiter, blatt, 0.4) } };
}
/** Paletten, Werte aus LV-Studios Reiter (apps/reiter/src/lib/layout.ts). Eine Palette bestimmt auch hell/dunkel. */
export const PALETTEN = {
  hellgrau: palette({ rahmen: "#4a4a4a", blatt: "#e4e5e1", reiter: "#d0d1cd", tinte: "#3b3b3b", linie: "#8d8e8a", akzent: "#2f4a66" }),
  papier: palette({ rahmen: "#57524b", blatt: "#e3dccf", reiter: "#d3cbbc", tinte: "#38342e", linie: "#958d80", akzent: "#7a3b22" }),
  dunkelgrau: palette({ rahmen: "#232425", blatt: "#45474a", reiter: "#535558", tinte: "#e7e6e1", linie: "#7c7e81", akzent: "#d9c9a3", dunkel: true }),
};
/** Formen: rund (wie bisher) oder eckig (keine runden Ecken) */
export const FORMEN = ["rund", "eckig"];

/** Prüft die Gestaltung einer Belegung → { gestaltung, hinweise }: Palette, Form, Akzentfarbe (#rrggbb),
 *  Schrift, Schriftgröße (12–18 px), Maße (nur bekannte, in ihren Grenzen). Leere Werte gelten als „wie der Rahmen“. */
export function gestaltungPruefen(g, rahmen) {
  const r = {}, hinweise = [];
  if (!g || typeof g !== "object") return { gestaltung: r, hinweise };
  if (g.palette) { if (PALETTEN[g.palette]) r.palette = g.palette; else hinweise.push({ art: "palette", wert: g.palette }); }
  if (g.form) { if (FORMEN.includes(g.form)) r.form = g.form; else hinweise.push({ art: "form", wert: g.form }); }
  if (g.akzent != null && g.akzent !== "") { if (/^#[0-9a-f]{6}$/i.test(g.akzent)) r.akzent = g.akzent.toLowerCase(); else hinweise.push({ art: "akzent", wert: g.akzent }); }
  if (g.schrift) {
    if (SCHRIFTEN[g.schrift]) r.schrift = g.schrift;
    else if (SCHRIFT_FREMD[g.schrift]) r.schrift = SCHRIFT_FREMD[g.schrift];
    else hinweise.push({ art: "schrift", wert: g.schrift });
  }
  if (g.groesse != null && g.groesse !== "") { const n = +g.groesse; if (n >= 12 && n <= 18) r.groesse = n; else hinweise.push({ art: "groesse", wert: g.groesse }); }
  for (const [id, v] of Object.entries(g.masse || {})) {
    const m = MASSE.find((x) => x.id === id && (!x.rahmen || x.rahmen === rahmen));
    if (!m || !(+v >= m.min && +v <= m.max)) { hinweise.push({ art: "mass", wert: id }); continue; }
    (r.masse ||= {})[id] = +v;
  }
  return { gestaltung: r, hinweise };
}

/** Die eingebauten Layouts, als Belegungen im Dateiformat. Name und Text kommen aus texte.js
 *  (layout.<id>.name/.text). `fahrplan.stationen`: die Stationen in ihrer Reihenfolge; `fahrplan.stil`:
 *  punkte · nummern · pillen · liste; `text`: Präfix der Stationsnamen (schritt.<id> oder ti.<id>);
 *  `kennzahl`: die Kennzahl je Station zeigen. */
export const EINGEBAUT = {
  stapel: { format: LAYOUT_FORMAT, rahmen: "stapel",
    fahrplan: { stationen: ALLE, stil: "punkte", text: "schritt", kennzahl: true },
    bereiche: {
      links: [{ b: "layoutWechsel", stil: "symbol", klasse: "st-menue" }, { b: "marke", text: "bauablauf-studio" },
              { b: "projektname", form: "kurz", nach: " · 4D", klasse: "st-pille" }],
      mitte: ["fahrplan"],
      rechts: [{ b: "menue", einstellungen: "st.einstellungen" }, { b: "anleitung", text: "st.anleitung" }, { b: "layoutWechsel", text: "st.layout" }],
      flaeche: ["seite"],
      fuss: [{ b: "kennzahlen", kompakt: true }, "stand", { b: "springe", seite: "filme", text: "st.szenarien" }] } },
  reiter: { format: LAYOUT_FORMAT, rahmen: "reiter",
    fahrplan: { stationen: ALLE, stil: "nummern", text: "schritt", kennzahl: true },
    bereiche: {
      links: [{ b: "marke", text: "bauablauf-studio" }, { b: "projektname", form: "klein" }, { b: "kennzahlen", kompakt: true }, "stand"],
      rechts: [{ b: "menue", einstellungen: "st.einstellungen" }, { b: "springe", seite: "filme", text: "rt.szenarien" }, { b: "layoutWechsel", text: "st.layout" }, { b: "anleitung", text: "rt.hilfe" }],
      reiter: ["fahrplan"],
      flaeche: ["seite"],
      wort: ["seitenname"] } },
  tisch: { format: LAYOUT_FORMAT, rahmen: "tisch",
    fahrplan: { stationen: ["terminplan", "mengen", "takt", "kosten"], stil: "pillen", text: "ti", kennzahl: true },
    bereiche: {
      links: [{ b: "marke", text: "Bauablauf-Studio" }, { b: "projektname", klasse: "ti-projekt" }, { b: "kennzahlen", kompakt: true }],
      rechts: ["fahrplan", { b: "anleitung", text: "ti.anleitung" }, { b: "layoutWechsel", text: "ti.layout" }],
      "3d": ["ansicht"],
      plan: ["seite"],
      menue: ["menue"],
      faecher: [{ b: "abschnitte", als: "klappe", offen: true }, { b: "kolonnen", als: "klappe" }, { b: "regeln", als: "klappe" },
                { b: "konflikte", als: "klappe" }, { b: "kalender", als: "klappe" }, { b: "leistung", als: "klappe" },
                { b: "szenarien", als: "klappe", offen: true }, { b: "filme", als: "klappe" }],
      zeit: ["stand", "zeitleiste"] } },
  praesentation: { format: LAYOUT_FORMAT, rahmen: "praesentation",
    fahrplan: { stationen: ["terminplan", "takt", "mengen", "kosten", "abschnitte", "filme"], stil: "pillen", text: "ti", kennzahl: true },
    bereiche: {
      buehne: ["ansicht"],
      titel: [{ b: "projektname", form: "kurz", klasse: "pr-projekt" }, { b: "stand", gross: true }, "3d-legende"],
      ansichten: ["ansichtKnoepfe", "3d-farbe", "3d-schalter"],
      unten: ["abspielen", "zeitleiste"],
      ecke: ["menue", { b: "umschalter", ziel: "schublade", text: "pr.werkzeuge", titel: "pr.werkzeugeTitel" },
             { b: "anleitung", text: "ti.anleitung" }, { b: "layoutWechsel", text: "ti.layout" }],
      "schublade-kopf": ["fahrplan", { b: "kennzahlen", kompakt: true }, { b: "umschalter", ziel: "schublade", text: "pr.schliessen" }],
      "schublade-seite": ["seite"] } },
  // Beweis: ein schlichtes Layout nur aus dieser Belegung und ein paar Zeilen CSS (studio.html)
  schlicht: { format: LAYOUT_FORMAT, rahmen: "schlicht", versteckt: true,
    fahrplan: { stationen: ALLE, stil: "liste", text: "ti", kennzahl: true },
    bereiche: {
      kopf: [{ b: "marke", text: "Bauablauf-Studio" }, "projektname", "menue", { b: "anleitung", text: "ti.anleitung" }, { b: "layoutWechsel", text: "ti.layout" }],
      seiten: ["fahrplan"],
      flaeche: ["seite"],
      fuss: [{ b: "kennzahlen", kompakt: true }, "stand"] } },
  // Vorlage für ein eigenes Raster (Rahmen „raster“); nur im Gestalter, nicht im Auswahlfenster
  raster: { format: LAYOUT_FORMAT, rahmen: "raster", versteckt: true, raster: RASTER_VORGABE,
    fahrplan: { stationen: ALLE, stil: "pillen", text: "ti", kennzahl: true },
    bereiche: {
      kopf: [{ b: "marke", text: "Bauablauf-Studio" }, "projektname", "fahrplan", "menue", { b: "anleitung", text: "ti.anleitung" }, { b: "layoutWechsel", text: "ti.layout" }],
      haupt: ["seite"],
      rand: [{ b: "kennzahlen" }, "stand"],
      fuss: ["zeitleiste"] } },
};

/** Id und Optionen eines Eintrags. */
export const eintrag = (e) => (typeof e === "string" ? { b: e } : e);
const kopie = (x) => JSON.parse(JSON.stringify(x));

/** Die Blätter eines Rahmens (die Bereiche, in die Bausteine kommen), in Bauplan-Reihenfolge. */
export function blaetter(rahmen, datei = null) {
  const r = [];
  const gehe = (liste) => liste.forEach((x) => (x.bereiche ? gehe(x.bereiche) : r.push(x.bereich)));
  gehe(rahmenVon({ ...(datei || {}), rahmen }).bauplan);
  return r;
}

/** Liest die alten Schlüssel einer Belegung (bis 06.11.2026): `navigation` gilt als
 *  `fahrplan`, `navigation.seiten` als `fahrplan.stationen`, der Platz `navigation` in `bereiche` als
 *  `fahrplan`. Der neue Schlüssel geht vor, wenn beide da sind. Die Bereichsnamen (auch `seiten` in
 *  „schlicht“) bleiben unberührt. → eine Kopie, die nur die neuen Schlüssel hat; geschrieben werden
 *  nur sie (layoutText). */
export function alteSchluesselLesen(datei) {
  if (!datei || typeof datei !== "object") return datei;
  const d = kopie(datei);
  const alt = d.navigation;
  delete d.navigation;
  if (d.fahrplan == null && alt && typeof alt === "object") d.fahrplan = alt;
  if (d.fahrplan && typeof d.fahrplan === "object") {
    if (d.fahrplan.stationen == null && d.fahrplan.seiten != null) d.fahrplan.stationen = d.fahrplan.seiten;
    delete d.fahrplan.seiten;
  }
  if (d.bereiche && typeof d.bereiche === "object")
    for (const liste of Object.values(d.bereiche)) {
      if (!Array.isArray(liste)) continue;
      liste.forEach((e, i) => {
        if (e === "navigation") liste[i] = "fahrplan";
        else if (e && typeof e === "object" && e.b === "navigation") e.b = "fahrplan";
      });
    }
  return d;
}

/** Macht aus einer Belegung (bauablauf-layout/1) die Beschreibung für layouts.js. Unbekanntes wird
 *  übersprungen (`hinweise`), Fehlendes aufgefangen (`aufgefangen`: Bausteine, die dazukamen).
 *  Alte Schlüssel werden gelesen (alteSchluesselLesen). → { beschreibung, hinweise, aufgefangen } */
export function zusammensetzen(datei) {
  datei = alteSchluesselLesen(datei);
  const hinweise = [];
  const R = rahmenVon(datei), rahmenId = R.id;
  if (rahmenId !== datei?.rahmen) hinweise.push({ art: "rahmen", wert: datei?.rahmen });
  if (R.hinweis) hinweise.push(R.hinweis);
  const namen = blaetter(rahmenId, datei);
  const g = gestaltungPruefen(datei?.gestaltung, rahmenId);
  hinweise.push(...g.hinweise);
  const nav = { stil: "pillen", text: "ti", kennzahl: false, ...kopie(datei?.fahrplan || {}) };
  nav.stationen = (Array.isArray(nav.stationen) ? nav.stationen : []).filter((s) => {
    if (SEITEN[s] && s !== "weitere") return true;
    hinweise.push({ art: "station", wert: s }); return false;
  });
  nav.stationen = [...new Set(nav.stationen)];

  // Bausteine je Blatt: nur bekannte, Komponenten und Plätze nur einmal
  const inhalt = Object.fromEntries(namen.map((n) => [n, []]));
  const gesetzt = new Set();
  for (const [name, liste] of Object.entries(datei?.bereiche || {})) {
    const ziel = inhalt[name] ? name : R.vorgabe.weitere;
    if (!inhalt[name]) hinweise.push({ art: "bereich", wert: name });
    for (const e of Array.isArray(liste) ? liste : []) {
      const x = eintrag(e), id = x?.b;
      if (!BAUSTEINE[id] && !PLAETZE.includes(id)) { hinweise.push({ art: "baustein", wert: id }); continue; }
      if ((BAUSTEINE[id]?.einmal || PLAETZE.includes(id)) && gesetzt.has(id)) { hinweise.push({ art: "doppelt", wert: id }); continue; }
      gesetzt.add(id); inhalt[ziel].push(kopie(e));
    }
  }
  const b = { rahmen: rahmenId, klasse: R.klasse, fahrplan: nav, optionen: kopie(R.optionen || {}), seitenExtra: {}, versteckt: !!datei?.versteckt,
    gestaltung: g.gestaltung, raster: R.raster || null };
  const baue = (liste) => liste.map((x) => ({ bereich: x.bereich, tag: x.tag, verborgen: x.verborgen, flaeche: x.flaeche, blatt: !x.bereiche, inhalt: x.bereiche ? baue(x.bereiche) : inhalt[x.bereich] }));
  b.inhalt = baue(R.bauplan);

  // Auffangen: Fahrplan und Seite an ihre Vorgabe, fehlende Funktionen nach „Weitere“
  const aufgefangen = [];
  const dazu = (blatt, e) => { inhalt[blatt].push(e); aufgefangen.push(eintrag(e).b); };
  const fest = () => new Set(festeBausteine(b));
  const fehlend = () => FUNKTIONEN.filter((f) => !erreichteFunktionen(b).has(f));
  let f = fehlend();
  if (f.length) {
    const komponenten = [];
    for (const n of f) {
      if (n === "schrittKennzahlen") { nav.kennzahl = true; continue; }
      const id = LIEFERANT[n];
      if (BAUSTEINE[id].einmal) { if (!komponenten.includes(id)) komponenten.push(id); }
      else if (!fest().has(id)) dazu(R.vorgabe.weitere, id);
    }
    // Komponenten, die nirgends zu sehen sind, bekommen die Seite „weitere“
    const neu = komponenten.filter((id) => !fest().has(id));
    if (neu.length) {
      b.seitenExtra.weitere = { haupt: neu.map((id) => (BAUSTEINE[id].titel ? { b: id, als: "kasten" } : id)) };
      nav.stationen.push("weitere"); aufgefangen.push(...neu);
    }
  }
  if (nav.stationen.length) {
    if (!fest().has("fahrplan")) dazu(R.vorgabe.fahrplan, "fahrplan");
    if (!fest().has("seite")) dazu(R.vorgabe.seite, "seite");
  }
  return { beschreibung: b, hinweise, aufgefangen };
}

/** Eine Layout-Datei lesen (Text) → { datei, hinweise } oder wirft mit `schluessel` (texte.js). */
export function layoutLesen(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw Object.assign(new Error("layout.keinJson"), { schluessel: "layout.keinJson" }); }
  if (!d || typeof d !== "object" || String(d.format || "").split("/")[0] !== "bauablauf-layout")
    throw Object.assign(new Error("layout.keinLayout"), { schluessel: "layout.keinLayout" });
  d = alteSchluesselLesen(d);
  return { datei: { ...d, format: LAYOUT_FORMAT }, hinweise: zusammensetzen(d).hinweise };
}

/** Die gemeinsame Gestaltung von LV-Studio und Bauablauf-Studio: Palette, Form, Akzent, Schrift, Größe.
 *  Maße gehören zum Rahmen und stehen nur in der Layout-Datei. */
export const GESTALTUNG_FORMAT = "studio-gestaltung/1";
const GEMEINSAM = ["palette", "form", "akzent", "schrift", "groesse"];
/** nur die gemeinsamen Teile einer Gestaltung (ohne Maße) */
export const gestaltungGemeinsam = (g = {}) => Object.fromEntries(GEMEINSAM.filter((k) => g?.[k] != null && g[k] !== "").map((k) => [k, g[k]]));
/** das Format einer Datei („bauablauf-layout“, „studio-gestaltung“ …), "" ohne JSON */
export function dateiFormat(text) {
  try { const d = JSON.parse(text); return String(d?.format || "").split("/")[0]; } catch { return ""; }
}
/** Eine Gestaltungs-Datei lesen → { name, gestaltung, hinweise } oder wirft mit `schluessel` (texte.js).
 *  Unbekannte Angaben werden übersprungen, fremde Schriften auf die nächste eigene gesetzt. */
export function gestaltungLesen(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw Object.assign(new Error("layout.keinJson"), { schluessel: "layout.keinJson" }); }
  if (!d || typeof d !== "object" || String(d.format || "").split("/")[0] !== "studio-gestaltung")
    throw Object.assign(new Error("gestaltung.keine"), { schluessel: "gestaltung.keine" });
  const { gestaltung, hinweise } = gestaltungPruefen(gestaltungGemeinsam(d));
  return { name: typeof d.name === "string" ? d.name : "", gestaltung, hinweise };
}
/** Die gemeinsamen Teile einer Gestaltung als Datei-Text. */
export const gestaltungText = (g = {}, name = "") =>
  JSON.stringify({ format: GESTALTUNG_FORMAT, name, ...gestaltungGemeinsam(g) }, null, 2) + "\n";

/** Eine Belegung als Datei-Text. */
export const layoutText = (datei) => JSON.stringify({ format: LAYOUT_FORMAT, name: datei.name || "", rahmen: datei.rahmen,
  ...(datei.raster ? { raster: datei.raster } : {}), ...(datei.gestaltung && Object.keys(datei.gestaltung).length ? { gestaltung: datei.gestaltung } : {}),
  fahrplan: datei.fahrplan, bereiche: datei.bereiche }, null, 2) + "\n";

/** Alle Bausteine, die eine Beschreibung fest in ihre Bereiche steckt (ohne Seiten). */
export function festeBausteine(b) {
  const fest = [];
  const gehe = (inhalt) => inhalt.forEach((e) => { const x = eintrag(e); if (x.bereich) gehe(x.inhalt); else fest.push(x.b); });
  gehe(b.inhalt);
  return fest;
}

/** Die Seite `id` (eine aus SEITEN oder „weitere“), ohne die fest gesteckten Bausteine. */
export function seiteIn(b, id) {
  const fest = new Set(festeBausteine(b)), s = SEITEN[id] || b.seitenExtra?.[id];
  const ohne = (liste) => (liste || []).filter((e) => !fest.has(eintrag(e).b));
  return { ...s, haupt: ohne(s.haupt), seite: ohne(s.seite) };
}

/** Funktionen, die eine Beschreibung erreicht (fest oder über ihre Seiten). Gruppen einer Komponente
 *  zählen dort, wo sie sitzen: an einem eigenen Ort, sonst in der Komponente, wenn deren Leiste zu sehen ist. */
export function erreichteFunktionen(b) {
  const fest = festeBausteine(b);
  const aufSeiten = (b.fahrplan?.stationen || []).flatMap((id) => { const s = seiteIn(b, id); return [...s.haupt, ...(s.seite || [])].map((e) => eintrag(e).b); });
  const da = new Set([...fest, ...aufSeiten]), f = new Set();
  for (const id of da) {
    const d = BAUSTEINE[id];
    if (!d) continue;
    d.liefert.forEach((n) => f.add(n));
    for (const g of d.enthaelt || []) {
      if (da.has(g) || b.optionen?.[id]?.[BAUSTEINE[g].schalter] === false) continue;
      BAUSTEINE[g].liefert.forEach((n) => f.add(n));
    }
  }
  if (b.fahrplan?.kennzahl && b.fahrplan.stationen?.length) f.add("schrittKennzahlen");
  return f;
}
