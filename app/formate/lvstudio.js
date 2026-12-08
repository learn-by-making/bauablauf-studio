// Bauablauf-Studio — the files LV-Studio writes for us (read only; no code shared with LV-Studio).
//
//   lvStudioLesen(text, analyse, datei) → { lvPreise, lvAuftraege, bericht } from lvstudio-lv/1
//   fruehesterBeginnLesen(text, datei)  → { datei, erzeugt, lose } from lvstudio-fruehester-beginn/1
//   fruehesterBeginnBereinigen(f)       → the same from a stored or parsed object, or null
//   auftragBereinigen(a)                → one Los's award { name, auftragnehmer, datum, quelle }
//
// Pure: text in, clean data out, no plan and no state (the model's analysis at most). The core
// (kern.js) applies the result as one undo step; the command line (cli.mjs) reads with the same
// functions. Errors are thrown with the app's texts (texte.js).
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { t } from "../texte.js";
import { losVonOz } from "../kosten.js";

export const LVSTUDIO_LV_FORMAT = "lvstudio-lv/1";
export const FRUEHESTER_BEGINN_FORMAT = "lvstudio-fruehester-beginn/1";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const fehler = (schluessel, ...werte) => new Error(t(schluessel, ...werte));

/**
 * LV-Studio's LVs (lvstudio-lv/1): per position the awarded price (auftragspreis, from the X86 award)
 * or else the LV's own unit price, matched to the model's positions (analyse.positionen) by the full OZ.
 * Optional: lvs[].auftrag (who the Los is awarded to; the Los from lvs[].los or the first OZ) and
 * mengenzeilen[].anteil with elementId (how the quantity splits over the model's elements; only
 * elements in analyse.elemente count, the others are counted in ohneBauteil).
 * → { lvPreise: { oz: { ep, quelle, datei, anteile? } }, lvAuftraege: { los: auftrag },
 *     bericht: { zugeordnet, ohneTreffer: [oz], auftraege, mitAnteilen, ohneBauteil, hinweise } }
 */
export function lvStudioLesen(text, analyse = {}, datei = "") {
  let d;
  try { d = JSON.parse(text); } catch { throw fehler("kosten.lvKeinJson"); }
  if (d?.format !== LVSTUDIO_LV_FORMAT || !Array.isArray(d.lvs)) throw fehler("kosten.lvFormat", d?.format || "?");
  const bekannt = new Set((analyse.positionen || []).map((p) => p.oz));
  const elemente = new Set((analyse.elemente || []).map((e) => e.id));
  const lvPreise = {}, lvAuftraege = {}, ohneTreffer = [];
  let mitAnteilen = 0, ohneBauteil = 0;
  for (const lvx of d.lvs) {
    const los = lvx.los != null && lvx.los !== "" ? String(lvx.los) : losVonOz(lvx.positionen?.[0]?.oz);
    if (los && lvx.auftrag && typeof lvx.auftrag === "object") lvAuftraege[los] = auftragBereinigen({ ...lvx.auftrag, name: lvx.name });
    for (const p of lvx.positionen || []) {
      const ep = p.auftragspreis?.wert ?? p.einheitspreis;
      if (ep == null || !p.oz) continue;
      if (!bekannt.has(p.oz)) { ohneTreffer.push(p.oz); continue; }
      const anteile = {};
      for (const m of Array.isArray(p.mengenzeilen) ? p.mengenzeilen : []) {
        if (!(+m?.anteil > 0)) continue;
        if (m.elementId && elemente.has(m.elementId)) anteile[m.elementId] = (anteile[m.elementId] || 0) + +m.anteil;
        else ohneBauteil++;
      }
      if (Object.keys(anteile).length) mitAnteilen++;
      lvPreise[p.oz] = { ep: +ep, quelle: p.auftragspreis ? p.auftragspreis.quelle || "x86" : "lv", datei: p.auftragspreis?.datei || datei,
                         ...(Object.keys(anteile).length ? { anteile } : {}) };
    }
  }
  return { lvPreise, lvAuftraege,
           bericht: { zugeordnet: Object.keys(lvPreise).length, ohneTreffer, auftraege: Object.keys(lvAuftraege).length, mitAnteilen, ohneBauteil,
                      hinweise: Array.isArray(d.hinweise) ? d.hinweise : [] } };
}

export function auftragBereinigen(a) {
  return { name: String(a.name || ""), auftragnehmer: String(a.auftragnehmer || ""), datum: ISO.test(a.datum) ? a.datum : null, quelle: String(a.quelle || "") };
}

/** the earliest start per Los (award date + lead time); datei = the file name, kept for the user */
export function fruehesterBeginnLesen(text, datei = "") {
  let d;
  try { d = JSON.parse(text); } catch { throw fehler("kosten.lvKeinJson"); }
  if (d?.format !== FRUEHESTER_BEGINN_FORMAT || !Array.isArray(d.lose)) throw fehler("fb.format", d?.format || "?");
  const f = fruehesterBeginnBereinigen({ ...d, datei });
  if (!f) throw fehler("fb.leer");
  return f;
}

/** lots without a valid "nicht vor" or without Los and trade are left out; null when none is left */
export function fruehesterBeginnBereinigen(f) {
  if (!f || typeof f !== "object" || !Array.isArray(f.lose)) return null;
  const lose = f.lose.filter((l) => l && ISO.test(l.nichtVor) && (l.los != null || l.gewerk))
    .map((l) => ({ los: l.los != null ? String(l.los) : "", gewerk: String(l.gewerk || ""), zuschlag: ISO.test(l.zuschlag) ? l.zuschlag : null,
                   vorlaufTage: Number.isFinite(+l.vorlaufTage) && l.vorlaufTage !== null ? +l.vorlaufTage : null, nichtVor: l.nichtVor }));
  return lose.length ? { datei: String(f.datei || ""), erzeugt: ISO.test(f.erzeugt) ? f.erzeugt : null, lose } : null;
}
