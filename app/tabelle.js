// The schedule table like a spreadsheet, without any user interface: column definitions,
// column sets, reading and writing tab-separated text (Excel) and CSV, and reading numbers
// and dates the way people type them ("1.006,5", "12.04.27", "2027-04-12", Excel day numbers).
// The core (kern.js) uses it for cells, copy/paste, fill-down, CSV export and the import of
// actuals; the schedule view (komponenten/terminplan.js) draws the columns it describes.
//
// A column is { id, titel(u), titelLang?(u), art: "text"|"zahl"|"datum"|"auswahl", breite, rechts,
//   wert(v, u) → value for sorting and filtering, text(v, u) → what the cell shows,
//   html?(v, u) → the cell as HTML (indicators, traffic light), kopie?(v, u) → text for
//   copying and CSV (default: text), setzen?(schluessel, text, u) → change it through the core,
//   summe?(zeile, u) → text in a summary row }.
// u = { kern, t, nummer, nachNummer } (nummer: the row numbers of the table, for predecessors).
// More columns (e.g. costs) are added with kern.spalteRegistrieren(column).
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { symbol } from "./symbole.js";

/** The built-in column sets; the user's own sets are kept in the core (kern.tabelle.saetze). */
export const SPALTEN_SAETZE = {
  standard: ["nr", "ind", "name", "dauer", "anfang", "ende", "vor", "puffer", "abg", "bauteile"],
  sollist: ["nr", "ampel", "name", "istAnfang", "istEnde", "abg", "menge", "rest", "ende", "basisEnde", "abwAnfang", "abwEnde", "abwDauer"],
  kosten: ["nr", "ampel", "name", "anfang", "ende", "abg", "kostenWert", "kostenPv", "kostenEv", "kostenAc"],
};

// ---- reading what people type --------------------------------------------------------------------

/**
 * A number as typed in German or English: "1.006,5", "1,006.5", "640,5", "63 %", "640 m²".
 * sprache decides the lone separator ("1.006" is 1006 in German, 1.006 in English). NaN if none.
 */
export function zahlLesen(text, sprache = "de") {
  let s = String(text ?? "").trim().replace(/\s| /g, "");
  const m = /-?[\d.,]+/.exec(s);
  if (!m) return NaN;
  s = m[0];
  const punkt = s.lastIndexOf("."), komma = s.lastIndexOf(",");
  if (punkt >= 0 && komma >= 0) {  // both: the last one is the decimal separator
    s = punkt > komma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (komma >= 0) {
    s = sprache === "en" && /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(/,/g, ".");
  } else if (punkt >= 0 && sprache === "de" && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  return parseFloat(s);
}

const iso = (j, m, t) => {
  const d = new Date(Date.UTC(j, m - 1, t));
  return d.getUTCFullYear() === j && d.getUTCMonth() === m - 1 && d.getUTCDate() === t ? d.toISOString().slice(0, 10) : null;
};
/**
 * A date as typed: "2027-04-12", "12.04.2027", "12.4.27", "12/04/2027" (day first), an Excel
 * day number (46489) or with a time ("2027-04-12T08:00:00"). "" → null; not a date → undefined.
 */
export function datumLesen(text) {
  const s = String(text ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]) ?? undefined;
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]) ?? undefined;
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) {  // Excel serial day (1900 system)
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(zahlLesen(s)) * 864e5);
    return d.toISOString().slice(0, 10);
  }
  return undefined;
}

// ---- tab-separated text (Excel) and CSV ---------------------------------------------------------

/** Rows of cells from pasted text or a CSV file; the separator (tab, ; or ,) is detected. */
export function tabelleLesen(text, trenner = null) {
  const s = String(text ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  if (!s) return [];
  if (!trenner) {
    const kopf = s.split("\n")[0];
    const n = (z) => kopf.split(z).length - 1;
    trenner = s.includes("\t") ? "\t" : n(";") >= n(",") && n(";") > 0 ? ";" : n(",") > 0 ? "," : "\t";
  }
  const zeilen = [];
  let zeile = [], zelle = "", inAnf = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inAnf) {
      if (c === '"' && s[i + 1] === '"') { zelle += '"'; i++; }
      else if (c === '"') inAnf = false;
      else zelle += c;
    } else if (c === '"' && zelle === "") inAnf = true;
    else if (c === trenner) { zeile.push(zelle); zelle = ""; }
    else if (c === "\n") { zeile.push(zelle); zeilen.push(zeile); zeile = []; zelle = ""; }
    else zelle += c;
  }
  zeile.push(zelle); zeilen.push(zeile);
  return zeilen;
}

/** The rows that are not empty, each with its line in the file as Excel shows it ({ r, zeile }, from 1):
 * the readers of exchange files report errors at that line. */
export const zeilenMitNummer = (zeilen) => zeilen.map((r, i) => ({ r, zeile: i + 1 })).filter(({ r }) => r.some((c) => String(c).trim()));

/** Rows of cells as text: tab-separated for the clipboard, ";" for German Excel CSV. */
export function tabelleSchreiben(zeilen, trenner = "\t") {
  const zelle = (x) => { const s = String(x ?? ""); return /["\n\r]/.test(s) || s.includes(trenner) ? `"${s.replace(/"/g, '""')}"` : s; };
  return zeilen.map((z) => z.map(zelle).join(trenner)).join("\r\n");
}

// ---- predecessors as in MS Project: "12;15AA+2 T" --------------------------------------------------

const TYP_VON = { EA: "EA", AA: "AA", EE: "EE", AE: "AE", FS: "EA", SS: "AA", FF: "EE", SF: "AE" };

/** The logic predecessors of a task as text, with the table's row numbers. */
export function vorgaengerText(v, u) {
  const t = u.t;
  return v.links.filter((l) => l.art === "logik").map((l) => {
    const n = u.nummer.get(l.von);
    const typ = l.typ && l.typ !== "EA" ? t("tp.typ." + l.typ) : (l.abstand ? t("tp.typ.EA") : "");
    const ab = l.abstand ? `${l.abstand > 0 ? "+" : ""}${l.abstand} ${t(l.einheit === "KT" ? "tp.kt" : "tp.t")}` : "";
    return `${n ?? "?"}${typ}${ab}`;
  }).join(";");
}
/** "12;15AA+2 T" (German or English letters) → [{von, typ, abstand}]; throws on what it cannot read. */
export function vorgaengerLesen(text, u) {
  const out = [];
  for (const teil of String(text).split(/[;,]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*(EA|AA|EE|AE|FS|SS|FF|SF)?\s*([+-]\s*\d+)?\s*(t|tage?|at|d|days?|ed|kt|edays?)?$/i.exec(teil);
    if (!m) throw new Error(u.t("tp.vorUnklar", teil));
    const von = u.nachNummer.get(+m[1]);
    if (!von) throw new Error(u.t("tp.vorKeinVorgang", m[1]));
    // KT (Kalendertage) or ed (elapsed days): a lag in calendar days, e.g. drying
    out.push({ von, typ: TYP_VON[(m[2] || "EA").toUpperCase()], abstand: m[3] ? parseInt(m[3].replace(/\s/g, ""), 10) : 0,
      ...(/^(kt|ed)/i.test(m[4] || "") ? { einheit: "KT" } : {}) });
  }
  return out;
}

// ---- formatting ------------------------------------------------------------------------------------

const tagDatum = (s) => new Date(s + "T00:00:00Z");
/** short date for cells: 01.03.27 / 01/03/27 */
export const datumKurz = (u, s) => (s ? tagDatum(s).toLocaleDateString(u.kern.locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "2-digit" }) : "");
/** full date for copying and CSV, so Excel reads it as a date: 01.03.2027 / 01/03/2027 */
export const datumLang = (u, s) => (s ? tagDatum(s).toLocaleDateString(u.kern.locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }) : "");
export const zahlText = (u, n, stellen = 0) => (n == null || Number.isNaN(n) ? "" : (+n).toLocaleString(u.kern.locale(), { maximumFractionDigits: stellen }));
const zahlKopie = (u, n, stellen = 2) => (n == null || Number.isNaN(n) ? "" : (+n).toLocaleString(u.kern.locale(), { maximumFractionDigits: stellen, useGrouping: false }));
const vorzeichen = (u, n) => (n == null ? "" : `${n > 0 ? "+" : ""}${n} ${u.t("tp.t")}`);
// text into HTML (&, <, >, "): the one copy; the views and windows import it
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function datumOderFehler(u, text) {
  const d = datumLesen(text);
  if (d === undefined) throw new Error(u.t("tab.datumUnklar", text));
  return d;
}
function zahlOderFehler(u, text, { min = -Infinity, ganz = false } = {}) {
  if (String(text ?? "").trim() === "") return null;
  const n = zahlLesen(text, u.kern.sprache);
  if (Number.isNaN(n) || n < min) throw new Error(u.t("tab.zahlUnklar", text));
  return ganz ? Math.round(n) : n;
}

// ---- the built-in columns --------------------------------------------------------------------------

/** The built-in columns, in the order the column dialog lists them. */
export function eingebauteSpalten() {
  const T = (k) => (u) => u.t(k);
  const ist = (feld) => (s, text, u) => u.kern.setzeIst(s, { [feld]: datumOderFehler(u, text) });
  return [
    { id: "nr", titel: T("tp.h.nr"), art: "zahl", breite: 44, rechts: true, fest: true,
      wert: (v, u) => u.nummer.get(v.schluessel), text: (v, u) => String(u.nummer.get(v.schluessel) ?? ""), summe: (z) => String(z.nr) },
    { id: "ind", titel: () => "ⓘ", titelLang: T("tp.h.indTitel"), art: "text", breite: 34,
      wert: (v) => (v.geaendert ? 1 : 0) + (v.nichtVor ? 2 : 0), text: (v) => `${v.geaendert ? "✎" : ""}${v.nichtVor ? "📌" : ""}`,
      html: (v, u) => `${v.geaendert ? `<span title="${esc(u.t("tp.vonHand"))}">${symbol("vonHand")}</span>` : ""}${v.nichtVor ? `<span title="${esc(v.nichtVorLv ? u.t("tp.einschrLv", datumKurz(u, v.nichtVor), v.nichtVorLv.los ? `Los ${v.nichtVorLv.los}` : v.nichtVorLv.gewerk, v.nichtVorLv.zuschlag && datumKurz(u, v.nichtVorLv.zuschlag), v.nichtVorLv.vorlaufTage) : u.t("tp.einschr", datumKurz(u, v.nichtVor)))}">📌</span>` : ""}`, kopie: () => "" },
    { id: "ampel", titel: () => "●", titelLang: T("tp.h.ampelTitel"), art: "auswahl", breite: 30,
      wert: (v) => v.abw?.ampel || "", text: (v, u) => (v.abw?.ampel ? u.t("ampel." + v.abw.ampel) : ""),
      html: (v, u) => (v.abw?.ampel ? `<span class="tp-ampel a-${v.abw.ampel}" title="${esc(u.t("ampel." + v.abw.ampel))}"></span>` : "") },
    { id: "id", titel: T("tp.h.id"), titelLang: T("tp.h.idTitel"), art: "text", breite: 52, wert: (v) => v.id, text: (v) => v.id },
    { id: "name", titel: T("tp.h.name"), art: "text", breite: 250, fest: true, wert: (v) => v.name, text: (v) => v.name, summe: (z) => z.name },
    { id: "gewerk", titel: T("tp.h.gewerk"), art: "text", breite: 150, wert: (v) => v.gewerk, text: (v) => v.gewerk },
    { id: "geschoss", titel: T("tp.h.geschoss"), art: "text", breite: 110, wert: (v) => v.geschossIndex, text: (v) => v.geschoss },
    { id: "abschnitt", titel: T("tp.h.abschnitt"), art: "text", breite: 110, wert: (v) => v.abschnitt, text: (v) => v.abschnitt },
    { id: "dauer", titel: T("tp.h.dauer"), art: "zahl", breite: 58, rechts: true,
      wert: (v) => v.dauerAktuell ?? v.dauer, text: (v, u) => `${v.dauerAktuell ?? v.dauer} ${u.t("tp.t")}`, kopie: (v) => String(v.dauerAktuell ?? v.dauer),
      summe: (z, u) => `${z.tagEnde - z.tagAnfang + 1} ${u.t("tp.t")}`,
      setzen: (s, text, u) => {
        const n = zahlOderFehler(u, text, { min: 1, ganz: true });
        if (n !== null && !(n >= 1)) throw new Error(u.t("tp.dauerMin"));
        u.kern.aendereVorgang(s, { dauer: n });
      } },
    { id: "anfang", titel: T("tp.h.anfang"), titelLang: T("tp.h.anfangTitel"), art: "datum", breite: 72,
      wert: (v) => v.start, text: (v, u) => datumKurz(u, v.start), kopie: (v, u) => datumLang(u, v.start), summe: (z, u) => datumKurz(u, z.start),
      setzen: (s, text, u) => u.kern.aendereVorgang(s, { nichtVor: datumOderFehler(u, text) }) },
    { id: "ende", titel: T("tp.h.ende"), art: "datum", breite: 72,
      wert: (v) => v.ende, text: (v, u) => datumKurz(u, v.ende), kopie: (v, u) => datumLang(u, v.ende), summe: (z, u) => datumKurz(u, z.ende) },
    { id: "vor", titel: T("tp.h.vor"), art: "text", breite: 90,
      wert: (v, u) => vorgaengerText(v, u), text: (v, u) => vorgaengerText(v, u),
      setzen: (s, text, u) => u.kern.aendereVorgang(s, { vor: vorgaengerLesen(text, u) }) },
    { id: "puffer", titel: T("tp.h.puffer"), titelLang: T("tp.h.pufferTitel"), art: "zahl", breite: 50, rechts: true,
      wert: (v) => v.puffer, text: (v) => String(v.puffer) },
    { id: "abg", titel: T("tp.h.abg"), art: "zahl", breite: 56, rechts: true,
      wert: (v) => v.fortschritt || 0, text: (v) => `${Math.round(v.fortschritt || 0)} %`, kopie: (v, u) => zahlKopie(u, v.fortschritt || 0, 1),
      summe: (z) => `${Math.round(z.fortschritt)} %`,
      setzen: (s, text, u) => {
        const n = zahlOderFehler(u, text, { min: 0 });
        if (n !== null && n > 100) throw new Error(u.t("ist.prozent"));
        u.kern.setzeIst(s, { prozent: n });
      } },
    { id: "menge", titel: T("tp.h.menge"), titelLang: T("tp.h.mengeTitel"), art: "zahl", breite: 128, rechts: true,
      wert: (v) => v.mengeIst || 0,
      text: (v, u) => (v.einheit ? `${zahlText(u, v.mengeIst, 1)} / ${zahlText(u, v.mengeGesamt, 1)} ${u.t.einheit(v.einheit)}` : ""),  // no quantity: Zusatzvorgang
      kopie: (v, u) => zahlKopie(u, v.mengeIst),
      setzen: (s, text, u) => u.kern.setzeIst(s, { menge: zahlOderFehler(u, text, { min: 0 }) }) },
    { id: "istAnfang", titel: T("tp.h.istAnfang"), art: "datum", breite: 72,
      wert: (v) => (v.stand !== "offen" ? v.start : ""), text: (v, u) => (v.stand !== "offen" ? datumKurz(u, v.start) : ""),
      kopie: (v, u) => (v.stand !== "offen" ? datumLang(u, v.start) : ""), setzen: ist("anfang") },
    { id: "istEnde", titel: T("tp.h.istEnde"), art: "datum", breite: 72,
      wert: (v) => (v.stand === "fertig" ? v.ende : ""), text: (v, u) => (v.stand === "fertig" ? datumKurz(u, v.ende) : ""),
      kopie: (v, u) => (v.stand === "fertig" ? datumLang(u, v.ende) : ""), setzen: ist("ende") },
    { id: "rest", titel: T("tp.h.rest"), titelLang: T("tp.h.restTitel"), art: "zahl", breite: 52, rechts: true,
      wert: (v) => v.restDauer ?? v.dauer, text: (v, u) => `${v.restDauer ?? v.dauer} ${u.t("tp.t")}`, kopie: (v) => String(v.restDauer ?? v.dauer),
      setzen: (s, text, u) => u.kern.setzeIst(s, { rest: zahlOderFehler(u, text, { min: 0, ganz: true }) }) },
    { id: "basisAnfang", titel: T("tp.h.basisAnfang"), art: "datum", breite: 72,
      wert: (v) => v.basis?.start || "", text: (v, u) => datumKurz(u, v.basis?.start), kopie: (v, u) => datumLang(u, v.basis?.start),
      summe: (z, u) => datumKurz(u, z.basis?.start) },
    { id: "basisEnde", titel: T("tp.h.basisEnde"), art: "datum", breite: 72,
      wert: (v) => v.basis?.ende || "", text: (v, u) => datumKurz(u, v.basis?.ende), kopie: (v, u) => datumLang(u, v.basis?.ende),
      summe: (z, u) => datumKurz(u, z.basis?.ende) },
    { id: "abwAnfang", titel: T("tp.h.abwAnfang"), titelLang: T("tp.h.abwTitel"), art: "zahl", breite: 62, rechts: true,
      wert: (v) => v.abw?.anfang ?? null, text: (v, u) => vorzeichen(u, v.abw?.anfang), kopie: (v) => String(v.abw?.anfang ?? "") },
    { id: "abwEnde", titel: T("tp.h.abwEnde"), titelLang: T("tp.h.abwTitel"), art: "zahl", breite: 62, rechts: true,
      wert: (v) => v.abw?.ende ?? null, text: (v, u) => vorzeichen(u, v.abw?.ende), kopie: (v) => String(v.abw?.ende ?? "") },
    { id: "abwDauer", titel: T("tp.h.abwDauer"), titelLang: T("tp.h.abwTitel"), art: "zahl", breite: 62, rechts: true,
      wert: (v) => v.abw?.dauer ?? null, text: (v, u) => vorzeichen(u, v.abw?.dauer), kopie: (v) => String(v.abw?.dauer ?? "") },
    { id: "bauteile", titel: T("tp.h.bauteile"), art: "zahl", breite: 60, rechts: true,
      wert: (v) => v.elemente.length, text: (v) => String(v.elemente.length), summe: (z) => String(z.elemente) },
  ];
}

/** A column for one of the user's own fields {id, name, typ, optionen}. */
export function feldSpalte(f) {
  const wert = (v, u) => u.kern.zustand.feldwerte[v.schluessel]?.[f.id] ?? null;
  return {
    id: `f:${f.id}`, titel: () => f.name, titelLang: (u) => u.t("tab.eigeneSpalte", u.t("feld.typ." + f.typ)), art: f.typ, eigen: true,
    breite: f.typ === "text" ? 140 : 80, rechts: f.typ === "zahl", optionen: f.optionen,
    wert: (v, u) => wert(v, u) ?? "",
    text: (v, u) => { const w = wert(v, u); return w == null ? "" : f.typ === "datum" ? datumKurz(u, w) : f.typ === "zahl" ? zahlText(u, w, 4) : String(w); },
    kopie: (v, u) => { const w = wert(v, u); return w == null ? "" : f.typ === "datum" ? datumLang(u, w) : f.typ === "zahl" ? zahlKopie(u, w, 6) : String(w); },
    setzen: (s, text, u) => u.kern.setzeFeld(s, f.id, feldWertLesen(f, text, u)),
  };
}

/** A typed value of an own field from text; "" → null; throws when it does not fit the type. */
export function feldWertLesen(f, text, u) {
  const s = String(text ?? "").trim();
  if (s === "") return null;
  if (f.typ === "zahl") { const n = zahlLesen(s, u.kern.sprache); if (Number.isNaN(n)) throw new Error(u.t("tab.zahlUnklar", s)); return n; }
  if (f.typ === "datum") return datumOderFehler(u, s);
  if (f.typ === "auswahl") {
    const o = (f.optionen || []).find((x) => x.toLowerCase() === s.toLowerCase());
    if (!o) throw new Error(u.t("feld.keineOption", s, f.optionen.join(", ")));
    return o;
  }
  return s;
}
