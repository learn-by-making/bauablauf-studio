// Gemeinsam für browser_pruefen.mjs und browser_bilder.mjs: startet das installierte Chrome
// (oder Edge) über playwright-core, mit Software-WebGL, damit die 3D-Ansicht auch ohne GPU läuft.
//
//   einmal im Repo:  npm i --no-save playwright-core     (node_modules/ ist in .gitignore)
//   anderer Browser: CHROME=C:\Pfad\zu\chrome.exe

import { existsSync } from "node:fs";

const KANDIDATEN = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

export async function starteBrowser() {
  let chromium;
  try { ({ chromium } = await import("playwright-core")); } catch {
    console.error("playwright-core fehlt. Im Repo einmal ausführen:  npm i --no-save playwright-core");
    process.exit(2);
  }
  const pfad = KANDIDATEN.find((p) => existsSync(p));
  if (!pfad) { console.error("Kein Chrome oder Edge gefunden. Pfad angeben mit CHROME=…"); process.exit(2); }
  return chromium.launch({ executablePath: pfad, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
}

export function htmlArgument() {
  const html = process.argv[2];
  if (!html || !existsSync(html)) {
    console.error("Gebaute App angeben, z. B.:  node scripts/browser_pruefen.mjs demo/eichenhain/Bauablauf-Studio_Buerohaus_Eichenhain.html");
    process.exit(2);
  }
  return html;
}
