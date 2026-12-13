// Schedule from a model analysis, on the command line.
//   node app/cli.mjs analyse.json plan.json [--start=2027-03-01] [--optionen=Gebäude=q,...] [--kolonnen=Trockenbau=2,...]
//                    [--land=BE|keins] [--frei=2027-12-23..2028-01-02,...] [--leistung=Trockenbau.m²=60,...]
//                    [--projekt=datei.bauablauf.json] [--status=2027-06-30] [--fruehester=fruehester-beginn.json]
// --land: state for the public holidays (default BE), "keins" = only Monday–Friday.
// --frei: closures (Betriebsferien). --projekt: take the whole scenario from a project file
// saved in Bauablauf-Studio (bauablauf-projekt/1, /2 or /3, with its actuals and baselines); the
// other options change it (optionen, kolonnen and leistung per entry). --status: status date (work
// after it is rescheduled). --fruehester: LV-Studio's earliest start per Los
// (lvstudio-fruehester-beginn/1) as "Anfang nicht früher als". Goes the same way as the app
// (planweg.js): the chosen baseline and the variances in each task, the costs (bauablauf-kosten/1)
// in the plan, and the colour that applies per trade (farben: the project file's own colours, else the
// trade colours), so plan.json is what the app's button "Plan + Kosten (JSON)" downloads.
// Writes plan.json (bauablauf-plan/1) and plan.xml (MS Project XML).
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { msProjectXml } from "./engine.js";
import { planweg, planJson, projektLesen, zustandErgaenzen } from "./planweg.js";
import { fruehesterBeginnLesen } from "./formate/lvstudio.js";

const [ein, aus, ...rest] = process.argv.slice(2);
const opt = (name) => rest.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const paare = (s) => Object.fromEntries((s || "").split(",").filter(Boolean).map((p) => {
  const [k, v] = p.split("=");
  return [k, isNaN(+v) ? v : +v];
}));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const datum = (name) => {
  const d = opt(name);
  if (d !== undefined && !(ISO.test(d) && !isNaN(new Date(d)))) throw new Error(`--${name}=${d}: kein Datum (JJJJ-MM-TT)`);
  return d;
};
const analyse = JSON.parse(readFileSync(ein, "utf8"));
let zustand = {};
if (opt("projekt")) {
  const p = projektLesen(analyse, readFileSync(opt("projekt"), "utf8"), { projekt: analyse.projekt, elemente: analyse.elemente.length });
  for (const a of p.abweichungen) console.warn(`Achtung, ${opt("projekt")}: ${a}`);
  zustand = p.zustand;
}
if (opt("start")) zustand.start = datum("start");
if (opt("status")) zustand.statusdatum = datum("status");
if (opt("fruehester")) {
  try { zustand.fruehesterBeginn = fruehesterBeginnLesen(readFileSync(opt("fruehester"), "utf8"), basename(opt("fruehester"))); }
  catch (e) { throw new Error(`${opt("fruehester")}: ${e.message}`); }
}
if (opt("optionen")) zustand.optionen = { ...(zustand.optionen || {}), ...paare(opt("optionen")) };
if (opt("kolonnen")) zustand.kolonnen = { ...(zustand.kolonnen || {}), ...paare(opt("kolonnen")) };
if (opt("land") || opt("frei")) {
  zustand.kalender = { ...(zustand.kalender || {}) };
  if (opt("land")) zustand.kalender.bundesland = opt("land") === "keins" ? "" : opt("land").toUpperCase();
  if (opt("frei")) zustand.kalender.schliesszeiten = opt("frei").split(",").map((b) => { const [von, bis] = b.split(".."); return { von, bis: bis || von }; });
}
if (opt("leistung")) {
  zustand.leistung = { ...(zustand.leistung || {}) };
  for (const [k, v] of Object.entries(paare(opt("leistung")))) { const [g, e] = k.split("."); zustand.leistung[g] = { ...(zustand.leistung[g] || {}), [e]: v }; }
}
zustand = zustandErgaenzen(analyse, zustand);  // the options are cleaned like the app's input
const plan = planweg(analyse, zustand);
writeFileSync(aus, planJson(analyse, zustand, { plan }));
writeFileSync(aus.replace(/\.json$/, ".xml"), msProjectXml(plan));
console.log(`${plan.projekt}: ${plan.vorgaenge.length} Vorgänge in ${plan.abschnitte.length} Abschnitten, ${plan.start} – ${plan.ende} (${plan.wochen} Wochen, ${plan.arbeitstage} Arbeitstage), Spitze ${plan.spitzeParallel} parallel`);
console.log(`  Kalender: ${plan.kalender.bundesland ? `Feiertage ${plan.kalender.bundesland}` : "nur Mo–Fr"}${plan.kalender.schliesszeiten.length ? `, ${plan.kalender.schliesszeiten.length} Schließzeit(en)` : ""}`
  + `${plan.freieTage.length ? ` · frei im Bauzeitraum: ${plan.freieTage.filter((f) => f.datum <= plan.ende).map((f) => f.datum).join(", ")}` : ""}`);
const proGewerk = {};
for (const v of plan.vorgaenge) (proGewerk[v.gewerk] ||= []).push(v);
for (const [g, l] of Object.entries(proGewerk)) console.log(`  ${g.padEnd(34)} ${String(l.length).padStart(3)} Pakete  ${l[0].start} – ${l.at(-1).ende}`);
