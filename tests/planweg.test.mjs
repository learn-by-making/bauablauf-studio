// The one path from a project to the plan (app/planweg.js): the app (kern) and the
// command line (app/cli.mjs) write the same bauablauf-plan/1 from the same project.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { erzeugeKern } from "../app/kern.js";
import { planweg, projektLesen, projektSchreiben, PROJEKT_FORMAT } from "../app/planweg.js";
import { SPALTEN_SAETZE } from "../app/tabelle.js";
import { t } from "../app/texte.js";

const ANALYSE = fileURLToPath(new URL("../demo/analyse/eichenhain.json", import.meta.url));
const CLI = fileURLToPath(new URL("../app/cli.mjs", import.meta.url));
const analyse = JSON.parse(readFileSync(ANALYSE, "utf8"));
const neuerKern = () => erzeugeKern(analyse, { speichern: false });

/** run app/cli.mjs with a project file in a temp folder; returns the written plan */
function cli(projektJson, ...optionen) {
  const ordner = mkdtempSync(join(tmpdir(), "planweg-"));
  try {
    const projekt = join(ordner, "p.bauablauf.json"), plan = join(ordner, "plan.json");
    writeFileSync(projekt, projektJson);
    execFileSync(process.execPath, [CLI, ANALYSE, plan, `--projekt=${projekt}`, ...optionen], { stdio: "pipe" });
    return JSON.parse(readFileSync(plan, "utf8"));
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

test("cli.mjs --projekt: a project saved by the app gives the app's plan, with baseline, variances and costs", () => {
  const k = neuerKern();
  k.basisplanFestlegen("Vertrag");
  k.setzeKolonnen("Trockenbau", 3);  // the plan moves away from the baseline
  const erster = k.plan.vorgaenge[0];
  k.setzeStatusdatum(erster.ende);
  k.setzeIst(erster.schluessel, { anfang: erster.start, ende: erster.ende });
  const projekt = k.exportProjekt();
  assert.equal(JSON.parse(projekt).format, "bauablauf-projekt/3");

  const app = JSON.parse(k.exportPlanJson()), aus = cli(projekt);
  assert.equal(aus.format, "bauablauf-plan/1");
  assert.equal(aus.basisplan, "Vertrag");
  assert.deepEqual([aus.start, aus.ende, aus.basisEnde, aus.abwEnde, aus.verspaetet, aus.verschoben],
                   [app.start, app.ende, app.basisEnde, app.abwEnde, app.verspaetet, app.verschoben]);
  assert.ok(aus.vorgaenge.some((v) => v.abw.ende !== 0), "the plan has moved away from its baseline");
  const kurz = (p) => p.vorgaenge.map((v) => [v.schluessel, v.start, v.ende, v.basisStart, v.basisEnde, v.fortschritt, v.abw]);
  assert.deepEqual(kurz(aus), kurz(app));
  assert.ok(aus.kosten, "the CLI's plan carries bauablauf-kosten/1 like the app's");
  assert.deepEqual(aus.kosten, app.kosten);
});

test("projektLesen: /1 is migrated, a newer format or a plan file is refused, another model is reported", () => {
  const s = neuerKern().plan.vorgaenge[0].schluessel;
  const alt = { format: "bauablauf-projekt/1", modell: { projekt: analyse.projekt, elemente: 3 },
    zustand: { start: "2027-04-01", aenderungen: { [s]: { dauer: 9, fortschritt: 40 } },
               basisplan: { [s]: { start: "2027-04-01", ende: "2027-04-09", dauer: 7 } }, unbekannt: 1 } };
  const { zustand, abweichungen } = projektLesen(analyse, JSON.stringify(alt), { projekt: analyse.projekt, elemente: analyse.elemente.length });
  assert.deepEqual(zustand.aenderungen[s], { dauer: 9 });
  assert.deepEqual(zustand.ist[s], { prozent: 40 });
  assert.equal(zustand.basisplaene.length, 1);
  assert.equal(zustand.basisAktiv, 0);
  assert.deepEqual(zustand.basisplaene[0].vorgaenge[s], { start: "2027-04-01", ende: "2027-04-09", dauer: 7 });
  assert.ok(!("unbekannt" in zustand) && !("basisplan" in zustand));
  assert.equal(abweichungen.length, 1, "3 elements in the file, more in the model");
  assert.throws(() => projektLesen(analyse, JSON.stringify({ ...alt, format: "bauablauf-projekt/4" })));
  assert.throws(() => projektLesen(analyse, JSON.stringify({ format: "bauablauf-plan/1", vorgaenge: [] })));
  assert.throws(() => projektLesen(analyse, "kein json"));
});

test("planweg: an old state as it is gives the plan with baseline and variances, without the core", () => {
  const v0 = neuerKern().plan.vorgaenge[0];
  // bauablauf-projekt/1 style, not cleaned: one baseline (basisplan), % complete as a task change
  const p = planweg(analyse, { start: v0.start, statusdatum: v0.ende,
    aenderungen: { [v0.schluessel]: { fortschritt: 50 } },
    basisplan: { [v0.schluessel]: { start: v0.start, ende: v0.start, dauer: 1 } } });
  const v = p.vorgaenge.find((x) => x.schluessel === v0.schluessel);
  assert.equal(p.basisplan, "Basisplan");
  assert.equal(p.basisEnde, v0.start);
  assert.deepEqual([v.basisStart, v.basisEnde], [v0.start, v0.start]);
  assert.equal(v.fortschritt, 50);
  assert.equal(v.abw.ampel, "verspaetet", "half done at the status date, due on the first day");
  assert.ok(p.verspaetet >= 1);
  assert.equal(p.abwEnde > 0, true);
  assert.equal(p.vorgaenge.filter((x) => x.basis).length, 1, "only the task in the baseline has one");
});

test("cli.mjs: options change the project's state, an invalid date is an error, not a silent default", () => {
  const k = neuerKern();
  k.setzeKolonnen("Trockenbau", 2);
  k.setzeKolonnen("Estrich", 2);
  const projekt = k.exportProjekt();
  const aus = cli(projekt, "--kolonnen=Trockenbau=3", "--start=2027-05-03");
  assert.deepEqual([aus.szenario.kolonnen.Trockenbau, aus.szenario.kolonnen.Estrich], [3, 2], "Trockenbau from the option, Estrich from the file");
  assert.equal(aus.start, "2027-05-03");
  assert.throws(() => cli(projekt, "--start=3.5.2027"), /--start=3\.5\.2027/);
  assert.throws(() => cli(projekt, "--status=2027-13-45"), /--status/);
});

test("cli.mjs --fruehester: reads with the app's reader; a wrong file names the file and the app's text", () => {
  const projekt = neuerKern().exportProjekt();
  const ordner = mkdtempSync(join(tmpdir(), "planweg-fb-"));
  try {
    const fb = join(ordner, "fb.json");
    writeFileSync(fb, JSON.stringify({ format: "lvstudio-lv/1", lvs: [] }));
    assert.throws(() => cli(projekt, `--fruehester=${fb}`),
      (e) => String(e.stderr).includes(`${fb}: ${t("fb.format", "lvstudio-lv/1")}`));
    writeFileSync(fb, "{kaputt");
    assert.throws(() => cli(projekt, `--fruehester=${fb}`), (e) => String(e.stderr).includes(`${fb}: ${t("kosten.lvKeinJson")}`));
    writeFileSync(fb, JSON.stringify({ format: "lvstudio-fruehester-beginn/1", lose: [{ los: "1", nichtVor: "2030-01-07" }] }));
    const erster = cli(projekt, `--fruehester=${fb}`).vorgaenge.find((v) => v.nichtVorLv);
    assert.equal(erster?.nichtVorLv.nichtVor, "2030-01-07", "a task of Los 1 waits for LV-Studio's date");
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});

test("projektSchreiben: the project file in a fixed order; projektLesen gives it back with table and view cleaned", () => {
  const k = neuerKern();
  const daten = { modell: k.modell, zustand: k.zustand, szenarien: [], gespeichert: "2026-12-05T10:00:00.000Z",
                  tabelle: { satz: "standard", spalten: ["name", "dauer"], breiten: { name: 200 }, saetze: {} }, auswertung: null, ansicht: { zeit: 0.5 } };
  const text = projektSchreiben(daten);
  const d = JSON.parse(text);
  assert.deepEqual(Object.keys(d), ["format", "programm", "gespeichert", "modell", "zustand", "szenarien", "tabelle", "auswertung", "ansicht"]);
  assert.deepEqual([d.format, d.programm, d.gespeichert], [PROJEKT_FORMAT, "Bauablauf-Studio", "2026-12-05T10:00:00.000Z"]);
  assert.ok(text.startsWith('{\n "format"'), "indented by one space, as before");
  const p = projektLesen(analyse, text, k.modell);
  assert.deepEqual(p.tabelle, daten.tabelle);
  assert.deepEqual(p.ansicht, { zeit: 0.5 });
  assert.deepEqual(p.abweichungen, []);
});

test("projektLesen: table and view cleaned; missing or unusable ones are null", () => {
  const k = neuerKern();
  const datei = (mehr) => JSON.stringify({ format: PROJEKT_FORMAT, zustand: k.zustand, ...mehr });
  const p = projektLesen(analyse, datei({ tabelle: { spalten: ["name", 3], breiten: { name: 10, dauer: "80.4" }, saetze: { standard: ["x"], eigene: ["name"] } },
                                          ansicht: { zeit: "0.25" } }));
  assert.deepEqual(p.tabelle, { satz: "standard", spalten: ["name"], breiten: { dauer: 80 }, saetze: { eigene: ["name"] } });
  assert.deepEqual(p.ansicht, { zeit: 0.25 });
  const leer = projektLesen(analyse, datei({}));
  assert.deepEqual([leer.tabelle, leer.ansicht], [null, null]);
  assert.equal(projektLesen(analyse, datei({ ansicht: { zeit: -1 } })).ansicht, null);
  assert.deepEqual(projektLesen(analyse, datei({ tabelle: "kaputt" })).tabelle.spalten, [...SPALTEN_SAETZE.standard], "an unusable table gives the default columns");
});
