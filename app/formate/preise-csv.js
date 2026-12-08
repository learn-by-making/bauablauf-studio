// Bauablauf-Studio — the price table as CSV, to fill in Excel and read back.
//
//   preiseCsv(zeilen, sprache)  → the table (Art; Schlüssel; Bezeichnung; Einheit; Menge; EP)
//   preiseLesen(text, sprache)  → { zeilen: [{ zeile, art, schluessel, ep }], fehler: [{ zeile, meldung }] }
//
// Pure: text in, clean data out, no plan and no state. The core (kern.js) applies the result as
// one undo step. Art is position (key = OZ), gewerk or kg (key = "name|unit"); ep null = no price.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { t } from "../texte.js";
import { tabelleLesen, tabelleSchreiben, zahlLesen, zeilenMitNummer } from "../tabelle.js";

const ARTEN = ["position", "gewerk", "kg"];
const KOPF = {
  de: ["Art", "Schlüssel", "Bezeichnung", "Einheit", "Menge", "EP"],
  en: ["Kind", "Key", "Name", "Unit", "Quantity", "Unit price"],
};

/** zeilen = the core's price lines { art, schluessel, name, einheit, menge?, ep }; semicolons, BOM and CRLF for Excel */
export function preiseCsv(zeilen, sprache = "de") {
  const en = sprache === "en";
  const zahl = (x) => (x != null ? String(x).replace(".", en ? "." : ",") : "");
  return "﻿" + tabelleSchreiben([KOPF[en ? "en" : "de"],
    ...zeilen.map((r) => [r.art, r.schluessel, r.name, r.einheit, zahl(r.menge), zahl(r.ep)])], ";") + "\r\n";
}

/**
 * The price table read back: a head is recognised by "Art"/"Kind" in its first cell; the price is the
 * last column, empty = clear the price (ep null). Empty lines are skipped; zeile is the line in the
 * file as Excel shows it (from 1, the head and empty lines count). A line with an unclear kind or key or a bad price goes to fehler.
 */
export function preiseLesen(text, sprache = "de") {
  const roh = zeilenMitNummer(tabelleLesen(text));
  const kopf = roh[0] && /art|kind/i.test(roh[0].r[0]);
  const zeilen = [], fehler = [];
  for (const { r, zeile } of kopf ? roh.slice(1) : roh) {
    const art = String(r[0] || "").trim().toLowerCase(), schluessel = String(r[1] || "").trim(), ep = String(r[r.length - 1] ?? "").trim();
    if (!ARTEN.includes(art) || !schluessel) { fehler.push({ zeile, meldung: t("kosten.zeileUnklar") }); continue; }
    if (!ep) { zeilen.push({ zeile, art, schluessel, ep: null }); continue; }
    const n = zahlLesen(ep, sprache);
    if (!(n >= 0)) { fehler.push({ zeile, meldung: t("tab.zahlUnklar", ep) }); continue; }
    zeilen.push({ zeile, art, schluessel, ep: n });
  }
  return { zeilen, fehler };
}
