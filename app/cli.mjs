// Schedule from a model analysis, on the command line.
//   node app/cli.mjs analyse.json plan.json [--start=2027-03-01] [--optionen=Gebäude=q,...] [--kolonnen=Trockenbau=2,...]
//                    [--land=BE|keins] [--frei=2027-12-23..2028-01-02,...] [--leistung=Trockenbau.m²=60,...]
//                    [--projekt=datei.bauablauf.json] [--status=2027-06-30] [--fruehester=fruehester-beginn.json]
// --land: state for the public holidays (default BE), "keins" = only Monday–Friday.
// --frei: closures (Betriebsferien). --projekt: take the whole scenario from a project file
// saved in Bauablauf-Studio (bauablauf-projekt/1 or /2, with its actuals). --status: status
// date (work after it is rescheduled). --fruehester: LV-Studio's earliest start per Los
// (lvstudio-fruehester-beginn/1) as "Anfang nicht früher als". The chosen baseline of a project
// file goes into each task as basisStart / basisEnde. Writes plan.json (bauablauf-plan/1) and
// plan.xml (MS Project XML).
import { readFileSync, writeFileSync } from "node:fs";
import { planen, msProjectXml } from "./engine.js";

const [ein, aus, ...rest] = process.argv.slice(2);
const opt = (name) => rest.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const paare = (s) => Object.fromEntries((s || "").split(",").filter(Boolean).map((p) => {
  const [k, v] = p.split("=");
  return [k, isNaN(+v) ? v : +v];
}));
const analyse = JSON.parse(readFileSync(ein, "utf8"));
const projekt = opt("projekt") ? JSON.parse(readFileSync(opt("projekt"), "utf8")) : null;
if (projekt && !/^bauablauf-projekt\/[12]$/.test(projekt.format)) throw new Error(`${opt("projekt")}: keine Projektdatei (bauablauf-projekt/1 oder /2)`);
const szenario = projekt ? { ...projekt.zustand } : { start: "2027-03-01" };
if (opt("start")) szenario.start = opt("start");
if (opt("status")) szenario.statusdatum = opt("status");
if (opt("fruehester")) {
  const f = JSON.parse(readFileSync(opt("fruehester"), "utf8"));
  if (f.format !== "lvstudio-fruehester-beginn/1") throw new Error(`${opt("fruehester")}: kein lvstudio-fruehester-beginn/1`);
  szenario.fruehesterBeginn = f;
}
if (opt("optionen")) szenario.optionen = paare(opt("optionen"));
if (opt("kolonnen")) szenario.kolonnen = paare(opt("kolonnen"));
if (opt("land") || opt("frei")) {
  szenario.kalender = { ...(szenario.kalender || {}) };
  if (opt("land")) szenario.kalender.bundesland = opt("land") === "keins" ? "" : opt("land").toUpperCase();
  if (opt("frei")) szenario.kalender.schliesszeiten = opt("frei").split(",").map((b) => { const [von, bis] = b.split(".."); return { von, bis: bis || von }; });
}
if (opt("leistung")) {
  szenario.leistung = { ...(szenario.leistung || {}) };
  for (const [k, v] of Object.entries(paare(opt("leistung")))) { const [g, e] = k.split("."); (szenario.leistung[g] ||= {})[e] = v; }
}
const plan = planen(analyse, szenario);
writeFileSync(aus, JSON.stringify(plan, null, 1));
writeFileSync(aus.replace(/\.json$/, ".xml"), msProjectXml(plan));
console.log(`${plan.projekt}: ${plan.vorgaenge.length} Vorgänge in ${plan.abschnitte.length} Abschnitten, ${plan.start} – ${plan.ende} (${plan.wochen} Wochen, ${plan.arbeitstage} Arbeitstage), Spitze ${plan.spitzeParallel} parallel`);
console.log(`  Kalender: ${plan.kalender.bundesland ? `Feiertage ${plan.kalender.bundesland}` : "nur Mo–Fr"}${plan.kalender.schliesszeiten.length ? `, ${plan.kalender.schliesszeiten.length} Schließzeit(en)` : ""}`
  + `${plan.freieTage.length ? ` · frei im Bauzeitraum: ${plan.freieTage.filter((f) => f.datum <= plan.ende).map((f) => f.datum).join(", ")}` : ""}`);
const proGewerk = {};
for (const v of plan.vorgaenge) (proGewerk[v.gewerk] ||= []).push(v);
for (const [g, l] of Object.entries(proGewerk)) console.log(`  ${g.padEnd(34)} ${String(l.length).padStart(3)} Pakete  ${l[0].start} – ${l.at(-1).ende}`);
