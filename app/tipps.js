// Tipps (nach LV-Studios Entscheidung 0044, eigener Code): ein kurzer Tipp beim Zeigen auf eine
// Station im Fahrplan oder auf einen Baustein, und ein Fenster beim ersten Besuch jeder Station.
// Die Tipps hängen an Station und Baustein, nicht am Layout; so hat jedes Layout, auch ein eigenes,
// alle Tipps. Kein DOM: tests/tipps.test.mjs prüft die Abdeckung. Die Anzeige steht in hilfen.js.
//
// Anker (wie in LV-Studio `art:id`):  station:<id>   baustein:<id>
// Texte in texte.js:  tipp.station.<id>.kurz / .lang     tipp.baustein.<id>.kurz
// Titel:              ti.<id> (Station)                   bs.<id> (Baustein)

import { BAUSTEINE, SEITEN } from "./layout-beschreibungen.js";

/** Die Stationen, die einen Tipp haben müssen; „weitere“ entsteht beim Auffangen. */
export const STATIONEN = [...Object.keys(SEITEN), "weitere"];
/** Bausteine ohne Tipp, mit Grund. */
export const OHNE_TIPP = {
  marke: "nur der Schriftzug",
  projektname: "nur der Name des Projekts",
  seitenname: "wiederholt den Namen der Station",
};
/** höchstens so lang ist ein kurzer Tipp */
export const KURZ_MAX = 80;
/** Wohin „mehr …“ in der Anleitung führt (Abschnitt „1 · …“ → hilfe-1). */
export const MEHR = { modell: "hilfe-1", abschnitte: "hilfe-2", terminplan: "hilfe-3", takt: "hilfe-3c",
  mengen: "hilfe-4", kosten: "hilfe-4a", filme: "hilfe-5" };

/** Der Katalog: alle Tipps in Katalogform (gleiche Felder wie in LV-Studio). `art`: hover · beides. */
export function tippKatalog() {
  return [
    ...STATIONEN.map((id) => ({ id: `station-${id}`, ziel: `station:${id}`, art: "beides", titel: `ti.${id}`,
      kurz: `tipp.station.${id}.kurz`, lang: `tipp.station.${id}.lang`, mehr: MEHR[id] || null })),
    ...Object.keys(BAUSTEINE).filter((id) => !OHNE_TIPP[id]).map((id) => ({ id: `baustein-${id}`, ziel: `baustein:${id}`, art: "hover",
      titel: `bs.${id}`, kurz: `tipp.baustein.${id}.kurz`, lang: null, mehr: null })),
  ];
}
const KATALOG = tippKatalog();
const JE_ANKER = new Map(KATALOG.map((x) => [x.ziel, x]));

/** der Tipp an einem Anker, oder null */
export const tippAm = (anker) => JE_ANKER.get(anker) || null;

/** Anker ohne vollständigen Text in `texte` (ein Sprach-Objekt aus texte.js): fehlender Titel oder
 *  kurzer Tipp, kurzer Tipp zu lang, bei Stationen fehlender langer Tipp. Leer = vollständig. */
export function tippAbdeckung(texte) {
  const fehlt = [];
  for (const x of KATALOG) {
    const kurz = texte[x.kurz];
    if (!texte[x.titel] || typeof kurz !== "string" || !kurz || kurz.length > KURZ_MAX || (x.lang && !texte[x.lang])) fehlt.push(x.ziel);
  }
  return fehlt;
}

/** Tipp-Texte in `texte`, deren Anker es nicht gibt (eine umbenannte Station oder ein umbenannter Baustein). */
export function verwaisteTipps(texte) {
  return Object.keys(texte).filter((k) => k.startsWith("tipp.")).map((k) => k.split(".").slice(1, 3).join(":"))
    .filter((a, i, l) => l.indexOf(a) === i && !JE_ANKER.has(a));
}

/** Der Tipp für den ersten Besuch einer Station, oder null: nicht bei „Tipps aus“, nicht im Gestalter,
 *  nicht zweimal, nicht solange ein anderes Fenster offen ist. */
export function erstbesuchTipp(station, { aus = false, gesehen = [], gestalter = false, offen = null } = {}) {
  if (aus || gestalter || offen || gesehen.includes(station)) return null;
  const x = tippAm(`station:${station}`);
  return x && x.art !== "hover" ? x : null;
}
