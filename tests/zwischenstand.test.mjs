// Zwischenstand (app/zwischenstand.js and the core): a numbered copy of the project file as a backup,
// the number in the project, the working file's name kept.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { erzeugeKern } from "../app/kern.js";
import { zwischenstandName, naechsteNummer, arbeitsdateiName, nummerBeimOeffnen } from "../app/zwischenstand.js";
import { projektLesen } from "../app/planweg.js";

const ANALYSE = fileURLToPath(new URL("../demo/analyse/eichenhain.json", import.meta.url));
const CLI = fileURLToPath(new URL("../app/cli.mjs", import.meta.url));
const analyse = JSON.parse(readFileSync(ANALYSE, "utf8"));
/** a core whose downloads are kept in a list instead of the browser */
function neuerKern() {
  const k = erzeugeKern(analyse, { speichern: false });
  k.geladen = [];
  k.herunterladen = (name, inhalt) => { k.geladen.push({ name, inhalt }); };
  return k;
}

test("the name: <working file> Stand NN <date>.bauablauf.json, 01 the first time, three digits from 100", () => {
  assert.equal(naechsteNummer(undefined), 1);
  assert.equal(naechsteNummer(0), 1);
  assert.equal(zwischenstandName("Buerohaus_Eichenhain", naechsteNummer(undefined), "2026-12-07"), "Buerohaus_Eichenhain Stand 01 2026-12-07.bauablauf.json");
  assert.equal(naechsteNummer(3), 4);
  assert.equal(naechsteNummer(99), 100);
  assert.equal(zwischenstandName("Projekt", 100, "2027-01-02"), "Projekt Stand 100 2027-01-02.bauablauf.json");
});

test("opening: the name of a Zwischenstand leads back to the working file's name", () => {
  assert.equal(arbeitsdateiName("Buerohaus_Eichenhain Stand 03 2026-12-07.bauablauf.json"), "Buerohaus_Eichenhain");
  assert.equal(arbeitsdateiName("Mein Projekt Stand 104 2027-01-02.bauablauf.json"), "Mein Projekt");
  assert.equal(arbeitsdateiName("Mein Projekt.bauablauf.json"), "Mein Projekt");
  assert.equal(arbeitsdateiName("Mein Projekt.json"), "Mein Projekt");
  // a second download of the same name, as the browser numbers it
  assert.equal(arbeitsdateiName("Mein Projekt Stand 03 2026-12-07.bauablauf (1).json"), "Mein Projekt");
  // "Stand" inside a name is not a Zwischenstand
  assert.equal(arbeitsdateiName("Stand 2027.bauablauf.json"), "Stand 2027");
});

test("Zwischenstand speichern: downloads a copy, counts up on the same day too, the working file keeps its name", () => {
  const k = neuerKern();
  assert.equal(k.zwischenstand, 0);
  assert.equal(k.zwischenstandSpeichern("2026-12-07"), `${k.dateiname} Stand 01 2026-12-07.bauablauf.json`);
  assert.equal(k.zwischenstandSpeichern("2026-12-07"), `${k.dateiname} Stand 02 2026-12-07.bauablauf.json`);
  assert.equal(k.zwischenstand, 2);
  assert.deepEqual(k.geladen.map((d) => d.name), [`${k.dateiname} Stand 01 2026-12-07.bauablauf.json`, `${k.dateiname} Stand 02 2026-12-07.bauablauf.json`]);
  // the copy is the project file with the number it got
  assert.equal(JSON.parse(k.geladen[1].inhalt).zwischenstand, 2);
  k.projektSpeichern();
  assert.equal(k.geladen[2].name, `${k.dateiname}.bauablauf.json`);
  assert.equal(JSON.parse(k.geladen[2].inhalt).zwischenstand, 2);
});

test("counting up is no undo step: Ctrl+Z does not take a Zwischenstand back", () => {
  const k = neuerKern();
  k.setzeKolonnen("Trockenbau", 3);
  const vorher = k.verlauf;
  k.zwischenstandSpeichern("2026-12-07");
  assert.deepEqual(k.verlauf, vorher);
  k.rueckgaengig();
  assert.equal(k.zwischenstand, 1);
  assert.equal(k.zwischenstandSpeichern("2026-12-07"), `${k.dateiname} Stand 02 2026-12-07.bauablauf.json`);
});

test("the number travels with the project file; a file without the field opens without error and starts at 01", () => {
  const a = neuerKern();
  const ohne = a.exportProjekt();
  assert.ok(!("zwischenstand" in JSON.parse(ohne)), "no field until a Zwischenstand was saved");
  a.zwischenstandSpeichern("2026-12-07"); a.zwischenstandSpeichern("2026-12-07"); a.zwischenstandSpeichern("2026-12-07");
  const mit = a.exportProjekt();

  const b = neuerKern();  // another computer
  assert.equal(b.projektOeffnen(mit).geoeffnet, true);
  assert.equal(b.zwischenstandSpeichern("2026-12-08"), `${b.dateiname} Stand 04 2026-12-08.bauablauf.json`);
  const c = neuerKern();  // a third computer, nothing remembered
  assert.equal(c.projektOeffnen(ohne).geoeffnet, true);
  assert.equal(c.zwischenstand, 0);
  assert.equal(c.zwischenstandSpeichern("2026-12-08"), `${c.dateiname} Stand 01 2026-12-08.bauablauf.json`);
  assert.equal(projektLesen(analyse, ohne).zwischenstand, 0);
  assert.equal(projektLesen(analyse, mit).zwischenstand, 3);
});

test("opening keeps the larger number: the file's or the one remembered in the browser for the same project name", () => {
  assert.equal(nummerBeimOeffnen(2, 5), 5);
  assert.equal(nummerBeimOeffnen(7, 5), 7);
  assert.equal(nummerBeimOeffnen(0, 5), 5);  // an old file without the field
  assert.equal(nummerBeimOeffnen(2, undefined), 2);  // a name this browser does not know: the file's own count
  assert.equal(nummerBeimOeffnen(0, undefined), 0);

  // 01–05 saved, "Stand 02" opened, a Zwischenstand saved again: 06, not a second 03
  const a = neuerKern();
  for (let i = 0; i < 5; i++) a.zwischenstandSpeichern("2026-12-07");
  const stand02 = a.geladen[1];
  assert.equal(JSON.parse(stand02.inhalt).zwischenstand, 2);
  assert.equal(a.projektOeffnen(stand02.inhalt, { datei: `${a.dateiname} Stand 02 2026-12-07.bauablauf.json` }).geoeffnet, true);
  assert.equal(a.zwischenstand, 5);
  assert.equal(a.zwischenstandSpeichern("2026-12-09"), `${a.dateiname} Stand 06 2026-12-09.bauablauf.json`);

  // an old working file of the same name without the field does not set the count back
  const alt = neuerKern().exportProjekt();
  assert.ok(!("zwischenstand" in JSON.parse(alt)));
  assert.equal(a.projektOeffnen(alt, { datei: `${a.dateiname}.bauablauf.json` }).geoeffnet, true);
  assert.equal(a.zwischenstand, 6);
  assert.equal(a.zwischenstandSpeichern("2026-12-09"), `${a.dateiname} Stand 07 2026-12-09.bauablauf.json`);

  // a file of another name counts on from its own number
  assert.equal(a.projektOeffnen(stand02.inhalt, { datei: "Anderes Projekt.bauablauf.json" }).geoeffnet, true);
  assert.equal(a.zwischenstand, 2);
  assert.equal(a.zwischenstandSpeichern("2026-12-09"), "Anderes Projekt Stand 03 2026-12-09.bauablauf.json");
});

test("the number is remembered per working file: another file opened in between does not make a number repeat", () => {
  // 01–05 saved, "Variante B" opened, "Stand 02" opened again, a Zwischenstand saved: 06, not a second 03
  const a = neuerKern();
  for (let i = 0; i < 5; i++) a.zwischenstandSpeichern("2026-12-07");
  const stand02 = a.geladen[1];
  assert.equal(a.projektOeffnen(neuerKern().exportProjekt(), { datei: "Variante B.bauablauf.json" }).geoeffnet, true);
  assert.equal(a.zwischenstand, 0);
  assert.equal(a.zwischenstandSpeichern("2026-12-08"), "Variante B Stand 01 2026-12-08.bauablauf.json");
  assert.equal(a.projektOeffnen(stand02.inhalt, { datei: `${a.dateiname} Stand 02 2026-12-07.bauablauf.json` }).geoeffnet, true);
  assert.equal(a.zwischenstandSpeichern("2026-12-09"), `${a.dateiname} Stand 06 2026-12-09.bauablauf.json`);
  // and back to "Variante B": its own count goes on
  assert.equal(a.projektOeffnen(neuerKern().exportProjekt(), { datei: "Variante B.bauablauf.json" }).geoeffnet, true);
  assert.equal(a.zwischenstandSpeichern("2026-12-09"), "Variante B Stand 02 2026-12-09.bauablauf.json");
});

test("in the browser storage: one number per working file; an old single number belongs to the working file of then", () => {
  const ablage = new Map();
  globalThis.localStorage = { getItem: (k) => ablage.get(k) ?? null, setItem: (k, v) => ablage.set(k, String(v)) };
  try {
    const schluessel = "test:zwischenstand";
    ablage.set(schluessel, JSON.stringify({ arbeitsdatei: "Alt", zwischenstand: 4 }));  // as 0.2.0 kept it
    const a = erzeugeKern(analyse, { speicherSchluessel: schluessel });
    a.herunterladen = () => {};
    assert.equal(a.arbeitsdatei, "Alt");
    assert.equal(a.zwischenstand, 4);
    assert.equal(a.zwischenstandSpeichern("2026-12-09"), "Alt Stand 05 2026-12-09.bauablauf.json");
    a.projektOeffnen(neuerKern().exportProjekt(), { datei: "Neu.bauablauf.json" });  // a file without a number
    a.zwischenstandSpeichern("2026-12-09");
    const b = erzeugeKern(analyse, { speicherSchluessel: schluessel });  // the page loaded again
    b.herunterladen = () => {};
    assert.equal(b.arbeitsdatei, "Neu");
    assert.equal(b.zwischenstand, 1);
    b.projektOeffnen(b.exportProjekt(), { datei: "Alt Stand 02 2026-12-07.bauablauf.json" });
    assert.equal(b.zwischenstand, 5, "the number of „Alt“ is still remembered");
  } finally {
    delete globalThis.localStorage;
  }
});

test("opening a Zwischenstand: the next save writes the working file, not the Zwischenstand", () => {
  const a = neuerKern();
  a.zwischenstandSpeichern("2026-12-07");
  const datei = a.geladen[0];
  const b = neuerKern();
  assert.equal(b.projektOeffnen(datei.inhalt, { datei: "Mein Projekt Stand 01 2026-12-07.bauablauf.json" }).geoeffnet, true);
  assert.equal(b.arbeitsdatei, "Mein Projekt");
  b.projektSpeichern();
  assert.equal(b.geladen.at(-1).name, "Mein Projekt.bauablauf.json");
  assert.equal(b.zwischenstandSpeichern("2026-12-09"), "Mein Projekt Stand 02 2026-12-09.bauablauf.json");
  // without a file name (the app opened a text) the working file stays as it was
  assert.equal(neuerKern().arbeitsdatei, a.dateiname);
});

test("cli.mjs --projekt reads a project file with the field: the same plan as from the file without it", () => {
  const k = neuerKern();
  k.setzeKolonnen("Trockenbau", 3);
  const ohne = k.exportProjekt();
  k.zwischenstandSpeichern("2026-12-07");
  const mit = k.exportProjekt();
  assert.equal(JSON.parse(mit).zwischenstand, 1);
  const ordner = mkdtempSync(join(tmpdir(), "zwischenstand-"));
  try {
    const plaene = [ohne, mit].map((text, i) => {
      const projekt = join(ordner, `p${i}.bauablauf.json`), plan = join(ordner, `plan${i}.json`);
      writeFileSync(projekt, text);
      execFileSync(process.execPath, [CLI, ANALYSE, plan, `--projekt=${projekt}`], { stdio: "pipe" });
      return [readFileSync(plan, "utf8"), readFileSync(plan.replace(/\.json$/, ".xml"), "utf8")];
    });
    assert.equal(JSON.parse(plaene[1][0]).format, "bauablauf-plan/1");
    assert.equal(plaene[1][0], plaene[0][0], "plan.json equal");
    assert.equal(plaene[1][1], plaene[0][1], "plan.xml equal");
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});
