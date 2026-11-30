// Project file "Stand Monat 4" of the demo building Bürohaus Ziegelhof (fictional): the app's plan with the
// baseline "Vertragsterminplan", the actuals and the monthly Abschlagsrechnungen up to the status date
// Friday 25 June 2027 (end of month 4).
//   node scripts/stand_ziegelhof.mjs [--pruefen]
// Reads demo/analyse/ziegelhof.json (scripts/analyse.py) and the LV prices from
// demo/ziegelhof/Buerohaus_Ziegelhof_LV.csv (scripts/kosten.py, from ziegelhof/lv.py). Writes
// demo/ziegelhof/Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json. --pruefen: print the plan only.
//
// The app plans on the model's own work schedule (the IfcWorkSchedule written from ziegelhof/termine.py, read by the
// analysis: its tasks, durations and links, each task with its building elements): start Monday 1 March 2027,
// Monday–Friday without holidays as termine.py, the LV prices per OZ. The tasks keep the keys of termine.py (BE,
// DE-1OG, …); the app's own sketch stays one click away (Terminplan: Skizze).
//
// The story a Bauleiter recognises: Baugrube, Gründung and UG on time; the slab over the 1. OG (DE-1OG) eight working
// days late (formwork delivered late); the columns of the 2. OG (ST-2OG) started late, going faster than planned.
// Abschlagsrechnungen per Los at the end of March, April, May and at the status date; the Betonarbeiten bill a little
// above their earned value, and the Erdarbeiten carry a Nachtrag Wasserhaltung, so the CPI is slightly below 1.
// All data are invented.
import { readFileSync, writeFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";
import { tabelleLesen } from "../app/tabelle.js";

const ROOT = new URL("../", import.meta.url);
export const DATEI = "demo/ziegelhof/Buerohaus_Ziegelhof_Stand_Monat_4.bauablauf.json";
export const START = "2027-03-01";
export const STATUS = "2027-06-25";
export const BASISPLAN = "Vertragsterminplan";
const VERTRAG = "2027-02-26";                 // the day the baseline was fixed (before the start)
const ABSCHLAEGE = ["2027-03-31", "2027-04-30", "2027-05-31", STATUS];

const lesen = (pfad, art = "utf8") => readFileSync(new URL(pfad, ROOT), art);
export const analyseLesen = () => JSON.parse(lesen("demo/analyse/ziegelhof.json"));

/** LV prices per OZ from the LV table that scripts/kosten.py writes from ziegelhof/lv.py: { OZ: EP } */
export function lvPreise(text = lesen("demo/ziegelhof/Buerohaus_Ziegelhof_LV.csv")) {
  const [kopf, ...zeilen] = tabelleLesen(text, ";");
  const oz = kopf.indexOf("OZ"), ep = kopf.indexOf("EP");
  return Object.fromEntries(zeilen.filter((z) => z[oz]).map((z) => [z[oz], +String(z[ep]).replace(/\./g, "").replace(",", ".")]));
}

export function neuerKern(analyse = analyseLesen()) {
  return erzeugeKern(analyse, { speichern: false, sprache: "de", pfade: { ifc: "Buerohaus_Ziegelhof.ifc" } });
}

/** The scenario of the contract schedule (see the head of this file); one undo step. key(id): the task of termine.py. */
export function szenario(k, preise = lvPreise()) {
  k.gemeinsam(() => {
    k.setzeBundesland("");                             // the sketch too Monday–Friday (the model's schedule brings its 5-Tage-Woche)
    for (const [oz, ep] of Object.entries(preise)) k.setzePreis("position", oz, ep);
    k.terminplanAusModell(0);                          // the IFC's schedule, with its start
    k.setzeStart(START);
  });
  const key = (id) => k.plan.vorgaenge.find((v) => v.schluessel === id)?.schluessel;
  return { key };
}

// --- actuals ------------------------------------------------------------------------------------------

/** The story's own actuals (tasks of termine.py); everything else runs as the baseline says. */
const GESCHICHTE = [
  // slab over the 1. OG: formwork delivered a week late, started 4 June, finished 21 June — eight working days
  // after the baseline
  ["DE-1OG", { anfang: "2027-06-04", ende: "2027-06-21" }],
  // columns 2. OG: started the day after, faster than planned with a second crew — 60 % after 4 days, 2 days left
  ["ST-2OG", { anfang: "2027-06-22", prozent: 60, rest: 2 }],
  // windows 1. OG: they wait for the columns above them; started the same day, with a second crew 90 % after 4 days
  ["FE-1OG", { anfang: "2027-06-22", prozent: 90 }],
];

/** Actuals up to the day `bis` (status date): the story, clipped to that day. */
export function istSetzen(k, bis, { key }) {
  const basis = k.basisplan.vorgaenge, kal = k.kalender;
  const tag = (iso) => kal.zuTag(START, iso);
  const eigene = new Map(GESCHICHTE.map(([id, w]) => [key(id), w]));
  // tasks that wait for the late slab (directly or through others) are rescheduled by the core
  const spaet = new Set(eigene.keys());
  for (let neu = true; neu;) {
    neu = false;
    for (const v of k.plan.vorgaenge) {
      if (!spaet.has(v.schluessel) && v.links.some((l) => l.art !== "spanne" && spaet.has(l.von))) { spaet.add(v.schluessel); neu = true; }
    }
  }
  k.gemeinsam(() => {
    k.setzeStatusdatum(bis);
    for (const v of k.plan.vorgaenge) {
      const b = basis[v.schluessel], w = eigene.get(v.schluessel);
      let ist = null;
      if (w) {
        if (w.anfang > bis) continue;
        if (w.ende && w.ende <= bis) ist = { anfang: w.anfang, ende: w.ende };
        else if (w.ende) ist = { anfang: w.anfang, prozent: Math.round(100 * (tag(bis) - tag(w.anfang) + 1) / (tag(w.ende) - tag(w.anfang) + 1)) };
        else if (bis === STATUS) ist = { anfang: w.anfang, prozent: w.prozent, ...(w.rest ? { rest: w.rest } : {}) };
        else ist = { anfang: w.anfang, prozent: Math.min(95, Math.round(w.prozent * (tag(bis) - tag(w.anfang) + 1) / (tag(STATUS) - tag(w.anfang) + 1))) };
      } else if (!spaet.has(v.schluessel) && b && b.start <= bis) {
        ist = b.ende <= bis ? { anfang: b.start, ende: b.ende }
          : { anfang: b.start, prozent: Math.round(100 * (tag(bis) - tag(b.start) + 1) / b.dauer) };
      }
      if (ist) k.setzeIst(v.schluessel, ist);
    }
  });
}

/** Earned value per Los at the end of a day (the scenario rebuilt with the actuals up to that day). */
function evJeLos(analyse, preise, bis) {
  const k = neuerKern(analyse);
  const s = szenario(k, preise);
  k.setzeStatusdatum(VERTRAG);
  k.basisplanFestlegen(BASISPLAN);
  istSetzen(k, bis, s);
  return Object.fromEntries(k.kosten.lose.filter((l) => l.los).map((l) => [l.los, l.ev]));
}

// Abschlagsrechnungen: billed earned value per Los and month, times a factor; plus a Nachtrag
const FAKTOR = { "02": 1.035 };                       // Betonarbeiten bill a little above their earned value
const NACHTRAEGE = [{ datum: "2027-04-30", los: "01", betrag: 18400, text: "Nachtrag 1 Wasserhaltung Baugrube" }];
const geld = (x) => Math.round(x * 100) / 100;

export function standMonat4({ analyse = analyseLesen(), preise = lvPreise() } = {}) {
  const k = neuerKern(analyse);
  const s = szenario(k, preise);
  k.setzeStatusdatum(VERTRAG);
  k.basisplanFestlegen(BASISPLAN);                  // fixed at the start, compared
  const losName = Object.fromEntries(analyse.positionen.map((p) => [p.oz.split(".")[0], p.los]));
  let vorher = {};
  const abschlaege = [];
  ABSCHLAEGE.forEach((datum, i) => {
    const ev = evJeLos(analyse, preise, datum);
    for (const [los, wert] of Object.entries(ev)) {
      const betrag = geld((wert - (vorher[los] || 0)) * (FAKTOR[los] || 1));
      if (betrag > 0) abschlaege.push({ datum, betrag, ziel: { art: "los", los }, text: `${i + 1}. Abschlagsrechnung ${losName[los] || `Los ${los}`}` });
    }
    vorher = ev;
  });
  istSetzen(k, STATUS, s);
  k.gemeinsam(() => {
    for (const a of abschlaege) k.istKostenHinzufuegen(a);
    for (const n of NACHTRAEGE) k.istKostenHinzufuegen({ datum: n.datum, betrag: n.betrag, ziel: { art: "los", los: n.los }, text: n.text });
  });
  return k;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const k = standMonat4();
  const p = k.plan, ko = k.kosten;
  const monate = (a, b) => ((new Date(b) - new Date(a)) / 864e5 + 1) / 30.44;
  console.log(`${p.projekt}: ${p.vorgaenge.length} Vorgänge, ${p.start} – ${p.ende} (${monate(p.start, p.ende).toFixed(1)} Monate), `
    + `Basisplan „${k.basisplan.name}“ bis ${p.basisEnde}, Statusdatum ${p.statusdatum}`);
  console.log(`  PV ${Math.round(ko.summen.pv)} €, EV ${Math.round(ko.summen.ev)} €, AC ${Math.round(ko.summen.ac)} €, SPI ${ko.summen.spi}, CPI ${ko.summen.cpi}`);
  if (process.argv.includes("--pruefen")) {
    for (const v of p.vorgaenge) {
      const b = k.basisplan.vorgaenge[v.schluessel];
      console.log(`  ${v.id} ${v.name.padEnd(62)} ${b.start} ${b.ende} | ${v.start} ${v.ende} ${String(v.dauer).padStart(3)} ${v.stand} ${v.fortschritt}`);
    }
  }
  writeFileSync(new URL(DATEI, ROOT), k.exportProjekt());
  console.log(`  → ${DATEI}`);
}
