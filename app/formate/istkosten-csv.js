// Bauablauf-Studio — actual costs (Abschläge, Rechnungen) pasted from Excel or read from a CSV.
//
//   istKostenLesen(text, sprache) → { zeilen: [{ zeile, datum, betrag, ziel, text }], fehler: [{ zeile, meldung }] }
//
// Columns: Datum; Betrag; für (task V012, OZ 1.01.0010 or Los 1); Text. Pure: text in, clean data
// out, no plan and no state. The core (kern.js) resolves the targets and adds the costs as one
// undo step.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { t } from "../texte.js";
import { tabelleLesen, datumLesen, zahlLesen, zeilenMitNummer } from "../tabelle.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A head is recognised by a first cell that is not a date. Empty lines are skipped; zeile is the line
 * in the file as Excel shows it (from 1, the head and empty lines count). datum = ISO, betrag = number, ziel = the text as written or
 * null. A bad date (checked first) or amount goes to fehler; the target is not checked here.
 */
export function istKostenLesen(text, sprache = "de") {
  const roh = zeilenMitNummer(tabelleLesen(text));
  const kopf = roh[0] && !datumLesen(roh[0].r[0]);
  const zeilen = [], fehler = [];
  for (const { r, zeile } of kopf ? roh.slice(1) : roh) {
    const datum = ISO.test(r[0] || "") ? r[0] : datumLesen(r[0]);
    if (!datum) { fehler.push({ zeile, meldung: t("ist.datum", r[0] ?? "") }); continue; }
    const betrag = zahlLesen(r[1], sprache);
    if (!Number.isFinite(betrag)) { fehler.push({ zeile, meldung: t("tab.zahlUnklar", r[1]) }); continue; }
    zeilen.push({ zeile, datum, betrag, ziel: r[2] || null, text: r[3] || "" });
  }
  return { zeilen, fehler };
}
