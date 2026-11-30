// Bedienung der gebauten App im Browser: jede Seite jedes Layouts, Collage bei filme, Kennzahl je
// Seite, Stand, Abspielen, Farbe Soll/Ist mit Rückmeldung, Schublade der Präsentation, Deep-Links,
// Sprache, Layout wechseln, eigenes Layout aus einer Datei, Gestalter (technische Namen, Gestaltung,
// eigenes Raster, Paletten, Formen, studio-gestaltung/1 und Hausgestaltung), Tipps und Einstellungen;
// dazu Konsolenfehler.
// Ergänzt tests/*.test.mjs, die keinen Browser haben.
//
//   node scripts/browser_pruefen.mjs <gebaute App .html>      (jedes Modell; Voraussetzungen: browser.mjs)
//
// Erwartete Zahlen (Kennzahlen, Datum, Gewerke) kommen aus dem Kern der Seite, nicht aus dem Skript.
//
// Exit-Code 1, wenn eine Prüfung fehlschlägt oder die Konsole einen Fehler zeigt.

import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { starteBrowser, htmlArgument } from "./browser.mjs";

const html = htmlArgument();
const browser = await starteBrowser();
const fehler = [], ergebnisse = [];
const pruefe = (name, ok, info = "") => ergebnisse.push(`${ok ? "ok  " : "FEHL"} ${name}${info ? " — " + info : ""}`);
// Tipps sind in allen Prüfungen aus (ein Fenster beim ersten Besuch läge über Knöpfen), außer bei { tipps: true }
const TIPPS_AUS = `if (!localStorage.getItem("bauablauf-studio:tipps")) localStorage.setItem("bauablauf-studio:tipps", '{"aus":true}');`;
async function seite(hash, vorher = null, { tipps = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  if (!tipps) await ctx.addInitScript(TIPPS_AUS);
  if (vorher) await ctx.addInitScript(vorher);
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error") fehler.push(`${hash}: ${m.text()}`); });
  p.on("pageerror", (e) => fehler.push(`${hash}: ${e.message}`));
  p.setDefaultTimeout(5000);  // ein fehlender Knopf soll schnell als FEHL enden
  await p.goto(pathToFileURL(html).href + "#" + hash); await p.waitForTimeout(1200);
  return p;
}
/** öffnet die App mit `hash` und prüft; bricht etwas ab, wird es eine FEHL-Zeile und es geht weiter */
async function mit(name, hash, fn, vorher = null, optionen = {}) {
  const p = await seite(hash, vorher, optionen);
  try { await fn(p); } catch (e) { pruefe(`${name}: abgebrochen`, false, e.message.split("\n")[0]); }
  await p.context().close();
}

// Auswahlfenster: vier Karten, Schlicht versteckt
await mit("auswahl", "", async (p) => pruefe("Auswahl zeigt 4 Layouts", (await p.locator(".wahl-layout").count()) === 4));

for (const layout of ["stapel", "reiter", "tisch", "praesentation", "schlicht"]) await mit(layout, `layout=${layout}`, async (p) => {
  const knoepfe = p.locator("nav[class*=-navigation] button");
  const n = await knoepfe.count();
  for (let i = 0; i < n; i++) {
    if (layout === "praesentation" && await p.locator(".pr-schublade").isHidden()) await p.click(".pr-ecke button:has-text('Werkzeuge')");
    await knoepfe.nth(i).click(); await p.waitForTimeout(250);
    const s = await knoepfe.nth(i).getAttribute("data-s");
    const an = await p.locator(`nav[class*=-navigation] button.an`).getAttribute("data-s");
    const inhalt = await p.locator(`.seite-platz[data-seite="${s}"] > *`).count();
    pruefe(`${layout}: Seite ${s}`, an === s && inhalt > 0);
    if (s === "filme") pruefe(`${layout}: filme zeigt Collage`, await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht) === "collage");
  }
  // nach filme wieder Gesamtansicht
  await knoepfe.nth(0).click(); await p.waitForTimeout(200);
  pruefe(`${layout}: danach Gesamtansicht`, await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht) === "gesamt");
  // Kennzahl je Seite: die Navigation zeigt, was der Kern rechnet, und folgt ihm
  const kennzahlen = async () => p.evaluate(() => ({ kern: bauablauf.schrittKennzahlen(),
    nav: Object.fromEntries([...document.querySelectorAll("nav[class*=-navigation] button")].map((b) => [b.dataset.s, b.querySelector("small").textContent.trim()])) }));
  const gleich = ({ kern, nav }) => Object.entries(nav).every(([s, text]) => text === kern[s]);
  const k1 = await kennzahlen();
  await p.evaluate(() => bauablauf.szenarioMerken("X")); await p.waitForTimeout(100);
  const k2 = await kennzahlen();
  pruefe(`${layout}: Kennzahl je Seite`, gleich(k1) && gleich(k2) && k1.kern.filme !== k2.kern.filme, JSON.stringify(k2.nav));
  // Stand folgt dem Stichtag
  await p.evaluate(() => bauablauf.setzeZeit(0)); await p.waitForTimeout(100);
  const stand = await p.locator(".pn-stand").first().textContent();
  const soll = await p.evaluate(() => ({ datum: [bauablauf.datumBei(0, { day: "numeric", month: "numeric", year: "numeric" }),
    bauablauf.datumBei(0, { day: "numeric", month: "long", year: "numeric" })], gewerk: bauablauf.gewerkeBei(0)[0] }));
  pruefe(`${layout}: Stand am Tag 0`, soll.datum.some((d) => stand.includes(d)) && stand.includes(soll.gewerk), stand);
  // Abspielen
  const play = layout === "praesentation" ? ".pn-abspielen" : ".b3d-play";
  await p.click(play); await p.waitForTimeout(400);
  const laeuft = await p.evaluate(() => bauablauf.laeuft); await p.click(play);
  pruefe(`${layout}: Abspielen`, laeuft === true && (await p.evaluate(() => bauablauf.laeuft)) === false);
  // Farbe Soll/Ist und Rückmeldung
  const farbe = ".b3d-farbe";  // in der 3D-Leiste oder (Präsentation) bei den Ansicht-Knöpfen
  await p.selectOption(farbe, "sollist");
  await p.evaluate(() => { const v = bauablauf.plan.vorgaenge.find((x) => x.elemente.length); bauablauf.waehle({ elemente: [v.elemente[0]], vorgaenge: [v.schluessel], quelle: "3d" }); });
  await p.waitForTimeout(200);
  pruefe(`${layout}: Soll/Ist-Rückmeldung`, await p.locator(".b3d-melden").isVisible());
});

// Präsentation: Schublade auf und zu; Deep-Link öffnet sie
await mit("praesentation", "layout=praesentation", async (p) => {
  pruefe("praesentation: Schublade zu beim Start", await p.locator(".pr-schublade").isHidden());
  await p.click(".pr-ecke button:has-text('Werkzeuge')");
  pruefe("praesentation: Schublade auf", await p.locator(".pr-schublade").isVisible());
  await p.click(".pr-schublade-kopf button:has-text('schließen')");
  pruefe("praesentation: Schublade zu", await p.locator(".pr-schublade").isHidden());
  await p.click(".pr-ansichten button[data-a=schnitt]"); await p.waitForTimeout(200);
  pruefe("praesentation: Ansicht-Knopf", (await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht)) === "schnitt" && (await p.locator(".pr-ansichten button.an").getAttribute("data-a")) === "schnitt");
});
await mit("praesentation", "layout=praesentation&schritt=terminplan", async (p) =>
  pruefe("praesentation: #schritt öffnet Schublade", await p.locator(".pr-schublade").isVisible() && await p.locator("label:has-text('Frühester Beginn')").first().isVisible()));
await mit("tisch", "layout=tisch&schritt=kosten", async (p) =>
  pruefe("tisch: #schritt=kosten", (await p.locator(".ti-navigation button.an").getAttribute("data-s")) === "kosten"));
// Sprache: EN baut neu
await mit("reiter", "layout=reiter", async (p) => {
  await p.click(".pn-sprache button[data-s=en]"); await p.waitForTimeout(1500);
  pruefe("reiter: EN", (await p.locator(".rt-navigation button").first().textContent()).includes("01. model"));
  pruefe("reiter: großes Wort", (await p.locator(".rt-wort").textContent()) === ".model");
});
// Layout wechseln öffnet die Auswahl
await mit("schlicht", "layout=schlicht", async (p) => {
  await p.click(".sl-kopf button:has-text('Layout')"); await p.waitForTimeout(1500);
  pruefe("schlicht: Layout wechseln", (await p.locator(".wahl-layout").count()) === 4);
});

// Eigenes Layout aus der Beispiel-Datei: Gruppen sitzen dort, wo die Datei sie hinsetzt
const beispiel = readFileSync(new URL("../app/beispiele/bauleitung.bauablauf-layout.json", import.meta.url), "utf8");
const eigenesLayout = (datei) => `localStorage.setItem("bauablauf-studio:eigene-layouts", ${JSON.stringify(JSON.stringify([{ id: "eigen-test", datei: JSON.parse(datei) }]))});`;
await mit("eigen", "layout=eigen-test", async (p) => {
  pruefe("eigen: Austausch in der Werkzeugspalte", await p.locator(".ti-menue label:has-text('Frühester Beginn')").isVisible());
  pruefe("eigen: Soll-Ist im Kopf", await p.locator(".ti-kopf .tp-status").isVisible());
  pruefe("eigen: nicht mehr in der Terminplan-Leiste", (await p.locator(".tp-leiste .tp-status, .tp-leiste .tp-istimport").count()) === 0);
  await p.click(".ti-menue button.tp-csv");  // Knöpfe bleiben verdrahtet, wo sie auch sitzen
  pruefe("eigen: Seiten aus der Datei", (await p.locator(".ti-navigation button").evaluateAll((b) => b.map((x) => x.dataset.s).join())) === "terminplan,takt,kosten,mengen");
}, eigenesLayout(beispiel));
// ein eigenes Layout, gespeichert mit den alten Schlüsseln (navigation/seiten, bis 06.11.2026): die Stationen bleiben
const altBeispiel = beispiel.replace('"fahrplan": {', '"navigation": {').replace('"stationen":', '"seiten":').replace('"rechts": ["fahrplan"', '"rechts": ["navigation"');
await mit("eigen-alt", "layout=eigen-test", async (p) => {
  pruefe("eigen alt: Stationen aus den alten Schlüsseln", (await p.locator(".ti-navigation button").evaluateAll((b) => b.map((x) => x.dataset.s).join())) === "terminplan,takt,kosten,mengen");
  pruefe("eigen alt: Fahrplan rechts, wo die Datei ihn hinsetzt", (await p.locator(".ti-rechts .ti-navigation").count()) === 1);
}, eigenesLayout(altBeispiel));
await mit("auswahl", "", async (p) => pruefe("Auswahl zeigt das eigene Layout", (await p.locator(".wahl-layout.eigen").count()) === 1), eigenesLayout(beispiel));

// Gestalter: Seite abwählen → aufgefangen; Baustein verschieben; speichern
await mit("gestalter", "layout=stapel&gestalten=1", async (p) => {
  pruefe("gestalter: offen, vollständig", await p.locator("#gestalter .ge-gut").isVisible());
  pruefe("gestalter: kopiert das eingebaute", (await p.evaluate(() => JSON.parse(localStorage.getItem("bauablauf-studio:eigene-layouts")).length)) === 1);
  await p.uncheck("#gestalter input[data-s=terminplan]"); await p.waitForTimeout(600);
  pruefe("gestalter: Terminplan aufgefangen", (await p.locator("#gestalter .ge-warnung").textContent()).includes("Terminplan"));
  pruefe("gestalter: Vorschau mit Seite „Weitere“", await p.locator(".st-navigation button[data-s=weitere]").isVisible());
  await p.click(".st-navigation button[data-s=weitere]"); await p.waitForTimeout(300);
  pruefe("gestalter: Terminplan unter „Weitere“", await p.locator(".seite-platz[data-seite=weitere] .baustein-terminplan").isVisible());
  await p.locator("#gestalter select[data-a=dazu][data-bl=fuss]").selectOption("tp-austausch"); await p.waitForTimeout(600);
  pruefe("gestalter: Gruppe in den Fuß", await p.locator(".st-fuss label:has-text('Frühester Beginn')").isVisible());
  await p.click("#gestalter button[data-a=speichern]");
  const gespeichert = await p.evaluate(() => JSON.parse(localStorage.getItem("bauablauf-studio:eigene-layouts"))[0].datei);
  pruefe("gestalter: gespeichert", gespeichert.bereiche.fuss.includes("tp-austausch") && !gespeichert.fahrplan.stationen.includes("terminplan"));
});

// Technische Namen, Gestaltung, eigenes Raster, Begriffe
await mit("technisch", "layout=tisch&gestalten=1", async (p) => {
  await p.check("#gestalter input[data-a=technisch]"); await p.waitForTimeout(700);
  const schilder = await p.locator("#technisch span").allTextContents();
  pruefe("technisch: Schilder über dem Layout", ["links", "faecher", "plan", "terminplan", "fahrplan"].every((n) => schilder.includes(n)), schilder.slice(0, 8).join(","));
  pruefe("technisch: Ids in der Leiste", (await p.locator("#gestalter h4 code").allTextContents()).includes("faecher"));
  await p.keyboard.press("Alt+t"); await p.waitForTimeout(300);
  pruefe("technisch: Alt+T schaltet aus", (await p.locator("#technisch").count()) === 0 && !(await p.isChecked("#gestalter input[data-a=technisch]")));
  // Gestaltung
  await p.click("#gestalter details[data-teil=gestaltung] > summary");
  const breit = async () => p.locator(".ti-3d").evaluate((e) => e.getBoundingClientRect().width);
  const vorher = await breit();
  await p.locator("#gestalter input[data-m=ti-3d]").fill("60"); await p.waitForTimeout(500);
  pruefe("gestaltung: Maß wirkt", (await breit()) > vorher + 100, `${Math.round(vorher)} → ${Math.round(await breit())}`);
  await p.check("#gestalter input[data-a=akzent-an]"); await p.locator("#gestalter input[data-a=akzent]").fill("#aa3300"); await p.waitForTimeout(400);
  pruefe("gestaltung: Akzentfarbe", (await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())) === "#aa3300");
  await p.selectOption("#gestalter select[data-a=schrift]", "serif"); await p.waitForTimeout(400);
  pruefe("gestaltung: Schrift", (await p.evaluate(() => getComputedStyle(document.body).fontFamily)).includes("Georgia"));
  // eigenes Raster
  await p.selectOption("#gestalter select[data-a=rahmen]", "raster"); await p.waitForTimeout(600);
  pruefe("raster: vollständig", await p.locator("#gestalter .ge-gut").isVisible());
  pruefe("raster: Raster gebaut", (await p.locator(".ra").evaluate((e) => getComputedStyle(e).gridTemplateAreas)).includes("haupt"));
  pruefe("raster: Akzent bleibt beim Rahmenwechsel", (await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())) === "#aa3300");
  await p.fill("#gestalter textarea[data-a=r-bereiche]", "a b\nb a"); await p.locator("#gestalter textarea[data-a=r-bereiche]").dispatchEvent("change"); await p.waitForTimeout(300);
  pruefe("raster: ungültig gemeldet", (await p.locator("#gestalter .ge-warnung").first().textContent()).includes("Rechteck"));
  await p.fill("#gestalter textarea[data-a=r-bereiche]", "kopf kopf\nwerkzeuge haupt"); await p.locator("#gestalter textarea[data-a=r-bereiche]").dispatchEvent("change"); await p.waitForTimeout(600);
  pruefe("raster: neuer Bereich", await p.locator(".ra-werkzeuge[data-blatt]").count() === 1);
  pruefe("raster: Rand wanderte, nichts fehlt", await p.locator("#gestalter .ge-gut").isVisible());
  pruefe("begriffe: Fahrplan", (await p.locator("nav[class*=-navigation]").getAttribute("aria-label")) === "Fahrplan");
  await p.click("#gestalter button[data-a=speichern]");
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem("bauablauf-studio:eigene-layouts"))[0].datei);
  pruefe("raster: gespeichert mit Raster und Gestaltung", d.rahmen === "raster" && d.raster.bereiche[1] === "werkzeuge haupt" && d.gestaltung.akzent === "#aa3300");
});

// Paletten, Formen, studio-gestaltung/1 (im Gestalter und als Hausgestaltung für alle Layouts)
const wert = (p, v) => p.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), v);
const gestaltungDatei = (g) => ({ name: "buero.studio-gestaltung.json", mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({ format: "studio-gestaltung/1", name: "Büro", ...g })) });
await mit("palette", "layout=stapel&gestalten=1", async (p) => {
  await p.click("#gestalter details[data-teil=gestaltung] > summary");
  await p.selectOption("#gestalter select[data-a=palette]", "papier"); await p.waitForTimeout(500);
  pruefe("palette: papier setzt die Farben", (await wert(p, "--bg")) === "#e3dccf" && (await p.evaluate(() => document.documentElement.dataset.theme)) === "hell");
  await p.selectOption("#gestalter select[data-a=palette]", "dunkelgrau"); await p.waitForTimeout(500);
  pruefe("palette: dunkelgrau ist dunkel", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dunkel" && (await wert(p, "--bg")) === "#45474a");
  await p.selectOption("#gestalter select[data-a=palette]", ""); await p.waitForTimeout(500);
  pruefe("palette: zurück zur Wahl", (await p.evaluate(() => document.documentElement.dataset.theme)) === "hell" && (await wert(p, "--bg")) === "#ffffff");
  await p.selectOption("#gestalter select[data-a=form]", "eckig"); await p.waitForTimeout(500);
  const ecke = (sel) => p.locator(sel).first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
  pruefe("form: eckig", (await ecke(".st-pille")) === "0px" && (await ecke("#gestalter button[data-a=speichern]")) !== "0px");
  // weitergeben und laden
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#gestalter button[data-a=gestaltung-datei]")]);
  const raus = JSON.parse(readFileSync(await dl.path(), "utf8"));
  pruefe("studio-gestaltung: als Datei", raus.format === "studio-gestaltung/1" && raus.form === "eckig" && !("masse" in raus), JSON.stringify(raus));
  await p.setInputFiles("#gestalter input[data-a=gestaltung-laden]", gestaltungDatei({ palette: "hellgrau", akzent: "#aa3300", schrift: "tight" }));
  await p.waitForTimeout(600);
  pruefe("studio-gestaltung: geladen", (await wert(p, "--bg")) === "#e4e5e1" && (await wert(p, "--accent")) === "#aa3300"
    && (await p.locator("#gestalter select[data-a=schrift]").inputValue()) === "system" && (await p.locator("#gestalter select[data-a=form]").inputValue()) === "");
  pruefe("studio-gestaltung: Meldung", (await p.locator("#gestalter .ge-meldung").textContent()).includes("buero.studio-gestaltung.json"));
});
await mit("haus", "", async (p) => {
  await p.setInputFiles(".wahl-datei input", gestaltungDatei({ palette: "papier", form: "eckig" })); await p.waitForTimeout(300);
  pruefe("haus: im Auswahlfenster", (await p.locator(".wahl-haus").textContent()).includes("Büro"));
  pruefe("haus: kein neues Layout", (await p.locator(".wahl-layout.eigen").count()) === 0);
  await p.click(".wahl-layout[data-layout-karte=tisch]"); await p.click(".wahl-los"); await p.waitForTimeout(1200);
  pruefe("haus: gilt im Layout", (await wert(p, "--bg")) === "#e3dccf" && (await p.evaluate(() => document.documentElement.dataset.form)) === "eckig");
  await p.evaluate(() => { location.hash = "wahl=1"; location.reload(); }); await p.waitForTimeout(1200);
  await p.click(".wahl-haus-weg"); await p.waitForTimeout(200);
  pruefe("haus: entfernt", (await p.locator(".wahl-haus").count()) === 0 && (await p.evaluate(() => localStorage.getItem("bauablauf-studio:gestaltung"))) === null);
});

// Tipps: Fenster beim ersten Besuch, Blase beim Zeigen (in jedem Layout), Einstellungen, Anleitung
const schalter = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("bauablauf-studio:tipps") || "{}"));
await mit("tipps", "layout=stapel", async (p) => {
  const erste = await p.locator("nav[class*=-navigation] button").first().getAttribute("data-s");
  pruefe("tipps: Fenster beim ersten Besuch", await p.locator(`.tipp-fenster[data-station="${erste}"]`).isVisible());
  await p.click(".tipp-fenster .tipp-zu");
  pruefe("tipps: × schließt, gilt als gesehen", (await p.locator(".tipp-fenster").count()) === 0 && (await schalter(p)).gesehen?.includes(erste));
  await p.click("nav[class*=-navigation] button[data-s=terminplan]"); await p.waitForTimeout(200);
  pruefe("tipps: nächste Station hat ihr Fenster", await p.locator(".tipp-fenster[data-station=terminplan]").isVisible());
  await p.click(`nav[class*=-navigation] button[data-s="${erste}"]`); await p.waitForTimeout(200);
  pruefe("tipps: Station verlassen gilt als gesehen, kein zweites Mal", (await p.locator(".tipp-fenster").count()) === 0
    && (await schalter(p)).gesehen.includes("terminplan"));
  await p.hover("nav[class*=-navigation] button[data-s=kosten]"); await p.waitForTimeout(800);
  pruefe("tipps: Blase am Fahrplan", (await p.locator("#tipp-blase").textContent()).includes("S-Kurve")
    && (await p.getAttribute("nav[class*=-navigation] button[data-s=kosten]", "aria-describedby")) === "tipp-blase");
  await p.keyboard.press("Escape");
  pruefe("tipps: Esc schließt die Blase", await p.locator("#tipp-blase").isHidden());
  // Einstellungen: aus, dann alle wieder
  await p.click(".menue-einstellungen");
  pruefe("einstellungen: Fenster offen", await p.locator("#einstellungen").isVisible());
  await p.uncheck("#einstellungen [data-ei=tipps]");
  pruefe("einstellungen: Tipps aus gemerkt", (await schalter(p)).aus === true);
  await p.click("#einstellungen form button");
  await p.hover("nav[class*=-navigation] button[data-s=mengen]"); await p.waitForTimeout(800);
  pruefe("einstellungen: aus heißt keine Blase", (await p.locator("#tipp-blase:visible").count()) === 0);
  await p.click("nav[class*=-navigation] button[data-s=mengen]"); await p.waitForTimeout(200);
  pruefe("einstellungen: aus heißt kein Fenster", (await p.locator(".tipp-fenster").count()) === 0);
  await p.click(".menue-einstellungen"); await p.click("#einstellungen [data-ei=wieder]");
  const s = await schalter(p);
  pruefe("einstellungen: alle Tipps wieder", s.aus === false && s.gesehen.length === 0 && await p.isChecked("#einstellungen [data-ei=tipps]"));
  await p.click("#einstellungen form button");
  // Anleitung: Sprungziele und alle Tipps
  await p.click("nav[class*=-navigation] button[data-s=takt]"); await p.waitForTimeout(200);
  await p.click(".tipp-fenster .tipp-mehr"); await p.waitForTimeout(200);
  pruefe("tipps: „mehr“ öffnet die Anleitung am Abschnitt", await p.locator("#hilfe[open] #hilfe-3c").isVisible());
  pruefe("anleitung: alle Tipps am Ende", (await p.locator("#hilfe .hilfe-tipps dt").count()) >= 40);
  await p.click("#hilfe form button.primaer");
  // „Keine Tipps mehr“ im Fenster
  await p.click("nav[class*=-navigation] button[data-s=kosten]"); await p.waitForTimeout(200);
  await p.click(".tipp-fenster .tipp-aus");
  pruefe("tipps: „Keine Tipps mehr“", (await schalter(p)).aus === true && (await p.locator(".tipp-fenster p").textContent()).includes("Einstellungen"));
}, null, { tipps: true });
for (const layout of ["stapel", "reiter", "tisch", "praesentation", "schlicht"]) await mit(`tipps-${layout}`, `layout=${layout}`, async (p) => {
  await p.locator(".tipp-fenster .tipp-zu").click({ timeout: 1000 }).catch(() => {});
  await p.hover("[data-baustein=layoutWechsel]"); await p.waitForTimeout(800);
  pruefe(`tipps: ${layout} zeigt denselben Baustein-Tipp`, (await p.locator("#tipp-blase").textContent()).includes("eigenes gestalten"));
  pruefe(`tipps: ${layout} hat Einstellungen im Menü`, (await p.locator(".menue-einstellungen").count()) === 1);
}, null, { tipps: true });
await mit("tipps-gestalter", "layout=tisch&gestalten=1", async (p) => {
  pruefe("tipps: kein Fenster im Gestalter", (await p.locator(".tipp-fenster").count()) === 0);
}, null, { tipps: true });

await browser.close();
console.log(ergebnisse.join("\n"));
const fehlgeschlagen = ergebnisse.filter((e) => e.startsWith("FEHL")).length;
console.log(`${ergebnisse.length - fehlgeschlagen} von ${ergebnisse.length} Prüfungen bestanden`);
process.exitCode = fehlgeschlagen || fehler.length ? 1 : 0;
console.log(fehler.length ? "KONSOLE:\n" + fehler.join("\n") : "keine Konsolenfehler");
