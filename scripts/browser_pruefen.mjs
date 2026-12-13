// Bedienung der gebauten App im Browser: jede Station, Collage bei filme, Kennzahl je Station,
// Stand, Abspielen, Farbe Soll/Ist mit Rückmeldung, Deep-Link, alter Hash, Sprache, Tipps und
// Einstellungen; dazu Konsolenfehler.
// Ergänzt tests/*.test.mjs, die keinen Browser haben.
//
//   node scripts/browser_pruefen.mjs <gebaute App .html>      (jedes Modell; Voraussetzungen: browser.mjs)
//
// Erwartete Zahlen (Kennzahlen, Datum, Gewerke) kommen aus dem Kern der Seite, nicht aus dem Skript.
//
// Exit-Code 1, wenn eine Prüfung fehlschlägt oder die Konsole einen Fehler zeigt.

import { pathToFileURL } from "node:url";
import { starteBrowser, htmlArgument } from "./browser.mjs";
import { tippKatalog } from "../app/tipps.js";
import { STUFEN } from "../app/gewerke.js";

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

const STATIONEN = "nav.stationen button";
await mit("standard", "", async (p) => {
  const knoepfe = p.locator(STATIONEN);
  const n = await knoepfe.count();
  pruefe("standard: sieben Stationen", n === 7, String(n));
  for (let i = 0; i < n; i++) {
    await knoepfe.nth(i).click(); await p.waitForTimeout(250);
    const s = await knoepfe.nth(i).getAttribute("data-s");
    const an = await p.locator(`${STATIONEN}.an`).getAttribute("data-s");
    const inhalt = await p.locator(`.seite-platz[data-seite="${s}"] > *`).count();
    pruefe(`standard: Station ${s}`, an === s && inhalt > 0);
    if (s === "filme") pruefe("standard: filme zeigt Collage", await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht) === "collage");
  }
  // nach filme wieder Gesamtansicht
  await knoepfe.nth(0).click(); await p.waitForTimeout(200);
  pruefe("standard: danach Gesamtansicht", await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht) === "gesamt");
  // Kennzahl je Station: die Reiter zeigen, was der Kern rechnet, und folgen ihm
  const kennzahlen = async () => p.evaluate(() => ({ kern: bauablauf.schrittKennzahlen(),
    nav: Object.fromEntries([...document.querySelectorAll("nav.stationen button")].map((b) => [b.dataset.s, b.querySelector("small").textContent.trim()])) }));
  const gleich = ({ kern, nav }) => Object.entries(nav).every(([s, text]) => text === (kern[s] || ""));
  const k1 = await kennzahlen();
  await p.evaluate(() => bauablauf.szenarioMerken("X")); await p.waitForTimeout(100);
  const k2 = await kennzahlen();
  // six stations have a key figure; Filme has none (the scenarios are in the left bar), also with a scenario kept
  pruefe("standard: Kennzahl je Station, Filme ohne", gleich(k1) && gleich(k2) && Object.values(k2.nav).filter(Boolean).length === 6 && k2.nav.filme === "", JSON.stringify(k2.nav));
  // Stand in der Statusleiste folgt dem Stichtag
  await p.evaluate(() => bauablauf.setzeZeit(0)); await p.waitForTimeout(100);
  const stand = await p.locator(".sd-status .pn-stand").first().textContent();
  const soll = await p.evaluate(() => ({ datum: bauablauf.datumBei(0, { day: "numeric", month: "numeric", year: "numeric" }), gewerk: bauablauf.gewerkeBei(0)[0] }));
  pruefe("standard: Stand am Tag 0", stand.includes(soll.datum) && stand.includes(soll.gewerk), stand);
  // Abspielen
  await p.click(".b3d-play"); await p.waitForTimeout(400);
  const laeuft = await p.evaluate(() => bauablauf.laeuft); await p.click(".b3d-play");
  pruefe("standard: Abspielen", laeuft === true && (await p.evaluate(() => bauablauf.laeuft)) === false);
  // Farbe Soll/Ist und Rückmeldung
  await p.selectOption(".b3d-farbe", "sollist");
  await p.evaluate(() => { const v = bauablauf.plan.vorgaenge.find((x) => x.elemente.length); bauablauf.waehle({ elemente: [v.elemente[0]], vorgaenge: [v.schluessel], quelle: "3d" }); });
  await p.waitForTimeout(200);
  pruefe("standard: Soll/Ist-Rückmeldung", await p.locator(".b3d-melden").isVisible());
});
// Farbe je Gewerk: Auswahl und Deep-Link; die Legende nennt die Gewerke des Modells in Arbeitsreihenfolge
await mit("gewerkfarbe", "", async (p) => {
  await p.selectOption(".b3d-farbe", "gewerk"); await p.waitForTimeout(200);
  const legende = await p.locator(".sd .b3d-legende span").allTextContents();
  // expected: the trades with elements in the plan, in the order of the data (app/gewerke.js), not the component's own expression
  const da = await p.evaluate(() => [...new Set(bauablauf.plan.vorgaenge.filter((v) => v.elemente.length).map((v) => v.gewerk))]);
  const reihe = STUFEN.map((x) => x.name), soll = reihe.filter((n) => da.includes(n));
  pruefe("gewerkfarbe: Modus Gewerk, Legende mit mindestens drei Gewerken in Arbeitsreihenfolge (gewerke.js)",
    (await p.evaluate(() => bauablauf.dienste.ansicht3d.farbe)) === "gewerk" && legende.length >= 3 && da.every((n) => reihe.includes(n))
    && JSON.stringify(legende) === JSON.stringify(soll), legende.join(" | "));
});
await mit("gewerkfarbe", "farbe=gewerk", async (p) =>
  pruefe("gewerkfarbe: #farbe=gewerk", (await p.evaluate(() => bauablauf.dienste.ansicht3d.farbe)) === "gewerk" && (await p.locator(".b3d-farbe").first().inputValue()) === "gewerk"));
// Gewerkfarben in den Einstellungen: je Gewerk eine Zeile; eine Änderung wirkt sofort in Linienplan und 3D, ↶ nimmt sie zurück
await mit("gewerkfarben", "schritt=takt&farbe=gewerk", async (p) => {
  await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(200);
  const F = ".fenster[data-fenster=einstellungen] .ei-farben-liste li";
  const zeilen = await p.locator(F).count(), soll = await p.evaluate(() => bauablauf.gewerkfarben().length);
  const name = await p.locator(F).nth(1).getAttribute("data-name");
  const pipette = await p.evaluate(() => typeof window.EyeDropper === "function");
  pruefe("gewerkfarben: je Gewerk des Plans eine Zeile mit Farbfeld; Pipette, wo der Browser sie hat", zeilen >= 3 && zeilen === soll
    && (await p.locator(`${F} input[type=color]`).count()) === zeilen && (await p.locator(`${F} .ei-pipette`).count()) === (pipette ? zeilen : 0), `${zeilen} Zeilen, Pipette ${pipette}`);
  const vorher = await p.evaluate((n) => bauablauf.farbeVon(n), name);
  await p.locator(`${F}[data-name="${name}"] input[type=color]`).evaluate((i) => { i.value = "#123456"; i.dispatchEvent(new Event("change")); });
  await p.waitForTimeout(300);
  const NEU = /18, 52, 86|#123456/;
  const legende = (sel) => p.evaluate(([s, n]) => [...document.querySelectorAll(s)].find((x) => x.textContent.trim() === n)?.querySelector("i")?.style.background, [sel, name]);
  const tp = await legende(".lp-legende span");  // the Taktplan view (the default) draws the legend
  const kaestchen = await p.evaluate(() => [...document.querySelectorAll(".tk-tabelle td.tk-voll")].some((td) => /18, 52, 86|#123456/.test(td.style.background)));
  const last = await p.evaluate((n) => [...document.querySelectorAll(".al-tabelle tbody tr")].filter((tr) => tr.cells[0].textContent.trim() === n || tr.cells[0].textContent.startsWith(n + " ("))
    .some((tr) => [...tr.cells].some((td) => /18, 52, 86|#123456/.test(td.style.background))), name);
  await p.click(".tk-umschalter button[data-a=linienplan]"); await p.waitForTimeout(300);
  const lp = await legende(".lp-legende span");
  await p.click(".tk-umschalter button[data-a=taktplan]"); await p.waitForTimeout(200);
  await p.click(`${STATIONEN}[data-s=modell]`); await p.waitForTimeout(300);
  const d3 = await legende(".b3d-legende span");
  pruefe("gewerkfarben: eine Änderung wirkt sofort in Kern, Taktplan (Legende, Kästchen), Linienplan-Legende, Auslastung und 3D-Legende",
    (await p.evaluate((n) => bauablauf.farbeVon(n), name)) === "#123456" && NEU.test(tp) && kaestchen && NEU.test(lp) && last && NEU.test(d3)
    && await p.locator(`${F}[data-name="${name}"] .ei-farbe-zurueck`).isEnabled(), `${name}: ${tp} / Kästchen ${kaestchen} / ${lp} / Auslastung ${last} / ${d3}`);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  pruefe("gewerkfarben: Strg+Z nimmt die Farbänderung zurück", (await p.evaluate((n) => bauablauf.farbeVon(n), name)) === vorher);
  await p.keyboard.press("Control+y"); await p.waitForTimeout(300);
  await p.click(`${F}[data-name="${name}"] .ei-farbe-zurueck`); await p.waitForTimeout(300);
  pruefe("gewerkfarben: Zurücksetzen gibt die Standardfarbe", (await p.evaluate((n) => bauablauf.farbeVon(n), name)) === vorher
    && await p.locator(".fenster[data-fenster=einstellungen] .ei-farben-alle").isDisabled());
});
// Taktplan: die gemerkte Wahl gilt beim Öffnen (vor dem Laden gesetzt)
await mit("taktplan", "schritt=takt", async (p) =>
  pruefe("taktplan: gemerkt „Linienplan“ öffnet den Linienplan", await p.locator(".lp-flaeche").isVisible() && await p.locator(".tk-flaeche").isHidden()),
  `localStorage.setItem("bauablauf-studio:taktansicht", "linienplan");`);
// Taktplan: Hauptansicht der Station Takt (ohne gemerkte Wahl: ein neuer Browser-Kontext); Umschalter zum Linienplan und zurück, Klick auf ein Kästchen wählt einen Vorgang
await mit("taktplan", "schritt=takt", async (p) => {
  const orte = await p.evaluate(() => new Set(bauablauf.plan.vorgaenge.filter((v) => !v.zusatz).map((v) => `${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`)).size);
  const zeilen = await p.locator(".tk-tabelle tbody tr").count();
  pruefe("taktplan: ohne gemerkte Wahl zeigt die Station Takt den Taktplan, mindestens so viele Zeilen wie Orte", await p.locator(".tk-flaeche").isVisible() && await p.locator(".lp-flaeche").isHidden()
    && zeilen >= orte && (await p.locator(".lp-titel").textContent()) === (await p.evaluate(() => bauablauf.t("tk.titel"))), `${zeilen} Zeilen, ${orte} Orte`);
  const breite = await p.locator(".tk-tabelle td").first().evaluate((td) => td.getBoundingClientRect().width);
  pruefe("taktplan: Kästchen mindestens 14 px breit, Wochen wie die Auslastung", breite >= 13.5
    && (await p.locator(".tk-tabelle tbody tr").first().locator("td").count()) === (await p.evaluate(() => bauablauf.auslastung.wochen.length)), `${breite} px`);
  const rollen = await p.locator(".tk-flaeche").evaluate((f) => [f.scrollWidth, f.clientWidth]);
  pruefe("taktplan: breiter als 14 px heißt, es passt: kein waagerechter Rollbalken", breite < 14.5 || rollen[0] <= rollen[1], `${breite} px, ${rollen[0]} in ${rollen[1]} px`);
  await p.locator(".tk-tabelle td.tk-voll").first().click(); await p.waitForTimeout(200);
  const a = await p.evaluate(() => ({ quelle: bauablauf.auswahl.quelle, n: bauablauf.auswahl.vorgaenge.size }));
  pruefe("taktplan: ein Klick auf ein Kästchen wählt einen Vorgang", a.quelle === "taktplan" && a.n >= 1, JSON.stringify(a));
  await p.click(".tk-umschalter button[data-a=linienplan]"); await p.waitForTimeout(300);
  pruefe("taktplan: der Umschalter zeigt den Linienplan", await p.locator(".lp-flaeche").isVisible() && await p.locator(".tk-flaeche").isHidden()
    && (await p.locator(".lp-titel").textContent()) === (await p.evaluate(() => bauablauf.t("lp.titel"))));
  await p.reload(); await p.waitForTimeout(1200);
  pruefe("taktplan: der Browser merkt die Wahl", await p.locator(".lp-flaeche").isVisible());
  await p.click(".tk-umschalter button[data-a=taktplan]"); await p.waitForTimeout(300);
  pruefe("taktplan: und zurück zum Taktplan", await p.locator(".tk-flaeche").isVisible() && await p.locator(".lp-flaeche").isHidden());
  await p.uncheck(".lp-konflikte"); await p.waitForTimeout(200);
  const ohne = await p.locator(".tk-warn").count();
  await p.check(".lp-konflikte"); await p.waitForTimeout(200);
  // a narrow window: the area scrolls; the cut-off line runs under the place column and the head, not over them
  await p.setViewportSize({ width: 1000, height: 950 }); await p.waitForTimeout(400);
  await p.evaluate(() => bauablauf.setzeZeit(bauablauf.plan.arbeitstage * 0.2)); await p.waitForTimeout(200);
  const unter = await p.evaluate(() => {
    const f = document.querySelector(".tk-flaeche"), linie = document.querySelector(".tk-stichtag");
    if (f.scrollWidth <= f.clientWidth) return { rollt: false };
    f.scrollLeft = linie.offsetLeft - 75;
    const r = f.getBoundingClientRect(), zeile = document.querySelector(".tk-tabelle tbody tr").getBoundingClientRect(), kopf = document.querySelector(".tk-tabelle thead").getBoundingClientRect();
    const x = linie.getBoundingClientRect().left + 0.5;
    linie.style.pointerEvents = "auto";  // so elementFromPoint finds the line where it is painted on top
    const ergebnis = { rollt: true, unterOrt: x - r.left < 150, ort: !!document.elementFromPoint(x, zeile.top + zeile.height / 2)?.closest("th.tk-ort"),
      kopf: !!document.elementFromPoint(x, kopf.top + kopf.height / 2)?.closest("thead th") };
    linie.style.pointerEvents = "";
    return ergebnis;
  });
  // ein kurzer Plan (z. B. eine Halle mit wenigen Wochen) rollt auch im schmalen Fenster nicht: dort gibt es nichts zu prüfen
  if (!unter.rollt) pruefe("taktplan: gerollt liegt die Stichtagslinie unter der Spalte der Orte und unter dem Kopf", true, "nicht prüfbar auf diesem Modell: der Taktplan passt auch ins schmale Fenster und rollt nicht");
  else pruefe("taktplan: gerollt liegt die Stichtagslinie unter der Spalte der Orte und unter dem Kopf", unter.unterOrt && unter.ort && unter.kopf, JSON.stringify(unter));
  await p.setViewportSize({ width: 1600, height: 950 }); await p.waitForTimeout(300);
  pruefe("taktplan: „Konflikte rot“ gilt auch hier", ohne === 0 && ((await p.locator(".tk-warn").count()) > 0) === (await p.evaluate(() => bauablauf.konflikte.some((k) => k.art === "ort" && k.schwere === "warnung"))));
});
// Gewerkefolge: a rule over storeys (Darüber) is shown under its predecessor, can be deleted and added back with
// „+ Regel“; adding the same rule again is refused with a reason
await mit("regeln", "schritt=takt", async (p) => {
  const zeile = () => p.locator(".rg-tabelle tbody tr", { has: p.locator(".rg-hoch") });
  const vorher = await zeile().count();
  pruefe("regeln: die Regel über Geschosse steht in der Tabelle, mit „Geschosse darüber“ unter dem Vorgänger", vorher === 1
    && /2/.test(await zeile().first().locator(".rg-hoch").textContent()), `${vorher} Zeilen`);
  await zeile().first().locator(".rg-weg").click(); await p.waitForTimeout(300);
  const weg = await p.evaluate(() => !bauablauf.regeln().regeln["Fassade und Fenster"].some((r) => r.darueber));
  await p.selectOption(".rg-neu-vor", "Rohbau Decken"); await p.selectOption(".rg-neu-nach", "Fassade und Fenster");
  await p.fill(".rg-neu-darueber", "2"); await p.click(".rg-hinzu"); await p.waitForTimeout(300);
  const zurueck = await p.evaluate(() => bauablauf.regeln().regeln["Fassade und Fenster"].filter((r) => r.darueber === 2).length);
  pruefe("regeln: gelöscht und mit „+ Regel“, Darüber 2, wieder angelegt", weg && zurueck === 1, `gelöscht ${weg}, wieder ${zurueck}`);
  await p.selectOption(".rg-neu-vor", "Rohbau Decken"); await p.selectOption(".rg-neu-nach", "Fassade und Fenster");
  await p.fill(".rg-neu-darueber", "2"); await p.click(".rg-hinzu"); await p.waitForTimeout(300);
  const meldung = await p.locator(".rg-meldung").textContent();
  pruefe("regeln: dieselbe Regel noch einmal: abgelehnt, mit Grund", /gibt es schon|exists already/.test(meldung)
    && (await p.evaluate(() => bauablauf.regeln().regeln["Fassade und Fenster"].filter((r) => r.darueber === 2).length)) === 1, meldung);
  // a refused edit in a row: the row shows again what the core holds (Darüber 0 would double the same-spot rule)
  await zeile().first().locator(".rg-darueber").fill("0"); await zeile().first().locator(".rg-darueber").dispatchEvent("change"); await p.waitForTimeout(300);
  const wert = await zeile().first().locator(".rg-darueber").inputValue(), grund = await p.locator(".rg-meldung").textContent();
  pruefe("regeln: eine abgelehnte Änderung in der Zeile zeigt wieder den Wert des Kerns", wert === "2" && /gibt es schon|exists already/.test(grund), `Feld ${wert}, ${grund}`);
});
await mit("standard", "schritt=kosten", async (p) =>
  pruefe("standard: #schritt=kosten", (await p.locator(`${STATIONEN}.an`).getAttribute("data-s")) === "kosten"));
// ein alter Hash und ein alter Eintrag im Browser schaden nicht
await mit("alt", "layout=stapel&gestalten=1&technisch=1", async (p) => {
  pruefe("alt: #layout=stapel baut Standard", (await p.locator(".sd " + STATIONEN).count()) === 7);
  pruefe("alt: Thema aus dem alten Eintrag", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dunkel");
}, `localStorage.setItem("bauablauf-studio:layout", JSON.stringify({ layout: "tisch", thema: "dunkel" }));`);
// Sprache (im Menü ☰): EN baut neu
await mit("sprache", "", async (p) => {
  await p.click(".menue-knopf"); await p.click(".pn-sprache button[data-s=en]"); await p.waitForTimeout(1500);
  pruefe("sprache: EN", (await p.locator(STATIONEN).first().textContent()).startsWith("Model"));
});

// Kopfleiste: ☰-Menü, ↶ ↷, Speichern, Hell/Dunkel, Vollbild; Strg+Z/Y/S an einer Stelle
await mit("kopf", "", async (p) => {
  await p.click(".menue-knopf");
  const eintraege = await p.locator(".menue-liste [role=menuitem]").allTextContents();
  pruefe("menü: Projekt öffnen, speichern unter, Zwischenstand speichern, Einstellungen, Anleitung, Über", eintraege.length === 6 && eintraege[2] === "Zwischenstand speichern" && (await p.locator(".menue-liste .pn-sprache").isVisible()), eintraege.join(" | "));
  await p.keyboard.press("Escape");
  pruefe("menü: Esc schließt", await p.locator(".menue-liste").isHidden());
  await p.click(".menue-knopf"); await p.click(".menue-ueber"); await p.waitForTimeout(200);
  pruefe("menü: Über öffnet die Anleitung bei „Über“", await p.locator("#hilfe[open] #hilfe-ueber").isVisible() && await p.locator(".menue-liste").isHidden());
  await p.click("#hilfe form button.primaer");
  pruefe("kopf: ↶ ↷ gesperrt, solange nichts da ist", await p.locator(".verlauf-zurueck").isDisabled() && await p.locator(".verlauf-vor").isDisabled());
  // Rückgängig auf jeder Station: eine Änderung, Strg+Z nimmt sie zurück, Strg+Y bringt sie wieder
  const gewerk = await p.evaluate(() => Object.keys(bauablauf.zustand.kolonnen)[0] || bauablauf.plan.vorgaenge[0].gewerk);
  const kolonnen = () => p.evaluate((g) => bauablauf.zustand.kolonnen[g] || 1, gewerk);
  for (const s of await p.locator(STATIONEN).evaluateAll((b) => b.map((x) => x.dataset.s))) {
    await p.click(`${STATIONEN}[data-s=${s}]`); await p.waitForTimeout(150);
    const vorher = await kolonnen();
    await p.evaluate(([g, n]) => bauablauf.setzeKolonnen(g, n + 1), [gewerk, vorher]); await p.waitForTimeout(100);
    const knopf = await p.locator(".verlauf-zurueck").isEnabled();
    await p.keyboard.press("Control+z"); await p.waitForTimeout(150);
    const zurueck = await kolonnen();
    await p.keyboard.press("Control+y"); await p.waitForTimeout(150);
    const wieder = await kolonnen();
    await p.keyboard.press("Control+z"); await p.waitForTimeout(100);
    pruefe(`kopf: Strg+Z/Y auf ${s}`, knopf && zurueck === vorher && wieder === vorher + 1, `${vorher} → ${zurueck} → ${wieder}`);
  }
  // ↶ als Knopf
  await p.evaluate((g) => bauablauf.setzeKolonnen(g, 5), gewerk); await p.waitForTimeout(100);
  await p.click(".verlauf-zurueck"); await p.waitForTimeout(150);
  pruefe("kopf: ↶ nimmt zurück", (await kolonnen()) !== 5);
  // Strg+Z in einem Eingabefeld gehört dem Feld
  await p.click(`${STATIONEN}[data-s=terminplan]`); await p.waitForTimeout(200);
  await p.evaluate((g) => bauablauf.setzeKolonnen(g, 7), gewerk);
  await p.fill(".tp-suche", "abc"); await p.press(".tp-suche", "Control+z"); await p.waitForTimeout(100);
  pruefe("kopf: Strg+Z im Eingabefeld ändert den Plan nicht", (await kolonnen()) === 7);
  await p.fill(".tp-suche", "");
  // Speichern: Knopf und Strg+S laden die Projektdatei herunter; Speichern unter fragt nach dem Namen
  const [d1] = await Promise.all([p.waitForEvent("download"), p.click(".sd-rechts .speichern")]);
  const [d2] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]);
  pruefe("kopf: Speichern und Strg+S", d1.suggestedFilename().endsWith(".bauablauf.json") && d2.suggestedFilename() === d1.suggestedFilename(), d1.suggestedFilename());
  p.once("dialog", (d) => d.accept("Stand Montag"));
  await p.click(".menue-knopf");
  const [d3] = await Promise.all([p.waitForEvent("download"), p.click(".pn-speichern-unter")]);
  pruefe("menü: Speichern unter", d3.suggestedFilename() === "Stand Montag.bauablauf.json", d3.suggestedFilename());
  // Zwischenstand: ☰ und Strg+Umschalt+S laden nummerierte Kopien herunter; Speichern heißt danach wie vorher
  await p.click(".menue-knopf");
  const [z1] = await Promise.all([p.waitForEvent("download"), p.click(".pn-zwischenstand")]);
  const meldung = await p.locator(".pn-toast").textContent();
  const [z2] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+Shift+S")]);
  const [d4] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]);
  const arbeitsdatei = d1.suggestedFilename().replace(/\.bauablauf\.json$/, "");
  const stand = (n) => new RegExp(`^${arbeitsdatei} Stand ${n} \\d{4}-\\d{2}-\\d{2}\\.bauablauf\\.json$`);
  pruefe("menü: Zwischenstand speichern, Strg+Umschalt+S zählt hoch, Speichern bleibt",
    stand("01").test(z1.suggestedFilename()) && stand("02").test(z2.suggestedFilename()) && d4.suggestedFilename() === d1.suggestedFilename()
    && meldung.includes(z1.suggestedFilename()), `${z1.suggestedFilename()} · ${z2.suggestedFilename()} · ${d4.suggestedFilename()}`);
  // gedrückt gehaltene Taste: die Wiederholungen laden nichts herunter (Strg+S und Strg+Umschalt+S)
  const wiederholt = await p.evaluate(() => {
    const geladen = [], alt = bauablauf.herunterladen;
    bauablauf.herunterladen = (name) => geladen.push(name);
    const taste = (key, shiftKey, repeat) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, shiftKey, repeat, bubbles: true, cancelable: true }));
    taste("S", true, false); taste("S", true, true); taste("S", true, true);
    taste("s", false, false); taste("s", false, true);
    bauablauf.herunterladen = alt;
    return geladen;
  });
  pruefe("kopf: gehaltenes Strg+S / Strg+Umschalt+S lädt je einmal", wiederholt.length === 2 && / Stand \d+ /.test(wiederholt[0]) && !/ Stand /.test(wiederholt[1]), wiederholt.join(" · "));
  // einen Zwischenstand öffnen: Speichern schreibt danach die Arbeitsdatei, der nächste Zwischenstand zählt weiter
  const inhalt = await (await import("node:fs/promises")).readFile(await z2.path());
  await p.click(".menue-knopf");
  await p.locator(".pn-oeffnen input").setInputFiles({ name: "Mein Projekt Stand 02 2026-12-01.bauablauf.json", mimeType: "application/json", buffer: inhalt });
  await p.waitForTimeout(400);
  const [d5] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]);
  const [z3] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+Shift+S")]);
  pruefe("menü: Zwischenstand öffnen, dann speichert Strg+S die Arbeitsdatei", d5.suggestedFilename() === "Mein Projekt.bauablauf.json"
    && /^Mein Projekt Stand 03 /.test(z3.suggestedFilename()), `${d5.suggestedFilename()} · ${z3.suggestedFilename()}`);
  // Hell/Dunkel: wechselt und bleibt gemerkt
  await p.click(".sd-rechts .thema"); await p.waitForTimeout(200);
  const dunkel = await p.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem("bauablauf-studio:thema"), getComputedStyle(document.documentElement).getPropertyValue("--panel").trim()]);
  pruefe("kopf: Hell/Dunkel wechselt", dunkel[0] === "dunkel" && dunkel[1] === "dunkel" && dunkel[2] === "#202328", dunkel.join(" "));
  await p.reload(); await p.waitForTimeout(1200);
  pruefe("kopf: dunkel bleibt nach dem Neuladen", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dunkel");
  await p.click(".sd-rechts .thema"); await p.waitForTimeout(100);
  // Vollbild ↔ Verkleinern
  await p.click(".sd-rechts .vollbild"); await p.waitForTimeout(300);
  const voll = await p.evaluate(() => [!!document.fullscreenElement, document.querySelector(".sd-rechts .vollbild").title]);
  if (voll[0]) await p.click(".sd-rechts .vollbild");
  pruefe("kopf: Vollbild, dann heißt der Knopf Verkleinern", voll[0] && voll[1] === "Verkleinern", voll.join(" "));
});
// Rechte Leiste und Fenster rechts: Eigenschaften, Hinweise; Sperre stapelt; markiert ist nur, was offen ist
await mit("leiste", "schritt=terminplan", async (p) => {
  const knopf = (f) => p.locator(`.sd-leiste [data-fenster=${f}]`);
  const markiert = () => p.locator(".sd-leiste .leiste-knopf.an").evaluateAll((b) => b.map((x) => x.dataset.fenster || "?").join());
  pruefe("leiste: Symbole mit Namen beim Zeigen", (await p.locator(".sd-leiste .leiste-knopf").evaluateAll((b) => b.every((x) => x.title && x.querySelector("svg")))) === true);
  pruefe("leiste: nichts markiert, keine Spalte", (await markiert()) === "" && await p.locator(".sd-spalte").isHidden());
  const breite = () => p.locator(".sd-leiste").evaluate((e) => Math.round(e.getBoundingClientRect().width));
  const b0 = await breite();
  await p.click(".sd-leiste .leiste-knopf >> nth=0");
  pruefe("leiste: oberstes Symbol klappt aus (44 → 156 px), Namen daneben", b0 === 44 && (await breite()) === 156 && await p.locator(".sd-leiste .leiste-name").first().isVisible(), `${b0} → ${await breite()}`);
  await p.click(".sd-leiste .leiste-knopf >> nth=0");
  pruefe("leiste: und wieder ein", (await breite()) === 44);
  await knopf("eigenschaften").click();
  pruefe("eigenschaften: Fenster oben rechts, Symbol markiert", await p.locator(".fenster[data-fenster=eigenschaften]").isVisible() && (await markiert()) === "eigenschaften");
  pruefe("eigenschaften: ohne Auswahl ein Hinweis", (await p.locator(".eg .pn-hinweis").count()) === 1);
  const v = await p.evaluate(() => { const v = bauablauf.plan.vorgaenge.find((x) => x.elemente.length); bauablauf.waehle({ vorgaenge: [v.schluessel], quelle: "terminplan" }); return { name: v.name, gewerk: v.gewerk }; });
  await p.waitForTimeout(150);
  const werte = await p.locator(".eg .eg-w").allTextContents();
  pruefe("eigenschaften: Vorgang mit Name, Gewerk, Anfang, Ende, Dauer, Puffer", werte.length === 8 && werte[0] === v.name && werte[1] === v.gewerk, werte.join(" | "));
  const bauteil = await p.evaluate(() => { const v = bauablauf.plan.vorgaenge.find((x) => x.elemente.length); const id = v.elemente[0];
    bauablauf.waehle({ elemente: [id], vorgaenge: [v.schluessel], quelle: "3d" }); return bauablauf.analyse.elemente.find((e) => e.id === id).klasse; });
  await p.waitForTimeout(150);
  pruefe("eigenschaften: Bauteil (Klasse …) und sein Vorgang", (await p.locator(".eg .eg-typ").count()) === 2 && (await p.locator(".eg .eg-w").first().textContent()) === bauteil);
  const stil = await p.locator(".eg .eg-k").first().evaluate((e) => getComputedStyle(e).textAlign);
  const grau = await p.locator(".eg .eg-w").first().evaluate((e) => getComputedStyle(e).backgroundColor);
  pruefe("eigenschaften: Bezeichnung rechts, Wert grau hinterlegt", stil === "right" && grau !== "rgba(0, 0, 0, 0)", `${stil} ${grau}`);
  await knopf("hinweise").click();
  pruefe("hinweise: ersetzt Eigenschaften (ohne Sperre)", await p.locator(".fenster[data-fenster=hinweise]").isVisible() && await p.locator(".fenster[data-fenster=eigenschaften]").isHidden() && (await markiert()) === "hinweise");
  pruefe("hinweise: Modellprüfung und Konflikte", (await p.locator(".fenster[data-fenster=hinweise] .pn-modellpruefung").count()) === 1 && (await p.locator(".fenster[data-fenster=hinweise] .kf").count()) === 1);
  await p.click(".fenster[data-fenster=hinweise] .fenster-sperre");
  await knopf("eigenschaften").click();
  pruefe("sperre: das nächste Fenster stapelt sich darunter", await p.locator(".fenster[data-fenster=hinweise]").isVisible() && await p.locator(".fenster[data-fenster=eigenschaften]").isVisible()
    && (await p.locator(".fenster[data-fenster=eigenschaften]").evaluate((e) => e.getBoundingClientRect().top)) > (await p.locator(".fenster[data-fenster=hinweise]").evaluate((e) => e.getBoundingClientRect().top))
    && (await markiert()) === "eigenschaften,hinweise");
  await p.click(".fenster[data-fenster=hinweise] .fenster-zu");
  await p.click(".fenster[data-fenster=eigenschaften] .fenster-zu");
  pruefe("×: schließt, nichts mehr markiert, Spalte weg", (await markiert()) === "" && await p.locator(".sd-spalte").isHidden());
  // Fenster und Kästen: auf Bauabschnitte liegt das Fenster über den Kästen der Station
  await p.click(`${STATIONEN}[data-s=abschnitte]`); await p.waitForTimeout(200);
  await knopf("eigenschaften").click();
  const oben = await p.locator(".fenster[data-fenster=eigenschaften]").evaluate((e) => e.getBoundingClientRect().top);
  const kasten = await p.locator(".sd-kaesten .kasten").first().evaluate((e) => e.getBoundingClientRect().top);
  pruefe("spalte: Fenster oben, darunter die Kästen der Station", oben < kasten);
  // die Verweise: Modellprüfung bei den Bauabschnitten, Konflikte im Linienplan
  await knopf("eigenschaften").click();
  await p.click(".pn-abschnitte [data-fenster=hinweise]");
  pruefe("verweis: Bauabschnitte → Hinweise", await p.locator(".fenster[data-fenster=hinweise]").isVisible());
  await p.click(".fenster[data-fenster=hinweise] .fenster-zu");
  await p.click(`${STATIONEN}[data-s=takt]`); await p.waitForTimeout(200);
  pruefe("verweis: Takt ohne Konflikte-Kasten", (await p.locator(".sd-kaesten .kf").count()) === 0);
  await p.click(".lp-verweis");
  pruefe("verweis: Linienplan → Hinweise", await p.locator(".fenster[data-fenster=hinweise] .kf").isVisible());
  await p.click(".sd-leiste [data-fenster=einstellungen]");
  pruefe("leiste: Einstellungen öffnet ein Fenster der rechten Spalte, nichts steht unten in der Leiste", await p.locator(".fenster[data-fenster=einstellungen] .ei-logo-datei").count() === 1
    && await p.locator(".fenster[data-fenster=einstellungen]").isVisible() && (await p.locator(".sd-leiste .unten").count()) === 0);
  // eigenes Logo: ersetzt das Standard-Logo links unten, linksbündig, so breit wie die eingeklappte Leiste; Text nur ausgeklappt
  const bild = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><rect width="80" height="40" fill="#c33"/></svg>').toString("base64");
  await p.locator(".ei-logo-datei").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(atob(bild.split(",")[1]), "binary") });
  await p.waitForTimeout(200); await p.fill(".ei-logo-text", "Büro Muster");
  const logo = async () => p.evaluate(() => { const l = document.querySelector(".sd-leiste-links .logo"), b = l.querySelector("img").getBoundingClientRect(), r = document.querySelector(".sd-leiste-links").getBoundingClientRect(), n = l.querySelector(".leiste-name");
    return { eigen: l.classList.contains("eigen"), links: Math.round(b.left - r.left), breit: Math.round(b.width), text: n ? n.textContent : "", sichtbar: !!n?.offsetWidth }; });
  const zu = await logo();
  await p.click(".sd-leiste-links .leiste-klappen"); const auf = await logo(); await p.click(".sd-leiste-links .leiste-klappen");
  pruefe("logo: eigenes Logo links unten, 4 px vom Rand, 36 px breit; der Text nur ausgeklappt", zu.eigen && zu.links === 4 && zu.breit === 36 && !zu.sichtbar && auf.links === 4 && auf.breit === 36 && auf.sichtbar && auf.text === "Büro Muster", JSON.stringify([zu, auf]));
  await p.click(".ei-logo-weg");
  const std = await logo();
  pruefe("logo: Standard-Logo kommt zurück", !std.eigen && std.text === "learnbymaking", JSON.stringify(std));
});
// Balkenfarbe „Bauabschnitt“: ein Vorgang ohne Bauabschnitt (Baustelleneinrichtung, Gerüst …) grau #888888,
// in jedem Thema und Skin; einer mit Abschnitt in der Farbe seines Abschnitts. Gelesen aus dem Gantt (Canvas).
const balkenFarben = (p) => p.evaluate(() => {
  const s = document.querySelector(".tp-balkenfarbe"); s.value = "abschnitt"; s.dispatchEvent(new Event("change"));
  const farbe = (v) => {
    const tr = document.querySelector(`.tp-tabelle tr[data-v="${CSS.escape(v.schluessel)}"]`);
    const c = document.querySelector(".tp-gantt"), dpr = c.width / parseFloat(c.style.width);
    const d = c.getContext("2d").getImageData(0, Math.round((+tr.dataset.z * 20 + 5) * dpr), c.width, 1).data;
    const n = new Map();  // the commonest opaque colour of a line through the bar
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) { const k = "#" + [d[i], d[i + 1], d[i + 2]].map((x) => x.toString(16).padStart(2, "0")).join(""); n.set(k, (n.get(k) || 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const vs = bauablauf.plan.vorgaenge;
  return { ohne: farbe(vs.find((v) => !v.abschnitt)), mit: farbe(vs.find((v) => / BA1$/.test(v.abschnitt || ""))),
    s1: getComputedStyle(document.documentElement).getPropertyValue("--s1").trim() };
});
for (const hash of ["schritt=terminplan", "thema=dunkel&schritt=terminplan", "thema=dunkel&skin=architekt&schritt=terminplan"]) {
  await mit("balkenfarbe", hash, async (p) => {
    const f = await balkenFarben(p);
    pruefe(`terminplan: Balkenfarbe Bauabschnitt, ohne Abschnitt #888888 (${hash.replace("&schritt=terminplan", "").replace("schritt=terminplan", "hell")})`,
      f.ohne === "#888888" && f.mit === f.s1, JSON.stringify(f));
  });
}
// Fensterköpfe und Inhalte: Hauptfenster mit Kopf 22 px (Werkzeuge, rechts Vollbild), Zeilen 20 px,
// Bezeichnung rechts / Wert links, ein Primärknopf je Fenster, Dialoge im gleichen Stil
await mit("inhalte", "", async (p) => {
  for (const s of await p.locator(STATIONEN).evaluateAll((b) => b.map((x) => x.dataset.s))) {
    await p.click(`${STATIONEN}[data-s=${s}]`); await p.waitForTimeout(200);
    const kopf = await p.evaluate(() => {
      const k = [...document.querySelectorAll(".sd-flaeche [data-kopf]")].find((x) => x.offsetParent);
      const r = k?.getBoundingClientRect();
      const kinder = [...k?.querySelectorAll(":scope > *, .b3d-werkzeug > *") || []].filter((x) => x.offsetParent && !x.matches(".b3d-legende, .tp-mehr-ort, .tp-mehr-ort *"));
      return k && { hoehe: Math.round(r.height), zeile: kinder.every((x) => { const q = x.getBoundingClientRect(); return q.top >= r.top - 1 && q.bottom <= r.bottom + 1; }), voll: k.querySelectorAll(".haupt-vollbild:not([hidden])").length };
    });
    pruefe(`kopf ${s}: 22 px, eine Zeile, Vollbild rechts nur bei Filme`, kopf && kopf.hoehe === 22 && kopf.zeile && kopf.voll === (s === "filme" ? 1 : 0), JSON.stringify(kopf));
    const primaer = await p.evaluate(() => [...document.querySelectorAll(".sd-flaeche, .sd-spalte .fenster, .sd-kaesten .kasten")]
      .map((f) => [...f.querySelectorAll("button.primaer")].filter((b) => b.offsetParent && !b.closest(".b3d-zeichnen")).length));
    pruefe(`primär ${s}: höchstens einer je Fenster`, primaer.every((n) => n <= 1), primaer.join(","));
  }
  await p.click(`${STATIONEN}[data-s=terminplan]`); await p.waitForTimeout(200);
  pruefe("terminplan: Zeilen 20 px, Spaltenköpfe 10,5 px", (await p.locator(".tp-tabelle tbody tr").first().evaluate((e) => Math.round(e.getBoundingClientRect().height))) === 20
    && (await p.locator(".tp-tabelle thead th").first().evaluate((e) => getComputedStyle(e).fontSize)) === "10.5px");
  pruefe("terminplan: Seltenes hinter „…“", await p.locator(".tp-status").isHidden() && await p.locator(".tp-drucken").isHidden());
  await p.click(".tp-mehr");
  pruefe("terminplan: „…“ zeigt Statusdatum, Basisplan, Import, Drucken", await p.locator(".tp-status").isVisible() && await p.locator(".tp-basisplan").isVisible() && await p.locator(".tp-drucken").isVisible());
  await p.keyboard.press("Escape");
  pruefe("terminplan: Esc schließt „…“", await p.locator(".tp-mehr-liste").isHidden());
  // Vollbild des Hauptfensters: die Spalten treten zurück
  // nur die Station Filme hat den Knopf
  pruefe("vollbild: im Terminplan kein Vollbild-Knopf im Fensterkopf", (await p.locator(".sd-flaeche .haupt-vollbild:visible").count()) === 0);
  await p.click(".sd-leiste [data-fenster=eigenschaften]");
  await p.click(`${STATIONEN}[data-s=filme]`); await p.waitForTimeout(250);
  await p.click(".sd-flaeche .haupt-vollbild");
  const voll = await p.evaluate(() => [document.querySelector(".sd-spalte").offsetParent === null, document.querySelector(".sd-flaeche .haupt-vollbild").title]);
  await p.click(`${STATIONEN}[data-s=terminplan]`); await p.waitForTimeout(250);
  const verlassen = await p.locator(".sd-spalte").isVisible();
  await p.click(`${STATIONEN}[data-s=filme]`); await p.waitForTimeout(250);
  pruefe("vollbild: Filme ohne Spalten, Knopf heißt Verkleinern; ein Stationswechsel beendet es", voll[0] && voll[1] === "Verkleinern" && verlassen
    && await p.locator(".fenster[data-fenster=eigenschaften]").isVisible() && (await p.locator(".sd-flaeche .haupt-vollbild").getAttribute("title")) === "Vollbild", voll.join(" "));
  await p.click(`${STATIONEN}[data-s=terminplan]`); await p.waitForTimeout(250);
  // Bezeichnung rechts, Wert links in den Kästen
  await p.click(`${STATIONEN}[data-s=abschnitte]`); await p.waitForTimeout(200);
  const feld = await p.locator(".sd-kaesten .pn-feld").first().evaluate((e) => {
    const sel = e.querySelector("select, input"), r = e.getBoundingClientRect(), s = sel.getBoundingClientRect();
    return { rechts: getComputedStyle(e).textAlign === "right", links: s.left - r.left > r.width / 3, hoch: Math.round(s.height) };
  });
  pruefe("kästen: Bezeichnung rechts, Wert links, Feld 20 px", feld.rechts && feld.links && feld.hoch === 20, JSON.stringify(feld));
  // Dialoge im gleichen Stil: Kopfzeile auf panel-head, eckig
  await p.click(".sd-leiste [data-baustein=anleitung]");
  const d = await p.evaluate(() => { const h3 = document.querySelector("#hilfe .hilfe-text > h3"), cs = getComputedStyle(h3), r = getComputedStyle(document.documentElement);
    return { kopf: cs.backgroundColor, soll: r.getPropertyValue("--panel-head").trim(), ecke: getComputedStyle(document.querySelector("#hilfe")).borderTopLeftRadius }; });
  const hex = (rgb) => "#" + rgb.match(/\d+/g).slice(0, 3).map((x) => (+x).toString(16).padStart(2, "0")).join("");
  pruefe("dialog: Kopfzeile wie ein Fensterkopf, eckig", hex(d.kopf) === d.soll && d.ecke === "0px", JSON.stringify(d));
});
// Präsentationsmodus: Knopf in der Kopfleiste, Esc zurück; Bühne mit 3D, großem Datum, Legende, Ansichten,
// Farbe, Schaltern, Abspielen und Zeitleiste (alles, was das frühere Layout Präsentation hatte)
await mit("praesentation", "schritt=takt", async (p) => {
  await p.click(".sd-rechts .praesentation"); await p.waitForTimeout(400);
  pruefe("präsentation: Bühne statt Standard", (await p.evaluate(() => document.documentElement.dataset.layout)) === "praesentation"
    && await p.locator(".pm-buehne .baustein-ansicht").isVisible() && (await p.locator(".sd").count()) === 0);
  pruefe("präsentation: 3D ohne eigene Leisten", await p.locator(".pm .b3d-oben").isHidden() && await p.locator(".pm .b3d-unten").isHidden());
  await p.evaluate(() => bauablauf.setzeZeit(0)); await p.waitForTimeout(100);
  const datum = await p.locator(".pm .pn-stand.gross").textContent();
  const soll = await p.evaluate(() => [bauablauf.datumBei(0, { day: "numeric", month: "long", year: "numeric" }), bauablauf.gewerkeBei(0)[0]]);
  pruefe("präsentation: großes Datum mit Gewerken", datum.includes(soll[0]) && datum.includes(soll[1]), datum);
  pruefe("präsentation: Legende und Projektname", await p.locator(".pm-titel .b3d-legende").isVisible() && await p.locator(".pm-titel .pm-projekt").isVisible());
  await p.click(".pm-ansichten button[data-a=schnitt]"); await p.waitForTimeout(200);
  pruefe("präsentation: Ansicht-Knopf", (await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht)) === "schnitt" && (await p.locator(".pm-ansichten button.an").getAttribute("data-a")) === "schnitt");
  await p.selectOption(".pm-ansichten .b3d-farbe", "abschnitt");
  pruefe("präsentation: Farbe", (await p.evaluate(() => bauablauf.dienste.ansicht3d.farbe)) === "abschnitt");
  await p.selectOption(".pm-ansichten .b3d-farbe", "gewerk"); await p.waitForTimeout(150);
  pruefe("präsentation: Farbe Gewerk mit Legende", (await p.evaluate(() => bauablauf.dienste.ansicht3d.farbe)) === "gewerk"
    && (await p.locator(".pm-titel .b3d-legende span").count()) >= 3);
  pruefe("präsentation: Schalter", await p.locator(".pm-ansichten .b3d-wachsen").isVisible());
  await p.click(".pm .pn-abspielen"); await p.waitForTimeout(300);
  const laeuft = await p.evaluate(() => bauablauf.laeuft); await p.click(".pm .pn-abspielen");
  pruefe("präsentation: Abspielen", laeuft === true && (await p.evaluate(() => bauablauf.laeuft)) === false);
  const box = await p.locator(".pm-unten canvas").first().boundingBox();
  await p.mouse.click(box.x + box.width * 0.6, box.y + 20); await p.waitForTimeout(150);
  pruefe("präsentation: Zeitleiste setzt den Stichtag", (await p.evaluate(() => bauablauf.zeit)) > 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  pruefe("präsentation: Esc zurück zu Standard, auf derselben Station", (await p.evaluate(() => document.documentElement.dataset.layout)) === "standard"
    && (await p.locator(`${STATIONEN}.an`).getAttribute("data-s")) === "takt");
  await p.click(`${STATIONEN}[data-s=modell]`); await p.waitForTimeout(200);
  pruefe("präsentation: danach hat die 3D-Ansicht ihre Leisten wieder", await p.locator(".sd .b3d-oben").isVisible() && await p.locator(".sd .b3d-unten").isVisible()
    && (await p.locator(".sd .b3d-oben .b3d-farbe").count()) === 1);
  await p.click(".sd-rechts .praesentation"); await p.waitForTimeout(300);
  await p.click(".pm-ecke .zurueck"); await p.waitForTimeout(300);
  pruefe("präsentation: × in der Ecke führt auch zurück", (await p.evaluate(() => document.documentElement.dataset.layout)) === "standard");
  // nach dem Hin und Zurück: die Meldung „gespeichert“, nur ein Vollbild-Knopf im Hauptfenster, Abspielen zeigt den Stand
  await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]); await p.waitForTimeout(150);
  pruefe("rückweg: Strg+S meldet „gespeichert“", await p.locator(".pn-toast").isVisible());
  await p.click(`${STATIONEN}[data-s=filme]`); await p.waitForTimeout(250);
  pruefe("rückweg: kein Vollbild-Knopf in der Spalte, einer im Hauptfenster", (await p.locator(".sd-kaesten .haupt-vollbild:visible").count()) === 0
    && (await p.locator(".sd-flaeche .haupt-vollbild:visible").count()) === 1);
  await p.click(".sd-flaeche .haupt-vollbild");
  pruefe("rückweg: Vollbild wirkt (Spalte weg)", await p.locator(".sd-spalte").isHidden());
  await p.click(".sd-flaeche .haupt-vollbild");
  await p.evaluate(() => bauablauf.abspielen()); await p.click(".sd-rechts .praesentation"); await p.waitForTimeout(300);
  pruefe("präsentation: läuft der Film, zeigt der Knopf Anhalten", (await p.locator(".pm .pn-abspielen [data-symbol]").getAttribute("data-symbol")) === "anhalten");
  await p.evaluate(() => bauablauf.abspielen());
});
// Skin: Auswahl im Fenster Einstellungen (Darstellung), wirkt sofort, gemerkt im Browser, #skin= geht vor;
// nach dem Wechsel lesen die Zeichenflächen ihre Farben neu (Ereignis „thema“)
const skinAmWurzel = (p) => p.evaluate(() => [document.documentElement.hasAttribute("data-skin") ? document.documentElement.dataset.skin : null, localStorage.getItem("bauablauf-studio:skin")]);
await mit("skin", "schritt=terminplan", async (p) => {
  pruefe("skin: ohne Wahl Standard, ohne Attribut", (await skinAmWurzel(p))[0] === null);
  await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(200);
  const namen = await p.locator(".fenster[data-fenster=einstellungen] .ei-darstellung .ei-skin option").allTextContents();
  pruefe("skin: Darstellung mit den vier Skins", JSON.stringify(namen) === JSON.stringify(["Standard", "System OS", "System MS", "Architekt"]), namen.join(", "));
  await p.evaluate(() => { window.__thema = 0; bauablauf.on("thema", () => window.__thema++); });
  await p.selectOption(".ei-skin", "architekt"); await p.waitForTimeout(300);
  const [an, gemerkt] = await skinAmWurzel(p);
  pruefe("skin: wirkt sofort und ist gemerkt", an === "architekt" && gemerkt === "architekt", `${an} ${gemerkt}`);
  pruefe("skin: die Flächen zeichnen neu", await p.evaluate(() => window.__thema) >= 1);
  // Architekt: IBM Plex eingebettet, geladen ohne Netz, auch für ä ö ü ß € – „ “ · × ² ³
  const plex = await p.evaluate(async () => { await document.fonts.ready; const z = "äöüß€–„“·×²³";
    return { sans: document.fonts.check('12px "IBM Plex Sans Condensed"', z), mono: document.fonts.check('12px "IBM Plex Mono"', z),
      geladen: [...document.fonts].filter((f) => f.family.replace(/"/g, "").startsWith("IBM Plex") && f.status === "loaded").length,
      familie: getComputedStyle(document.body).fontFamily }; });
  pruefe("skin: Architekt mit IBM Plex Sans Condensed und Mono, eingebettet", plex.sans && plex.mono && plex.geladen >= 2 && plex.familie.startsWith('"IBM Plex Sans Condensed"'), JSON.stringify(plex));
  await p.reload(); await p.waitForTimeout(1200);
  pruefe("skin: nach dem Neuladen derselbe", (await skinAmWurzel(p))[0] === "architekt");
  if (!(await p.locator(".fenster[data-fenster=einstellungen]").isVisible())) await p.click(".sd-leiste [data-fenster=einstellungen]");
  pruefe("skin: die Auswahl zeigt ihn", (await p.inputValue(".ei-skin")) === "architekt");
  await p.selectOption(".ei-skin", "standard"); await p.waitForTimeout(200);
  const [zurueck, gemerktStandard] = await skinAmWurzel(p);
  pruefe("skin: Standard nimmt das Attribut weg", zurueck === null && gemerktStandard === "standard");
});
await mit("skin", "skin=system-ms&schritt=terminplan", async (p) => {
  pruefe("skin: der Link #skin= geht vor", (await skinAmWurzel(p))[0] === "system-ms");
  await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(200);
  await p.selectOption(".ei-skin", "system-os"); await p.waitForTimeout(200);
  pruefe("skin: eine Wahl schreibt auch den Link", await p.evaluate(() => new URLSearchParams(location.hash.slice(1)).get("skin")) === "system-os");
}, `localStorage.setItem("bauablauf-studio:skin", "architekt");`);
// Ein Skin ändert nur das Aussehen: an einer festen Stelle (Terminplan, rechte Leiste ausgeklappt) ist das DOM ohne
// Stil-Attribute in allen vier Skins gleich; jede Station lädt in jedem Skin (Konsolenfehler zählen wie überall)
const SKINS = ["standard", "system-os", "system-ms", "architekt"];
const dome = {};
for (const skin of SKINS) await mit(`skin ${skin}`, `skin=${skin}&schritt=terminplan`, async (p) => {
  await p.click(".sd-leiste .leiste-klappen"); await p.waitForTimeout(300);
  dome[skin] = await p.evaluate(() => {
    const k = document.body.cloneNode(true);
    k.querySelectorAll("script").forEach((e) => e.remove());
    k.querySelectorAll("[style]").forEach((e) => e.removeAttribute("style"));
    return k.innerHTML;
  });
  const knoepfe = p.locator(STATIONEN), geladen = [];
  for (let i = 0; i < await knoepfe.count(); i++) {
    await knoepfe.nth(i).click(); await p.waitForTimeout(250);
    const s = await knoepfe.nth(i).getAttribute("data-s");
    if (await p.locator(`.seite-platz[data-seite="${s}"] > *`).count()) geladen.push(s);
  }
  pruefe(`skin ${skin}: jede Station lädt`, geladen.length === 7, geladen.join(" "));
});
for (const skin of SKINS.slice(1)) {
  const a = dome.standard || "", b = dome[skin] || "";
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  pruefe(`skin ${skin}: DOM ohne Stil-Attribute wie in Standard`, a.length > 0 && a === b, a === b ? `${a.length} Zeichen` : `ab Zeichen ${i}: ${a.slice(i, i + 80)} | ${b.slice(i, i + 80)}`);
}
// Ein Skin verbirgt nichts: jeder Knopf, jede Auswahl, jedes Feld, das in Standard erreichbar ist (in Sicht gescrollt,
// der Punkt in seiner Mitte trifft es), ist es in jedem Skin auch; dazu auf Takt die Regeln (× je Regel) und die
// Scrollbreite der rechten Spalte
const ERREICHBAR = () => [...document.querySelectorAll("button, select, input, textarea")].map((e) => {
  if (!e.getClientRects().length) return 0;
  e.scrollIntoView({ block: "center", inline: "center" });
  const r = e.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return 0;
  const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return t && (t === e || e.contains(t)) ? 1 : 0;
});
const NAME = (i) => { const e = [...document.querySelectorAll("button, select, input, textarea")][i]; return `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`; };
const ZUSTAENDE = [["modell", ""], ["abschnitte", ""], ["terminplan", ""], ["takt", ""], ["mengen", ""], ["kosten", ""], ["filme", ""],
  ["terminplan", "einstellungen"]];
const erreicht = {};
for (const skin of SKINS) for (const [s, extra] of ZUSTAENDE) await mit(`erreichbar ${skin}`, `skin=${skin}&schritt=${s}`, async (p) => {
  if (extra === "einstellungen") { await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(300); }
  const spalte = await p.evaluate(() => { const c = document.querySelector(".sd-spalte"); return c ? [c.scrollWidth, c.clientWidth] : null; });
  const weg = s === "takt" ? await p.evaluate(() => {
    const c = document.querySelector(".sd-spalte"), knoepfe = [...document.querySelectorAll(".sd-spalte .rg-tabelle button.pn-weg")];
    return knoepfe.filter((b) => { b.scrollIntoView({ block: "center", inline: "center" }); const r = b.getBoundingClientRect(), v = c.getBoundingClientRect();
      const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.left >= v.left && r.right <= v.right && t && (t === b || b.contains(t)); }).length + "/" + knoepfe.length;
  }) : null;
  erreicht[`${skin} ${s}${extra}`] = { liste: await p.evaluate(ERREICHBAR), spalte, weg };
});
for (const skin of SKINS.slice(1)) for (const [s, extra] of ZUSTAENDE) {
  const a = erreicht[`standard ${s}${extra}`], b = erreicht[`${skin} ${s}${extra}`];
  if (!a || !b) { pruefe(`erreichbar ${skin} ${s}${extra}`, false, "nicht gemessen"); continue; }
  const fehlt = a.liste.map((x, i) => (x && !b.liste[i] ? i : -1)).filter((i) => i >= 0);
  const info = `${a.liste.filter(Boolean).length} in Standard erreichbar` + (s === "takt" ? `; × der Regeln ${b.weg} (Standard ${a.weg}); Spalte ${b.spalte} (Standard ${a.spalte})` : "")
    + (fehlt.length ? `; ${fehlt.length} nicht: ${fehlt.slice(0, 4).join(", ")}` : "");
  pruefe(`erreichbar ${skin} ${s}${extra ? " + " + extra : ""}: alles, was in Standard erreichbar ist`, fehlt.length === 0 && (s !== "takt" || b.weg === a.weg), info);  // die Spalte darf mit einer schmaleren Schrift ohne Rollen auskommen; verdeckt ist nichts, solange jedes × erreichbar ist
}

// Die eigenen Tokens von Bauablauf-Studio (Datenfarben, Bühne, Balken, Soll-Ist, Papier …) haben in jedem Skin denselben
// berechneten Wert wie in Standard, je Thema (berechnet: auch ein über var() abgeleiteter Wert zählt)
const EIGENE = /^--(viewer|status|akzent-daten|aktiv|linie-gewaehlt|schnittlinie|warn-auf-auswahl|warn|balken|basis|wochenende|feiertag|balken-fortschritt|papier|s[1-6]|ohne-abschnitt|ist-.+)$/;
const eigeneWerte = (p) => p.evaluate((quelle) => {
  const re = new RegExp(quelle), namen = new Set();
  for (const blatt of document.styleSheets) for (const r of blatt.cssRules) if (r.selectorText === ":root") for (const n of r.style) if (re.test(n)) namen.add(n);
  const s = getComputedStyle(document.documentElement);
  return Object.fromEntries([...namen].sort().map((n) => [n, s.getPropertyValue(n).trim()]));
}, EIGENE.source);
const tokens = {};
for (const thema of ["hell", "dunkel"]) for (const skin of SKINS) await mit(`tokens ${skin}`, `skin=${skin}&thema=${thema}`, async (p) => { tokens[`${skin} ${thema}`] = await eigeneWerte(p); });
for (const thema of ["hell", "dunkel"]) for (const skin of SKINS.slice(1)) {
  const a = tokens[`standard ${thema}`] || {}, b = tokens[`${skin} ${thema}`] || {};
  const anders = Object.keys(a).filter((k) => a[k] !== b[k]);
  pruefe(`skin ${skin} ${thema}: eigene Tokens wie in Standard (berechnet)`, Object.keys(a).length >= 25 && anders.length === 0,
    anders.length ? anders.map((k) => `${k} ${a[k]}→${b[k]}`).join(", ") : `${Object.keys(a).length} Tokens`);
}

// Ein Skin ändert nicht, wo etwas steht oder wie groß es ist: die Kästen der tragenden Teile sind in jedem Skin und Thema
// auf 0,5 px wie in Standard (Kopfleiste und ihre Knöpfe, Leisten ein- und ausgeklappt mit Symbolen, Fenster und
// Fensterköpfe, Hauptfenster, Statusleiste, Tabellenzeilen) auf Terminplan, Takt und Kosten. Was mit der Breite eines
// Textes wächst, ist eine benannte Zulassung und wird gezählt, nicht verschwiegen.
const STRENG = [".sd-kopf", ".sd-kopf .symbol", ".sd-leiste", ".sd-leiste-links", ".leiste-knopf", ".logo", ".sd-flaeche", ".sd-spalte", ".fenster", ".fenster-kopf",
  ".sd-flaeche .raster-seite .haupt", ".sd [data-kopf]", ".sd-status"];
// table rows: their top and height are strict; their width follows the texts of the columns (an allowance below)
const ZEILEN = [".tp-tabelle tbody tr", ".ko-tabelle tbody tr", ".tk-tabelle tbody tr", ".al-tabelle tbody tr"];
const ZULASSUNG = {  // name → Elemente, deren Größe oder Lage mit der Schrift wechseln darf
  "Reiter der Stationen (Textbreite)": ".sd-stationen button",
  "Teile der Statusleiste (Textbreite)": ".sd-status > * > *",
  "Kästen der rechten Spalte (Textumbruch)": ".sd .kasten:not(.fenster .kasten)",
  "Werkzeuge im Fensterkopf (Textbreite)": ".sd [data-kopf] > *",
  "Spalten des Taktplans (Breite der Datumszahlen)": ".tk-tabelle thead th",
  "Zeilen der Regeln (Umbruch der Gewerknamen)": ".rg-tabelle tbody tr",
};
const kaesten = (p) => p.evaluate(([streng, zul]) => {
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((x) => Math.round(x * 2) / 2); };
  const alle = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).slice(0, 40).map(box);
  return { streng: Object.fromEntries(streng.map((s) => [s, alle(s)])), zul: Object.fromEntries(Object.entries(zul).map(([n, s]) => [n, alle(s)])) };
}, [[...STRENG, ...ZEILEN], ZULASSUNG]);
const gemessen = {};
for (const thema of ["hell", "dunkel"]) for (const skin of SKINS) for (const s of ["terminplan", "takt", "kosten"]) await mit(`kästen ${skin}`, `skin=${skin}&thema=${thema}&schritt=${s}`, async (p) => {
  await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(300);
  const zu = await kaesten(p);
  await p.click(".sd-leiste-links .leiste-klappen"); await p.click(".sd-leiste .leiste-klappen"); await p.waitForTimeout(300);
  gemessen[`${skin} ${thema} ${s}`] = { zu, offen: await kaesten(p) };
});
const zulassungen = {};
for (const thema of ["hell", "dunkel"]) for (const skin of SKINS.slice(1)) for (const s of ["terminplan", "takt", "kosten"]) {
  const a = gemessen[`standard ${thema} ${s}`], b = gemessen[`${skin} ${thema} ${s}`];
  if (!a || !b) { pruefe(`kästen ${skin} ${thema} ${s}`, false, "nicht gemessen"); continue; }
  const abw = [];
  let n = 0;
  for (const z of ["zu", "offen"]) for (const sel of STRENG) {
    const x = a[z].streng[sel], y = b[z].streng[sel];
    n += x.length;
    if (x.length !== y.length) { abw.push(`${z} ${sel}: ${x.length}≠${y.length}`); continue; }
    x.forEach((k, i) => { if (k.some((v, j) => Math.abs(v - y[i][j]) > 0.5)) abw.push(`${z} ${sel}[${i}] ${k}→${y[i]}`); });
  }
  for (const z of ["zu", "offen"]) for (const sel of ZEILEN) {
    const x = a[z].streng[sel], y = b[z].streng[sel];
    n += x.length;
    if (x.length !== y.length) { abw.push(`${z} ${sel}: ${x.length}≠${y.length}`); continue; }
    x.forEach((k, i) => {
      // the row height is strict; where the row stands and how wide it is can follow texts (a line above that wraps, columns by text width)
      if (Math.abs(k[3] - y[i][3]) > 0.5) abw.push(`${z} ${sel}[${i}] ${k}→${y[i]}`);
      else if (k.some((v, j) => Math.abs(v - y[i][j]) > 0.5)) zulassungen["Lage und Breite der Tabellenzeilen (Umbruch darüber, Spalten nach Textbreite)"] = (zulassungen["Lage und Breite der Tabellenzeilen (Umbruch darüber, Spalten nach Textbreite)"] || 0) + 1;
    });
  }
  for (const z of ["zu", "offen"]) for (const [name] of Object.entries(ZULASSUNG)) {
    const x = a[z].zul[name], y = b[z].zul[name];
    const anders = x.filter((k, i) => !y[i] || k.some((v, j) => Math.abs(v - y[i][j]) > 0.5)).length;
    zulassungen[name] = (zulassungen[name] || 0) + anders;
  }
  pruefe(`kästen ${skin} ${thema} ${s}: tragende Teile wie in Standard (±0,5 px)`, abw.length === 0 && n > 50, abw.length ? abw.slice(0, 3).join("; ") : `${n} Kästen`);
}
pruefe("kästen: Zulassungen (Textbreite, Umbruch) gezählt", true, Object.entries(zulassungen).map(([k, v]) => `${k}: ${v}`).join("; "));

// Nach einem Skin-Wechsel zeichnen die Flächen (Canvas) in den Farben des Skins: Punkte der Zeichenflächen auf Terminplan,
// Takt (Linienplan) und Kosten sind nach dem Wechsel dieselben wie nach frischem Laden im Skin und andere als in Standard
// the drawing surfaces of the station (not the 3D): the visible top left part, every second pixel, as bytes
const PUNKTE = () => [...document.querySelectorAll(".sd-flaeche canvas")].filter((c) => c.width > 20 && c.height > 20 && !c.closest(".b3d")).map((c) => {
  const w = Math.min(c.width, 1600), h = Math.min(c.height, 1000), d = c.getContext("2d").getImageData(0, 0, w, h).data, aus = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; aus.push(d[i], d[i + 1], d[i + 2], d[i + 3]); }
  return aus;
});
/** share of pixels whose colour differs by more than `schwelle` in a channel */
const abstand = (a, b, schwelle) => {
  let n = 0, alle = 0;
  a.forEach((x, k) => { const y = b[k] || []; for (let i = 0; i < x.length; i += 4) { alle++; if ([0, 1, 2, 3].some((j) => Math.abs(x[i + j] - (y[i + j] ?? -999)) > schwelle)) n++; } });
  return n / Math.max(alle, 1);
};
const vorbereiten = async (p, s) => { if (s === "takt") await p.click(".tk-umschalter button[data-a=linienplan]"); await p.waitForTimeout(800); };
// Text edges may differ by a shade between a fresh load and a switch (font rasterisation of a system font stack); the
// grounds, lines and bars must be those of the skin: at most 0.5 % of the pixels differ by more than 40 per channel,
// and the switch must move the surface away from Standard (more pixels differ from Standard than from the fresh load)
for (const skin of SKINS.slice(1)) for (const s of ["terminplan", "takt", "kosten"]) {
  let frisch = null, standard = null, gewechselt = null;
  await mit(`neu zeichnen ${skin}`, `skin=${skin}&schritt=${s}`, async (p) => { await vorbereiten(p, s); frisch = await p.evaluate(PUNKTE); });
  await mit(`neu zeichnen ${skin}`, `schritt=${s}`, async (p) => {
    await vorbereiten(p, s); standard = await p.evaluate(PUNKTE);
    await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(200);
    await p.selectOption(".ei-skin", skin); await p.waitForTimeout(200);
    await p.click(".sd-leiste [data-fenster=einstellungen]"); await p.waitForTimeout(1000);  // the window closed again: the same layout as fresh
    gewechselt = await p.evaluate(PUNKTE);
  });
  if (!frisch || !gewechselt || !standard) { pruefe(`skin ${skin} ${s}: nach dem Wechsel zeichnen die Flächen neu`, false, "nicht gemessen"); continue; }
  const grob = abstand(frisch, gewechselt, 40), zumStandard = abstand(standard, gewechselt, 0), zumFrischen = abstand(frisch, gewechselt, 0);
  pruefe(`skin ${skin} ${s}: nach dem Wechsel zeichnen die Flächen wie frisch geladen`, frisch.length > 0 && grob <= 0.005 && zumStandard > zumFrischen,
    `${frisch.length} Flächen; anders als frisch: ${(100 * zumFrischen).toFixed(2)} % (deutlich ${(100 * grob).toFixed(3)} %), anders als Standard: ${(100 * zumStandard).toFixed(2)} %`);
}
// Schrift Inter, eingebettet: geladen ohne Netz; keine Anfrage ins Internet
await mit("schrift", "thema=dunkel", async (p) => {
  const netz = [];
  p.on("request", (r) => { if (/^https?:/.test(r.url())) netz.push(r.url()); });
  await p.evaluate(() => document.fonts.ready);
  const s = await p.evaluate(() => ({ familie: getComputedStyle(document.body).fontFamily, geladen: document.fonts.check('600 12px "Inter"'),
    quelle: [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Inter" && f.status === "loaded") }));
  for (const st of ["terminplan", "kosten", "takt"]) { await p.click(`${STATIONEN}[data-s=${st}]`); await p.waitForTimeout(200); }
  pruefe("schrift: Inter geladen und benutzt", s.familie.startsWith("Inter") && s.geladen && s.quelle, JSON.stringify(s));
  pruefe("schrift: nichts aus dem Netz", netz.length === 0, netz.join(" "));
});
// Linke Leiste und Fenster links: Modell-Gliederung, Szenarien, Ablage; Logo unten
await mit("links", "schritt=modell", async (p) => {
  const knopf = (f) => p.locator(`.sd-leiste-links [data-fenster=${f}]`);
  pruefe("links: drei Symbole und das Logo unten", (await p.locator(".sd-leiste-links .leiste-knopf[data-fenster]").count()) === 3
    && (await p.locator(".sd-leiste-links .logo img").evaluate((e) => e.getBoundingClientRect().bottom)) > 850);
  pruefe("links: keine Spalte, solange kein Fenster offen ist", await p.locator(".sd-spalte-links").isHidden());
  await knopf("gliederung").click();
  const zeilen = p.locator(".gl-zeile");
  const n = await zeilen.count();
  pruefe("gliederung: Gebäude › Geschosse › Bauabschnitte", n > 3 && (await zeilen.nth(0).getAttribute("aria-level")) === "1"
    && (await p.locator('.gl-zeile[aria-level="3"]').count()) > 0, String(n));
  const geschoss = p.locator('.gl-zeile[aria-level="2"]').first();
  const zahl = +(await geschoss.locator(".gl-zahl").textContent()).replace(/\D/g, "");
  await geschoss.click(); await p.waitForTimeout(150);
  pruefe("gliederung: Klick wählt die Bauteile des Geschosses", (await p.evaluate(() => bauablauf.auswahl.elemente.size)) === zahl && await geschoss.evaluate((e) => e.classList.contains("an")), String(zahl));
  await zeilen.nth(0).locator(".gl-klapp").click();
  pruefe("gliederung: ▾ klappt das Gebäude zu", (await p.locator(".gl-zeile").count()) < n);
  await knopf("szenarien").click();
  pruefe("szenarien: ersetzt die Gliederung, links", await p.locator(".sd-spalte-links .baustein-szenarien").isVisible() && await p.locator(".fenster[data-fenster=gliederung]").isHidden());
  await p.click(`${STATIONEN}[data-s=filme]`); await p.waitForTimeout(200);
  pruefe("filme: heißt „Filme“, ohne Szenarien-Kasten", (await p.locator(`${STATIONEN}[data-s=filme]`).textContent()).startsWith("Filme")
    && (await p.locator(".sd-kaesten .baustein-szenarien").count()) === 0 && (await p.locator(".sd-kaesten .baustein-filme").count()) === 1);
  await knopf("ablage").click();
  pruefe("ablage: das Modell (IFC)", (await p.locator(".ablage-zeile").first().textContent()).includes(".ifc"));
  await Promise.all([p.waitForEvent("download"), p.click(".ablage-speichern")]); await p.waitForTimeout(100);
  await p.click(`${STATIONEN}[data-s=terminplan]`); await p.waitForTimeout(200);
  await p.click(".tp-mehr"); await Promise.all([p.waitForEvent("download"), p.click(".tp-csv")]); await p.waitForTimeout(100);
  const ablage = await p.locator(".ablage").textContent();
  pruefe("ablage: Projektdatei und letzter Export", ablage.includes(".bauablauf.json") && /\.csv/.test(ablage), ablage.slice(0, 160));
  await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+Shift+S")]); await p.waitForTimeout(100);
  const mitStand = await p.locator(".ablage").textContent();
  pruefe("ablage: der letzte Zwischenstand", /Letzter Zwischenstand.* Stand 0\d \d{4}-\d{2}-\d{2}\.bauablauf\.json/.test(mitStand), mitStand.slice(0, 220));
  pruefe("rechts bleibt unberührt", await p.locator(".sd-spalte").isHidden());
});
// Eine Stelle im Bild, an der ein Klick eine neue Linie setzt. Liegt an einer Stelle schon eine Linie (etwa die
// waagrechte Linie eines Vorschlags quer durch die Bildmitte), wählt der Klick sie nur; liegt sie neben dem Gebäude,
// geschieht nichts: dann die nächste. Gibt { punkt, linie: "g|achse|c" } oder null; die Linie bleibt gesetzt.
const LINIEN = () => bauablauf.analyse.gebaeude.flatMap((g, i) => { const r = bauablauf.rasterVon(g.gebaeude); return [...r.x.map((c) => `${i}|x|${c}`), ...r.y.map((c) => `${i}|y|${c}`)]; });
async function linieSetzen(p, box, fxs, fys = [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65]) {
  for (const fy of fys) for (const fx of fxs) {
    const punkt = [box.x + box.width * fx, box.y + box.height * fy];
    const vor = await p.evaluate(LINIEN); await p.mouse.click(...punkt); await p.waitForTimeout(300);
    const linie = (await p.evaluate(LINIEN)).find((c) => !vor.includes(c));
    if (linie) return { punkt, linie };
  }
  return null;
}
// Wo eine Linie in der Zeile von punkt auf dem Boden steht (ihr unterer Strich, auch wenn ihn etwas verdeckt): die Stelle
// der Zeile, deren Bodenpunkt der Linie am nächsten ist (die Linie liegt auf 0,5 m gerundet neben der Klickstelle)
async function aufLinie(p, punkt, linie) {
  const [, achse, c] = linie.split("|");
  let best = punkt, d = Infinity;
  for (let dx = -40; dx <= 40; dx++) {
    const q = [punkt[0] + dx, punkt[1]], b = await p.evaluate(([x, y]) => bauablauf.dienste.ansicht3d.bodenpunktBei(x, y), q);
    if (b && Math.abs(b[achse] - c) < d) { d = Math.abs(b[achse] - c); best = q; }
  }
  return best;
}
// Strg+Z auf der Station Bauabschnitte nimmt eine gezeichnete Schnittlinie zurück
await mit("linie", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const raster = () => p.evaluate(() => JSON.stringify(bauablauf.analyse.gebaeude.map((g) => bauablauf.rasterVon(g.gebaeude))));
  const vorher = await raster();
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const gesetzt = await linieSetzen(p, box, [0.45, 0.55, 0.35, 0.65]);
  const mit_ = await raster();
  // noch einmal dorthin: die Linie liegt auf 0,5 m gerundet daneben (bei kleinen Gebäuden mehr Pixel als die
  // Trefferweite); der Klick setzt keine zweite Linie an dieselbe Stelle, er wählt die vorhandene
  let weit = gesetzt?.punkt, rand = 0;  // die Stelle der Zeile, die noch auf dieselbe Linie rundet, am weitesten von ihr
  if (gesetzt) {
    const [, achse, c] = gesetzt.linie.split("|");
    for (let dx = -30; dx <= 30; dx++) {
      const q = [gesetzt.punkt[0] + dx, gesetzt.punkt[1]], b = await p.evaluate(([x, y]) => bauablauf.dienste.ansicht3d.bodenpunktBei(x, y), q);
      const v = b && b[achse];
      if (v != null && Math.round(v * 2) / 2 === +c && Math.abs(v - c) > rand) { rand = Math.abs(v - c); weit = q; }
    }
    await p.mouse.click(...weit); await p.waitForTimeout(300);
  }
  pruefe("linie: ein zweiter Klick an dieselbe Stelle setzt keine zweite Linie, er wählt sie", gesetzt && (await raster()) === mit_
    && await p.locator(".baustein-ansicht .b3d-loeschen").isEnabled(), `${rand.toFixed(2)} m neben der Linie: ${(await p.evaluate(LINIEN)).join(" ")}`);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  pruefe("linie: gezeichnet", gesetzt && mit_ !== vorher, gesetzt ? `${gesetzt.linie} bei ${gesetzt.punkt.map(Math.round)}` : "kein Klick setzte eine Linie");
  pruefe("linie: Strg+Z nimmt sie zurück", (await raster()) === vorher);
});
// Schnittlinie löschen: Rechtsklick auf die Linie dort, wo sie im Bild liegt. Eine Linie steht vom Boden
// bis über das Dach; von oben sieht man ihren oberen Strich, der neben dem Bodenpunkt liegt, je weiter
// sie von der Bildmitte entfernt ist. Die Striche im Bild findet die Prüfung über die Pixel einer Zeile
// mit und ohne Schnittlinien (Schalter „Schnittlinien“).
const RASTER = () => JSON.stringify(bauablauf.analyse.gebaeude.map((g) => bauablauf.rasterVon(g.gebaeude)));
async function strichePruefen(p, zeile) {
  const pixel = () => p.evaluate((zeile) => {
    const c = document.querySelector(".baustein-ansicht canvas"), s = c.width / c.getBoundingClientRect().width;
    const k = document.createElement("canvas"); k.width = c.width; k.height = 1;
    k.getContext("2d").drawImage(c, 0, Math.round(zeile * s), c.width, 1, 0, 0, c.width, 1);
    return { s, d: [...k.getContext("2d").getImageData(0, 0, c.width, 1).data] };
  }, zeile);
  const linien = p.locator(".baustein-ansicht .b3d-linien");
  const mit_ = await pixel(); await linien.uncheck(); await p.waitForTimeout(200);
  const ohne = await pixel(); await linien.check(); await p.waitForTimeout(200);
  await p.evaluate(() => document.activeElement?.blur());  // Strg+Z in einem Eingabefeld gehört dem Feld
  const xs = [];
  // nur die Linien unterscheiden die beiden Bilder: eine kleine Schwelle findet auch eine blaue Linie auf blauem Abschnitt
  for (let i = 0; i < mit_.d.length / 4; i++) if ([0, 1, 2].reduce((n, j) => n + Math.abs(mit_.d[i * 4 + j] - ohne.d[i * 4 + j]), 0) > 12) xs.push(i / mit_.s);
  const gruppen = [];
  for (const x of xs) { const g = gruppen.at(-1); if (g && x - g.at(-1) < 3) g.push(x); else gruppen.push([x]); }
  return gruppen.map((g) => g.reduce((a, b) => a + b) / g.length);
}
await mit("löschen", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const vorher = await p.evaluate(RASTER);
  // links der Mitte, damit der obere Strich weiter außen liegt
  const gesetzt = await linieSetzen(p, box, [0.3, 0.25, 0.35, 0.2, 0.4]);
  const xKlick = Math.round((gesetzt?.punkt[0] ?? box.x) - box.x), zeile = Math.round((gesetzt?.punkt[1] ?? box.y + box.height / 2) - box.y);
  const neu = await strichePruefen(p, zeile);
  pruefe("löschen: die neue Linie ist gesetzt", gesetzt && (await p.evaluate(RASTER)) !== vorher, gesetzt?.linie);
  // der obere Strich liegt von der Bildmitte aus hinter der Klickstelle: der nächste Strich dort; weiter als die
  // Trefferweite (8 px) vom Bodenpunkt, sonst träfe der Rechtsklick den Boden-Strich
  const mitte = box.width / 2, aussen = neu.filter((x) => Math.abs(x - mitte) > Math.abs(xKlick - mitte) + 3);
  const ziel = aussen.reduce((a, b) => (a === null || Math.abs(b - xKlick) < Math.abs(a - xKlick) ? b : a), null);
  pruefe("löschen: der obere Strich liegt neben der Klickstelle", ziel !== null && Math.abs(ziel - xKlick) > 8, `Klick ${xKlick} px, Striche ${neu.map(Math.round).join(",")}`);
  // im Zeichenmodus hat die Schnittlinie ihre eigene Farbe (--schnittlinie), nicht die Datenfarbe wie der erste Abschnitt
  const linienFarbe = await p.evaluate(() => ({ ist: bauablauf.dienste.ansicht3d.linienFarbe,
    soll: getComputedStyle(document.documentElement).getPropertyValue("--schnittlinie").trim().toLowerCase() }));
  pruefe("zeichnen: die Schnittlinie hat ihre eigene Farbe (--schnittlinie)", linienFarbe.ist === linienFarbe.soll, JSON.stringify(linienFarbe));
  await p.mouse.click(box.x + ziel, box.y + zeile, { button: "right" }); await p.waitForTimeout(300);
  pruefe("löschen: Rechtsklick auf die Linie im Bild löscht sie", (await p.evaluate(RASTER)) === vorher, `Klick ${xKlick} px, Strich ${Math.round(ziel)} px`);
  // Klick wählt (hervorgehoben, Knopf frei), Entf löscht; Knopf „Linie löschen“ ebenso; Ziehen verschiebt
  const knopf = p.locator(".baustein-ansicht .b3d-loeschen");
  const gesperrt = await knopf.isDisabled();
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  const mitLinie = await p.evaluate(RASTER);
  await p.mouse.click(box.x + ziel, box.y + zeile); await p.waitForTimeout(300);
  const farbe = await p.evaluate(([x, y]) => {
    const c = document.querySelector(".baustein-ansicht canvas"), s = c.width / c.getBoundingClientRect().width;
    const k = document.createElement("canvas"); k.width = 7; k.height = 1;
    k.getContext("2d").drawImage(c, Math.round(x * s) - 3, Math.round(y * s), 7, 1, 0, 0, 7, 1);
    const d = k.getContext("2d").getImageData(0, 0, 7, 1).data, soll = getComputedStyle(document.documentElement).getPropertyValue("--linie-gewaehlt").trim();
    const [r, g, b] = soll.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16));
    return Math.min(...[0, 1, 2, 3, 4, 5, 6].map((i) => Math.abs(d[i * 4] - r) + Math.abs(d[i * 4 + 1] - g) + Math.abs(d[i * 4 + 2] - b)));
  }, [ziel, zeile]);  // Abstand der Farbe am Strich zu --linie-gewaehlt (Summe über R, G, B; Kanten geglättet)
  pruefe("wählen: Klick auf die Linie ändert nichts, hebt sie hervor, gibt den Knopf frei", gesperrt && (await p.evaluate(RASTER)) === mitLinie && farbe < 90 && await knopf.isEnabled(),
    JSON.stringify({ gesperrt, farbe, gleich: (await p.evaluate(RASTER)) === mitLinie }));
  await p.keyboard.press("Delete"); await p.waitForTimeout(300);
  pruefe("wählen: Entf löscht die gewählte Linie, der Knopf ist wieder gesperrt", (await p.evaluate(RASTER)) === vorher && await knopf.isDisabled());
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  await p.mouse.click(box.x + ziel, box.y + zeile); await p.waitForTimeout(300);
  await knopf.click(); await p.waitForTimeout(300);
  pruefe("wählen: Knopf „Linie löschen“ löscht sie", (await p.evaluate(RASTER)) === vorher);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  // ziehen: am unteren Strich gefasst (wo die Linie auf dem Boden steht; auf 0,5 m gerundet liegt sie neben der
  // Klickstelle, bei kleinen Gebäuden mehr Pixel als die Trefferweite), 40 px weiter losgelassen; die Linie liegt dann
  // auf dem Boden unter dem Zeiger (0,5 m)
  const [unten] = gesetzt ? await aufLinie(p, gesetzt.punkt, gesetzt.linie) : [box.x + xKlick];
  const los = [unten - 40, box.y + zeile];
  await p.mouse.move(unten, box.y + zeile); await p.mouse.down();
  await p.mouse.move(unten - 20, box.y + zeile, { steps: 4 }); await p.mouse.move(...los, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300);
  const gezogen = JSON.parse(await p.evaluate(RASTER)), alt_ = JSON.parse(mitLinie);
  const xs = (r) => r.flatMap((g) => g.x), wohin = xs(gezogen).find((c) => !xs(alt_).includes(c));
  const unter = await p.evaluate(([x, y]) => bauablauf.dienste.ansicht3d.bodenpunktBei(x, y), los);
  pruefe("ziehen: die Linie wandert mit, keine neue, sie liegt auf dem Bodenpunkt unter dem Zeiger (0,5 m)", xs(gezogen).length === xs(alt_).length && wohin !== undefined
    && unter && Math.abs(wohin - unter.x) <= 0.5, `x ${wohin}, Boden ${unter?.x.toFixed(2)}`);
});
// Die Auswahl bleibt, wenn eine andere Linie gelöscht wird: A wählen, B per Rechtsklick löschen, Entf löscht dann A
await mit("auswahl", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const linien = async () => JSON.parse(await p.evaluate(RASTER)).flatMap((r, g) => [...r.x.map((c) => `${g}|x|${c}`), ...r.y.map((c) => `${g}|y|${c}`)]);
  const setze = async (punkt) => { const vor = await linien(); await p.mouse.click(...punkt); await p.waitForTimeout(300); return (await linien()).find((c) => !vor.includes(c)); };
  // zwei Stellen, an denen je eine neue Linie entsteht (bei mehreren Gebäuden liegt eine Stelle auch daneben)
  const stellen = [0.3, 0.7, 0.4, 0.6, 0.35, 0.65].flatMap((fx) => [0.5, 0.4, 0.6].map((fy) => [box.x + box.width * fx, box.y + box.height * fy]));
  const gesetzt = [];
  for (const s_ of stellen) { if (gesetzt.length === 2) break; if (gesetzt.some(([q]) => Math.hypot(q[0] - s_[0], q[1] - s_[1]) < 30)) continue; const n = await setze(s_); if (n) gesetzt.push([s_, n]); }
  const [[pa, a], [pb, b]] = gesetzt.length === 2 ? gesetzt : [[null], [null]];
  // auf den unteren Strich der Linie klicken (die Linie liegt auf 0,5 m gerundet neben der Klickstelle)
  if (a) { const sa = await aufLinie(p, pa, a), sb = await aufLinie(p, pb, b);
    await p.mouse.click(...sa); await p.waitForTimeout(300); await p.mouse.click(...sb, { button: "right" }); await p.waitForTimeout(300); }
  const nachB = await linien(), frei = await p.locator(".baustein-ansicht .b3d-loeschen").isEnabled();
  await p.keyboard.press("Delete"); await p.waitForTimeout(300);
  const nachEntf = await linien();
  pruefe("auswahl: Rechtsklick auf B lässt A gewählt, Entf löscht dann A", a && b && !nachB.includes(b) && nachB.includes(a) && frei && !nachEntf.includes(a),
    `A ${a}, B ${b}; nach dem Rechtsklick ${nachB.join(" ")}, Knopf ${frei ? "frei" : "gesperrt"}; nach Entf ${nachEntf.join(" ")}`);
});
// Rückgängig beim Zeichnen: Betreten legt keinen Schritt an; Strg+Z und ↶ nehmen genau die Linie zurück,
// auch nach „Fertig“; Strg+Y und ↷ bringen sie wieder; die Striche im Bild folgen sofort
await mit("rückgängig", "schritt=abschnitte", async (p) => {
  const verlauf = () => p.evaluate(() => JSON.stringify(bauablauf.verlauf));
  const v0 = await verlauf();
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  pruefe("rückgängig: Zeichenmodus betreten legt keinen Schritt an", (await verlauf()) === v0, v0);
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const vorher = await p.evaluate(RASTER);
  const gesetzt = await linieSetzen(p, box, [0.3, 0.25, 0.35, 0.4, 0.6, 0.7]);
  const zeile = Math.round((gesetzt?.punkt[1] ?? box.y + box.height / 2) - box.y);  // die Striche in der Zeile der Klickstelle
  const bild = async () => (await strichePruefen(p, zeile)).map(Math.round).join(",");
  const mitLinie = await p.evaluate(RASTER), bild1 = await bild();
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  const zurueck = [await p.evaluate(RASTER), await verlauf(), await bild()], bild0 = zurueck[2];
  pruefe("rückgängig: Strg+Z im Zeichenmodus nimmt genau die Linie zurück, das Bild folgt", gesetzt && mitLinie !== vorher
    && zurueck[0] === vorher && JSON.parse(zurueck[1]).rueckgaengig === JSON.parse(v0).rueckgaengig && bild1.split(",").filter(Boolean).length > bild0.split(",").filter(Boolean).length,
    `${gesetzt?.linie}: Striche ${bild1} → ${bild0}`);
  await p.keyboard.press("Control+y"); await p.waitForTimeout(300);
  pruefe("rückgängig: Strg+Y bringt sie wieder", (await p.evaluate(RASTER)) === mitLinie && (await bild()) === bild1);
  await p.click(".verlauf-zurueck"); await p.waitForTimeout(300);
  pruefe("rückgängig: ↶ in der Kopfleiste ebenso", (await p.evaluate(RASTER)) === vorher && (await bild()) === bild0);
  await p.click(".verlauf-vor"); await p.waitForTimeout(300);
  await p.click(".baustein-ansicht .b3d-fertig"); await p.waitForTimeout(300);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
  pruefe("rückgängig: nach „Fertig“ nimmt ein Strg+Z die Linie zurück", (await p.evaluate(RASTER)) === vorher);
});
// Navigieren im Zeichenmodus: rechts ziehen dreht, Rad zoomt, Mitte und Umschalt + rechts schieben, nichts davon
// ändert die Linien; nach dem Drehen liegt eine neue Linie auf dem geklickten Punkt; „Draufsicht“ stellt die
// Ansicht von oben wieder her
const BILD = () => document.querySelector(".baustein-ansicht canvas").toDataURL();
async function bildAbstand(p, a, b) {  // Anteil der Pixel, die sich zwischen zwei Bildern deutlich unterscheiden
  return p.evaluate(async ([a, b]) => {
    const lade = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [x, y] = await Promise.all([lade(a), lade(b)]);
    const daten = (i) => { const k = document.createElement("canvas"); k.width = i.width; k.height = i.height; const g = k.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const d1 = daten(x), d2 = daten(y);
    let n = 0;
    for (let i = 0; i < d1.length; i += 4) if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 30) n++;
    return n / (d1.length / 4);
  }, [a, b]);
}
await mit("navigieren", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const mx = box.x + box.width / 2, my = box.y + box.height / 2;
  const oben = await p.evaluate(BILD), r0 = await p.evaluate(RASTER);
  const ziehe = async (knopf, dx, dy, shift = false) => {
    if (shift) await p.keyboard.down("Shift");
    await p.mouse.move(mx, my); await p.mouse.down({ button: knopf });
    await p.mouse.move(mx + dx / 2, my + dy / 2, { steps: 5 }); await p.mouse.move(mx + dx, my + dy, { steps: 5 });
    await p.mouse.up({ button: knopf }); if (shift) await p.keyboard.up("Shift");
    await p.waitForTimeout(300);
  };
  await ziehe("middle", 80, 0);
  const geschoben = await p.evaluate(BILD);
  await ziehe("right", -80, 0, true);
  const zurueck = await p.evaluate(BILD);
  pruefe("navigieren: Mitte schiebt, Umschalt + rechts schiebt zurück, keine Linie dazu", (await bildAbstand(p, oben, geschoben)) > 0.02
    && (await bildAbstand(p, oben, zurueck)) < 0.01 && (await p.evaluate(RASTER)) === r0);
  await p.mouse.move(mx, my); await p.mouse.wheel(0, -400); await p.waitForTimeout(400);
  const gezoomt = await p.evaluate(BILD);
  pruefe("navigieren: Rad zoomt", (await bildAbstand(p, zurueck, gezoomt)) > 0.02 && (await p.evaluate(RASTER)) === r0);
  await p.mouse.move(mx, my); await p.mouse.wheel(0, 400); await p.waitForTimeout(400);
  await ziehe("right", 0, -120);
  await ziehe("right", 120, 0);
  const gedreht = await p.evaluate(BILD);
  pruefe("navigieren: rechts ziehen dreht, löscht nichts", (await bildAbstand(p, oben, gedreht)) > 0.05 && (await p.evaluate(RASTER)) === r0);
  // nach dem Drehen: auf den Boden der Zeichenansicht klicken (das unterste Geschoss des Gebäudes; die 3D-Ansicht
  // nennt den Bodenpunkt unter dem Zeiger): die neue Linie liegt auf seiner Koordinate (0,5 m, das Raster von
  // raster05); ein zweiter Klick dort wählt genau sie. Wo dieser Boden zu sehen ist, liegt der Bodenpunkt auf
  // der sichtbaren Fläche (Ziegelhof: die Baugrube deckt ihn zu).
  const linienX = async () => JSON.parse(await p.evaluate(RASTER)).flatMap((r, g) => r.x.map((c) => `${g}|${c}`));
  const gebaeude = await p.evaluate(() => bauablauf.analyse.gebaeude.map((g) => g.gebaeude));
  const bodenBei = (punkt) => p.evaluate(([x, y]) => bauablauf.dienste.ansicht3d.bodenpunktBei(x, y), punkt);
  const flaeche = (punkt) => p.evaluate(([x, y]) => bauablauf.dienste.ansicht3d.flaecheBei(x, y), punkt);
  let P = null, neu = null, f = null;
  const versuche = [0.45, 0.55, 0.65, 0.35, 0.75].flatMap((fy) => [0.4, 0.5, 0.6, 0.3, 0.7, 0.2, 0.8].map((fx) => [box.x + box.width * fx, box.y + box.height * fy]));
  const sichtbar = [];
  for (const Q of versuche) {
    const b = await bodenBei(Q), s_ = await flaeche(Q);
    if (b && s_?.oben && Math.abs(s_.z - b.z) < 0.3) sichtbar.push([Math.hypot(s_.x - b.x, s_.y - b.y), s_.z - b.z]);
    if (P || !b) continue;
    const vor = await linienX(); await p.mouse.click(...Q); await p.waitForTimeout(300);
    const n = (await linienX()).find((c) => !vor.includes(c));
    if (n && gebaeude[+n.split("|")[0]] === b.gebaeude) { P = Q; neu = n; f = b; }
    else if (n) { await p.keyboard.press("Control+z"); await p.waitForTimeout(300); }
  }
  const daneben = neu ? Math.abs(+neu.split("|")[1] - f.x) : NaN;
  // Ziegelhof: Baugrube und Verfüllung lagen über dem Boden des Untergeschosses; im Zeichenmodus sind sie (Erdbau)
  // ausgeblendet, der Boden ist zu sehen, und ein Klick landet dort, wo man ihn sieht (die Prüfung darunter misst es)
  const mitErdbau = (await p.evaluate(() => bauablauf.dienste.ansicht3d.erdbau.size)) > 0;
  pruefe("navigieren: mit Erdbau im Modell ist der Boden nach dem Drehen trotzdem zu sehen (Erdbau ausgeblendet)",
    !mitErdbau || sichtbar.length > 0, mitErdbau ? `${sichtbar.length} Stellen mit sichtbarem Boden` : "kein Erdbau im Modell");
  pruefe("navigieren: nach dem Drehen liegt die neue Linie auf dem geklickten Bodenpunkt (0,5 m)", neu && daneben <= 0.5,
    `Linie ${neu}, Boden x ${f?.x.toFixed(2)} z ${f?.z.toFixed(2)}, ${daneben.toFixed(2)} m daneben`);
  // der Bodenpunkt liegt auf der Höhe des Geschosses; sichtbar ist dort oft der Bodenbelag darüber (Demos: 0,075 m),
  // in der gedrehten Ansicht liegt er darum um etwa so viel daneben: erlaubt 0,15 m (die Linie selbst darf 0,5 m)
  pruefe("navigieren: wo der Boden zu sehen ist, liegt der Bodenpunkt auf der sichtbaren Fläche (Belag bis 0,15 m darüber, 0,15 m daneben)",
    sichtbar.every(([d, z]) => d <= 0.15 && z >= -0.01 && z <= 0.15),
    sichtbar.length ? `${sichtbar.length} Punkte, höchstens ${Math.max(...sichtbar.map(([d]) => d)).toFixed(3)} m daneben, Fläche ${sichtbar.map(([, z]) => z.toFixed(3)).join("/")} m über dem Geschoss` : "nicht prüfbar auf diesem Modell: der Boden des untersten Geschosses ist an keiner der Stellen zu sehen");
  await p.mouse.click(...(P || versuche[0])); await p.waitForTimeout(300);
  const gewaehlt = neu && await p.locator(".baustein-ansicht .b3d-loeschen").isEnabled();
  // rechts ziehen, auf der Linie begonnen und dorthin zurück (unter 4 px vom Anfang): dreht, die Linie bleibt, gewählt
  const mitLinien = await p.evaluate(RASTER);
  if (P) { await p.mouse.move(...P); await p.mouse.down({ button: "right" }); await p.mouse.move(P[0] + 120, P[1], { steps: 8 }); await p.mouse.move(P[0] + 1, P[1], { steps: 8 }); await p.mouse.up({ button: "right" }); }
  await p.waitForTimeout(300);
  pruefe("navigieren: rechts ziehen auf einer Linie, zurück an den Anfang: dreht und löscht sie nicht", P && (await p.evaluate(RASTER)) === mitLinien);
  await p.keyboard.press("Delete"); await p.waitForTimeout(300);
  const danach = await linienX();
  pruefe("navigieren: ein zweiter Klick dort wählt genau die neue Linie (Entf löscht sie)", gewaehlt && !danach.includes(neu) && danach.length === JSON.parse(mitLinien).flatMap((r) => r.x).length - 1);
  await p.click(".baustein-ansicht .b3d-draufsicht"); await p.waitForTimeout(400);
  const wieder = await p.evaluate(BILD);
  pruefe("navigieren: „Draufsicht“ stellt die Ansicht von oben wieder her", (await p.evaluate(RASTER)) === r0 && (await bildAbstand(p, oben, wieder)) < 0.01,
    String((await bildAbstand(p, oben, wieder)).toFixed(4)));
  await p.click(".baustein-ansicht .b3d-fertig"); await p.waitForTimeout(300);
  pruefe("navigieren: „Fertig“ kehrt zur Ansicht von vorher zurück", (await p.evaluate(() => bauablauf.dienste.ansicht3d.ansicht)) === "gesamt");
});

// Erdbau (Baugrube, Verfüllung; aus der Einordnung) ist im Zeichenmodus ausgeblendet, beim Verlassen wieder wie vorher
await mit("erdbau", "schritt=abschnitte", async (p) => {
  const sichtbar = () => p.evaluate(() => bauablauf.dienste.ansicht3d.sichtbar().sort().join(","));
  const erdbau = await p.evaluate(() => [...bauablauf.dienste.ansicht3d.erdbau]);
  // Zeichnen setzt den Stichtag ans Ende; vorher dorthin, damit nur der Zeichenmodus die Sichtbarkeit ändern kann
  await p.evaluate(() => bauablauf.setzeZeit(bauablauf.plan.arbeitstage)); await p.waitForTimeout(400);
  const vorher = await sichtbar();
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const beim = (await sichtbar()).split(",");
  pruefe("erdbau: im Zeichenmodus ausgeblendet", erdbau.every((id) => !beim.includes(id)), `${erdbau.length} Bauteile Erdbau`);
  await p.click(".baustein-ansicht .b3d-fertig"); await p.waitForTimeout(400);
  const nachher = await sichtbar();
  pruefe("erdbau: nach dem Verlassen ist sichtbar, was vorher sichtbar war", vorher.length > 0 && nachher === vorher,
    `${vorher.split(",").length} vorher, ${nachher.split(",").length} nachher, Erdbau vorher ${erdbau.filter((id) => vorher.split(",").includes(id)).length} von ${erdbau.length} zu sehen`);
});

// Auswahl aufheben: ein Klick neben die Gebäude hebt sie auf (setzt keine Linie, der Zeichenmodus bleibt); Esc mit
// Auswahl hebt nur die Auswahl auf, Esc ohne Auswahl ist „Fertig“
await mit("abwählen", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const box = await p.locator(".baustein-ansicht canvas").first().boundingBox();
  const knopf = p.locator(".baustein-ansicht .b3d-loeschen");
  const aktiv = () => p.evaluate(() => bauablauf.dienste.zeichnen.aktiv);
  const gesetzt = await linieSetzen(p, box, [0.45, 0.55, 0.35, 0.65]);
  const [x, y] = gesetzt ? await aufLinie(p, gesetzt.punkt, gesetzt.linie) : [box.x, box.y];
  const waehlen = async () => { await p.mouse.click(x, y); await p.waitForTimeout(300); return knopf.isEnabled(); };
  // neben den Gebäuden: eine Stelle am Rand des Bildes, an der kein Boden eines Gebäudes liegt
  let neben = null;
  for (const [fx, fy] of [[0.03, 0.9], [0.97, 0.9], [0.03, 0.5], [0.97, 0.5], [0.5, 0.95]]) {
    const q = [box.x + box.width * fx, box.y + box.height * fy];
    if (!(await p.evaluate(([a, b]) => bauablauf.dienste.ansicht3d.bodenpunktBei(a, b), q))) { neben = q; break; }
  }
  const mitLinie = await p.evaluate(RASTER);
  const gewaehlt1 = await waehlen();
  if (neben) { await p.mouse.click(...neben); await p.waitForTimeout(300); }
  pruefe("abwählen: ein Klick neben die Gebäude hebt die Auswahl auf, setzt nichts, der Zeichenmodus bleibt",
    gesetzt && neben && gewaehlt1 && await knopf.isDisabled() && (await p.evaluate(RASTER)) === mitLinie && await aktiv(), JSON.stringify({ neben, gewaehlt1 }));
  const gewaehlt2 = await waehlen();
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  pruefe("abwählen: Esc mit gewählter Linie hebt nur die Auswahl auf, der Zeichenmodus bleibt", gewaehlt2 && await knopf.isDisabled() && await aktiv()
    && (await p.evaluate(RASTER)) === mitLinie);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  pruefe("abwählen: Esc ohne Auswahl ist „Fertig“", !(await aktiv()) && (await p.evaluate(RASTER)) === mitLinie);
});

// Die Zeichenleiste ist eine Zeile: Knöpfe und Rückmeldung nebeneinander, der Hinweistext hinter „?“ (Klick, Zeigen
// oder Tastatur öffnet ihn); jeder Knopf von vorher bleibt erreichbar
await mit("zeichenleiste", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  const leiste = p.locator(".baustein-ansicht .b3d-zeichnen");
  const zeile = await leiste.evaluate((l) => {
    const kinder = [...l.children].filter((k) => k.offsetParent && getComputedStyle(k).position !== "absolute").map((k) => k.getBoundingClientRect());
    return { hoch: Math.round(l.getBoundingClientRect().height), oben: kinder.map((r) => Math.round(r.top + r.height / 2)) };
  });
  pruefe("zeichenleiste: eine Zeile (alle Teile auf einer Höhe, höchstens 44 px hoch)",
    zeile.hoch <= 44 && Math.max(...zeile.oben) - Math.min(...zeile.oben) <= 4, JSON.stringify(zeile));
  const knopf = leiste.locator(".b3d-hilfe-knopf"), hilfe = leiste.locator(".b3d-hilfe");
  pruefe("zeichenleiste: der Hinweistext ist zu, ein „?“ ist da", (await knopf.count()) === 1 && await knopf.isVisible() && !(await hilfe.isVisible())
    && (await knopf.getAttribute("aria-expanded")) === "false");
  await knopf.click(); await p.waitForTimeout(200);
  const text = (await hilfe.textContent()) || "";
  pruefe("zeichenleiste: Klick auf „?“ öffnet den Hinweistext (Tasten und Navigieren)", await hilfe.isVisible() && (await knopf.getAttribute("aria-expanded")) === "true"
    && text.includes("Esc") && text.includes("R") && /Rad|wheel/.test(text), text.slice(0, 80));
  await knopf.click(); await p.mouse.move(5, 5); await p.waitForTimeout(200);
  const zuNachKlick = !(await hilfe.isVisible());
  await knopf.hover(); await p.waitForTimeout(200);
  const beimZeigen = await hilfe.isVisible();
  await p.mouse.move(5, 5); await p.waitForTimeout(200);
  pruefe("zeichenleiste: ein zweiter Klick schließt ihn (Zeiger weg), Zeigen öffnet ihn", zuNachKlick && beimZeigen && !(await hilfe.isVisible()));
  await knopf.focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  const mitTaste = await hilfe.isVisible();
  await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  pruefe("zeichenleiste: mit der Tastatur erreichbar (Fokus und Eingabe öffnen und schließen)", mitTaste && !(await hilfe.isVisible()));
  const da = await Promise.all([".b3d-richtung button[data-r=x]", ".b3d-richtung button[data-r=y]", ".b3d-draufsicht", ".b3d-loeschen", ".b3d-zeichen-info", ".b3d-fertig"]
    .map(async (s) => [s, await leiste.locator(s).isVisible()]));
  pruefe("zeichenleiste: Richtung, Draufsicht, Linie löschen, Rückmeldung und Fertig stehen in der Leiste", da.every(([, v]) => v), da.filter(([, v]) => !v).map(([s]) => s).join(" "));
  // was zu sehen ist, folgt dem Stand: Zeigen öffnet, ein Klick hält offen, der zweite Klick schließt, auch wenn der
  // Zeiger noch auf „?“ steht, bis er geht
  const stand = async () => [await hilfe.isVisible(), (await knopf.getAttribute("aria-expanded")) === "true"];
  await knopf.hover(); await p.waitForTimeout(200);
  const zeigen = await stand();
  await knopf.click(); await p.waitForTimeout(200);
  const nachKlick = await stand();
  await knopf.click(); await p.waitForTimeout(200);
  const nachZweitem = await stand();
  await p.mouse.move(5, 5); await knopf.hover(); await p.waitForTimeout(200);
  const wiederZeigen = await stand();
  pruefe("zeichenleiste: aria-expanded ist, was zu sehen ist; der zweite Klick schließt, auch mit dem Zeiger auf „?“",
    zeigen.join() === "true,true" && nachKlick.join() === "true,true" && nachZweitem.join() === "false,false" && wiederZeigen.join() === "true,true",
    JSON.stringify({ zeigen, nachKlick, nachZweitem, wiederZeigen }));
});

/** liegt jeder Teil der Zeichenleiste in ihr, die Leiste und der offene Hinweis in der 3D-Ansicht? → Liste der Überstände */
const UEBERSTAND = () => {
  const ansicht = document.querySelector(".baustein-ansicht.b3d, .baustein-ansicht .b3d"), leiste = ansicht.querySelector(".b3d-zeichnen");
  const innen = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
  const L = leiste.getBoundingClientRect(), V = ansicht.getBoundingClientRect(), raus = [];
  if (!innen(L, V)) raus.push(`Leiste ${Math.round(L.left)}–${Math.round(L.right)} in ${Math.round(V.left)}–${Math.round(V.right)}`);
  for (const k of leiste.querySelectorAll(":scope > *, .b3d-zeichen-info, .b3d-hilfe-knopf")) {
    const r = k.getBoundingClientRect();
    if (r.width && !innen(r, L)) raus.push(`${k.className || k.tagName} ${Math.round(r.left)}–${Math.round(r.right)}`);
    if (k.scrollWidth > k.clientWidth + 1 && getComputedStyle(k).overflow !== "visible") raus.push(`${k.className} abgeschnitten`);
  }
  const h = leiste.querySelector(".b3d-hilfe");
  if (h.offsetParent) { const r = h.getBoundingClientRect(); if (!innen(r, V)) raus.push(`Hinweis ${Math.round(r.left)}–${Math.round(r.right)}`); }
  return raus;
};
// Eine schmale 3D-Ansicht (520 px) und die Rückmeldung von zwei Gebäuden: nichts ragt aus der Leiste, die Leiste und
// der Hinweis hinter „?“ bleiben in der Ansicht (die Rückmeldung bricht um)
await mit("zeichenleiste schmal", "schritt=abschnitte", async (p) => {
  await p.click(".pn-zeichnen"); await p.waitForTimeout(400);
  await p.evaluate(() => {
    const a = document.querySelector(".baustein-ansicht.b3d, .baustein-ansicht .b3d"); a.style.width = "520px"; a.style.flex = "none";
    const info = a.querySelector(".b3d-zeichen-info");  // so lang wie mit zwei Gebäuden
    info.innerHTML = "Haus Nord: 6 Abschnitte, 2,4 Wände/Stützen je Geschoss geschnitten · Haus Süd: 3 Abschnitte, 1,5 Wände/Stützen je Geschoss geschnitten · Bauzeit <b>64 Wochen</b>";
  });
  await p.waitForTimeout(300);
  const breite = await p.evaluate(() => Math.round(document.querySelector(".baustein-ansicht.b3d, .baustein-ansicht .b3d").getBoundingClientRect().width));
  const zu = await p.evaluate(UEBERSTAND);
  pruefe("zeichenleiste schmal: jeder Teil in der Leiste, die Leiste in der Ansicht", breite === 520 && zu.length === 0, `${breite} px: ${zu.join("; ")}`);
  await p.locator(".baustein-ansicht .b3d-hilfe-knopf").click(); await p.waitForTimeout(200);
  const offen = await p.locator(".baustein-ansicht .b3d-hilfe").isVisible(), zuOffen = await p.evaluate(UEBERSTAND);
  pruefe("zeichenleiste schmal: der offene Hinweis liegt ganz in der Ansicht", offen && zuOffen.length === 0, zuOffen.join("; "));
});

// Mit dem Finger: Tippen auf „?“ öffnet den Hinweis, ein zweites Tippen schließt ihn (kein hängendes Zeigen),
// aria-expanded ist immer, was zu sehen ist
{
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, hasTouch: true });
  await ctx.addInitScript(TIPPS_AUS);
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error") fehler.push(`touch: ${m.text()}`); });
  p.on("pageerror", (e) => fehler.push(`touch: ${e.message}`));
  p.setDefaultTimeout(5000);
  try {
    await p.goto(pathToFileURL(html).href + "#schritt=abschnitte"); await p.waitForTimeout(1200);
    await p.locator(".pn-zeichnen").tap(); await p.waitForTimeout(400);
    const knopf = p.locator(".baustein-ansicht .b3d-hilfe-knopf"), hilfe = p.locator(".baustein-ansicht .b3d-hilfe");
    const stand = async () => [await hilfe.isVisible(), (await knopf.getAttribute("aria-expanded")) === "true"];
    await knopf.tap(); await p.waitForTimeout(300);
    const eins = await stand();
    await knopf.tap(); await p.waitForTimeout(300);
    const zwei = await stand();
    pruefe("zeichenleiste touch: Tippen öffnet den Hinweis, ein zweites Tippen schließt ihn, aria-expanded folgt",
      eins.join() === "true,true" && zwei.join() === "false,false", JSON.stringify({ eins, zwei }));
  } catch (e) { pruefe("zeichenleiste touch: abgebrochen", false, e.message.split("\n")[0]); }
  await ctx.close();
}

// Tipps: Fenster beim ersten Besuch, Blase beim Zeigen (in jedem Layout), Einstellungen, Anleitung
const schalter = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("bauablauf-studio:tipps") || "{}"));
await mit("tipps", "", async (p) => {
  const erste = await p.locator("nav.stationen button").first().getAttribute("data-s");
  pruefe("tipps: Fenster beim ersten Besuch", await p.locator(`.tipp-fenster[data-station="${erste}"]`).isVisible());
  await p.click(".tipp-fenster .tipp-zu");
  pruefe("tipps: × schließt, gilt als gesehen", (await p.locator(".tipp-fenster").count()) === 0 && (await schalter(p)).gesehen?.includes(erste));
  await p.click("nav.stationen button[data-s=terminplan]"); await p.waitForTimeout(200);
  pruefe("tipps: nächste Station hat ihr Fenster", await p.locator(".tipp-fenster[data-station=terminplan]").isVisible());
  await p.click(`nav.stationen button[data-s="${erste}"]`); await p.waitForTimeout(200);
  pruefe("tipps: Station verlassen gilt als gesehen, kein zweites Mal", (await p.locator(".tipp-fenster").count()) === 0
    && (await schalter(p)).gesehen.includes("terminplan"));
  await p.hover("nav.stationen button[data-s=kosten]"); await p.waitForTimeout(800);
  pruefe("tipps: Blase am Reiter einer Station", (await p.locator("#tipp-blase").textContent()).includes("S-Kurve")
    && (await p.getAttribute("nav.stationen button[data-s=kosten]", "aria-describedby")) === "tipp-blase");
  await p.keyboard.press("Escape");
  pruefe("tipps: Esc schließt die Blase", await p.locator("#tipp-blase").isHidden());
  // Tipps an oder aus stehen unten in der Anleitung: aus, dann alle wieder
  await p.click(".menue-knopf"); await p.click(".menue-anleitung");
  pruefe("anleitung: Tipps-Schalter unten", await p.locator("#hilfe [data-ei=tipps]").isVisible() && await p.isChecked("#hilfe [data-ei=tipps]"));
  await p.uncheck("#hilfe [data-ei=tipps]");
  pruefe("anleitung: Tipps aus gemerkt", (await schalter(p)).aus === true);
  await p.click("#hilfe form button.primaer");
  await p.hover("nav.stationen button[data-s=mengen]"); await p.waitForTimeout(800);
  pruefe("anleitung: aus heißt keine Blase", (await p.locator("#tipp-blase:visible").count()) === 0);
  await p.click("nav.stationen button[data-s=mengen]"); await p.waitForTimeout(200);
  pruefe("anleitung: aus heißt kein Fenster", (await p.locator(".tipp-fenster").count()) === 0);
  await p.click(".menue-knopf"); await p.click(".menue-anleitung"); await p.click("#hilfe [data-ei=wieder]");
  const s = await schalter(p);
  pruefe("anleitung: alle Tipps wieder", s.aus === false && s.gesehen.length === 0 && await p.isChecked("#hilfe [data-ei=tipps]"));
  await p.click("#hilfe form button.primaer");
  // Anleitung: Sprungziele und alle Tipps
  await p.click("nav.stationen button[data-s=takt]"); await p.waitForTimeout(200);
  await p.click(".tipp-fenster .tipp-mehr"); await p.waitForTimeout(200);
  pruefe("tipps: „mehr“ öffnet die Anleitung am Abschnitt", await p.locator("#hilfe[open] #hilfe-3c").isVisible());
  pruefe("anleitung: alle Tipps am Ende", (await p.locator("#hilfe .hilfe-tipps dt").count()) === tippKatalog().length);
  await p.click("#hilfe form button.primaer");
  // „Keine Tipps mehr“ im Fenster
  await p.click("nav.stationen button[data-s=kosten]"); await p.waitForTimeout(200);
  await p.click(".tipp-fenster .tipp-aus");
  pruefe("tipps: „Keine Tipps mehr“", (await schalter(p)).aus === true && (await p.locator(".tipp-fenster p").textContent()).includes("Anleitung"));
}, null, { tipps: true });
await mit("tipps-baustein", "", async (p) => {
  await p.locator(".tipp-fenster .tipp-zu").click({ timeout: 1000 }).catch(() => {});
  await p.hover("[data-baustein=anleitung]"); await p.waitForTimeout(800);
  pruefe("tipps: Baustein-Tipp in der Leiste", (await p.locator("#tipp-blase").textContent()).includes("ganze Anleitung"));
  await p.click(".menue-knopf"); await p.click(".menue-einstellungen");
  pruefe("menü: Einstellungen öffnet das Fenster rechts", await p.locator(".fenster[data-fenster=einstellungen]").isVisible());
}, null, { tipps: true });

await browser.close();
console.log(ergebnisse.join("\n"));
const fehlgeschlagen = ergebnisse.filter((e) => e.startsWith("FEHL")).length;
console.log(`${ergebnisse.length - fehlgeschlagen} von ${ergebnisse.length} Prüfungen bestanden`);
process.exitCode = fehlgeschlagen || fehler.length ? 1 : 0;
console.log(fehler.length ? "KONSOLE:\n" + fehler.join("\n") : "keine Konsolenfehler");
