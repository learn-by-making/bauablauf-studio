// Bauablauf-Studio — the one path from a project to the plan (Planweg).
//
//   planweg(analyse, zustand)            → the plan: state checked and migrated, planned, baseline and variances
//   planJson(analyse, zustand, { zeit }) → bauablauf-plan/1 as written by the app and by app/cli.mjs (with kosten)
//   projektLesen(analyse, text, modell)  → { zustand, szenarien, tabelle, ansicht, zwischenstand, abweichungen, daten } from bauablauf-projekt/1, /2 or /3
//   projektSchreiben(daten)              → the project file bauablauf-projekt/3 as text
//   zustandErgaenzen(analyse, alt)       → a scenario state from storage or a file, missing fields from the defaults
//   gewerkListeVon(analyse, zustand, plan) → the trades the crews are set for, in plan order
//
// The core (kern.js) and the command line (cli.mjs) both go through here, so a project file
// gives the same plan in the app and on the command line.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { planen, erzeugeKalender, abweichung, regelnVon, zusatzVon, faecher, gliederungVon, BUNDESLAENDER, STANDARD_KALENDER, LINK_TYPEN, GLIEDERUNGEN } from "./engine.js";
import { farbenVon, eigeneFarbenBereinigen } from "./gewerkfarben.js";
import { kostenAuswerten } from "./kosten.js";
import { SPALTEN_SAETZE } from "./tabelle.js";
import { t } from "./texte.js";
import { fruehesterBeginnBereinigen, auftragBereinigen } from "./formate/lvstudio.js";
import { zwischenstandLesen } from "./zwischenstand.js";

export const PROJEKT_FORMAT = "bauablauf-projekt/3";
export const FELD_TYPEN = ["text", "zahl", "datum", "auswahl"];
// what belongs to one Gliederung (its task keys): kept per Gliederung in zustand.ablage while another one is used;
// the own schedule (quelle "eigen") keeps its own in zustand.ablage.eigen the same way
export const JE_GLIEDERUNG = ["aenderungen", "ist", "basisplaene", "basisAktiv", "feldwerte"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// ---- scenario state: everything that defines a plan -------------------------------------
/** a new scenario state for this analysis: the defaults */
export const neuerZustand = (analyse) => ({
  start: "2027-03-01",
  optionen: Object.fromEntries(analyse.gebaeude.map((g) => [g.gebaeude, g.empfohlen])),
  schnitte: {}, querschnitte: {}, raster: {}, kolonnen: {},
  reihenfolge: "geschossweise",
  // how the work is split into tasks: "vergabe" | "kg" | "gewerk" (null: "vergabe" with a catalogue, else "gewerk")
  gliederung: null,
  kgEbene: 3,           // by cost group: 3rd level (331) or 2nd (330)
  ablage: {},           // per other Gliederung ("gewerk", "vergabe", "kg3", "kg2") or source ("eigen"): its { aenderungen, ist, basisplaene, basisAktiv, feldwerte }
  // where the tasks come from: "skizze" (the app sketches them from the analysis) or "eigen" (an own schedule)
  quelle: "skizze",
  eigen: null,          // the own schedule: { name, herkunft: "modell", start, vorgaenge: [{ id, nr, name, start, ende, dauer, eltern, sammel, gewerk, vor, elemente }] }
  regeln: {},           // the user's trade sequence: { nachfolger: [{ vor, typ, abstand, einheit: "AT"|"KT" }] }
  aenderungen: {},      // per task key: { dauer, vor, nichtVor }
  leistung: {},         // the user's output rates: { gewerk: { einheit: rate } }
  kalender: JSON.parse(JSON.stringify(STANDARD_KALENDER)),  // { bundesland, schliesszeiten: [{von, bis, name}] }
  // tasks without elements (site set-up, scaffold, cleaning, handover): [{ id, name, gewerk, dauer, anker, oz, aus? }]
  zusatz: zusatzVon(null),
  // Soll-Ist
  ist: {},              // actuals per task key: { anfang, ende, rest, prozent }
  istElemente: {},      // feedback per element (from the 3D view): { anfang, ende }
  statusdatum: null,    // "YYYY-MM-DD": the actuals are as of the end of this day
  basisplaene: [],      // [{ name, datum, vorgaenge: { key: { start, ende, dauer } } }]
  basisAktiv: null,     // index of the baseline that is compared and drawn, or null
  // own columns
  felder: [],           // [{ id, name, typ: text|zahl|datum|auswahl, optionen }]
  feldwerte: {},        // per task key: { feldId: value }
  // costs (5D): the user's price table, awarded prices from LV-Studio, actual costs
  preise: { positionen: {}, gewerk: {}, kg: {} },  // EP per OZ, per "Gewerk|Einheit", per "KG|Einheit"
  lvPreise: {},         // per OZ: { ep, quelle, datei, anteile?: { elementId: share } } from an LV-Studio lv.json (lvstudio-lv/1)
  lvAuftraege: {},      // per Los: { name, auftragnehmer, datum, quelle } from the same file (lvs[].auftrag)
  istKosten: [],        // [{ datum, betrag, ziel: { art: "los"|"position"|"vorgang", los|oz|schluessel }, text }]
  // LV-Studio's "Anfang nicht früher als" per Los (lvstudio-fruehester-beginn/1), or null
  fruehesterBeginn: null,  // { datei, erzeugt, lose: [{ los, gewerk, zuschlag, vorlaufTage, nichtVor }] }
  // the project's own trade colours: { work step: "#rrggbb" }; a step without one has its colour from app/gewerke.js
  gewerkfarben: {},
});

/** A scenario state from storage or a file: missing fields from the defaults, wrong ones dropped. */
export function zustandErgaenzen(analyse, alt) {
  const n = neuerZustand(analyse);
  if (!alt || typeof alt !== "object") return n;
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const gebaeude = new Map(analyse.gebaeude.map((g) => [g.gebaeude, g]));
  const out = { ...n, ...alt };
  for (const k of Object.keys(out)) if (!(k in n)) delete out[k];  // unknown or old fields (basisplan)
  out.start = ISO.test(alt.start) ? alt.start : n.start;
  out.optionen = { ...n.optionen };
  for (const [g, id] of Object.entries(obj(alt.optionen))) {
    const gb = gebaeude.get(g);
    if (gb && (id === "manuell" || gb.optionen.some((o) => o.id === String(id)))) out.optionen[g] = id;
  }
  for (const k of ["schnitte", "querschnitte", "raster"]) out[k] = obj(alt[k]);
  out.kolonnen = Object.fromEntries(Object.entries(obj(alt.kolonnen)).filter(([, v]) => +v >= 1).map(([g, v]) => [g, Math.round(+v)]));
  out.reihenfolge = alt.reihenfolge === "abschnittsweise" ? "abschnittsweise" : "geschossweise";
  out.gliederung = GLIEDERUNGEN.includes(alt.gliederung) ? alt.gliederung : null;
  out.kgEbene = +alt.kgEbene === 2 ? 2 : 3;
  out.eigen = eigenBereinigen(alt.eigen);
  out.quelle = alt.quelle === "eigen" && out.eigen ? "eigen" : "skizze";
  out.ablage = {};
  for (const [g, a] of Object.entries(obj(alt.ablage))) {
    if (!/^(gewerk|vergabe|kg[23]|eigen)$/.test(g) || !a || typeof a !== "object") continue;
    const e = zustandErgaenzen(analyse, { felder: alt.felder, ...Object.fromEntries(JE_GLIEDERUNG.map((k) => [k, a[k]])) });
    out.ablage[g] = Object.fromEntries(JE_GLIEDERUNG.map((k) => [k, e[k]]));
    if (a.kalender && typeof a.kalender === "object") out.ablage[g].kalender = zustandErgaenzen(analyse, { kalender: a.kalender }).kalender;  // the other source's calendar
  }
  out.regeln = {};
  for (const [g, l] of Object.entries(obj(alt.regeln))) if (Array.isArray(l)) out.regeln[g] = regelnVon({ [g]: l })[g];
  out.leistung = {};
  for (const [g, r] of Object.entries(obj(alt.leistung))) {
    const gut = Object.entries(obj(r)).filter(([, v]) => +v > 0).map(([e, v]) => [e, +v]);
    if (gut.length) out.leistung[g] = Object.fromEntries(gut);
  }
  const k = obj(alt.kalender);
  out.kalender = {
    bundesland: k.bundesland === "" || BUNDESLAENDER[k.bundesland] ? k.bundesland : n.kalender.bundesland,
    schliesszeiten: (Array.isArray(k.schliesszeiten) ? k.schliesszeiten : [])
      .filter((s) => s && ISO.test(s.von) && ISO.test(s.bis) && s.von <= s.bis)
      .map((s) => ({ von: s.von, bis: s.bis, name: String(s.name || "") })),
  };
  // tasks without elements: an additive field of bauablauf-projekt/2; missing = the default list
  out.zusatz = Array.isArray(alt.zusatz) ? zusatzVon(alt.zusatz) : n.zusatz;
  // actuals; in bauablauf-projekt/1 the % complete was a task change (aenderungen.fortschritt)
  out.aenderungen = {};
  out.ist = {};
  for (const [s, a] of Object.entries(obj(alt.aenderungen))) {
    const { fortschritt, ...rest } = obj(a);
    if (Object.keys(rest).length) out.aenderungen[s] = rest;
    if (+fortschritt > 0) out.ist[s] = { prozent: Math.min(100, +fortschritt) };
  }
  for (const [s, i] of Object.entries(obj(alt.ist))) {
    const e = istBereinigen(i);
    if (e) out.ist[s] = e;
  }
  out.istElemente = {};
  for (const [id, m] of Object.entries(obj(alt.istElemente))) {
    const a = obj(m);
    if (ISO.test(a.anfang)) out.istElemente[id] = ISO.test(a.ende) && a.ende >= a.anfang ? { anfang: a.anfang, ende: a.ende } : { anfang: a.anfang };
  }
  out.statusdatum = ISO.test(alt.statusdatum) ? alt.statusdatum : null;
  // baselines; bauablauf-projekt/1 had one (basisplan: { key: {...} })
  out.basisplaene = (Array.isArray(alt.basisplaene) ? alt.basisplaene : [])
    .filter((b) => b && typeof b === "object" && b.vorgaenge && typeof b.vorgaenge === "object")
    .map((b) => ({ name: String(b.name || t("bp.name", 1)), datum: ISO.test(b.datum) ? b.datum : null, vorgaenge: basisBereinigen(b.vorgaenge) }));
  if (!out.basisplaene.length && alt.basisplan && typeof alt.basisplan === "object") {
    out.basisplaene = [{ name: "Basisplan", datum: null, vorgaenge: basisBereinigen(alt.basisplan) }];
    out.basisAktiv = 0;
  } else {
    out.basisAktiv = Number.isInteger(alt.basisAktiv) && out.basisplaene[alt.basisAktiv] ? alt.basisAktiv
      : alt.basisAktiv === undefined && out.basisplaene.length ? out.basisplaene.length - 1 : null;
  }
  // own columns and their values
  const ids = new Set();
  out.felder = (Array.isArray(alt.felder) ? alt.felder : []).filter((f) => f && /^f\d+$/.test(f.id) && !ids.has(f.id) && ids.add(f.id))
    .map((f) => ({ id: f.id, name: String(f.name || f.id), typ: FELD_TYPEN.includes(f.typ) ? f.typ : "text",
                   optionen: optionenBereinigen(f.optionen) }));
  out.feldwerte = {};
  for (const [s, w] of Object.entries(obj(alt.feldwerte))) {
    const gut = Object.entries(obj(w)).filter(([id, x]) => ids.has(id) && x !== null && x !== "");
    if (gut.length) out.feldwerte[s] = Object.fromEntries(gut);
  }
  const p = obj(alt.preise), zahlen = (o) => Object.fromEntries(Object.entries(obj(o)).filter(([, v]) => Number.isFinite(+v) && +v >= 0).map(([k, v]) => [k, +v]));
  out.preise = { positionen: zahlen(p.positionen), gewerk: zahlen(p.gewerk), kg: zahlen(p.kg) };
  out.lvPreise = Object.fromEntries(Object.entries(obj(alt.lvPreise)).filter(([, v]) => v && Number.isFinite(+v.ep))
    .map(([oz, v]) => {
      const anteile = Object.fromEntries(Object.entries(obj(v.anteile)).filter(([, w]) => Number.isFinite(+w) && +w > 0).map(([id, w]) => [id, +w]));
      return [oz, { ep: +v.ep, quelle: String(v.quelle || ""), datei: String(v.datei || ""), ...(Object.keys(anteile).length ? { anteile } : {}) }];
    }));
  out.lvAuftraege = Object.fromEntries(Object.entries(obj(alt.lvAuftraege)).filter(([, a]) => a && typeof a === "object")
    .map(([los, a]) => [los, auftragBereinigen(a)]));
  out.fruehesterBeginn = fruehesterBeginnBereinigen(alt.fruehesterBeginn);
  out.gewerkfarben = eigeneFarbenBereinigen(alt.gewerkfarben);  // an optional field: missing = none
  out.istKosten = (Array.isArray(alt.istKosten) ? alt.istKosten : []).filter((k) => k && ISO.test(k.datum) && Number.isFinite(+k.betrag))
    .map((k) => ({ datum: k.datum, betrag: +k.betrag, ziel: k.ziel && typeof k.ziel === "object" ? k.ziel : null, text: String(k.text || "") }));
  return out;
}
/** an own schedule from storage or a file: tasks with an id, links of the four types, element ids as strings */
export function eigenBereinigen(e) {
  if (!e || typeof e !== "object" || !Array.isArray(e.vorgaenge)) return null;
  const ids = new Set();
  const vorgaenge = e.vorgaenge.filter((v) => v && v.id != null && String(v.id) !== "" && !ids.has(String(v.id)) && ids.add(String(v.id)))
    .map((v) => ({ id: String(v.id), nr: String(v.nr ?? ""), name: String(v.name ?? ""), start: ISO.test(v.start) ? v.start : null,
      ende: ISO.test(v.ende) ? v.ende : null, dauer: Number.isFinite(+v.dauer) && v.dauer !== null ? Math.max(0, Math.round(+v.dauer)) : null,
      eltern: v.eltern != null ? String(v.eltern) : null, sammel: !!v.sammel, gewerk: String(v.gewerk ?? ""),
      vor: (Array.isArray(v.vor) ? v.vor : []).filter((l) => l && l.von != null).map((l) => ({ von: String(l.von), typ: LINK_TYPEN.includes(l.typ) ? l.typ : "EA",
        abstand: Math.round(+l.abstand || 0), einheit: l.einheit === "KT" ? "KT" : "AT" })),
      elemente: (Array.isArray(v.elemente) ? v.elemente : []).map(String) }));
  const k = e.kalender && typeof e.kalender === "object" ? e.kalender : null;
  const kalender = k ? { name: String(k.name || ""), wochentage: (Array.isArray(k.wochentage) ? k.wochentage : []).map(Number).filter((d) => d >= 1 && d <= 7),
    ausnahmen: (Array.isArray(k.ausnahmen) ? k.ausnahmen : []).filter((a) => a && ISO.test(a.von) && ISO.test(a.bis) && a.von <= a.bis)
      .map((a) => ({ von: a.von, bis: a.bis, name: String(a.name || "") })) } : null;
  return vorgaenge.length ? { name: String(e.name || ""), herkunft: String(e.herkunft || ""), start: ISO.test(e.start) ? e.start : null,
    ...(kalender ? { kalender } : {}), vorgaenge } : null;
}
export function istBereinigen(i) {
  if (!i || typeof i !== "object") return null;
  const e = {};
  if (ISO.test(i.anfang)) e.anfang = i.anfang;
  if (ISO.test(i.ende) && (!e.anfang || i.ende >= e.anfang)) e.ende = i.ende;
  if (+i.prozent > 0) e.prozent = Math.min(100, +i.prozent);
  if (Number.isInteger(+i.rest) && +i.rest >= 0 && i.rest !== null && i.rest !== "") e.rest = +i.rest;
  if (e.ende) { e.prozent = 100; delete e.rest; }
  return Object.keys(e).length ? e : null;
}
export function basisBereinigen(v) {
  const out = {};
  for (const [s, b] of Object.entries(v)) if (b && ISO.test(b.start) && ISO.test(b.ende)) out[s] = { start: b.start, ende: b.ende, dauer: Math.max(1, +b.dauer || 1) };
  return out;
}
export const optionenBereinigen = (o) => [...new Set((Array.isArray(o) ? o : String(o || "").split(/[;,\n]/)).map((x) => String(x).trim()).filter(Boolean))];

// ---- the project file --------------------------------------------------------------------
/**
 * A project file (text or parsed), format bauablauf-projekt/3, or the older /2 and /1 (migrated: % complete
 * becomes an actual, the one baseline the first of the list). Throws on a file that is not a project.
 * modell = the reader's model { projekt, ifc, elemente }: what differs from the file's is listed in abweichungen.
 * → { zustand, szenarien, tabelle, ansicht, zwischenstand, abweichungen, daten } (tabelle = the schedule table's columns,
 * ansicht = { zeit } as a share of the plan; each cleaned, null when the file has none; zwischenstand = the last
 * number of a Zwischenstand, 0 when the file has none; daten = the parsed file)
 */
export function projektLesen(analyse, text, modell = {}) {
  let d = text;
  if (typeof text === "string") { try { d = JSON.parse(text); } catch { throw new Error(t("projekt.keinJson")); } }
  if (!d || typeof d !== "object") throw new Error(t("projekt.keinJson"));
  if (d.format === "bauablauf-plan/1") throw new Error(t("projekt.istPlan"));
  const [art, version] = String(d.format || "").split("/");
  if (art !== "bauablauf-projekt") throw new Error(t("projekt.keinFormat"));
  if (+version > 3) throw new Error(t("projekt.neuer", version));
  if (!d.zustand || typeof d.zustand !== "object") throw new Error(t("projekt.ohneZustand"));
  const m = d.modell || {}, abweichungen = [];
  if (m.projekt && modell.projekt && m.projekt !== modell.projekt) abweichungen.push(t("projekt.abwProjekt", m.projekt, modell.projekt));
  if (m.ifc && modell.ifc && m.ifc !== modell.ifc) abweichungen.push(t("projekt.abwIfc", m.ifc, modell.ifc));
  if (m.elemente != null && modell.elemente != null && m.elemente !== modell.elemente) abweichungen.push(t("projekt.abwElemente", m.elemente, modell.elemente));
  const zustand = zustandErgaenzen(analyse, d.zustand);
  const szenarien = (Array.isArray(d.szenarien) ? d.szenarien : []).filter((s) => s && s.z)
    .map((s) => ({ ...s, name: String(s.name || ""), z: zustandErgaenzen(analyse, s.z) }));
  const tabelle = d.tabelle ? tabelleBereinigen(d.tabelle) : null;
  const ansicht = d.ansicht && +d.ansicht.zeit >= 0 ? { zeit: +d.ansicht.zeit } : null;
  return { zustand, szenarien, tabelle, ansicht, zwischenstand: zwischenstandLesen(d.zwischenstand), abweichungen, daten: d };
}

/**
 * The project file (bauablauf-projekt/3) as text, one space indent. daten = { modell, zustand, szenarien,
 * tabelle, auswertung, ansicht, zwischenstand?, gespeichert? }; auswertung (the cost evaluation) is derived and not
 * read back, it is there so scripts/tabellen.py can write the tables. zwischenstand (the last number of a
 * Zwischenstand) is written only once one was saved. gespeichert defaults to now.
 */
export function projektSchreiben({ modell, zustand, szenarien = [], tabelle, auswertung = null, ansicht, zwischenstand = 0, gespeichert = new Date().toISOString() }) {
  return JSON.stringify({ format: PROJEKT_FORMAT, programm: "Bauablauf-Studio", gespeichert, modell, zustand, szenarien, tabelle, auswertung, ansicht,
    ...(zwischenstandLesen(zwischenstand) ? { zwischenstand } : {}) }, null, 1);
}

/** the schedule table's settings: chosen column set, columns, widths (px, at least 20) and own column sets */
export function tabelleBereinigen(alt) {
  const a = alt && typeof alt === "object" ? alt : {};
  const liste = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === "string") : null);
  const saetze = {};
  for (const [name, ids] of Object.entries(a.saetze && typeof a.saetze === "object" ? a.saetze : {})) if (liste(ids) && !SPALTEN_SAETZE[name]) saetze[name] = liste(ids);
  const breiten = {};
  for (const [id, b] of Object.entries(a.breiten && typeof a.breiten === "object" ? a.breiten : {})) if (+b >= 20) breiten[id] = Math.round(+b);
  return { satz: typeof a.satz === "string" ? a.satz : "standard", spalten: liste(a.spalten) || [...SPALTEN_SAETZE.standard], breiten, saetze };
}

// ---- the plan ------------------------------------------------------------------------------
let kalenderSchluessel = "", kalenderLetzter = null;
/** the working-day calendar of a (cleaned) state; the last one is kept, the app re-plans often */
export function kalenderVonZustand(zustand) {
  const k = JSON.stringify(zustand.kalender);
  if (k !== kalenderSchluessel) { kalenderLetzter = erzeugeKalender(zustand.kalender); kalenderSchluessel = k; }
  return kalenderLetzter;
}

/** the trades the crews are set for, in plan order, [{ name, gruppe }]: trades, work steps or cost groups (tasks without elements left out) */
export function gewerkListeVon(analyse, zustand, plan) {
  const da = new Set((plan?.vorgaenge || []).filter((v) => !v.zusatz).map((v) => v.gewerk));
  if (gliederungVon(analyse, zustand.gliederung) !== "kg") return faecher(analyse, zustand).schritte.filter((s) => da.has(s.name));
  return [...da].sort((a, b) => a.localeCompare(b, "de", { numeric: true })).map((name) => ({ name, gruppe: `KG ${name.slice(3, 4)}00` }));
}

/**
 * The plan of a scenario state in any version: checked and migrated (zustandErgaenzen), planned
 * (engine.planen), and the chosen baseline with the variances against it: per task basis,
 * basisStart, basisEnde, abw; on the plan basisplan, basisEnde, abwEnde, verspaetet, verschoben.
 * farben: the colour of every trade of the plan (app/gewerkfarben.js, the project's own colours first).
 */
export function planweg(analyse, zustand) {
  const z = zustandErgaenzen(analyse, zustand);
  const plan = planen(analyse, z);
  const basis = z.basisAktiv != null ? z.basisplaene[z.basisAktiv] : null;
  const kal = kalenderVonZustand(z), tagBei = (iso) => kal.zuTag(plan.start, iso);
  for (const v of plan.vorgaenge) {
    v.basis = basis?.vorgaenge[v.schluessel] || null;
    v.basisStart = v.basis?.start || null;
    v.basisEnde = v.basis?.ende || null;
    v.abw = abweichung(v, v.basis, tagBei, z.statusdatum);
  }
  plan.basisplan = basis ? basis.name : null;
  plan.basisEnde = basis ? Object.values(basis.vorgaenge).reduce((m, b) => (b.ende > m ? b.ende : m), "") || null : null;
  plan.abwEnde = plan.basisEnde ? tagBei(plan.ende) - tagBei(plan.basisEnde) : null;
  plan.verspaetet = plan.vorgaenge.filter((v) => v.abw?.ampel === "verspaetet").length;
  plan.verschoben = plan.vorgaenge.filter((v) => v.abw?.ampel === "verschoben").length;
  plan.farben = farbenVon([...gewerkListeVon(analyse, z, plan).map((g) => g.name), ...plan.vorgaenge.map((v) => v.gewerk)], z.gewerkfarben);
  return plan;
}

/** the cost evaluation (bauablauf-kosten/1) of a plan from planweg; zeit = cut-off in working days when there is no status date (default: the end) */
export function planKosten(analyse, plan, zustand, { zeit = plan.arbeitstage } = {}) {
  const kal = kalenderVonZustand(zustand);
  return kostenAuswerten(analyse, plan, zustand, { tagBei: (iso) => kal.zuTag(plan.start, iso), isoBei: (tag) => kal.zuDatum(plan.start, tag), zeit });
}

/** bauablauf-plan/1 as a file: the plan with its costs, as the app exports it and app/cli.mjs writes it */
export function planJson(analyse, zustand, { zeit, plan = null } = {}) {
  const z = zustandErgaenzen(analyse, zustand);
  const p = plan || planweg(analyse, z);
  return JSON.stringify({ ...p, kosten: planKosten(analyse, p, z, { zeit: zeit ?? p.arbeitstage }) }, null, 1);
}
