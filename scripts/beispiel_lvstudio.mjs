// Beispieldateien für LV-Studio: ein Plan mit allen Feldern, die LV-Studio lesen soll.
//   node scripts/beispiel_lvstudio.mjs [analyse.json] [zielordner]
// Vorgabe: demo/analyse/eichenhain.json → demo/lv-studio/ (demo/ ist erzeugt und nicht in git).
// Schreibt:
//   <Modell>_Plan.json            bauablauf-plan/1 mit Basisplan „Vertrag“, Statusdatum, Ist-Werten,
//                                 lose je Vorgang, nichtVorLv, und darin kosten (bauablauf-kosten/1)
//   fruehester-beginn.json        die gelesene lvstudio-fruehester-beginn/1 (erfundene Daten)
// Alle Daten sind erfunden: Modell, Preise (aus dem IFC-Kostenplan), Termine, Ist-Werte.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { erzeugeKern } from "../app/kern.js";

const [analysePfad = "demo/analyse/eichenhain.json", ziel = "demo/lv-studio"] = process.argv.slice(2);
const analyse = JSON.parse(readFileSync(analysePfad, "utf8"));
const k = erzeugeKern(analyse, { speichern: false });
mkdirSync(ziel, { recursive: true });

// 1. Basisplan „Vertrag“ vom ungestörten Plan
k.basisplanFestlegen("Vertrag");

// 2. LV-Studio: Zuschlag + Vorlauf für das Los des Trockenbaus (verschiebt den Plan gegen den Basisplan)
const tb = k.plan.vorgaenge.find((v) => v.gewerk === "Trockenbau" && v.lose?.length);
const los = tb?.lose[0] || "7";
const nichtVor = k.isoBei(k.plan.vorgaenge.filter((v) => v.gewerk === "Trockenbau").reduce((m, v) => Math.min(m, v.tagAnfang), Infinity) + 20);
const fb = { format: "lvstudio-fruehester-beginn/1", erzeugt: "2026-10-31", werkzeug: "LV-Studio",
  lose: [{ gewerk: "Trockenbau", los, zuschlag: "2027-03-15", vorlaufTage: 21, nichtVor }] };
writeFileSync(join(ziel, "fruehester-beginn.json"), JSON.stringify(fb, null, 1));
k.fruehesterBeginnImportieren(JSON.stringify(fb), "fruehester-beginn.json");

// 3. Ist-Werte bis etwa einem Drittel der Bauzeit (nach Plan), dann das Statusdatum
//    (in dieser Reihenfolge: ein Statusdatum ohne Ist-Werte schiebt alle Arbeit dahinter)
const status = k.isoBei(Math.round(k.plan.arbeitstage / 3));
for (const v of [...k.plan.vorgaenge]) {
  if (v.start > status) continue;
  if (v.ende <= status) k.setzeIst(v.schluessel, { anfang: v.start, ende: v.ende });
  else k.setzeIst(v.schluessel, { anfang: v.start, prozent: 40 });
}
k.setzeStatusdatum(status);

const name = basename(analysePfad, ".json").replace(/^./, (c) => c.toUpperCase());
writeFileSync(join(ziel, `${name}_Plan.json`), k.exportPlanJson());
const p = k.plan, ko = k.kosten;
console.log(`${join(ziel, `${name}_Plan.json`)}: ${p.vorgaenge.length} Vorgänge, Basisplan ${p.basisplan}, Statusdatum ${p.statusdatum},`
  + ` ${p.vorgaenge.filter((v) => v.nichtVorLv).length} mit nichtVorLv (Los ${los}), Leistungsmeldung ${ko.leistungsmeldung.length} Zeilen`);
