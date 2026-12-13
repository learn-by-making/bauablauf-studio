// Zwischenstand: a numbered copy of the project file, downloaded as a simple backup. The working
// file and its name stay; the last number given is kept in the project (the optional field
// `zwischenstand` of the project file), so it counts on from any computer. The browser remembers the last
// number per working file's name; opening a file keeps the larger of its number and the one remembered for its
// name. Another browser (or a cleared one) knows only the numbers in the files. No DOM.
//
//   zwischenstandName(arbeitsdatei, nummer, datum) → "<Arbeitsdatei> Stand 03 2026-12-07.bauablauf.json"
//   naechsteNummer(zuletzt)                        → the next number (1 when there was none)
//   arbeitsdateiName(datei)                        → the working file's name of an opened file
//   zwischenstandLesen(wert)                       → the number of a project file (0 = none)
//   nummerBeimOeffnen(ausDatei, gemerkt)           → the number after opening a file
//   nummernLesen(gespeichert, name)                → the numbers per working file the browser remembers
//   istZwischenstand(datei)                        → whether a file name is a Zwischenstand's
//   heute()                                        → today as YYYY-MM-DD (local time)
//
// GPL-3.0-or-later, part of bauablauf-4d.

const STAND = / Stand \d{2,} \d{4}-\d{2}-\d{2}$/;

/** the last number given, cleaned: a positive whole number, else 0 */
export const zwischenstandLesen = (wert) => (Number.isInteger(wert) && wert > 0 ? wert : 0);

/** the number after `zuletzt`; also on the same day, also after 99 */
export const naechsteNummer = (zuletzt) => zwischenstandLesen(zuletzt) + 1;

/** the number after opening a project file: the larger of the file's and the one the browser remembers for the
 *  file's working name (so opening an older Zwischenstand, or an old file without the field, does not give a
 *  number twice; a name the browser does not know keeps the file's own) */
export const nummerBeimOeffnen = (ausDatei, gemerkt) => Math.max(zwischenstandLesen(ausDatei), zwischenstandLesen(gemerkt));

/** the numbers per working file's name from the browser storage ({ zwischenstaende: { name: n } }); an old single
 *  number (`zwischenstand`, as kept before) belongs to the working file of then (`name`) */
export function nummernLesen(gespeichert, name) {
  const alle = gespeichert?.zwischenstaende && typeof gespeichert.zwischenstaende === "object" && !Array.isArray(gespeichert.zwischenstaende)
    ? Object.fromEntries(Object.entries(gespeichert.zwischenstaende).filter(([n, w]) => n && zwischenstandLesen(w)))
    : {};
  const alt = zwischenstandLesen(gespeichert?.zwischenstand);
  if (alt && name && !alle[name]) alle[name] = alt;
  return alle;
}

/** the file name: the number two digits (three from 100), then the date */
export const zwischenstandName = (arbeitsdatei, nummer, datum) =>
  `${arbeitsdatei} Stand ${String(nummer).padStart(2, "0")} ${datum}.bauablauf.json`;

/** the name of an opened project file without its ending and without "Stand NN date", so a save
 *  after opening a Zwischenstand writes the working file again; the browser's " (1)" of a second
 *  download of the same name goes too */
export function arbeitsdateiName(datei) {
  const s = String(datei || "").split(/[\\/]/).pop()
    .replace(/\.json$/i, "").replace(/ \(\d+\)$/, "").replace(/\.bauablauf$/i, "").replace(/ \(\d+\)$/, "");
  return s.replace(STAND, "");
}

/** whether a file name is that of a Zwischenstand ("… Stand NN date.bauablauf.json") */
export const istZwischenstand = (datei) => STAND.test(String(datei || "").replace(/\.bauablauf\.json$/i, ""));

/** today in local time, YYYY-MM-DD */
export function heute(d = new Date()) {
  const zwei = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}
