// Bildschirmfotos: jede Station hell und dunkel, plus Konsolenfehler (fehler.txt).
// Für einen Vergleich vorher/nachher: alten Stand bauen, Bilder machen, neuen Stand bauen, wieder.
//
//   node scripts/browser_bilder.mjs <gebaute App .html> [Ordner]
//   Ordner: Vorgabe pruefung/bilder (in .gitignore). Voraussetzungen: browser.mjs.

import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { starteBrowser, htmlArgument } from "./browser.mjs";

const html = htmlArgument();
const [, out = "pruefung/bilder"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const SCHRITTE = ["modell", "abschnitte", "terminplan", "takt", "mengen", "kosten", "filme"];
const browser = await starteBrowser();
const fehler = [];
for (const thema of ["hell", "dunkel"]) for (const schritt of SCHRITTE) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  await ctx.addInitScript(() => localStorage.setItem("bauablauf-studio:tipps", '{"aus":true}'));  // ohne Tipp-Fenster
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") fehler.push(`${thema}/${schritt}: ${m.text()}`); });
  page.on("pageerror", (e) => fehler.push(`${thema}/${schritt}: ${e.message}`));
  await page.goto(pathToFileURL(html).href + `#thema=${thema}&schritt=${schritt}&t=0.5`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${thema}-${schritt}.png` });
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/fehler.txt`, fehler.join("\n"));
console.log(`${2 * SCHRITTE.length} Bilder in ${out}`);
console.log(fehler.length ? fehler.join("\n") : "keine Konsolenfehler");
