// Das Layout als Daten. Der RAHMEN legt die Bereiche fest (Namen, Verschachtelung, CSS-Klassen in
// studio.html); die BELEGUNG sagt, welche Bausteine in welchem Bereich sitzen. Bauablauf-Studio hat
// ein Layout, Standard (nach dem LV-Studio-Designsystem); es ist selbst eine Belegung (STANDARD).
// zusammensetzen() macht daraus die Beschreibung, die layouts.js baut; was fehlt, fängt es auf
// („Weitere“). Kein DOM, keine Logik der App: tests/layouts.test.mjs prüft alles hier in Node.
// Doku: app/LAYOUTS.md.
//
// Ein Eintrag in einem Bereich ist
//   "id"                                ein Baustein aus BAUSTEINE
//   { b: "id", als, offen, klasse, … }  derselbe mit Optionen (als: "kasten" | "fach")
// Zwei Plätze sind besonders: "stationen" (die Reiter der Stationen) und "seite" (dort erscheint die
// gewählte Station). Ein Baustein, den das Layout fest in einen Bereich steckt, fehlt auf den Stationen.

/** Was ein Baustein dem Nutzer bietet. `einmal`: gibt es nur einmal, wandert zwischen den Orten.
 *  `enthaelt`: Gruppen, die in der Komponente sitzen, solange das Layout sie nicht woanders hinsetzt;
 *  `schalter`: die Option der Komponente, die diese Gruppe an ihrem Platz zeigt. `titel`: Textschlüssel
 *  für Kasten und Fach. Der Name für den Tipp steht in texte.js unter bs.<id>. */
export const BAUSTEINE = {
  ansicht:          { einmal: true, liefert: ["3d", "rueckmeldung"], enthaelt: ["3d-legende", "3d-ansichtwahl", "3d-farbe", "3d-schalter", "3d-zeitregler"] },
  "3d-legende":     { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["legende"] },
  "3d-ansichtwahl": { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["ansichtWahl"] },
  "3d-farbe":       { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["farbwahl"] },
  "3d-schalter":    { einmal: true, gruppe: "ansicht", schalter: "leisten", liefert: ["3dSchalter"] },
  "3d-zeitregler":  { einmal: true, gruppe: "ansicht", schalter: "zeitleiste", liefert: ["abspielen"] },
  terminplan:       { einmal: true, titel: "ti.terminplan", liefert: ["terminplan"], enthaelt: ["tp-sollist", "tp-spalten", "tp-austausch"] },
  "tp-sollist":     { einmal: true, gruppe: "terminplan", liefert: ["sollIst"] },
  "tp-spalten":     { einmal: true, gruppe: "terminplan", liefert: ["spalten"] },
  "tp-austausch":   { einmal: true, gruppe: "terminplan", liefert: ["istImport", "csv", "drucken", "msProject", "fruehesterBeginn"] },
  mengen:           { einmal: true, titel: "ti.mengen", liefert: ["mengen"] },
  kosten:           { einmal: true, titel: "ti.kosten", liefert: ["kosten"] },
  takt:             { einmal: true, titel: "ti.takt", liefert: ["taktplan", "linienplan", "auslastung"] },
  regeln:           { einmal: true, titel: "box.regeln", liefert: ["regeln"] },
  konflikte:        { einmal: true, titel: "box.konflikte", liefert: ["konflikte"] },
  zeitleiste:       { einmal: true, liefert: ["zeitleiste"] },
  abschnitte:       { einmal: true, titel: "box.abschnitte", liefert: ["abschnitte"] },
  kolonnen:         { einmal: true, titel: "box.kolonnen", liefert: ["kolonnen"] },
  leistung:         { einmal: true, titel: "box.leistung", liefert: ["leistung"] },
  kalender:         { einmal: true, titel: "box.kalender", liefert: ["kalender"] },
  szenarien:        { einmal: true, titel: "box.szenarien", liefert: ["szenarien"] },
  filme:            { einmal: true, titel: "box.filme", liefert: ["filme"] },
  eigenschaften:    { einmal: true, titel: "fe.eigenschaften", liefert: ["eigenschaften"] },
  modellpruefung:   { einmal: true, titel: "mp.kasten", liefert: ["modellpruefung"] },
  gliederung:       { einmal: true, titel: "fe.gliederung", liefert: ["gliederung"] },
  ablage:           { einmal: true, titel: "fe.ablage", liefert: ["ablage"] },
  // klein, an jedem Ort neu gebaut
  kennzahlen:     { liefert: ["kennzahlen"] },
  stand:          { liefert: ["stand"] },
  menue:          { liefert: ["projekt", "zwischenstand", "sprache", "einstellungen", "anleitung", "ueber"] },   // ☰
  verlauf:        { liefert: ["rueckgaengig"] },   // ↶ ↷
  speichern:      { liefert: ["speichern"] },
  thema:          { liefert: ["thema"] },          // hell / dunkel
  vollbild:       { liefert: ["vollbild"] },
  anleitung:      { liefert: ["anleitung"] },
  ansichtKnoepfe: { liefert: ["ansichtWahl"] },
  abspielen:      { liefert: ["abspielen"] },
  marke:          { liefert: [] },
  projektname:    { liefert: [] },
  springe:        { liefert: [] },   // Knopf, der eine Station zeigt ({ b: "springe", seite, text })
  fensterKnopf:   { liefert: [] },   // Symbol der Leiste, öffnet ein Fenster ({ b: "fensterKnopf", fenster, symbol, text })
  leisteKnopf:    { liefert: [] },   // oberstes Symbol der Leiste: aus- und einklappen
  einstellungen:  { liefert: ["einstellungen", "skin", "gewerkfarben"] },   // Inhalt des Fensters Einstellungen: Skin, eigenes Logo, Gewerkfarben des Projekts
  logo:           { liefert: [] },   // unten in der linken Leiste
  praesentation:  { liefert: ["praesentation"] },   // Knopf der Kopfleiste: in den Präsentationsmodus
  zurueck:        { liefert: [] },   // im Präsentationsmodus: zurück zu Standard (auch Esc)
};
/** die besonderen Plätze: die Reiter, die Station, die Kästen der Station (rechte Spalte) */
export const PLAETZE = ["stationen", "seite", "kaesten"];

/** Was das Layout erreichen muss (fest oder über eine Station). */
export const FUNKTIONEN = ["3d", "ansichtWahl", "farbwahl", "3dSchalter", "legende", "abspielen", "rueckmeldung", "zeitleiste", "stand",
  "terminplan", "sollIst", "spalten", "rueckgaengig", "istImport", "csv", "drucken", "msProject", "fruehesterBeginn", "mengen",
  "taktplan", "linienplan", "auslastung", "regeln", "konflikte", "modellpruefung", "eigenschaften", "gliederung", "ablage", "kosten", "abschnitte", "kolonnen", "leistung", "kalender", "szenarien", "filme",
  "kennzahlen", "stationKennzahlen", "projekt", "zwischenstand", "speichern", "sprache", "einstellungen", "skin", "gewerkfarben", "anleitung", "ueber", "thema", "vollbild", "praesentation"];

/** Was die Bühne des Präsentationsmodus selbst zeigt (wie das frühere Layout Präsentation); alles
 *  andere ist mit Esc zurück in Standard erreichbar. */
export const BUEHNE = ["3d", "ansichtWahl", "farbwahl", "3dSchalter", "legende", "abspielen", "zeitleiste", "stand", "thema", "vollbild"];

/** Wer eine fehlende Funktion beim Auffangen bringt: lieber ein kleiner Baustein als eine Komponente. */
export const LIEFERANT = Object.fromEntries(FUNKTIONEN.map((f) => {
  const alle = Object.entries(BAUSTEINE).filter(([, d]) => d.liefert.includes(f)).map(([id]) => id);
  return [f, alle.find((id) => !BAUSTEINE[id].einmal) || alle.find((id) => !BAUSTEINE[id].gruppe) || alle[0]];
}));

/** Die Stationen: was eine Station zeigt. `raster`: CSS-Klasse raster-<raster>; mit `seite` zweispaltig
 *  (haupt | seite). `ansicht3d`: Ansicht, solange die Station zu sehen ist. `vollbild`: das Hauptfenster hat
 *  einen Vollbild-Knopf (zeigt die Station ohne die Spalten). Die Kästen der Spalte klappen alle auf und zu. */
export const SEITEN = {
  modell:     { raster: "modell", haupt: ["ansicht", "zeitleiste"] },
  abschnitte: { raster: "seite", haupt: ["ansicht"],
                seite: [{ b: "abschnitte", als: "fach", offen: true }, { b: "kolonnen", als: "fach" }, { b: "kalender", als: "fach" }, { b: "leistung", als: "fach" }] },
  terminplan: { haupt: ["terminplan"] },
  takt:       { raster: "seite", haupt: ["takt"], seite: [{ b: "regeln", als: "fach", offen: true }, { b: "kolonnen", als: "fach" }] },
  mengen:     { raster: "seite breit", haupt: ["mengen"], seite: ["ansicht"] },
  kosten:     { haupt: ["kosten"] },
  filme:      { raster: "seite", haupt: ["ansicht"], seite: [{ b: "filme", als: "fach", offen: true }], ansicht3d: "collage", vollbild: true },
};
/** die Stationen in ihrer Reihenfolge */
export const ALLE_STATIONEN = ["modell", "abschnitte", "terminplan", "takt", "mengen", "kosten", "filme"];

/** Der Rahmen: Bereiche mit Unterbereichen (`bereiche`) oder Bausteinen (Blätter). Ein Bereich wird
 *  <tag class="<klasse>-<name>">; mit `fenster` (Textschlüssel des Titels) ein Fenster mit Kopf, das ein
 *  Symbol der Leiste öffnet. `vorgabe`: wohin Stationen, Seite und Aufgefangenes kommen, wenn eine
 *  Belegung sie nicht setzt. `optionen`: für Komponenten (3D ohne eigene Leisten …). */
export const RAHMEN = {
  // nach dem LV-Studio-Designsystem (Standard): dunkle Kopfleiste mit den Stationen als Reitern,
  // die Station als Fenster in der Mitte, rechts die dunkle Leiste, unten die dunkle Statusleiste
  standard: { klasse: "sd", vorgabe: { stationen: "reiter", seite: "flaeche", weitere: "leiste" }, bauplan: [
    { bereich: "kopf", tag: "header", bereiche: [{ bereich: "links" }, { bereich: "reiter" }, { bereich: "rechts" }] },
    // linke Leiste und Spalte: Modell-Gliederung, Szenarien, Ablage
    { bereich: "leiste-links", tag: "nav" },
    { bereich: "spalte-links", tag: "aside", bereiche: [
      { bereich: "gliederung", fenster: "fe.gliederung", andocken: "links" }, { bereich: "szenarien", fenster: "box.szenarien", andocken: "links" },
      { bereich: "ablage", fenster: "fe.ablage", andocken: "links" }] },
    { bereich: "flaeche", tag: "main" },
    // rechte Spalte: oben die Fenster der Leiste, darunter die Kästen der Station
    { bereich: "spalte", tag: "aside", bereiche: [
      { bereich: "eigenschaften", fenster: "fe.eigenschaften" }, { bereich: "hinweise", fenster: "fe.hinweise" },
      { bereich: "einstellungen", fenster: "ei.titel" }, { bereich: "kaesten" }] },
    { bereich: "leiste", tag: "nav" },
    { bereich: "status", tag: "footer", bereiche: [{ bereich: "ort" }, { bereich: "info" }] }] },
  // Präsentationsmodus: die 3D-Ansicht als Bühne, ohne ihre eigenen Leisten
  praesentation: { klasse: "pm", vorgabe: { stationen: "ecke", seite: "buehne", weitere: "ecke" },
    optionen: { ansicht: { leisten: false, zeitleiste: false } }, bauplan: [
    { bereich: "buehne" }, { bereich: "titel" }, { bereich: "ansichten", tag: "nav" }, { bereich: "unten" }, { bereich: "ecke" }] },
};

/** Das Layout Standard als Belegung. `stationen.liste`: die Stationen in ihrer Reihenfolge (Namen
 *  aus texte.js, ti.<id>); `kennzahl`: die Kennzahl je Station zeigen. */
export const STANDARD = { rahmen: "standard",
  stationen: { liste: ALLE_STATIONEN, kennzahl: true },
  bereiche: {
    links: ["menue", { b: "marke", text: "Bauablauf-Studio" }],
    reiter: ["stationen"],
    rechts: ["verlauf", "speichern", "praesentation", "thema", "vollbild"],
    flaeche: ["seite"],
    "leiste-links": ["leisteKnopf", { b: "fensterKnopf", fenster: "gliederung", symbol: "gliederung", text: "fe.gliederung" },
      { b: "fensterKnopf", fenster: "szenarien", symbol: "szenarien", text: "box.szenarien" },
      { b: "fensterKnopf", fenster: "ablage", symbol: "ablage", text: "fe.ablage" }, { b: "logo", klasse: "unten" }],
    gliederung: ["gliederung"],
    szenarien: ["szenarien"],
    ablage: ["ablage"],
    eigenschaften: ["eigenschaften"],
    hinweise: [{ b: "modellpruefung", als: "kasten" }, { b: "konflikte", als: "kasten" }],
    kaesten: ["kaesten"],
    leiste: ["leisteKnopf", { b: "fensterKnopf", fenster: "eigenschaften", symbol: "eigenschaften", text: "fe.eigenschaften" },
      { b: "fensterKnopf", fenster: "hinweise", symbol: "hinweise", text: "fe.hinweise" },
      { b: "anleitung", text: "ti.anleitung", symbol: "anleitung" },
      { b: "fensterKnopf", fenster: "einstellungen", symbol: "einstellungen", text: "ei.titel" }],
    einstellungen: ["einstellungen"],
    ort: [{ b: "projektname", form: "kurz" }, "stand"],
    info: [{ b: "kennzahlen", kompakt: true }] } };

/** Der Präsentationsmodus als Belegung. `auffangen: false`: was fehlt, ist in Standard (Esc). */
export const PRAESENTATION = { rahmen: "praesentation", auffangen: false,
  bereiche: {
    buehne: ["ansicht"],
    titel: [{ b: "projektname", form: "kurz", klasse: "pm-projekt" }, { b: "stand", gross: true }, "3d-legende"],
    ansichten: ["ansichtKnoepfe", "3d-farbe", "3d-schalter"],
    unten: ["abspielen", "zeitleiste"],
    ecke: ["thema", "vollbild", "zurueck"] } };

/** Id und Optionen eines Eintrags. */
export const eintrag = (e) => (typeof e === "string" ? { b: e } : e);
const kopie = (x) => JSON.parse(JSON.stringify(x));

/** Der wirksame Rahmen einer Belegung (ein unbekannter gilt als Standard). → { id, klasse, vorgabe, bauplan, optionen } */
export function rahmenVon(belegung) {
  const id = RAHMEN[belegung?.rahmen] ? belegung.rahmen : "standard";
  return { id, ...RAHMEN[id] };
}

/** Die Blätter eines Rahmens (die Bereiche, in die Bausteine kommen), in Bauplan-Reihenfolge. */
export function blaetter(rahmen) {
  const r = [];
  const gehe = (liste) => liste.forEach((x) => (x.bereiche ? gehe(x.bereiche) : r.push(x.bereich)));
  gehe(rahmenVon({ rahmen }).bauplan);
  return r;
}

/** Macht aus einer Belegung die Beschreibung für layouts.js. Unbekanntes wird übersprungen
 *  (`hinweise`), Fehlendes aufgefangen (`aufgefangen`: Bausteine, die dazukamen).
 *  → { beschreibung, hinweise, aufgefangen } */
export function zusammensetzen(belegung = STANDARD) {
  const hinweise = [];
  const R = rahmenVon(belegung), rahmenId = R.id;
  if (rahmenId !== belegung?.rahmen) hinweise.push({ art: "rahmen", wert: belegung?.rahmen });
  const namen = blaetter(rahmenId);
  const st = { kennzahl: false, ...kopie(belegung?.stationen || {}) };
  st.liste = [...new Set((Array.isArray(st.liste) ? st.liste : []).filter((s) => {
    if (SEITEN[s]) return true;
    hinweise.push({ art: "station", wert: s }); return false;
  }))];

  // Bausteine je Blatt: nur bekannte, Komponenten und Plätze nur einmal
  const inhalt = Object.fromEntries(namen.map((n) => [n, []]));
  const gesetzt = new Set();
  for (const [name, liste] of Object.entries(belegung?.bereiche || {})) {
    const ziel = inhalt[name] ? name : R.vorgabe.weitere;
    if (!inhalt[name]) hinweise.push({ art: "bereich", wert: name });
    for (const e of Array.isArray(liste) ? liste : []) {
      const x = eintrag(e), id = x?.b;
      if (!BAUSTEINE[id] && !PLAETZE.includes(id)) { hinweise.push({ art: "baustein", wert: id }); continue; }
      if ((BAUSTEINE[id]?.einmal || PLAETZE.includes(id)) && gesetzt.has(id)) { hinweise.push({ art: "doppelt", wert: id }); continue; }
      gesetzt.add(id); inhalt[ziel].push(kopie(e));
    }
  }
  const b = { rahmen: rahmenId, klasse: R.klasse, stationen: st, optionen: kopie(R.optionen || {}), seitenExtra: {} };
  const baue = (liste) => liste.map((x) => ({ bereich: x.bereich, tag: x.tag, verborgen: x.verborgen, fenster: x.fenster, andocken: x.andocken, blatt: !x.bereiche, inhalt: x.bereiche ? baue(x.bereiche) : inhalt[x.bereich] }));
  b.inhalt = baue(R.bauplan);

  // Auffangen: Stationen und Seite an ihre Vorgabe, fehlende Funktionen nach „Weitere“
  const aufgefangen = [];
  const dazu = (blatt, e) => { inhalt[blatt].push(e); aufgefangen.push(eintrag(e).b); };
  const fest = () => new Set(festeBausteine(b));
  const f = belegung?.auffangen === false ? [] : FUNKTIONEN.filter((x) => !erreichteFunktionen(b).has(x));
  if (f.length) {
    const komponenten = [];
    for (const n of f) {
      if (n === "stationKennzahlen") { st.kennzahl = true; continue; }
      const id = LIEFERANT[n];
      if (BAUSTEINE[id].einmal) { if (!komponenten.includes(id)) komponenten.push(id); }
      else if (!fest().has(id)) dazu(R.vorgabe.weitere, id);
    }
    // Komponenten, die nirgends zu sehen sind, bekommen die Station „weitere“
    const neu = komponenten.filter((id) => !fest().has(id));
    if (neu.length) {
      b.seitenExtra.weitere = { haupt: neu.map((id) => (BAUSTEINE[id].titel ? { b: id, als: "kasten" } : id)) };
      st.liste.push("weitere"); aufgefangen.push(...neu);
    }
  }
  if (st.liste.length) {
    if (!fest().has("stationen")) dazu(R.vorgabe.stationen, "stationen");
    if (!fest().has("seite")) dazu(R.vorgabe.seite, "seite");
  }
  return { beschreibung: b, hinweise, aufgefangen };
}

/** Alle Bausteine, die eine Beschreibung fest in ihre Bereiche steckt (ohne Stationen). */
export function festeBausteine(b) {
  const fest = [];
  const gehe = (inhalt) => inhalt.forEach((e) => { const x = eintrag(e); if (x.bereich) gehe(x.inhalt); else fest.push(x.b); });
  gehe(b.inhalt);
  return fest;
}

/** Die Station `id` (eine aus SEITEN oder „weitere“), ohne die fest gesteckten Bausteine. */
export function seiteIn(b, id) {
  const fest = new Set(festeBausteine(b)), s = SEITEN[id] || b.seitenExtra?.[id];
  const ohne = (liste) => (liste || []).filter((e) => !fest.has(eintrag(e).b));
  return { ...s, haupt: ohne(s.haupt), seite: ohne(s.seite) };
}

/** Funktionen, die eine Beschreibung erreicht (fest oder über ihre Stationen). Gruppen einer Komponente
 *  zählen dort, wo sie sitzen: an einem eigenen Ort, sonst in der Komponente, wenn deren Leiste zu sehen ist. */
export function erreichteFunktionen(b) {
  const fest = festeBausteine(b);
  const aufStationen = (b.stationen?.liste || []).flatMap((id) => { const s = seiteIn(b, id); return [...s.haupt, ...(s.seite || [])].map((e) => eintrag(e).b); });
  const da = new Set([...fest, ...aufStationen]), f = new Set();
  for (const id of da) {
    const d = BAUSTEINE[id];
    if (!d) continue;
    d.liefert.forEach((n) => f.add(n));
    for (const g of d.enthaelt || []) {
      if (da.has(g) || b.optionen?.[id]?.[BAUSTEINE[g].schalter] === false) continue;
      BAUSTEINE[g].liefert.forEach((n) => f.add(n));
    }
  }
  if (b.stationen?.kennzahl && b.stationen.liste?.length) f.add("stationKennzahlen");
  return f;
}
