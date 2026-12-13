// Schedule engine: from a model analysis (bauablauf-analyse/1) and a scenario to a
// construction schedule. Runs in the browser (Bauablauf-Studio) and in Node (cli.mjs).
//
// 1. Every element goes to a construction section (by the chosen cut lines of its
//    building), a storey and a trade (the analysis' proposal). An in-situ slab, roof, base slab or footing across a
//    cut (TEILBAR) goes to every section it covers, by the share of its plan area there (abschnitteVon; the task
//    carries anteile: { id: { anteil, bereich } }); szenario.deckenTeilen: false files it by its centre, as before.
// 2. A work package = section × storey × trade. Its duration = Σ quantity ÷ output
//    rate ÷ crews, in working days (at least 1).
// 3. Order on one spot follows NACH (shell → envelope → services rough-in → drywall →
//    screed → … → final fit-out), or the user's rules (szenario.regeln: per trade its
//    predecessors with link type and lag, in working days AT or calendar days KT, e.g.
//    "Estrich → Bodenbelag: EA + 21 KT" for drying) — for every section and storey at once.
//    A missing predecessor is replaced by its own predecessors. Walls and columns wait for the slab below; drywall (and the plaster) waits for
//    the roof of its section, the lift for the roofs of all sections of its building, every foundation for all the
//    excavation of its building. Default gaps for drying: STANDARD_ABSTAENDE (e.g. Estrich → Fliesen EA + 28 KT).
//    Slabs ("Rohbau Decken") by geometry: a slab whose top lies at about its own storey's level is
//    the floor of that storey (the model files "Decke über EG" on the 1. OG); it comes after the
//    walls and columns of the storey below and before those of its own storey. A slab at about the
//    next storey's level is the ceiling of its storey (the old assumption) and follows the walls of
//    its storey. A storey with both gets two packages; only then the floor part's key has the
//    suffix "|boden". The lowest storey's slabs are never floors (Bodenplatte, Gründung).
// 3b. Tasks without building elements (Zusatzvorgänge, szenario.zusatz, default ZUSATZ_STANDARD):
//    site set-up, scaffold up / standing / down, commissioning of the services, final cleaning, defects, handover. Each is anchored to the
//    plan: "start" (before the first tasks), "vor:<Gewerk>[,<Gewerk>]" (after the Rohbau of the top
//    storey, before the first tasks of the first listed trade that the plan has), "nach:<Gewerk>[,…]"
//    (after the last tasks of that trade), "mit:<Gewerk>[,…]" (alongside that trade: from the end of its tasks
//    on the lowest storey to `dauer` working days after its tasks on the top storey; its length follows the
//    plan — the scaffold rising with the Rohbau), "zwischen:<id>,<id>" (from the end of one Zusatzvorgang to the start of another; its
//    length follows the plan) or "ende" (after every other task). Key "zusatz|<id>".
// 4. Each trade's crews work through the packages in takt order — storey by storey
//    (default) or section by section: package i of a trade starts after package i − crews.
// 5. Forward pass on a working calendar: Monday–Friday without the public holidays of the
//    chosen state and without closures (see erzeugeKalender).
// 2b. Gliederung (szenario.gliederung), when the analysis has a catalogue (katalog: building element types
//    with their Vergabeeinheit, cost group, work step and output rate; stufen: the work steps with their
//    predecessors): "vergabe" (the default then) — a package is section × storey × work step × Vergabeeinheit,
//    order from stufen, rates from the element's catalogue row; "kg" (rough) — section × storey × cost group
//    (szenario.kgEbene 3 or 2), its duration the sum over its elements by their rows' rates, its place the
//    earliest work step among its elements; "gewerk" — the 17 trades as above (the only one without a
//    catalogue). Rules and rates are keyed by work step (the 17 trade names are work steps too).
// 6. Actuals (Ist-Anfang, Ist-Ende, Restdauer, %) and a status date: finished tasks keep their
//    actual dates, started ones their actual start; unfinished work is rescheduled to start
//    after the status date, like MS Project's "reschedule uncompleted work" (see terminieren).
// 7. An own schedule (szenario.quelle "eigen", szenario.eigen: the model's IfcWorkSchedule as the analysis read it):
//    steps 1–4 and 3b are skipped; its tasks keep their key (the file's task id), duration and links (summary tasks
//    pass theirs on to the tasks below them) and are scheduled as in 5 and 6. Trade, Vergabeeinheit, storey and section
//    of a task: the ones most of its elements have. Elements in no task are reported (plan.ohneVorgang).
//
// GPL-3.0-or-later, part of bauablauf-4d. All rates are demo assumptions, not norms.

import { STUFEN } from "./gewerke.js";
const STUFE = Object.fromEntries(STUFEN.map((s) => [s.name, s]));

// The 17 trades of today, from the work steps (app/gewerke.js, written from bauablauf/gewerke.py):
export const LEISTUNG = Object.fromEntries(STUFEN.filter((s) => s.gewerk)   // output per crew (2–3 people) and working day, by unit (St = pieces)
  .map((s) => [s.name, { ...s.leistung }]));                                // fit-out rates as the Ziegelhof demo's termine.py
export const NACH = Object.fromEntries(STUFEN.filter((s) => s.gewerk)       // predecessors on the same section and storey
  .map((s) => [s.name, [...(s.nachGewerk ?? s.nach)]]));
/** predecessors on a storey above (Geschosse darüber), in every Gliederung (by two-digit cost groups without effect):
 *  {step: {predecessor: n storeys above}} */
export const DARUEBER = Object.fromEntries(STUFEN.filter((s) => s.darueber).map((s) => [s.name, { ...s.darueber }]));

/**
 * Default gaps of the default order (drying of screed and plaster), per successor and predecessor: finish-start plus
 * `abstand` in `einheit` (KT = calendar days). They apply with and without a catalogue; a step with rules of the
 * user's own (szenario.regeln) has only those.
 */
export const STANDARD_ABSTAENDE = {
  "Fliesen": { "Estrich": { abstand: 28, einheit: "KT" } },
  "Betonwerkstein": { "Estrich": { abstand: 28, einheit: "KT" } },
  "Unterdecken": { "Estrich": { abstand: 7, einheit: "KT" } },
  "Bodenbelag": { "Estrich": { abstand: 42, einheit: "KT" } },
  "Maler": { "Innenputz": { abstand: 14, einheit: "KT" } },
};

// Slab convention: the top of a floor slab lies within this distance of its storey's level
// (floor finish, falls and rounding of the model; storeys are 2.5 m and more apart).
const BODEN_TOLERANZ = 0.6;   // m
const DECKEN = "Rohbau Decken", WAENDE = "Rohbau Wände und Stützen";
// Elements cast in place and laid flat are built section by section (szenario.deckenTeilen, default on): their catalogue
// types, or without a catalogue the IFC classes of these trades. Precast panels are set in one piece: filed by their centre.
export const TEILBAR = new Set(["beton.decke", "beton.dach", "beton.bodenplatte", "beton.fundament"]);
const TEILBAR_OHNE_KATALOG = { klassen: new Set(["IfcSlab", "IfcFooting"]), gewerke: new Set([DECKEN, "Gründung"]) };
/** a share below this part of an element's plan area goes to its neighbouring share */
const TEIL_MINDESTENS = 0.1;

/**
 * Tasks without elements that every plan gets unless switched off (demo assumptions).
 * { id, name, gewerk (who does it, e.g. the scaffold: Rohbau, Gerüstarbeiten or Baulogistik),
 *   dauer (working days; ignored for "zwischen"), anker (see the head), oz?: [OZ] whose value the
 *   task earns, aus?: true = switched off }
 */
export const ZUSATZ_STANDARD = [
  { id: "baustelleneinrichtung", name: "Baustelleneinrichtung", gewerk: "Baustelle", dauer: 5, anker: "start", oz: [] },
  // durations of the scaffold, the cleaning and the handover as in the Ziegelhof demo's termine.py
  // the scaffold serves the façade cladding; a model without cladding gets it for its windows and façade
  // the scaffold goes up storey by storey with the Rohbau; dauer = the lag after its last storey (last lift, top guardrail)
  { id: "geruest-auf", name: "Gerüst aufbauen", gewerk: "Gerüstarbeiten", dauer: 5, anker: "mit:Rohbau Wände und Stützen", oz: [] },
  { id: "geruest-vorhalten", name: "Gerüst vorhalten", gewerk: "Gerüstarbeiten", dauer: 1, anker: "zwischen:geruest-auf,geruest-ab", oz: [] },
  { id: "geruest-ab", name: "Gerüst abbauen", gewerk: "Gerüstarbeiten", dauer: 5, anker: "nach:Fassadenbekleidung,WDVS / Außenputz,Fassade und Fenster", oz: [] },
  // commissioning after the last final assembly of the services; defects between the cleaning and the handover
  { id: "inbetriebnahme", name: "Inbetriebnahme und Einregulierung TGA", gewerk: "TGA", dauer: 15, anker: "nach:Haustechnik Endmontage", oz: [] },
  { id: "endreinigung", name: "Endreinigung", gewerk: "Reinigung", dauer: 10, anker: "ende", oz: [] },
  { id: "maengel", name: "Restarbeiten und Mängelbeseitigung", gewerk: "Alle Gewerke", dauer: 15, anker: "ende", oz: [] },
  { id: "abnahme", name: "Abnahme und Übergabe", gewerk: "Bauherr", dauer: 5, anker: "ende", oz: [] },
];
export const ZUSATZ_ANKER = /^(start|ende|(vor|nach|mit):[^,]+(,[^,]+)*|zwischen:[\w-]+,[\w-]+)$/;

/** Output rates with the user's overrides merged per unit: {gewerk: {einheit: rate}}. */
export function leistungen(aenderungen = {}) {
  const out = {};
  for (const g of new Set([...Object.keys(LEISTUNG), ...Object.keys(aenderungen || {})])) out[g] = { ...(LEISTUNG[g] || {}), ...((aenderungen || {})[g] || {}) };
  return out;
}
/** The rate a package uses for one unit: the unit's own, else the trade's pieces rate, else 10. */
export function leistungswert(leistung, gewerk, einheit) {
  const r = leistung[gewerk] || {};
  return r[einheit] || r.St || 10;
}

// --- Gliederung: trades, Vergabeeinheiten or cost groups -----------------------------------------

export const GLIEDERUNGEN = ["vergabe", "kg", "gewerk"];
/** the analysis carries the catalogue of building element types and the work steps (bauablauf-analyse/1, optional) */
export const hatKatalog = (analyse) => Array.isArray(analyse?.katalog) && analyse.katalog.length > 0 && Array.isArray(analyse?.stufen) && analyse.stufen.length > 0;
/** the Gliederung that applies: the scenario's if the analysis allows it, else "vergabe" with a catalogue, "gewerk" without */
export function gliederungVon(analyse, wahl) {
  const k = hatKatalog(analyse);
  if (wahl === "gewerk" || !k) return "gewerk";
  return wahl === "kg" ? "kg" : "vergabe";
}
/** a Vergabeeinheit without its standard numbers: "DIN 18360, 18361 Fensterarbeiten" → "Fensterarbeiten" */
export const veKurz = (ve) => String(ve || "").replace(/^DIN\s+[\d,\s]+/, "").trim() || String(ve || "");
const KG_OHNE = "—";
/** the cost group of an element at level 3 ("331") or 2 ("330") */
function kgVon(el, ebene = 3) {
  const m = /\d{3}/.exec(String(el?.kg || ""));
  return !m ? KG_OHNE : ebene === 2 ? `${m[0].slice(0, 2)}0` : m[0];
}
/** Erdbau: the ids of the elements whose cost group (DIN 276) is 310 Baugrube/Erdbau, from the Einordnung: the
 *  cost group of the element's catalogue row, else its own (an excavation, a backfill); never by name */
export function erdbauVon(analyse) {
  const zeile = new Map((analyse?.katalog || []).map((r) => [r.id, r]));
  return new Set((analyse?.elemente || []).filter((el) => kgVon(zeile.get(el.art) || el, 2) === "310").map((el) => el.id));
}

/**
 * How the elements become packages: { gliederung, fach(el) → { gewerk, ve, kg, stufe }, tage(el, stufe) (working
 * days of one crew), nach (the default order: NACH, or the work steps' predecessors), darueber (the predecessors on
 * a storey above: DARUEBER, or the work steps'), schritte ([{ name, gruppe }]
 * of the work steps or trades in order), rang(stufe) }. gewerk = what a package is named and its crews are set
 * by: the trade, the work step ("vergabe") or "KG 331" ("kg"). Rates: the user's per work step and unit
 * (szenario.leistung), else the element's catalogue row, else LEISTUNG.
 */
export function faecher(analyse, szenario = {}) {
  const gliederung = gliederungVon(analyse, szenario.gliederung);
  const leistung = leistungen(szenario.leistung), eigen = szenario.leistung || {};
  const ebene = szenario.kgEbene === 2 ? 2 : 3;
  if (gliederung === "gewerk") {
    return { gliederung, nach: NACH, darueber: DARUEBER, rang: (g) => analyse.gewerke.findIndex((x) => x.name === g),
      schritte: analyse.gewerke.map((g) => ({ name: g.name, gruppe: g.gruppe })),
      fach: (el) => ({ gewerk: el.gewerk, stufe: el.gewerk }),
      tage: (el, stufe = el.gewerk) => (el.menge || 0) / leistungswert(leistung, stufe, el.einheit) };
  }
  const zeile = new Map(analyse.katalog.map((r) => [r.id, r]));
  const nach = Object.fromEntries(analyse.stufen.map((s) => [s.name, [...(s.nach || [])]]));
  // the predecessors on a storey above: the analysis' own; an analysis written before the field has today's
  const darueber = Object.fromEntries(analyse.stufen.map((s) => [s.name, { ...(s.darueber ?? STUFE[s.name]?.darueber ?? {}) }])
    .filter(([, d]) => Object.keys(d).length));
  const index = new Map(analyse.stufen.map((s, i) => [s.name, i]));
  // a work step's group (Rohbau, Hülle, TGA, Innenausbau): the trade's of the same name, else the work step's in
  // app/gewerke.js, else (a step this version does not know) the first predecessor's
  const altGruppe = Object.fromEntries(analyse.gewerke.map((g) => [g.name, g.gruppe]));
  const gruppeVon = (s, gesehen = new Set()) => altGruppe[s] || STUFE[s]?.gruppe
    || (gesehen.has(s) ? "" : (gesehen.add(s), (nach[s] || []).map((v) => gruppeVon(v, gesehen)).find(Boolean))) || "Rohbau";
  const schritte = analyse.stufen.map((s) => ({ name: s.name, gruppe: gruppeVon(s.name) }));
  const stufeVon = (el) => zeile.get(el.art)?.stufe || el.gewerk;
  const tage = (el, stufe = stufeVon(el)) => {
    const r = zeile.get(el.art);
    const wert = eigen[stufe]?.[el.einheit]
      ?? (r && r.stufe === stufe && r.einheit === el.einheit && +r.leistung > 0 ? +r.leistung : null)
      ?? leistungswert(leistung, stufe, el.einheit);
    return (el.menge || 0) / wert;
  };
  const rang = (s) => (index.has(s) ? index.get(s) : analyse.stufen.length + Math.max(0, analyse.gewerke.findIndex((x) => x.name === s)));
  const fach = gliederung === "vergabe"
    ? (el) => { const stufe = stufeVon(el); return { gewerk: stufe, stufe, ve: el.ve || zeile.get(el.art)?.ve || KG_OHNE }; }
    : (el) => { const kg = kgVon(el, ebene); return { gewerk: `KG ${kg}`, stufe: stufeVon(el), kg }; };
  return { gliederung, nach, darueber, rang, schritte, fach, tage };
}
/**
 * The default output rate of a work step (or trade) and unit, for the rates panel: the catalogue row's that the
 * most elements of this step and unit use, else LEISTUNG.
 */
export function vorgabeLeistung(analyse, szenario, stufe, einheit) {
  const f = faecher(analyse, { ...szenario, leistung: {} });
  if (f.gliederung === "gewerk") return leistungswert(leistungen(), stufe, einheit);
  const zaehler = new Map(), zeile = new Map(analyse.katalog.map((r) => [r.id, r]));
  for (const el of analyse.elemente) {
    const r = zeile.get(el.art);
    if (r && r.stufe === stufe && r.einheit === einheit && +r.leistung > 0) zaehler.set(+r.leistung, (zaehler.get(+r.leistung) || 0) + 1);
  }
  return [...zaehler].sort((a, b) => b[1] - a[1])[0]?.[0] ?? leistungswert(leistungen(), stufe, einheit);
}

// --- Construction sections -----------------------------------------------------------

/** Section label of an element for a building's chosen option. */
export function abschnittVon(el, gebaeude, option) {
  if (!option || option.k === 1) return `${gebaeude.gebaeude} BA1`;
  const mitte = (i) => (el.min[i] + el.max[i]) / 2;
  if (option.art === "raster") {
    // drawn cut lines: vertical ones (x) and horizontal ones (y) make a grid of sections,
    // numbered row by row in a snake, so the takt runs round without jumping back
    const ix = option.schnitte.filter((c) => mitte(0) > c).length;
    const iy = option.querschnitte.filter((c) => mitte(1) > c).length;
    const nx = option.schnitte.length + 1;
    return `${gebaeude.gebaeude} BA${iy * nx + (iy % 2 ? nx - 1 - ix : ix) + 1}`;
  }
  const ai = option.achse === "x" ? 0 : 1;
  let n = option.schnitte.filter((c) => mitte(ai) > c).length;
  if (option.art === "viertel") {
    const qi = option.quer === "x" ? 0 : 1;
    const oben = option.querschnitte.filter((c) => mitte(qi) > c).length;
    // number the quarters as a loop: 1 2 / 4 3 — the takt goes round the building
    n = oben ? 3 - n : n;
  }
  return `${gebaeude.gebaeude} BA${n + 1}`;
}

/** whether an element is split by section (see TEILBAR): by its catalogue type, else by class and trade */
function istTeilbar(el, mitKatalog) {
  if (!el.min || !el.max) return false;
  return mitKatalog ? TEILBAR.has(el.art) : TEILBAR_OHNE_KATALOG.klassen.has(el.klasse) && TEILBAR_OHNE_KATALOG.gewerke.has(el.gewerk);
}

/**
 * The sections an element's plan bounding box lies in, with the same cells as abschnittVon:
 * [{ abschnitt, anteil, bereich: [x0, y0, x1, y1] }], shares of the box's plan area, summing to 1. A share below
 * TEIL_MINDESTENS goes to the neighbouring share it touches (the largest if several). Exact for rectangular elements,
 * rough for L- or ring-shaped ones (the box, not the outline).
 */
export function abschnitteVon(el, gebaeude, option) {
  const box = [el.min[0], el.min[1], el.max[0], el.max[1]];
  const ganz = () => [{ abschnitt: abschnittVon(el, gebaeude, option), anteil: 1, bereich: box }];
  if (!option || option.k === 1) return ganz();
  const flaeche = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const gesamt = flaeche(box);
  if (!(gesamt > 0)) return ganz();
  // the cut positions along x and y
  let cx = [], cy = [];
  if (option.art === "raster") { cx = option.schnitte; cy = option.querschnitte || []; }
  else {
    (option.achse === "x" ? cx : cy).push(...option.schnitte);
    if (option.art === "viertel") (option.quer === "x" ? cx : cy).push(...(option.querschnitte || []));
  }
  const intervalle = (cuts, lo, hi) => {
    const c = [...cuts].sort((a, b) => a - b).filter((v) => v > lo && v < hi);
    return [lo, ...c, hi].slice(0, -1).map((v, i) => [v, [...c, hi][i]]);
  };
  let teile = [];
  for (const [x0, x1] of intervalle(cx, box[0], box[2])) for (const [y0, y1] of intervalle(cy, box[1], box[3])) {
    const bereich = [x0, y0, x1, y1], m = [(x0 + x1) / 2, (y0 + y1) / 2, 0];
    teile.push({ abschnitt: abschnittVon({ min: m, max: m }, gebaeude, option), anteil: flaeche(bereich) / gesamt, bereich });
  }
  // small shares go to a neighbour that shares an edge with them, the smallest first
  const beruehrt = (a, b) => {
    const e = 1e-6;
    const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    return (ox > e && Math.abs(oy) <= e) || (oy > e && Math.abs(ox) <= e);
  };
  // a neighbour sharing a whole edge first (the two make a rectangle, so the pieces do not overlap)
  const ganzeKante = (a, b) => {
    const e = 1e-6, gleich = (u, v) => Math.abs(u - v) <= e;
    return (gleich(a[0], b[0]) && gleich(a[2], b[2])) || (gleich(a[1], b[1]) && gleich(a[3], b[3]));
  };
  const groesste = (liste) => liste.sort((a, b) => b.anteil - a.anteil)[0];
  for (;;) {
    const klein = teile.filter((t) => t.anteil < TEIL_MINDESTENS).sort((a, b) => a.anteil - b.anteil)[0];
    if (!klein || teile.length < 2) break;
    const rest = teile.filter((t) => t !== klein), nah = rest.filter((t) => beruehrt(t.bereich, klein.bereich));
    const ziel = groesste(nah.filter((t) => ganzeKante(t.bereich, klein.bereich))) || groesste(nah) || groesste(rest);
    ziel.anteil += klein.anteil;
    ziel.bereich = [Math.min(ziel.bereich[0], klein.bereich[0]), Math.min(ziel.bereich[1], klein.bereich[1]),
                    Math.max(ziel.bereich[2], klein.bereich[2]), Math.max(ziel.bereich[3], klein.bereich[3])];
    teile = teile.filter((t) => t !== klein);
  }
  // two cells of one section (a raster's snake never does this, but be safe): one share
  const je = new Map();
  for (const t of teile) {
    const a = je.get(t.abschnitt);
    if (!a) je.set(t.abschnitt, t);
    else { a.anteil += t.anteil; a.bereich = [Math.min(a.bereich[0], t.bereich[0]), Math.min(a.bereich[1], t.bereich[1]), Math.max(a.bereich[2], t.bereich[2]), Math.max(a.bereich[3], t.bereich[3])]; }
  }
  const s = [...je.values()].reduce((x, t) => x + t.anteil, 0);
  return [...je.values()].map((t) => ({ ...t, anteil: t.anteil / s }));
}

const STUECK = "|";
/** the key of a piece of a split element: "<id>|<section>" (feedback per piece, istElemente) */
export const stueckId = (id, abschnitt) => `${id}${STUECK}${abschnitt}`;
/** "<id>|<section>" → { id, abschnitt }; a plain id → { id, abschnitt: null } */
export function stueckTeilen(s) {
  const i = String(s).indexOf(STUECK);
  return i < 0 ? { id: String(s), abschnitt: null } : { id: String(s).slice(0, i), abschnitt: String(s).slice(i + 1) };
}

const vorgaengeJePlan = new WeakMap();
/**
 * Element → its tasks with its share in each: Map(id → [{ v, anteil, bereich }]), the largest share first. An element in
 * one task has anteil 1; a split element (task field anteile, see skizze) one entry per section it covers.
 */
export function elementVorgaenge(plan) {
  if (!plan) return new Map();
  let m = vorgaengeJePlan.get(plan);
  if (m) return m;
  m = new Map();
  for (const v of plan.vorgaenge) for (const id of v.elemente || []) {
    const a = v.anteile?.[id];
    (m.get(id) || m.set(id, []).get(id)).push({ v, anteil: a ? a.anteil : 1, bereich: a ? a.bereich : null });
  }
  for (const l of m.values()) if (l.length > 1) l.sort((a, b) => b.anteil - a.anteil);
  vorgaengeJePlan.set(plan, m);
  return m;
}

// --- Calendar ----------------------------------------------------------------------------
//
// Working days are Monday to Friday without the public holidays of the chosen German state
// and without the user's closures (Betriebsferien). kalender = { bundesland: "BE" | "" (only
// Mon–Fri, no holidays), schliesszeiten: [{ von, bis, name }] } — dates "YYYY-MM-DD", both
// ends included.

export const BUNDESLAENDER = {
  BW: "Baden-Württemberg", BY: "Bayern", BE: "Berlin", BB: "Brandenburg", HB: "Bremen", HH: "Hamburg",
  HE: "Hessen", MV: "Mecklenburg-Vorpommern", NI: "Niedersachsen", NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz", SL: "Saarland", SN: "Sachsen", ST: "Sachsen-Anhalt", SH: "Schleswig-Holstein", TH: "Thüringen",
};
export const STANDARD_KALENDER = { bundesland: "BE", schliesszeiten: [] };

const isoTag = (d) => d.toISOString().slice(0, 10);
const plusTage = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoTag(d); };

/** Easter Sunday (Gregorian calendar, anonymous algorithm after Meeus/Jones/Butcher). */
export function ostersonntag(jahr) {
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return `${jahr}-${String(monat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
}

/** Public holidays of a year in one state: [{ datum, name }], sorted. Only statewide ones
 *  (Fronleichnam in parts of Saxony and Thuringia, the Augsburger Friedensfest are left out;
 *  Mariä Himmelfahrt counts for all of Bavaria). */
export function feiertage(jahr, land) {
  if (!land) return [];
  const o = ostersonntag(jahr), fest = (mt, name) => ({ datum: `${jahr}-${mt}`, name });
  const in_ = (...laender) => laender.includes(land);
  const liste = [
    fest("01-01", "Neujahr"),
    in_("BW", "BY", "ST") && fest("01-06", "Heilige Drei Könige"),
    (land === "BE" && jahr >= 2019 || land === "MV" && jahr >= 2023) && fest("03-08", "Internationaler Frauentag"),
    { datum: plusTage(o, -2), name: "Karfreitag" },
    in_("BB") && { datum: o, name: "Ostersonntag" },
    { datum: plusTage(o, 1), name: "Ostermontag" },
    fest("05-01", "Tag der Arbeit"),
    { datum: plusTage(o, 39), name: "Christi Himmelfahrt" },
    in_("BB") && { datum: plusTage(o, 49), name: "Pfingstsonntag" },
    { datum: plusTage(o, 50), name: "Pfingstmontag" },
    in_("BW", "BY", "HE", "NW", "RP", "SL") && { datum: plusTage(o, 60), name: "Fronleichnam" },
    in_("BY", "SL") && fest("08-15", "Mariä Himmelfahrt"),
    land === "TH" && jahr >= 2019 && fest("09-20", "Weltkindertag"),
    fest("10-03", "Tag der Deutschen Einheit"),
    (in_("BB", "MV", "SN", "ST", "TH") || (in_("HB", "HH", "NI", "SH") && jahr >= 2018)) && fest("10-31", "Reformationstag"),
    in_("BW", "BY", "NW", "RP", "SL") && fest("11-01", "Allerheiligen"),
    // Buß- und Bettag: the Wednesday before 23 November
    land === "SN" && { datum: plusTage(`${jahr}-11-22`, -((new Date(`${jahr}-11-22T00:00:00Z`).getUTCDay() + 4) % 7)), name: "Buß- und Bettag" },
    fest("12-25", "1. Weihnachtstag"),
    fest("12-26", "2. Weihnachtstag"),
  ];
  return liste.filter(Boolean).sort((a, b) => a.datum.localeCompare(b.datum));
}

/**
 * A working calendar. istArbeitstag(iso); zuDatum(start, tag) = date of working day `tag`
 * (0 = first working day on or after start); zuTag(start, datum) = the working day of a date
 * (a non-working date counts as the next working day); frei(iso) = why a day is off, or "".
 */
export function erzeugeKalender(kalender = STANDARD_KALENDER) {
  const land = kalender?.bundesland ?? STANDARD_KALENDER.bundesland;
  const zu = (kalender?.schliesszeiten || []).filter((s) => s && s.von && s.bis);
  const jahre = new Map(), grund = new Map();
  const feiertagVon = (iso) => {
    const j = +iso.slice(0, 4);
    if (!jahre.has(j)) jahre.set(j, new Map(feiertage(j, land).map((f) => [f.datum, f.name])));
    return jahre.get(j).get(iso) || "";
  };
  function frei(iso) {
    if (grund.has(iso)) return grund.get(iso);
    const wt = new Date(iso + "T00:00:00Z").getUTCDay();
    const s = zu.find((x) => x.von <= iso && iso <= x.bis);
    const g = wt === 0 || wt === 6 ? "Wochenende" : feiertagVon(iso) || (s ? s.name || "Betriebsruhe" : "");
    grund.set(iso, g);
    return g;
  }
  const istArbeitstag = (iso) => !frei(iso);
  // per start date: the list of working days, grown on demand
  const listen = new Map();
  function liste(start, bisTag = 0, bisDatum = "") {
    let l = listen.get(start);
    if (!l) {
      l = { tage: [], index: new Map(), naechst: start };
      listen.set(start, l);
    }
    let sicher = 0;
    while ((l.tage.length <= bisTag || (bisDatum && (l.tage.at(-1) || "") < bisDatum)) && sicher++ < 200000) {
      if (istArbeitstag(l.naechst)) { l.index.set(l.naechst, l.tage.length); l.tage.push(l.naechst); }
      l.naechst = plusTage(l.naechst, 1);
    }
    return l;
  }
  return {
    bundesland: land, schliesszeiten: zu,
    istArbeitstag, frei,
    zuDatum(start, tag) { const n = Math.max(0, Math.floor(tag)); return liste(start, n).tage[n]; },
    zuTag(start, datum) {
      if (datum <= start) return 0;
      const l = liste(start, 0, datum);
      let lo = 0, hi = l.tage.length - 1;  // first working day on or after the date
      while (lo < hi) { const m = (lo + hi) >> 1; if (l.tage[m] < datum) lo = m + 1; else hi = m; }
      return lo;
    },
    /** free days (holidays and closures, not weekends) between two dates, for exports */
    freieTage(von, bis) {
      const out = [];
      for (let d = von; d <= bis; d = plusTage(d, 1)) { const g = frei(d); if (g && g !== "Wochenende") out.push({ datum: d, name: g }); }
      return out;
    },
  };
}

// --- Schedule ------------------------------------------------------------------------------

/** Element → Lose of its positions (first part of the OZ). */
function loseJeElement(analyse) {
  const losVon = new Map();
  for (const pos of analyse.positionen || []) {
    const los = String(pos.oz || "").split(".")[0];
    if (los) for (const id of pos.elemente || []) (losVon.get(id) || losVon.set(id, new Set()).get(id)).add(los);
  }
  return losVon;
}

/** The Lose of a task's elements, sorted ("2" before "10"). */
function lose_(losVon, p) {
  return [...new Set(p.elemente.flatMap((id) => [...(losVon.get(id) || [])]))]
    .sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
}

/**
 * LV-Studio's "Anfang nicht früher als" (lvstudio-fruehester-beginn/1): per Los the award date
 * plus the lead time. A task belongs to a Los when one of its elements is in a position of that
 * Los (first part of the OZ); a Los without positions in the model is matched by the trade name
 * instead (LV-Studio's "gewerk", e.g. "Trockenbau"). Returns p → the latest entry that applies, or null.
 */
export function fruehesterBeginnVon(analyse, vorgabe, losVon = loseJeElement(analyse)) {
  const lose = (vorgabe?.lose || []).filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l?.nichtVor || ""));
  if (!lose.length) return () => null;
  const imModell = new Set([...losVon.values()].flatMap((s) => [...s]));
  const name = (s) => String(s || "").trim().toLowerCase();
  return (p) => {
    const eigene = new Set(lose_(losVon, p));
    const treffer = lose.filter((l) => (imModell.has(String(l.los)) ? eigene.has(String(l.los)) : name(l.gewerk) && name(l.gewerk) === name(p.gewerk)));
    return treffer.sort((x, y) => x.nichtVor.localeCompare(y.nichtVor)).at(-1) || null;
  };
}

/**
 * @param analyse  bauablauf-analyse/1
 * @param szenario { optionen: {gebaeude: optionId}, kolonnen: {gewerk: n}, start: "YYYY-MM-DD",
 *                   leistung?: {gewerk: {einheit: rate}} overrides, schnitte?: {gebaeude: [..]} manual cut
 *                   positions, kalender?: {bundesland, schliesszeiten} (default: Berlin, no closures),
 *                   ist?: {key: {anfang, ende, rest, prozent}} actuals, statusdatum?: "YYYY-MM-DD",
 *                   fruehesterBeginn?: {lose: [{los, gewerk, nichtVor}]} from LV-Studio }
 *                 The baseline and variances, and the cleanup of a saved state: planweg.js.
 */
/** szenario.eigen when the scenario plans from it (quelle "eigen" and at least one task), else null */
export function eigenVon(szenario) {
  const e = szenario?.quelle === "eigen" ? szenario.eigen : null;
  return e && Array.isArray(e.vorgaenge) && e.vorgaenge.length ? e : null;
}

export function planen(analyse, szenario) {
  const leistung = leistungen(szenario.leistung);
  const kalender = { ...STANDARD_KALENDER, ...(szenario.kalender || {}) };
  const reihenfolgeGewerk = analyse.gewerke.map((g) => g.name);
  const gruppe = Object.fromEntries(analyse.gewerke.map((g) => [g.name, g.gruppe]));
  const gebaeude = Object.fromEntries(analyse.gebaeude.map((g) => [g.gebaeude, g]));
  const gebaeudeIndex = Object.fromEntries(analyse.gebaeude.map((g, i) => [g.gebaeude, i]));

  const optionVon = (name) => {
    const gb = gebaeude[name];
    const id = (szenario.optionen && szenario.optionen[name]) || gb.empfohlen;
    if (id === "manuell") {  // cut lines drawn by the user
      const r = (szenario.raster && szenario.raster[name]) || { x: [], y: [] };
      const x = [...r.x].sort((a, b) => a - b), y = [...r.y].sort((a, b) => a - b);
      return { id: "manuell", art: "raster", k: (x.length + 1) * (y.length + 1), achse: "x", quer: "y",
               schnitte: x, querschnitte: y };
    }
    const opt = { ...(gb.optionen.find((o) => o.id === String(id)) || gb.optionen[0]) };
    const manuell = szenario.schnitte && szenario.schnitte[name];
    if (manuell && manuell.length === opt.schnitte.length) opt.schnitte = [...manuell].sort((a, b) => a - b);
    const quer = szenario.querschnitte && szenario.querschnitte[name];
    if (quer && opt.querschnitte && quer.length === opt.querschnitte.length) opt.querschnitte = [...quer];
    return opt;
  };
  const optionen = Object.fromEntries(Object.keys(gebaeude).map((n) => [n, optionVon(n)]));

  // Storeys per building, bottom up
  const geschosse = {};
  for (const g of analyse.geschosse) (geschosse[g.gebaeude] ||= []).push(g);
  for (const k in geschosse) geschosse[k].sort((a, b) => a.hoehe - b.hoehe);
  const geschossIndex = (gb, name) => geschosse[gb].findIndex((g) => g.name === name);
  /** a slab is the floor of its storey when its top lies at about the storey's level (see the head) */
  const istBoden = (el, gi) => {
    const liste = geschosse[el.gebaeude];
    if (!(gi > 0) || !el.max) return false;
    const h = liste[gi].hoehe, naechste = liste[gi + 1]?.hoehe ?? h + (h - liste[gi - 1].hoehe);
    const d = Math.abs(el.max[2] - h);
    return d <= BODEN_TOLERANZ && d < Math.abs(el.max[2] - naechste);
  };

  const aenderungen = szenario.aenderungen || {}, istDaten = szenario.ist || {};
  const losVon = loseJeElement(analyse);
  const vorgabeVon = fruehesterBeginnVon(analyse, szenario.fruehesterBeginn, losVon);
  const linkVon = (l, art) => ({ von: l.von, typ: l.typ || "EA", abstand: l.abstand || 0, ...(l.einheit === "KT" ? { einheit: "KT" } : {}), art });
  // the parts every task has: the user's changes, actuals, constraint (the baseline: planweg.js)
  const aufgabe = (p, i, logikStandard) => {
    const a = aenderungen[p.key] || {}, ist = istDaten[p.key] || {};
    // "Anfang nicht früher als": the user's date or LV-Studio's (award + lead time), the later one
    const lv = vorgabeVon(p), nichtVor = [a.nichtVor, lv?.nichtVor].filter(Boolean).sort().at(-1) || null;
    const fortschritt = Math.max(0, Math.min(100, +ist.prozent || 0));
    const logik = a.vor ? a.vor.filter((l) => bekannt.has(l.von)).map((l) => linkVon(l, "logik")) : logikStandard;
    const links = p.kolonneVor && !logik.some((l) => l.von === p.kolonneVor.key)
      ? [...logik, { von: p.kolonneVor.key, typ: "EA", abstand: 0, art: "kolonne" }] : logik;
    return {
      id: `V${String(i + 1).padStart(3, "0")}`, schluessel: p.key,
      dauerBerechnet: p.dauer, dauer: Math.max(1, a.dauer || p.dauer), nichtVor,
      nichtVorLv: lv && lv.nichtVor === nichtVor ? lv : null,  // { los, gewerk, nichtVor, zuschlag, vorlaufTage } when LV-Studio's date applies
      fortschritt, geaendert: Object.keys(a).length > 0,
      istAnfang: ist.anfang || null, istEnde: ist.ende || null, rest: ist.rest ?? null,
      links, _eigene: !!a.vor,
    };
  };
  let bekannt = new Set();  // the task keys of this plan, for the user's own predecessors
  const eigen = eigenVon(szenario);
  const { vorgaenge, gl, ohneVorgang } = eigen ? eigeneVorgaenge() : skizze();

  /** the sketch: packages from the model analysis (steps 1–5 of the head) */
  function skizze() {
    // 1–2: packages (slabs split into floor and ceiling part, a key suffix only where a storey has both)
    const F = faecher(analyse, szenario), gl = F.gliederung;
    // in-situ slabs, roofs, base slabs and footings across a cut: one entry per section they cover (by area share)
    const teilen = szenario.deckenTeilen !== false, mitKatalog = Array.isArray(analyse.katalog) && analyse.katalog.length > 0;
    const zuordnung = analyse.elemente.flatMap((el) => {
      const gb = gebaeude[el.gebaeude], opt = optionen[el.gebaeude], gi = geschossIndex(el.gebaeude, el.geschoss);
      const stuecke = teilen && istTeilbar(el, mitKatalog) ? abschnitteVon(el, gb, opt) : null;
      const liste = stuecke && stuecke.length > 1 ? stuecke : [{ abschnitt: abschnittVon(el, gb, opt), anteil: 1, bereich: null }];
      const f = F.fach(el);
      // the floor/ceiling part is the element's, the same for all its shares
      const teil = gl !== "kg" && f.gewerk === DECKEN ? (istBoden(el, gi) ? "boden" : "decke") : null;
      // by cost group a package is not split, but it knows which slab parts it holds (for a rule over storeys)
      const deckenTeil = gl === "kg" && f.stufe === DECKEN ? (istBoden(el, gi) ? "boden" : "decke") : null;
      // the key: section|storey|trade (as before), …|work step|Vergabeeinheit, or …|KG 331
      return liste.map(({ abschnitt, anteil, bereich }) => ({ el, f, abschnitt, gi, teil, deckenTeil, anteil, bereich,
        basis: `${abschnitt}|${el.geschoss}|${f.gewerk}${gl === "vergabe" ? `|${f.ve}` : ""}` }));
    });
    const teile = new Map();
    for (const x of zuordnung) if (x.teil) (teile.get(x.basis) || teile.set(x.basis, new Set()).get(x.basis)).add(x.teil);
    const pakete = new Map();
    const mitTagen = gl !== "gewerk";  // vergabe, kg: the duration is summed over the elements by their catalogue rows
    for (const { el, f, abschnitt, gi, basis, teil, deckenTeil, anteil, bereich } of zuordnung) {
      const key = teil === "boden" && teile.get(basis).size > 1 ? `${basis}|boden` : basis;
      let p = pakete.get(key);
      if (!p) {
        p = { key, abschnitt, gebaeude: el.gebaeude, geschoss: el.geschoss, gi, gewerk: f.gewerk, gruppe: gruppe[f.gewerk] || "",
              teil, menge: {}, elemente: [], ...(f.ve ? { ve: f.ve } : {}), ...(f.kg ? { kg: f.kg, stufen: new Set() } : {}), tageJe: {} };
        pakete.set(key, p);
      }
      p.menge[el.einheit] = (p.menge[el.einheit] || 0) + el.menge * anteil;
      p.elemente.push(el.id);
      // only split elements have an entry: a plan where nothing spans a cut stays as it was
      if (bereich) (p.anteile ||= {})[el.id] = { anteil, bereich };
      if (mitTagen) p.tageJe[el.einheit] = (p.tageJe[el.einheit] || 0) + F.tage(el, f.stufe) * anteil;
      if (p.stufen) p.stufen.add(f.stufe);
      if (deckenTeil) (p.deckenTeile ||= new Set()).add(deckenTeil);
    }
    if (gl !== "gewerk") {
      const schritt = new Map(F.schritte.map((s) => [s.name, s.gruppe]));
      for (const p of pakete.values()) {
        p.gruppe = p.stufen ? schritt.get([...p.stufen].sort((a, b) => F.rang(a) - F.rang(b))[0]) || "" : schritt.get(p.gewerk) || p.gruppe;
        if (p.stufen) { p.stufen = [...p.stufen].sort((a, b) => F.rang(a) - F.rang(b)); p.rang = F.rang(p.stufen[0]); }
      }
    }
    const kolonnen = (g) => Math.max(1, (szenario.kolonnen && szenario.kolonnen[g]) || 1);
    for (const p of pakete.values()) {
      let tage = 0, groesst = -1;
      for (const [einheit, menge] of Object.entries(p.menge)) {
        const t = mitTagen ? p.tageJe[einheit] : menge / leistungswert(leistung, p.gewerk, einheit);
        tage += t;
        // main unit: the one that takes the most time; progress by quantity is counted in it
        if (t > groesst) { groesst = t; p.einheit = einheit; }
      }
      p.dauer = Math.max(1, Math.ceil(tage / kolonnen(p.gewerk)));
      delete p.tageJe;
    }
    const abschnittNr = (a) => parseInt(a.split(" BA").pop(), 10);
    // the packages of a spot and trade or work step (several Vergabeeinheiten may share a work step)
    const amOrt = new Map();
    for (const p of pakete.values()) if (!p.teil || !p.key.endsWith("|boden")) {
      const k = `${p.abschnitt}|${p.geschoss}|${p.gewerk}`;
      (amOrt.get(k) || amOrt.set(k, []).get(k)).push(p);
    }
    const get = (abschnitt, geschoss, gewerk) => amOrt.get(`${abschnitt}|${geschoss}|${gewerk}`) || [];
    // the slab packages of a spot by their part: "decke" = ceiling of the storey, "boden" = its floor
    const deckenTeil = new Map();
    for (const p of pakete.values()) if (p.teil) { const k = `${p.abschnitt}|${p.geschoss}|${p.teil}`; (deckenTeil.get(k) || deckenTeil.set(k, []).get(k)).push(p); }
    const decke = (abschnitt, geschoss) => (geschoss ? deckenTeil.get(`${abschnitt}|${geschoss}|decke`) || [] : []);
    const boden = (abschnitt, geschoss) => (geschoss ? deckenTeil.get(`${abschnitt}|${geschoss}|boden`) || [] : []);
    const nachbar = (p, d) => geschosse[p.gebaeude][p.gi + d]?.name || null;
    const bodenAndere = (p) => [...pakete.values()].filter((q) => q.teil === "boden" && q.gebaeude === p.gebaeude && q.geschoss === p.geschoss && q.abschnitt !== p.abschnitt);
    const TRAGEND = new Set([WAENDE, DECKEN]);
    const DACH = new Set(["Dach", "Dachabdichtung"]);  // the roof is sealed: the trade "Dach" or the work step "Dachabdichtung"

    // 3: predecessors on the same spot, with fallback through missing trades
    const folge = regelnVon(szenario.regeln, F.nach, F.darueber);
    // the packages of a work step on a spot; "the slab" of a storey: its ceiling part, and the floor part of the storey above
    const amOrtVon = (abschnitt, geschoss, vor, oben) => (vor === DECKEN ? [...boden(abschnitt, oben), ...decke(abschnitt, geschoss)] : get(abschnitt, geschoss, vor));
    const gebaeudeVon = new Map([...pakete.values()].map((p) => [p.abschnitt, p.gebaeude]));
    // a rule over storeys (Geschosse darüber, r.darueber = n): the predecessor's packages n storeys above in the same
    // section, else lower down to the storey above, the highest where the section has that step (its top slab);
    // null when there is none above (a storey the list does not know, the top storey): then the rule holds on the spot
    const darueberVon = (abschnitt, geschoss, vor, n) => {
      const liste = geschosse[gebaeudeVon.get(abschnitt)] || [], i = liste.findIndex((g) => g.name === geschoss);
      if (i < 0) return null;
      for (let d = Math.min(n, liste.length - 1 - i); d >= 1; d--) {
        const ps = amOrtVon(abschnitt, liste[i + d].name, vor, liste[i + d + 1]?.name || null);
        if (ps.length) return ps;
      }
      return null;
    };
    // The rules of a step as the sketch applies them (Geschosse darüber). A rule over storeys whose target lies above
    // gives its own link(s), besides the others (two such on one task: the one with fewer storeys). Where its target is
    // not found above (the top storey, a section with nothing above, the fallback through a missing step) it is void if
    // the step has a same-spot rule for the same predecessor; else it acts on the spot with its own type and lag (the
    // one with fewer storeys), before the same-spot rules. The same-spot rules apply in their order, as always.
    // Independent of the order of the rules; without rules over storeys exactly the plan of before.
    const regelnTeilen = (regeln, oben) => {
      const amOrt = new Set(regeln.filter((r) => !r.darueber).map((r) => r.vor));
      const hoch = regeln.filter((r) => r.darueber).sort((a, b) => a.darueber - b.darueber || (a.vor < b.vor ? -1 : a.vor > b.vor ? 1 : 0));
      const treffer = [], statt = [];
      for (const r of hoch) {
        const ps = oben(r);
        if (ps) treffer.push([r, ps]);
        else if (!amOrt.has(r.vor) && !statt.some((x) => x.vor === r.vor)) statt.push(r);
      }
      return { treffer, reihe: [...statt, ...regeln.filter((r) => !r.darueber)] };
    };
    const vorOrt = (abschnitt, geschoss, gewerk, gesehen = new Set(), oben = null, ersatz = false) => {
      const out = [], schon = new Set();
      const { treffer, reihe } = regelnTeilen(folge[gewerk] || [], (r) => (ersatz ? null : darueberVon(abschnitt, geschoss, r.vor, r.darueber)));
      for (const r of reihe) {
        if (gesehen.has(r.vor)) continue;
        gesehen.add(r.vor);
        const ps = amOrtVon(abschnitt, geschoss, r.vor, oben);
        if (ps.length) out.push(...ps.map((p) => [p, r]));
        else out.push(...vorOrt(abschnitt, geschoss, r.vor, gesehen, oben, true));
      }
      // the links to the storeys above after those on the spot (other tasks, so no link replaces another)
      for (const [r, ps] of treffer) for (const p of ps) if (!schon.has(p)) { schon.add(p); out.push([p, r]); }
      return out;
    };
    const EA0 = { typ: "EA", abstand: 0, einheit: "AT" };
    if (gl === "kg") {
      // rough: a cost group package follows the packages of its spot that hold the predecessors of its earliest work
      // step (only packages with an earlier earliest step, so no cycle); the Rohbau waits for the Rohbau below
      const ort = new Map();
      for (const p of pakete.values()) { const k = `${p.abschnitt}|${p.geschoss}`; (ort.get(k) || ort.set(k, []).get(k)).push(p); }
      const halter = (a, g, stufe, p) => (ort.get(`${a}|${g}`) || []).filter((q) => q !== p && q.rang < p.rang && q.stufen.includes(stufe));
      // a rule over storeys: the packages holding the step n storeys above in the section, else lower down (see
      // darueberVon); "the slab" of a storey as there: the packages with its ceiling part, and with the floor part above
      const imGeschoss = (p, d, stufe) => {
        const bei = (dd) => ort.get(`${p.abschnitt}|${nachbar(p, dd)}`) || [];
        return stufe === DECKEN
          ? [...bei(d).filter((q) => q.deckenTeile?.has("decke")), ...bei(d + 1).filter((q) => q.deckenTeile?.has("boden"))]
          : bei(d).filter((q) => q.stufen.includes(stufe));
      };
      const halterDarueber = (p, stufe, n) => {
        for (let d = Math.min(n, geschosse[p.gebaeude].length - 1 - p.gi); p.gi >= 0 && d >= 1; d--) {
          const qs = imGeschoss(p, d, stufe).filter((q) => q !== p);
          if (qs.length) return qs;
        }
        return null;
      };
      for (const p of pakete.values()) {
        const vor = new Map(), gesehen = new Set();
        const suchen = (stufe, ersatz = false) => {
          const { treffer, reihe } = regelnTeilen(folge[stufe] || [], (r) => (ersatz ? null : halterDarueber(p, r.vor, r.darueber)));
          for (const r of reihe) {
            if (gesehen.has(r.vor)) continue;
            gesehen.add(r.vor);
            const qs = halter(p.abschnitt, p.geschoss, r.vor, p);
            if (qs.length) { for (const q of qs) if (!vor.has(q)) vor.set(q, r); } else suchen(r.vor, true);
          }
          for (const [r, qs] of treffer) for (const q of qs) if (!vor.has(q)) vor.set(q, r);
        };
        suchen(p.stufen[0]);
        const unten = p.gi > 0 ? nachbar(p, -1) : null;
        if (unten && TRAGEND.has(p.stufen[0])) {
          for (const q of ort.get(`${p.abschnitt}|${unten}`) || []) if (TRAGEND.has(q.stufen[0]) && !vor.has(q)) vor.set(q, EA0);
        }
        p.vor = vor;
      }
    } else for (const p of pakete.values()) {
      // a floor slab is the ceiling of the storey below: it follows what a slab there would follow
      const ort = p.teil === "boden" ? nachbar(p, -1) : p.geschoss;
      const vor = new Map(vorOrt(p.abschnitt, ort, p.gewerk, new Set(), p.teil === "boden" ? p.geschoss : nachbar(p, 1)));
      const unten = p.teil === "boden" ? nachbar(p, -2) : p.gi > 0 ? nachbar(p, -1) : null;
      if (unten && TRAGEND.has(p.gewerk)) {
        // the structure below must be there: its slab, or else its walls
        const d = decke(p.abschnitt, unten), darunter = d.length ? d : get(p.abschnitt, unten, WAENDE);
        for (const q of darunter) if (!vor.has(q)) vor.set(q, EA0);
      }
      // what stands on a floor slab waits for it; a section without a floor slab of its own on this storey
      // stands on the slab of the other sections (one slab element across the cut, filed by its centre)
      const tragend = p.teil === "boden" || !TRAGEND.has(p.gewerk) ? []
        : boden(p.abschnitt, p.geschoss).length ? boden(p.abschnitt, p.geschoss) : bodenAndere(p);
      for (const q of tragend) if (!vor.has(q)) vor.set(q, EA0);
      if (p.teil === "boden") {
        if (!vor.size) {  // nothing below found on the spot: the storey below as such
          const d = decke(p.abschnitt, ort);
          for (const q of d.length ? d : get(p.abschnitt, ort, WAENDE)) vor.set(q, EA0);
        }
        // and the walls below in the sections it covers (those without a floor slab of their own)
        for (const q of pakete.values()) {
          if (q.gebaeude === p.gebaeude && q.abschnitt !== p.abschnitt && q.geschoss === ort && q.gewerk === WAENDE
              && !boden(q.abschnitt, p.geschoss).length && !vor.has(q)) vor.set(q, EA0);
        }
      }
      if (p.gewerk === "Trockenbau" || p.gewerk === "Innenputz") {  // the section's roof must be sealed (drywall, and the plaster as a wet trade)
        for (const q of pakete.values()) if (q.abschnitt === p.abschnitt && DACH.has(q.gewerk) && !vor.has(q)) vor.set(q, EA0);
      }
      if (p.gewerk === "Aufzug") {  // the lift is mounted in a dry shaft: the roof of every section of its building is sealed
        for (const q of pakete.values()) if (q.gebaeude === p.gebaeude && DACH.has(q.gewerk) && !vor.has(q)) vor.set(q, EA0);
      }
      if (p.gewerk === "Gründung") {  // the excavation is one element in one section: every foundation waits for all of it
        for (const q of pakete.values()) if (q.gebaeude === p.gebaeude && q.gewerk === "Erdarbeiten" && !vor.has(q)) vor.set(q, EA0);
      }
      p.vor = vor;
    }

    // 4: takt — each trade's packages in order, crews as parallel lanes (resource links); with Vergabeeinheiten
    // each Vergabeeinheit of a work step has crews of its own
    const proGewerk = {};
    for (const p of pakete.values()) (proGewerk[p.ve ? `${p.gewerk}|${p.ve}` : p.gewerk] ||= []).push(p);
    for (const [bahn, liste] of Object.entries(proGewerk)) {
      const g = liste[0].gewerk;
      // takt order: "geschossweise" = all sections of a storey, then the next storey up;
      // "abschnittsweise" = one section through all storeys, then the next section
      const nachAbschnitt = szenario.reihenfolge === "abschnittsweise";
      const stufe = (p) => p.gi - (p.teil === "boden" ? 0.5 : 0);  // a floor slab is built with the storey below
      liste.sort((a, b) => gebaeudeIndex[a.gebaeude] - gebaeudeIndex[b.gebaeude]
        || (nachAbschnitt ? abschnittNr(a.abschnitt) - abschnittNr(b.abschnitt) || stufe(a) - stufe(b)
                          : stufe(a) - stufe(b) || abschnittNr(a.abschnitt) - abschnittNr(b.abschnitt)));
      const c = kolonnen(g);
      liste.forEach((p, i) => { p.kolonneVor = i >= c ? liste[i - c] : null; });
    }

    // 5: tasks in outline order (section › storey › trade), with the user's changes applied
    const alle = [...pakete.values()].sort((a, b) => a.gebaeude.localeCompare(b.gebaeude)
      || abschnittNr(a.abschnitt) - abschnittNr(b.abschnitt) || a.gi - b.gi
      || (gl === "gewerk" ? reihenfolgeGewerk.indexOf(a.gewerk) - reihenfolgeGewerk.indexOf(b.gewerk)
        : (a.rang ?? F.rang(a.gewerk)) - (b.rang ?? F.rang(b.gewerk)) || String(a.kg || a.ve || "").localeCompare(String(b.kg || b.ve || ""), "de", { numeric: true }))
      || (a.teil === "boden" ? -1 : b.teil === "boden" ? 1 : 0));
    const zusatz = zusatzVon(szenario.zusatz);
    bekannt = new Set([...pakete.keys(), ...zusatz.map((e) => `zusatz|${e.id}`)]);
    // a work step done by several Vergabeeinheiten names its Vergabeeinheit: "Haustechnik Endmontage (Elektrische Anlagen) EG …"
    const veJeSchritt = new Map();
    for (const p of pakete.values()) if (p.ve) (veJeSchritt.get(p.gewerk) || veJeSchritt.set(p.gewerk, new Set()).get(p.gewerk)).add(p.ve);
    const vorgaenge = alle.map((p, i) => {
      const v = aufgabe(p, i, [...p.vor].map(([q, r]) => linkVon({ von: q.key, ...r }, "logik")));
      const fortschritt = v.fortschritt;
      const wer = p.ve && veJeSchritt.get(p.gewerk).size > 1 ? ` (${veKurz(p.ve)})` : "";
      return {
        ...v,
        name: `${p.gewerk}${wer} ${p.geschoss} ${p.abschnitt}${p.teil === "boden" ? " (Decke darunter)" : ""}`, gewerk: p.gewerk, gruppe: p.gruppe,
        ...(p.ve ? { ve: p.ve } : {}), ...(p.kg ? { kg: p.kg, stufen: p.stufen } : {}),
        abschnitt: p.abschnitt, gebaeude: p.gebaeude, geschoss: p.geschoss, geschossIndex: p.gi, ...(p.teil ? { teil: p.teil } : {}),
        lose: lose_(losVon, p),  // Lose of the task's elements (bauablauf-plan/1, for LV-Studio's Vergabeterminplan)
        menge: p.menge, elemente: p.elemente, ...(p.anteile ? { anteile: p.anteile } : {}),
        // progress by quantity, in the main unit: "640 von 1.006 m²"
        einheit: p.einheit, mengeGesamt: Math.round(p.menge[p.einheit] * 100) / 100,
        mengeIst: Math.round(p.menge[p.einheit] * fortschritt) / 100,
      };
    });
    vorgaenge.push(...zusatzVorgaenge(zusatz, vorgaenge, aufgabe, linkVon));
    // by Vergabeeinheit, a Zusatzvorgang is awarded with its trade (the scaffold: Gerüstarbeiten)
    if (gl === "vergabe") for (const v of vorgaenge) if (v.zusatz) v.ve = v.gewerk || KG_OHNE;
    for (const v of vorgaenge) delete v._eigene;
    return { vorgaenge, gl, ohneVorgang: [] };
  }

  /**
   * An own schedule (szenario.eigen: the model's IfcWorkSchedule, or later an imported one): its tasks keep their key
   * (the file's task id), duration and links; summary tasks give the outline (pfad) and pass their links on to the
   * tasks below them. A task's trade, Vergabeeinheit, storey and section: the ones most of its elements have; a task
   * without elements keeps the trade the file names. An element named by two tasks stays in the first; elements in no
   * task are reported (ohneVorgang), not planned.
   */
  function eigeneVorgaenge() {
    const F = faecher(analyse, { ...szenario, gliederung: null }), gl = F.gliederung;
    const schritt = new Map(F.schritte.map((x) => [x.name, x.gruppe]));
    const liste = eigen.vorgaenge, nachId = new Map(liste.map((v) => [String(v.id), v]));
    const kinder = new Map();
    for (const v of liste) if (v.eltern != null && nachId.has(String(v.eltern))) (kinder.get(String(v.eltern)) || kinder.set(String(v.eltern), []).get(String(v.eltern))).push(v);
    const blatt = (v) => !kinder.get(String(v.id))?.length;
    const blaetter = (id, out = [], gesehen = new Set()) => {
      const v = nachId.get(String(id));
      if (!v || gesehen.has(v)) return out;
      gesehen.add(v);
      if (blatt(v)) out.push(v); else for (const k of kinder.get(String(v.id))) blaetter(k.id, out, gesehen);
      return out;
    };
    const ahnen = (v) => { const out = []; for (let e = nachId.get(String(v.eltern)); e && !out.includes(e); e = nachId.get(String(e.eltern))) out.unshift(e); return out; };
    // one summary task over everything (the project) is not a level of the outline: the table has the project row
    const wurzeln = liste.filter((v) => v.eltern == null || !nachId.has(String(v.eltern)));
    const ueber = wurzeln.length === 1 && !blatt(wurzeln[0]) ? wurzeln[0] : null;
    const mehrheit = (werte) => { const n = new Map(); for (const w of werte) n.set(w, (n.get(w) || 0) + 1); let best = null, m = 0; for (const [w, k] of n) if (k > m) { best = w; m = k; } return best; };
    const vergeben = new Set(), elementNach = new Map(analyse.elemente.map((el) => [el.id, el]));
    const tasks = liste.filter(blatt);
    bekannt = new Set(tasks.map((v) => String(v.id)));
    const out = tasks.map((v, i) => {
      const els = (Array.isArray(v.elemente) ? v.elemente : []).map((id) => elementNach.get(id)).filter((el) => el && !vergeben.has(el.id) && vergeben.add(el.id));
      const faecherJe = els.map((el) => F.fach(el));
      const paar = mehrheit(faecherJe.map((f) => `${f.gewerk}${f.ve || ""}`));
      const [gewerk, ve] = paar != null ? paar.split("") : [String(v.gewerk || ""), gl === "vergabe" ? String(v.gewerk || "") || KG_OHNE : ""];
      const gb = mehrheit(els.map((el) => el.gebaeude)) || "", geschoss = mehrheit(els.filter((el) => el.gebaeude === gb).map((el) => el.geschoss)) || "";
      const abschnitt = mehrheit(els.map((el) => abschnittVon(el, gebaeude[el.gebaeude], optionen[el.gebaeude]))) || "";
      const menge = {}, tageJe = {};
      for (const el of els) { menge[el.einheit] = (menge[el.einheit] || 0) + el.menge; tageJe[el.einheit] = (tageJe[el.einheit] || 0) + F.tage(el); }
      const einheit = Object.entries(tageJe).sort((x, y) => y[1] - x[1])[0]?.[0] || "";
      const p = { key: String(v.id), dauer: Math.max(1, Math.round(+v.dauer) || 1), gewerk, elemente: els.map((el) => el.id) };
      const logik = [], von = new Set();
      for (const quelle of [...ahnen(v), v]) for (const l of Array.isArray(quelle.vor) ? quelle.vor : []) {
        for (const q of blaetter(l.von)) if (q !== v && !von.has(String(q.id))) { von.add(String(q.id)); logik.push(linkVon({ ...l, von: String(q.id) }, "logik")); }
      }
      const task = aufgabe(p, i, logik), fortschritt = task.fortschritt;
      return {
        ...task, name: String(v.name || v.id), nr: String(v.nr || ""), gewerk, gruppe: schritt.get(gewerk) || gruppe[gewerk] || "",
        ...(gl === "vergabe" ? { ve } : {}), abschnitt, gebaeude: gb, geschoss, geschossIndex: geschoss ? geschossIndex(gb, geschoss) : -1,
        pfad: ahnen(v).filter((e) => e !== ueber).map((e) => String(e.name || e.id)), datei: { start: v.start || null, ende: v.ende || null },
        lose: lose_(losVon, p), menge, elemente: p.elemente, einheit,
        mengeGesamt: einheit ? Math.round(menge[einheit] * 100) / 100 : 0, mengeIst: einheit ? Math.round(menge[einheit] * fortschritt) / 100 : 0,
      };
    });
    for (const v of out) delete v._eigene;
    return { vorgaenge: out, gl, ohneVorgang: analyse.elemente.filter((el) => !vergeben.has(el.id)).map((el) => el.id) };
  }
  const kal = erzeugeKalender(kalender);
  const statusdatum = /^\d{4}-\d{2}-\d{2}$/.test(szenario.statusdatum || "") ? szenario.statusdatum : null;
  terminieren(vorgaenge, szenario.start, kal, { statusdatum });
  for (const v of vorgaenge) if (v.spanne) v.dauerBerechnet = v.dauer;
  const nachSchluessel = new Map(vorgaenge.map((v) => [v.schluessel, v]));
  for (const v of vorgaenge) v.vor = v.links.map((l) => nachSchluessel.get(l.von).id);

  // Summary: duration, peak of parallel work
  const letzter = Math.max(...vorgaenge.map((v) => v.tagEnde));
  const parallel = new Array(letzter + 1).fill(0);
  for (const v of vorgaenge) for (let t = v.tagAnfang; t <= v.tagEnde; t++) parallel[t]++;
  return {
    format: "bauablauf-plan/1",
    projekt: analyse.projekt,
    gliederung: gl,
    // the point of the IFC that is (0, 0, 0) here: element coordinates (task field anteile) + ursprung = IFC coordinates
    ursprung: Array.isArray(analyse.ursprung) ? analyse.ursprung : [0, 0, 0],
    quelle: eigen ? "eigen" : "skizze",
    ...(eigen ? { eigen: { name: String(eigen.name || ""), herkunft: String(eigen.herkunft || "") } } : {}),
    ohneVorgang,  // elements in no task (an own schedule that leaves some out); [] for the sketch
    szenario: { ...szenario, optionen: Object.fromEntries(Object.entries(optionen).map(([k, o]) => [k, o.id])),
                schnitte: Object.fromEntries(Object.entries(optionen).map(([k, o]) => [k, o.schnitte])) },
    start: szenario.start,
    statusdatum,
    ende: kal.zuDatum(szenario.start, letzter),
    arbeitstage: letzter + 1,
    // calendar weeks from the first to the last working day, so holidays and closures count
    wochen: Math.ceil(((new Date(kal.zuDatum(szenario.start, letzter)) - new Date(kal.zuDatum(szenario.start, 0))) / 864e5 + 1) / 7),
    kalender: { bundesland: kal.bundesland, schliesszeiten: kal.schliesszeiten },
    freieTage: kal.freieTage(szenario.start, kal.zuDatum(szenario.start, letzter + 30)),
    abschnitte: [...new Set(vorgaenge.map((v) => v.abschnitt).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de", { numeric: true })),
    spitzeParallel: Math.max(...parallel),
    kritisch: vorgaenge.filter((v) => v.kritisch).length,
    vorgaenge,
  };
}

// --- Tasks without building elements (Zusatzvorgänge) ------------------------------------

const ROHBAU = new Set(["Gründung", WAENDE, DECKEN]);

/** The scenario's list of Zusatzvorgänge, checked; missing (undefined, null) = ZUSATZ_STANDARD. */
export function zusatzVon(liste) {
  const roh = Array.isArray(liste) ? liste : ZUSATZ_STANDARD;
  const ids = new Set();
  return roh.filter((e) => e && /^[\w-]+$/.test(e.id || "") && ZUSATZ_ANKER.test(e.anker || "") && !ids.has(e.id) && ids.add(e.id))
    .map((e) => ({ id: e.id, name: String(e.name || e.id), gewerk: String(e.gewerk || ""), dauer: Math.max(1, Math.round(+e.dauer) || 1),
                   anker: e.anker, oz: (Array.isArray(e.oz) ? e.oz : []).map(String).filter(Boolean), ...(e.aus ? { aus: true } : {}) }));
}

/**
 * The Zusatzvorgänge as tasks, after the element tasks. Their anchor links into the element tasks
 * are added here ("start": into the tasks without predecessors; "vor:…": into the first tasks of
 * those trades), unless the user set a task's predecessors by hand. An entry whose anchor finds no
 * task (e.g. no façade: no scaffold) is left out, and so is a "zwischen" whose ends are missing.
 */
function zusatzVorgaenge(liste, elemente, aufgabe, linkVon) {
  const aktiv = liste.filter((e) => !e.aus), out = [], nachId = new Map();
  const ea = (v) => linkVon({ von: v.schluessel }, "logik");
  const neu = (e, logik) => {
    const p = { key: `zusatz|${e.id}`, dauer: e.dauer, gewerk: e.gewerk, elemente: [] };
    const v = { ...aufgabe(p, 0, logik), name: e.name, gewerk: e.gewerk, gruppe: "", abschnitt: "", gebaeude: "", geschoss: "", geschossIndex: -1,
      zusatz: e.id, oz: e.oz, lose: [...new Set(e.oz.map((oz) => oz.split(".")[0]))].sort((a, b) => a.localeCompare(b, "de", { numeric: true })),
      menge: {}, elemente: [], einheit: "", mengeGesamt: 0, mengeIst: 0 };
    out.push(v); nachId.set(e.id, v);
    return v;
  };
  const davor = (v, ziele) => { for (const z of ziele) if (!z._eigene && !z.links.some((l) => l.von === v.schluessel)) z.links.push({ ...ea(v), art: "zusatz" }); };
  // "vor:A,B" / "nach:A,B": the first trade of the list that has tasks in this plan (a trade or work step; by
  // cost group, the packages that hold that work step)
  const hat = (v, g) => v.gewerk === g || !!v.stufen?.includes(g);
  const gewerkVon = (anker) => anker.slice(anker.indexOf(":") + 1).split(",").map((s) => s.trim()).find((g) => elemente.some((v) => hat(v, g)));
  const quellen = elemente.filter((v) => !v.links.length);
  for (const e of aktiv.filter((x) => x.anker === "start")) davor(neu(e, []), quellen);
  for (const e of aktiv.filter((x) => /^(vor|nach):/.test(x.anker))) {
    const g = gewerkVon(e.anker), ziele = elemente.filter((v) => hat(v, g));
    if (!ziele.length) continue;
    const schl = new Set(ziele.map((v) => v.schluessel));
    if (e.anker.startsWith("vor:")) {
      // after the Rohbau of the top storey of every section these trades work in
      const vor = [];
      for (const a of new Set(ziele.map((v) => v.abschnitt))) {
        const rohbau = elemente.filter((v) => v.abschnitt === a && [...ROHBAU].some((r) => hat(v, r)));
        const oben = Math.max(...rohbau.map((v) => v.geschossIndex));
        vor.push(...rohbau.filter((v) => v.geschossIndex === oben));
      }
      davor(neu(e, [...new Set(vor)].map(ea)), ziele.filter((v) => !v.links.some((l) => schl.has(l.von))));
    } else {
      neu(e, ziele.filter((v) => !ziele.some((w) => w.links.some((l) => l.von === v.schluessel))).map(ea));
    }
  }
  // "mit:A": alongside trade A, from the end of its lowest storey to e.dauer after its top storey (per section)
  for (const e of aktiv.filter((x) => x.anker.startsWith("mit:"))) {
    const g = gewerkVon(e.anker), ziele = elemente.filter((v) => hat(v, g));
    if (!ziele.length) continue;
    // one that opens a span ("zwischen:<id>,<end>") only where the span's end is in the plan: no façade, no scaffold
    const offen = aktiv.find((x) => x.anker.startsWith(`zwischen:${e.id},`));
    if (offen && !nachId.has(offen.anker.split(",")[1])) continue;
    const unten = Math.min(...ziele.map((v) => v.geschossIndex)), oben = [];
    for (const a of new Set(ziele.map((v) => v.abschnitt))) {
      const hier = ziele.filter((v) => v.abschnitt === a), gi = Math.max(...hier.map((v) => v.geschossIndex));
      oben.push(...hier.filter((v) => v.geschossIndex === gi));
    }
    const v = neu(e, ziele.filter((x) => x.geschossIndex === unten).map(ea));
    for (const o of oben) v.links.push({ von: o.schluessel, typ: "EE", abstand: e.dauer, art: "spanne" });
    v.spanne = true;
  }
  for (const e of aktiv.filter((x) => x.anker.startsWith("zwischen:"))) {
    const [a, b] = e.anker.slice(9).split(",").map((s) => nachId.get(s));
    if (!a || !b) continue;
    const v = neu(e, []);
    v.links = [ea(a), { von: b.schluessel, typ: "AE", abstand: -1, art: "spanne" }];  // finishes the day before b starts
    v.spanne = true;
  }
  for (const e of aktiv.filter((x) => x.anker === "ende")) {
    const alle = [...elemente, ...out], gefolgt = new Set(alle.flatMap((v) => v.links.filter((l) => l.art !== "spanne").map((l) => l.von)));
    neu(e, alle.filter((v) => !gefolgt.has(v.schluessel)).map(ea));
  }
  // in the order of the list, numbered after the element tasks
  out.sort((x, y) => aktiv.findIndex((e) => e.id === x.zusatz) - aktiv.findIndex((e) => e.id === y.zusatz));
  out.forEach((v, i) => { v.id = `V${String(elemente.length + i + 1).padStart(3, "0")}`; });
  return out;
}

// --- Rules: the trade sequence as an editable table ---------------------------------------

/**
 * The trade sequence: per trade its predecessors [{vor, typ, abstand, einheit, darueber?}], on the same spot, or with
 * darueber = n on the storey n above in the same section (at most the highest storey of the section that has the
 * predecessor; Geschosse darüber). regeln = the user's overrides {gewerk: [...] | []}; a trade without an override
 * keeps NACH (finish-start, no lag, but the drying gaps of STANDARD_ABSTAENDE) and its rules over storeys (DARUEBER,
 * finish-start, no lag). einheit "AT" = working days, "KT" = calendar days (drying, curing).
 */
export function regelnVon(regeln = {}, basis = NACH, darueber = DARUEBER) {
  const out = {};
  for (const g of new Set([...Object.keys(basis), ...Object.keys(darueber || {}), ...Object.keys(regeln || {})])) {
    out[g] = Array.isArray(regeln?.[g])
      ? regeln[g].filter((r) => r && r.vor).map((r) => {
          const n = Math.round(+r.darueber || 0);
          return { vor: r.vor, typ: LINK_TYPEN.includes(r.typ) ? r.typ : "EA", abstand: Math.round(+r.abstand || 0),
                   einheit: r.einheit === "KT" ? "KT" : "AT", ...(n >= 1 ? { darueber: n } : {}) };
        }).filter((r, i, l) => l.findIndex((x) => JSON.stringify(x) === JSON.stringify(r)) === i)  // equal rules are one (the first)
      : [...(basis[g] || []).map((vor) => ({ vor, typ: "EA", abstand: STANDARD_ABSTAENDE[g]?.[vor]?.abstand ?? 0,
            einheit: STANDARD_ABSTAENDE[g]?.[vor]?.einheit ?? "AT" })),
         ...Object.entries(darueber?.[g] || {}).map(([vor, n]) => ({ vor, typ: "EA", abstand: 0, einheit: "AT", darueber: n }))];
  }
  return out;
}

// --- Scheduling (critical path method), like MS Project -----------------------------------

export const LINK_TYPEN = ["EA", "AA", "EE", "AE"];  // Ende-Anfang, Anfang-Anfang, Ende-Ende, Anfang-Ende

/** Working day of a date, counted from the start (kalender: settings or erzeugeKalender()). */
export function datumZuArbeitstag(start, datum, kalender = STANDARD_KALENDER) {
  return (kalender.zuTag ? kalender : erzeugeKalender(kalender)).zuTag(start, datum);
}
/** Date of a working day, counted from the start. */
export function arbeitstagZuDatum(start, tag, kalender = STANDARD_KALENDER) {
  return (kalender.zuDatum ? kalender : erzeugeKalender(kalender)).zuDatum(start, tag);
}

/**
 * Forward and backward pass over working days. Each task: {schluessel, dauer, links:
 * [{von, typ: EA|AA|EE|AE, abstand}], nichtVor?: "YYYY-MM-DD"} and, optionally, actuals:
 * istAnfang, istEnde ("YYYY-MM-DD"), rest (remaining working days), fortschritt (%).
 * Adds tagAnfang/tagEnde, spaetAnfang/spaetEnde, puffer (total float, working days), kritisch,
 * start, ende, stand ("fertig" | "laufend" | "offen"), dauerAktuell (working days from start
 * to finish) and restDauer.
 *
 * Actuals, as in MS Project:
 *  - finished (Ist-Ende or 100 %): fixed to the actual dates; the predecessors do not move it
 *    and it holds no float (never critical).
 *  - started (Ist-Anfang or % > 0): the actual start is kept ("progress override": the start
 *    links no longer apply, finish links EE/AE still do). Without a status date it runs its
 *    duration from the actual start; with one, its remaining work (rest, else duration × (1 − %))
 *    starts on the first working day after the status date.
 *  - not started: by logic as before; with a status date not before the day after it.
 * The status date is the day at whose end the actuals were taken: work up to and including it
 * is actual, so the project end and the critical path follow from the remaining work.
 */
export function terminieren(vorgaenge, start, kalender = STANDARD_KALENDER, { statusdatum = null } = {}) {
  const kal = kalender.zuTag ? kalender : erzeugeKalender(kalender);
  const nach = new Map(vorgaenge.map((v) => [v.schluessel, v]));
  for (const v of vorgaenge) v._nf = [];
  for (const v of vorgaenge) for (const l of v.links) { const p = nach.get(l.von); if (p) p._nf.push({ v, l }); }
  // topological order (Kahn); a cycle is reported with its tasks
  const offen = new Map(vorgaenge.map((v) => [v, v.links.filter((l) => nach.has(l.von)).length]));
  const reihe = [], bereit = vorgaenge.filter((v) => offen.get(v) === 0);
  while (bereit.length) {
    const v = bereit.shift();
    reihe.push(v);
    for (const { v: n } of v._nf) { offen.set(n, offen.get(n) - 1); if (offen.get(n) === 0) bereit.push(n); }
  }
  if (reihe.length !== vorgaenge.length) {
    const im = vorgaenge.filter((v) => offen.get(v) > 0).slice(0, 4).map((v) => v.name || v.schluessel);
    // the message can be translated by the user interface: schluessel + werte
    throw Object.assign(new Error(`Zyklus in den Vorgängern: ${im.join(", ")} …`), { schluessel: "fehler.zyklus", werte: [im.join(", ")] });
  }
  const tag = (iso) => kal.zuTag(start, iso);
  const tagBis = (iso) => Math.max(0, tag(plusTage(iso, 1)) - 1);  // last working day on or before a date
  // first working day after the status date: where the remaining work may start
  const tagStatus = statusdatum ? tag(plusTage(statusdatum, 1)) : null;
  for (const v of reihe) {
    const fortschritt = +v.fortschritt || 0;
    v.stand = v.istEnde || fortschritt >= 100 ? "fertig" : v.istAnfang || fortschritt > 0 ? "laufend" : "offen";
    let bisSpanne = null;
    if (v.spanne) {  // a span: from its start links to its "spanne" links — AE: the day before that task starts
      let a0 = 0;      // (scaffold standing), EE: `abstand` days after that task ends (scaffold rising with the Rohbau)
      for (const l of v.links) {
        const p = nach.get(l.von);
        if (!p) continue;
        if (l.art === "spanne") bisSpanne = Math.max(bisSpanne ?? -Infinity, (l.typ === "EE" ? p.tagEnde : p.tagAnfang) + (l.abstand ?? -1));
        else a0 = Math.max(a0, p.tagEnde + 1 + (l.abstand || 0));
      }
      if (bisSpanne != null) v.dauer = Math.max(1, bisSpanne - a0 + 1);
    }
    // logic: earliest start (all links) and earliest finish (finish links only)
    let fa = v.nichtVor ? tag(v.nichtVor) : 0, fe = 0;
    for (const l of v.links) {
      const p = nach.get(l.von);
      if (!p) continue;
      const typ = l.typ || "EA";
      // a lag in calendar days (KT) becomes the working days it spans at this point of the calendar
      const a = l.einheit === "KT" ? kalenderAbstand(kal, start, typ, p, l.abstand || 0) : l.abstand || 0;
      l._aw = a;
      fa = Math.max(fa, { EA: p.tagEnde + 1 + a, AA: p.tagAnfang + a, EE: p.tagEnde + a - v.dauer + 1,
                          AE: p.tagAnfang + a - v.dauer + 1 }[typ]);
      if (typ === "EE") fe = Math.max(fe, p.tagEnde + a);
      if (typ === "AE") fe = Math.max(fe, p.tagAnfang + a);
    }
    fa = Math.max(0, fa);
    if (v.stand === "fertig") {
      let e = v.istEnde ? tagBis(v.istEnde) : (v.istAnfang ? tag(v.istAnfang) : fa) + v.dauer - 1;
      if (!v.istEnde && tagStatus !== null && e >= tagStatus) e = tagStatus - 1;  // done means: by the status date
      const a = v.istAnfang ? tag(v.istAnfang) : Math.max(0, e - v.dauer + 1);
      v.tagAnfang = Math.max(0, Math.min(a, e)); v.tagEnde = Math.max(v.tagAnfang, e); v.restDauer = 0;
    } else if (v.stand === "laufend") {
      const a = v.istAnfang ? tag(v.istAnfang) : tagStatus !== null ? Math.max(0, Math.min(fa, tagStatus - 1)) : fa;
      const rest = v.rest != null ? Math.max(1, Math.round(v.rest)) : Math.max(1, Math.round(v.dauer * (1 - fortschritt / 100)));
      const e = tagStatus !== null ? Math.max(tagStatus, a) + rest - 1 : a + v.dauer - 1;
      v.tagAnfang = a; v.tagEnde = Math.max(e, fe);
      v.restDauer = tagStatus !== null ? v.tagEnde - Math.max(tagStatus, a) + 1 : Math.max(1, Math.round(v.dauer * (1 - fortschritt / 100)));
      if (tagStatus !== null) v._weiter = Math.max(tagStatus, a);  // MS Project "Resume": the remaining work starts here
    } else {
      if (tagStatus !== null) fa = Math.max(fa, tagStatus);  // nothing happens in the past any more
      v.tagAnfang = fa; v.tagEnde = bisSpanne != null ? Math.max(fa, bisSpanne) : fa + v.dauer - 1; v.restDauer = v.tagEnde - fa + 1;
    }
    v.dauerAktuell = v.tagEnde - v.tagAnfang + 1;
  }
  const ende = Math.max(...vorgaenge.map((v) => v.tagEnde));
  for (const v of [...reihe].reverse()) {
    const d = v.dauerAktuell;
    if (v.stand === "fertig") {  // done: no float, and it no longer limits its predecessors
      v.spaetAnfang = v.tagAnfang; v.spaetEnde = v.tagEnde; v.puffer = 0; v.kritisch = false;
      continue;
    }
    let se = ende;
    for (const { v: n, l } of v._nf) {
      const typ = l.typ || "EA";
      if (n.stand === "fertig" || (n.stand === "laufend" && (typ === "EA" || typ === "AA"))) continue;  // its start is history
      const a = l._aw ?? l.abstand ?? 0;
      se = Math.min(se, { EA: n.spaetAnfang - 1 - a, AA: n.spaetAnfang - a + d - 1, EE: n.spaetEnde - a,
                          AE: n.spaetEnde - a + d - 1 }[typ]);
    }
    v.spaetEnde = se;
    v.spaetAnfang = se - d + 1;
    v.puffer = se - v.tagEnde;
    v.kritisch = v.puffer <= 0;
  }
  for (const v of vorgaenge) {
    // an actual date is shown as entered, even on a day off
    v.start = v.istAnfang && v.stand !== "offen" ? v.istAnfang : kal.zuDatum(start, v.tagAnfang);
    v.ende = v.istEnde && v.stand === "fertig" ? v.istEnde : kal.zuDatum(start, v.tagEnde);
    v.weiter = v._weiter != null ? kal.zuDatum(start, v._weiter) : null;
    for (const l of v.links) { if (l.einheit === "KT") l.abstandAT = l._aw; delete l._aw; }
    delete v._nf; delete v._weiter;
  }
  return vorgaenge;
}

/** working days a lag of `kt` calendar days spans after (EA, EE) or from (AA, AE) a predecessor */
function kalenderAbstand(kal, start, typ, p, kt) {
  const tag = (iso) => kal.zuTag(start, iso), tagBis = (iso) => Math.max(0, tag(plusTage(iso, 1)) - 1);
  if (typ === "EA") return tag(plusTage(kal.zuDatum(start, p.tagEnde), 1 + kt)) - (p.tagEnde + 1);
  if (typ === "AA") return tag(plusTage(kal.zuDatum(start, p.tagAnfang), kt)) - p.tagAnfang;
  if (typ === "EE") return tagBis(plusTage(kal.zuDatum(start, p.tagEnde), kt)) - p.tagEnde;
  return tagBis(plusTage(kal.zuDatum(start, p.tagAnfang), kt)) - p.tagAnfang;  // AE
}

/**
 * Variance of a task against a baseline entry {start, ende, dauer}: Anfangs-, End- and
 * Dauerabweichung in working days (positive = later or longer) and a traffic light:
 * "fertig"; "verspaetet" = really behind: running and finishing later, or due by the status date
 * (should have started or finished) and not; "verschoben" = not due yet, but the forecast lies
 * later than the baseline (knock-on from late predecessors, nothing to chase on site yet);
 * "voraus" (finishes earlier), "plan" (on time). tagBei(iso) = working day of a date.
 */
export function abweichung(v, basis, tagBei, statusdatum = null) {
  if (!basis) return { anfang: null, ende: null, dauer: null, ampel: v.stand === "fertig" ? "fertig" : null };
  const anfang = tagBei(v.start) - tagBei(basis.start);
  const ende = tagBei(v.ende) - tagBei(basis.ende);
  const dauer = (v.dauerAktuell ?? v.dauer) - (basis.dauer || 0);
  const faellig = statusdatum && ((v.stand === "offen" && basis.start <= statusdatum) || basis.ende <= statusdatum);
  const ampel = v.stand === "fertig" ? "fertig"
    : faellig || (v.stand !== "offen" && ende > 0) ? "verspaetet"
    : ende > 0 ? "verschoben"
    : ende < 0 ? "voraus" : "plan";
  return { anfang, ende, dauer, ampel };
}

// --- MS Project XML (MSPDI), readable by ProjectLibre, GanttProject, MS Project ---------------

const MSP_TYP = { EA: 1, AA: 3, EE: 0, AE: 2 };  // MSPDI: 0 FF, 1 FS, 2 SF, 3 SS

export function msProjectXml(plan) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const zeilen = [];
  let uid = 1;
  zeilen.push(`<Task><UID>0</UID><ID>0</ID><Name>${esc(plan.projekt)}</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>`);
  const uids = new Map();
  // the sections, then the tasks without elements (Zusatzvorgänge) as a group of their own
  const gruppen = [...plan.abschnitte.map((a) => [a, a]), ...(plan.vorgaenge.some((v) => !v.abschnitt) ? [["", "Zusatzvorgänge"]] : [])];
  for (const [a, gruppenName] of gruppen) {
    const u = uid++;
    const teil = plan.vorgaenge.filter((v) => (v.abschnitt || "") === a);
    const s = teil.reduce((m, v) => (v.start < m ? v.start : m), "9999");
    const e = teil.reduce((m, v) => (v.ende > m ? v.ende : m), "");
    zeilen.push(`<Task><UID>${u}</UID><ID>${u}</ID><Name>${esc(gruppenName)}</Name><OutlineLevel>1</OutlineLevel><Summary>1</Summary>`
      + `<Start>${s}T08:00:00</Start><Finish>${e}T17:00:00</Finish></Task>`);
    for (const v of teil) uids.set(v.schluessel, uid++);
    for (const v of teil) {
      const einschr = v.nichtVor ? `<ConstraintType>4</ConstraintType><ConstraintDate>${v.nichtVor}T08:00:00</ConstraintDate>` : "";
      // actuals: done = the actual span; started = actual part (duration × %) + remaining work
      const stand = v.stand || "offen", h = (tage) => `PT${Math.max(0, Math.round(tage)) * 8}H0M0S`;
      const rest = stand === "fertig" ? 0 : (v.restDauer ?? v.dauer);
      const istDauer = stand === "fertig" ? (v.dauerAktuell ?? v.dauer) : stand === "laufend" ? Math.round(v.dauer * (v.fortschritt || 0) / 100) : 0;
      const dauer = stand === "offen" ? v.dauer : istDauer + rest;
      const ist = (stand !== "offen" ? `<ActualStart>${v.start}T08:00:00</ActualStart>` : "")
        + (stand === "fertig" ? `<ActualFinish>${v.ende}T17:00:00</ActualFinish>` : "")
        + (stand !== "offen" ? `<ActualDuration>${h(istDauer)}</ActualDuration>` : "") + `<RemainingDuration>${h(rest)}</RemainingDuration>`;
      const pause = stand === "laufend" && v.weiter && plan.statusdatum ? `<Stop>${plan.statusdatum}T17:00:00</Stop><Resume>${v.weiter}T08:00:00</Resume>` : "";
      zeilen.push(`<Task><UID>${uids.get(v.schluessel)}</UID><ID>${uids.get(v.schluessel)}</ID><Name>${esc(v.name)}</Name>`
        + `<OutlineLevel>2</OutlineLevel><Start>${v.start}T08:00:00</Start><Finish>${v.ende}T17:00:00</Finish>`
        + `<Duration>${h(dauer)}</Duration><DurationFormat>7</DurationFormat>${pause}<Manual>0</Manual>`
        + `<Critical>${v.kritisch ? 1 : 0}</Critical><PercentComplete>${Math.round(v.fortschritt || 0)}</PercentComplete>${ist}`
        + `<TotalSlack>${(v.puffer || 0) * 4800}</TotalSlack>${einschr}`
        + `<Notes>bauablauf:${esc(v.schluessel)} · ${esc(v.gewerk)} · ${v.elemente.length} Bauteile</Notes>__PREDS_${v.id}__</Task>`);
    }
  }
  let xml = zeilen.join("\n");
  // predecessors may sit in another section, so their UIDs are only known now
  for (const v of plan.vorgaenge) {
    const preds = (v.links || []).map((l) => `<PredecessorLink><PredecessorUID>${uids.get(l.von)}</PredecessorUID>`
      + `<Type>${MSP_TYP[l.typ || "EA"]}</Type>${l.einheit === "KT" ? `<LinkLag>${(l.abstand || 0) * 14400}</LinkLag><LagFormat>8</LagFormat>`
        : `<LinkLag>${(l.abstand || 0) * 4800}</LinkLag><LagFormat>7</LagFormat>`}</PredecessorLink>`).join("");
    xml = xml.replace(`__PREDS_${v.id}__`, preds);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
<Name>${esc(plan.projekt)}</Name><Title>${esc(plan.projekt)}</Title>
<StartDate>${plan.start}T08:00:00</StartDate><FinishDate>${plan.ende}T17:00:00</FinishDate>${plan.statusdatum ? `<StatusDate>${plan.statusdatum}T17:00:00</StatusDate>` : ""}<CalendarUID>1</CalendarUID>
<MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>2400</MinutesPerWeek><DaysPerMonth>20</DaysPerMonth>
${kalenderXml(plan, esc)}
<Tasks>
${xml}
</Tasks>
</Project>
`;
}

/** The project calendar: Mon–Fri 8–12 and 13–17, holidays and closures as exceptions
 *  (non-working WeekDay entries with a time period, as MS Project and ProjectLibre read them). */
function kalenderXml(plan, esc) {
  const k = plan.kalender || STANDARD_KALENDER;
  const zeiten = `<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime>`
    + `<WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>`;
  const tage = [1, 2, 3, 4, 5, 6, 7].map((n) => `<WeekDay><DayType>${n}</DayType><DayWorking>${n === 1 || n === 7 ? 0 : 1}</DayWorking>${n === 1 || n === 7 ? "" : zeiten}</WeekDay>`);
  // holidays from the start year to one year after the end, so later shifts stay covered
  const von = `${plan.start.slice(0, 4)}-01-01`, bis = `${+plan.ende.slice(0, 4) + 1}-12-31`;
  const kal = erzeugeKalender(k);
  for (const f of kal.freieTage(von, bis)) {
    tage.push(`<WeekDay><DayType>0</DayType><DayWorking>0</DayWorking><TimePeriod><FromDate>${f.datum}T00:00:00</FromDate>`
      + `<ToDate>${f.datum}T23:59:00</ToDate></TimePeriod></WeekDay>`);
  }
  const name = k.bundesland ? `Bauablauf ${k.bundesland} (Mo–Fr, Feiertage${k.schliesszeiten?.length ? ", Betriebsruhe" : ""})` : "Bauablauf Mo–Fr";
  return `<Calendars><Calendar><UID>1</UID><Name>${esc(name)}</Name><IsBaseCalendar>1</IsBaseCalendar><BaseCalendarUID>-1</BaseCalendarUID>`
    + `<WeekDays>${tage.join("")}</WeekDays></Calendar></Calendars>`;
}

// a small reader for MSPDI: tasks do not nest, so plain patterns do (and it runs in Node too)
const ENTITAETEN = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const xmlText = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === "#"
  ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTITAETEN[e] ?? m));
const xmlMuster = (tag, g = "") => new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, g);
const xmlBloecke = (text, tag) => [...text.matchAll(xmlMuster(tag, "g"))].map((m) => m[1]);
const xmlWert = (block, tag) => { const m = xmlMuster(tag).exec(block); return m ? xmlText(m[1].trim()) : ""; };
/** "PT96H0M0S" → working days (8 h) */
const ptTage = (s) => { const m = /PT(\d+(?:\.\d+)?)H(?:(\d+)M)?/.exec(s || ""); return m ? (+m[1] + (+m[2] || 0) / 60) / 8 : null; };
const ISO_ANFANG = /^\d{4}-\d{2}-\d{2}/;

/**
 * Read an MS Project XML (MSPDI) back, e.g. after editing in ProjectLibre or MS Project. Tasks
 * are matched by the "bauablauf:<key>" note this program writes. Returns, per task key, the
 * changes aenderungen {dauer, vor: [{von, typ, abstand}], nichtVor} and the actuals
 * ist {anfang, ende, prozent, rest} (ActualStart, ActualFinish, PercentComplete,
 * RemainingDuration); mitIst = the file holds actuals at all; statusdatum = its StatusDate.
 * Stop/Resume are not read: the remaining work follows from the status date.
 */
export function msProjectLesen(xmlInhalt, plan) {
  const fehler = (text, schluessel) => Object.assign(new Error(text), { schluessel, werte: [] });
  const text = String(xmlInhalt || "");
  if (!/<Project[\s>]/.test(text) || !/<\/Project>\s*$/.test(text)) throw fehler("Keine gültige XML-Datei", "fehler.xml");
  // a task's own fields, without the nested blocks that repeat Start, Duration, Type …
  const eigen = (t) => t.replace(/<(PredecessorLink|Baseline|TimephasedData|ExtendedAttribute)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g, "");
  const tasks = xmlBloecke(text, "Task").map((t) => ({ t, e: eigen(t) }));
  const schluesselVonUid = new Map();
  for (const { e } of tasks) {
    const m = /bauablauf:([^·<]+)/.exec(xmlWert(e, "Notes"));
    if (m) schluesselVonUid.set(xmlWert(e, "UID"), m[1].trim());
  }
  if (!schluesselVonUid.size) throw fehler("Die Datei enthält keine Vorgänge aus Bauablauf-Studio (Notiz „bauablauf:…“ fehlt).", "fehler.xmlFremd");
  const bekannt = new Map(plan.vorgaenge.map((v) => [v.schluessel, v]));
  const typVon = Object.fromEntries(Object.entries(MSP_TYP).map(([k, n]) => [String(n), k]));
  const aenderungen = {}, ist = {};
  const gefunden = [];
  let mitIst = false;
  for (const { t, e } of tasks) {
    const schluessel = schluesselVonUid.get(xmlWert(e, "UID"));
    const alt = schluessel && bekannt.get(schluessel);
    if (!alt) continue;
    gefunden.push(schluessel);
    const a = {}, i = {};
    const datum = (tag) => { const d = xmlWert(e, tag); return ISO_ANFANG.test(d) ? d.slice(0, 10) : null; };
    const pc = Math.max(0, Math.min(100, +xmlWert(e, "PercentComplete") || 0));
    const istAnfang = datum("ActualStart"), istEnde = datum("ActualFinish");
    if (istAnfang) i.anfang = istAnfang;
    if (istEnde && (pc >= 100 || !xmlWert(e, "PercentComplete"))) { i.ende = istEnde; i.prozent = 100; }
    else if (pc) i.prozent = pc;
    if (i.prozent && !i.anfang) i.anfang = datum("Start");
    const rest = ptTage(xmlWert(e, "RemainingDuration"));
    if (i.anfang && !i.ende && rest != null && Math.round(rest) !== Math.max(1, Math.round(alt.dauer * (1 - (i.prozent || 0) / 100)))) i.rest = Math.max(0, Math.round(rest));
    if (Object.keys(i).length) { ist[schluessel] = i; mitIst = true; }
    // a started task's duration is actual + remaining: only an unstarted one carries a planned duration
    const tage = ptTage(xmlWert(e, "Duration"));
    if (tage != null && !i.anfang) { const n = Math.max(1, Math.round(tage)); if (n !== alt.dauerBerechnet) a.dauer = n; }
    const vor = xmlBloecke(t, "PredecessorLink").map((l) => {
      const kt = ["8", "4", "10"].includes(xmlWert(l, "LagFormat"));  // elapsed: days, hours … → calendar days
      return { von: schluesselVonUid.get(xmlWert(l, "PredecessorUID")), typ: typVon[xmlWert(l, "Type")] || "EA",
        abstand: Math.round((+xmlWert(l, "LinkLag") || 0) / (kt ? 14400 : 4800)), ...(kt ? { einheit: "KT" } : {}) };
    }).filter((l) => l.von);
    const gleich = vor.length === alt.links.length
      && vor.every((l) => alt.links.some((x) => x.von === l.von && x.typ === l.typ && (x.abstand || 0) === l.abstand && (x.einheit || "AT") === (l.einheit || "AT")));
    if (!gleich) a.vor = vor.filter((l) => !alt.links.some((x) => x.art === "kolonne" && x.von === l.von));
    if (xmlWert(e, "ConstraintType") === "4") a.nichtVor = xmlWert(e, "ConstraintDate").slice(0, 10);
    if (Object.keys(a).length) aenderungen[schluessel] = a;
  }
  const sd = xmlWert(text.replace(/<Tasks>[\s\S]*<\/Tasks>/, ""), "StatusDate");
  return { aenderungen, ist, mitIst, statusdatum: ISO_ANFANG.test(sd) ? sd.slice(0, 10) : null, gefunden: gefunden.length, schluessel: gefunden };
}

// --- Conflicts and crew load (they report, they change nothing) ------------------------------

/**
 * Check a plan: "ort" two trades at the same spot (section + storey) at the same time; "abstand"
 * a lag (e.g. drying) not kept, which actuals or a progress override can cause; "kolonne" more
 * packages of a trade at once than it has crews. → [{ art, schwere: "warnung"|"hinweis",
 * vorgaenge: [key], gewerke, ort, von, bis (working days), tage, soll, ist }]
 */
/** the crew lane of a task: its trade, or its work step and Vergabeeinheit */
const bahnVon = (v) => (v.ve && !v.zusatz ? `${v.gewerk}|${v.ve}` : v.gewerk);

export function konfliktePruefen(plan, { kolonnen = {} } = {}) {
  const out = [];
  const nach = new Map(plan.vorgaenge.map((v) => [v.schluessel, v]));
  const verbunden = (a, b) => a.links.some((l) => l.von === b.schluessel) || b.links.some((l) => l.von === a.schluessel);
  const orte = new Map();
  // tasks without elements (Zusatzvorgänge) have no spot and no crews of a trade
  for (const v of plan.vorgaenge) { if (v.zusatz) continue; const k = `${v.abschnitt}|${v.geschoss}`; if (!orte.has(k)) orte.set(k, []); orte.get(k).push(v); }
  for (const [ort, liste] of orte) {
    for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
      const a = liste[i], b = liste[j];
      if (a.gewerk === b.gewerk) continue;
      const von = Math.max(a.tagAnfang, b.tagAnfang), bis = Math.min(a.tagEnde, b.tagEnde);
      if (bis < von) continue;
      // deliberate overlaps (start-start or finish-finish links) and trades of the same group (services) are hints
      out.push({ art: "ort", schwere: verbunden(a, b) || a.gruppe === b.gruppe ? "hinweis" : "warnung",
        vorgaenge: [a.schluessel, b.schluessel], gewerke: [a.gewerk, b.gewerk], ort: ort.replace("|", " · "), von, bis, tage: bis - von + 1 });
    }
  }
  for (const v of plan.vorgaenge) for (const l of v.links) {
    const p = nach.get(l.von), soll = l.abstandAT ?? l.abstand ?? 0;
    if (!p || !soll) continue;
    const ist = { EA: v.tagAnfang - p.tagEnde - 1, AA: v.tagAnfang - p.tagAnfang, EE: v.tagEnde - p.tagEnde, AE: v.tagEnde - p.tagAnfang }[l.typ || "EA"];
    if (ist < soll) out.push({ art: "abstand", schwere: "warnung", vorgaenge: [p.schluessel, v.schluessel], gewerke: [p.gewerk, v.gewerk],
      ort: `${v.abschnitt} · ${v.geschoss}`, von: p.tagEnde, bis: v.tagAnfang, soll: l.abstand, ist, einheit: l.einheit || "AT" });
  }
  const proGewerk = new Map();
  // crews: per trade, or per work step and Vergabeeinheit (each has crews of its own)
  for (const v of plan.vorgaenge) { if (v.zusatz) continue; const b = bahnVon(v); if (!proGewerk.has(b)) proGewerk.set(b, []); proGewerk.get(b).push(v); }
  for (const [, liste] of proGewerk) {
    const g = liste[0].gewerk, k = Math.max(1, kolonnen[g] || 1), letzter = Math.max(...liste.map((v) => v.tagEnde));
    let beginn = null, betroffen = new Set();
    for (let t = 0; t <= letzter + 1; t++) {
      const aktiv = liste.filter((v) => v.tagAnfang <= t && t <= v.tagEnde && v.stand !== "fertig");
      if (aktiv.length > k) { if (beginn === null) { beginn = t; betroffen = new Set(); } aktiv.forEach((v) => betroffen.add(v.schluessel)); }
      else if (beginn !== null) {
        out.push({ art: "kolonne", schwere: "warnung", vorgaenge: [...betroffen], gewerke: [liste[0].ve ? `${g} (${veKurz(liste[0].ve)})` : g], ort: "", von: beginn, bis: t - 1, tage: t - beginn, soll: k });
        beginn = null;
      }
    }
  }
  return out.sort((a, b) => (a.schwere === b.schwere ? 0 : a.schwere === "warnung" ? -1 : 1) || a.von - b.von);
}

/**
 * Crew load per trade and week: the most packages of a trade at work on one day of the week
 * (= crews needed) against the crews it has. → { wochen: [{ von, kw }], gewerke: [{ gewerk,
 * gruppe, kolonnen, werte: [n per week] }], spitze (all trades on one day), gleichmass (spread) }
 */
export function auslastung(plan, { kolonnen = {}, kalender = STANDARD_KALENDER } = {}) {
  const kal = kalender.zuTag ? kalender : erzeugeKalender(kalender);
  const tage = plan.arbeitstage, proTag = new Map();
  for (const v of plan.vorgaenge) for (let t = v.tagAnfang; t <= v.tagEnde && !v.spanne; t++) {  // a standing scaffold needs no crew
    if (!proTag.has(t)) proTag.set(t, new Map());
    const b = bahnVon(v);
    proTag.get(t).set(b, (proTag.get(t).get(b) || 0) + 1);
  }
  const wochen = [];
  const mo = (iso) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  for (let von = mo(plan.start); von <= plan.ende; von = plusTage(von, 7)) wochen.push({ von, a: kal.zuTag(plan.start, von), b: kal.zuTag(plan.start, plusTage(von, 7)) - 1 });
  const gewerke = [...new Set(plan.vorgaenge.map(bahnVon))].map((b) => {
    const v0 = plan.vorgaenge.find((v) => bahnVon(v) === b), g = v0.gewerk;
    return { gewerk: v0.ve && !v0.zusatz ? `${g} (${veKurz(v0.ve)})` : g, ...(v0.ve && !v0.zusatz ? { schritt: g, ve: v0.ve } : {}), gruppe: v0.gruppe,
      kolonnen: Math.max(1, kolonnen[g] || 1),
      werte: wochen.map((w) => { let m = 0; for (let t = w.a; t <= w.b && t < tage; t++) m = Math.max(m, proTag.get(t)?.get(b) || 0); return m; }) };
  });
  const summen = [...proTag.values()].map((m) => [...m.values()].reduce((s, n) => s + n, 0));
  const mittel = summen.reduce((s, n) => s + n, 0) / Math.max(1, summen.length);
  const gleichmass = Math.sqrt(summen.reduce((s, n) => s + (n - mittel) ** 2, 0) / Math.max(1, summen.length));
  return { wochen: wochen.map((w) => ({ von: w.von })), gewerke, spitze: Math.max(0, ...summen), mittel: Math.round(mittel * 100) / 100,
           gleichmass: Math.round(gleichmass * 100) / 100 };
}
