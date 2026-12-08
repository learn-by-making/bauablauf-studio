// Bauablauf-Studio — actuals from a list (CSV, or pasted from Excel or MS Project).
//
//   istListeLesen(text, sprache) → { kopf, zeilen: [{ nr, roh, ziele: [{ text, art }], werte, fehler }] }
//
// Columns by header (Vorgang-Nr/ID, Name, Schlüssel, GlobalId; Ist-Anfang; Ist-Ende; Menge or %;
// Restdauer, German or English), or without one: Vorgang; Ist-Anfang; Ist-Ende; Menge or %.
// Pure: text in, clean data out, no plan and no state. Which candidate names a task or an element
// is decided in the core (kern.js), which also applies the actuals as one undo step.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { t } from "../texte.js";
import { tabelleLesen, datumLesen, zahlLesen, zeilenMitNummer } from "../tabelle.js";

const KOPF = {  // header names (lower case, letters and digits only) → field
  id: ["id", "nr", "vorgangnr", "vorgangsnr", "vorgangsnummer", "vorgangid", "taskid", "uid"],
  name: ["name", "vorgang", "vorgangsname", "taskname", "bezeichnung", "task"],
  schluessel: ["schluessel", "schlüssel", "key"],
  element: ["globalid", "bauteil", "bauteilglobalid", "guid", "ifcguid", "element", "elementid"],
  anfang: ["istanfang", "anfang", "actualstart", "begonnen", "begonnenam", "start", "beginn", "istbeginn", "started"],
  ende: ["istende", "ende", "actualfinish", "fertig", "fertigam", "finish", "finished"],
  menge: ["menge", "istmenge", "quantity", "erbracht", "erbrachtemenge", "mengeprozent"],
  prozent: ["prozent", "abg", "abgeschlossen", "fortschritt", "percentcomplete", "complete", "compl", "fertigstellung"],
  rest: ["restdauer", "rest", "remaining", "remainingduration"],
};
const kopfFeld = (zelle) => {
  const roh = String(zelle).toLowerCase();
  const s = roh.replace(/[^a-z0-9äöüß]/g, "");
  if (roh.includes("%")) return s.includes("menge") ? "mengeProzent" : "prozent";  // "Menge/%": decided per value
  return Object.keys(KOPF).find((k) => KOPF[k].includes(s)) || null;
};
// the target columns in the order they are tried, and how each is looked up (null = any)
const ZIELE = [["element", "element"], ["id", "id"], ["schluessel", "name"], ["name", "name"], ["?", null]];
const fehler = (schluessel, ...werte) => new Error(t(schluessel, ...werte));

/**
 * Empty lines are skipped; nr is the line in the file as Excel shows it (from 1, the header
 * and empty lines count). A header needs a
 * target column and a value column. ziele = every filled target cell, in the order element → id →
 * schluessel → name → (no header) Vorgang; werte = { anfang, ende (ISO), menge | prozent, rest }.
 * A bad date or number or a row without values sets fehler (the app's text); the values read up
 * to then stay in werte.
 */
export function istListeLesen(text, sprache = "de") {
  const roh = zeilenMitNummer(tabelleLesen(text));
  if (!roh.length) return { kopf: false, zeilen: [] };
  const felder = roh[0].r.map(kopfFeld);
  const kopf = felder.some((f) => ["id", "name", "schluessel", "element"].includes(f)) && felder.some((f) => ["anfang", "ende", "menge", "prozent", "rest"].includes(f));
  const spalten = kopf ? felder : ["?", "anfang", "ende", "mengeProzent"];
  const zeilen = [];
  for (const { r, zeile: nr } of kopf ? roh.slice(1) : roh) {
    const zelle = (f) => { const j = spalten.indexOf(f); return j >= 0 ? String(r[j] ?? "").trim() : ""; };
    const zeile = { nr, roh: r, ziele: ZIELE.filter(([f]) => zelle(f)).map(([f, art]) => ({ text: zelle(f), art })), werte: {}, fehler: null };
    zeilen.push(zeile);
    try {
      for (const f of ["anfang", "ende"]) if (zelle(f)) {
        const d = datumLesen(zelle(f));
        if (!d) throw fehler("ist.datum", zelle(f));
        zeile.werte[f] = d;
      }
      const mp = zelle("mengeProzent") || "";
      if (zelle("prozent") || mp.includes("%")) zeile.werte.prozent = zahlLesen(zelle("prozent") || mp, sprache);
      else if (zelle("menge") || mp) zeile.werte.menge = zahlLesen(zelle("menge") || mp, sprache);
      if (zelle("rest")) zeile.werte.rest = zahlLesen(zelle("rest"), sprache);
      for (const k of ["prozent", "menge", "rest"]) if (k in zeile.werte && Number.isNaN(zeile.werte[k])) throw fehler("tab.zahlUnklar", zelle(k) || mp);
      if (!Object.keys(zeile.werte).length) throw fehler("ist.import.leer");
    } catch (e) { zeile.fehler = e.message; }
  }
  return { kopf, zeilen };
}
