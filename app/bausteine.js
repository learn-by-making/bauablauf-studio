// Bausteine: was eine Layout-Beschreibung (layout-beschreibungen.js) an einen Ort setzen kann.
// Die großen Komponenten werden einmal montiert und wandern zwischen den Orten; die kleinen
// (Kennzahlen, Knöpfe, Datum …) entstehen an jedem Ort neu. Alles spricht nur mit dem Kern.

import { BAUSTEINE } from "./layout-beschreibungen.js";
import { hilfeOeffnen, einstellungenOeffnen } from "./hilfen.js";
import { montiere3D } from "./komponenten/ansicht3d.js";
import { montiereTerminplan } from "./komponenten/terminplan.js";
import { montiereMengen } from "./komponenten/mengen.js";
import { montiereKosten } from "./komponenten/kostenansicht.js";
import { montiereDruck } from "./komponenten/druck.js";
import { montiereRegeln, montiereLinienplan, montiereAuslastung, montiereKonflikte } from "./komponenten/takt.js";
import { montiereKennzahlen, montiereAbschnitte, montiereKolonnen, montiereLeistung, montiereKalender, montiereSzenarien,
         montiereFilme, montiereGewerkeZeitleiste, montiereProjekt, montiereSprache } from "./komponenten/panels.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

const MONTIERT = new WeakMap();
/** Die Komponenten, die es nur einmal gibt: montiert beim ersten Bau, damit 3D und Druck ihre Dienste
 *  anmelden, bevor ein anderer Baustein sie braucht; jeder weitere Bau (Gestalter) nimmt dieselben.
 *  Dazu die Leisten-Gruppen von 3D und Terminplan als eigene Bausteine; `gruppenHeim()` stellt sie
 *  vor jedem Bau zurück an ihren Platz in der Komponente. */
export function komponentenMontieren(kern) {
  if (MONTIERT.has(kern)) return MONTIERT.get(kern);
  const b = {};
  const platz = (n) => (b[n] = h(`<div class="baustein baustein-${n}"></div>`));
  const a3d = montiere3D(platz("ansicht"), kern, {});
  kern.melde("ansichten");
  const tp = montiereTerminplan(platz("terminplan"), kern);
  const heim = [];
  for (const [id, el] of [...Object.entries(a3d.gruppen), ...Object.entries(tp.gruppen)]) {
    const marke = document.createComment(id); el.before(marke); heim.push([marke, el]); b[id] = el;
  }
  b.gruppenHeim = () => heim.forEach(([marke, el]) => marke.after(el));
  montiereMengen(platz("mengen"), kern);
  montiereKosten(platz("kosten"), kern);
  montiereDruck(kern);
  // Linienplan und Auslastung als eine Fläche
  b.takt = h(`<div class="baustein baustein-takt raster-takt"></div>`);
  const linien = h(`<div class="baustein baustein-linienplan"></div>`), last = h(`<div class="baustein baustein-auslastung"></div>`);
  montiereLinienplan(linien, kern); montiereAuslastung(last, kern); b.takt.append(linien, last);
  montiereRegeln(platz("regeln"), kern);
  montiereKonflikte(platz("konflikte"), kern);
  montiereGewerkeZeitleiste(platz("zeitleiste"), kern);
  montiereAbschnitte(platz("abschnitte"), kern);
  montiereKolonnen(platz("kolonnen"), kern);
  montiereLeistung(platz("leistung"), kern);
  montiereKalender(platz("kalender"), kern);
  montiereSzenarien(platz("szenarien"), kern);
  montiereFilme(platz("filme"), kern);
  for (const [id, d] of Object.entries(BAUSTEINE)) if (d.einmal && !b[id]) throw new Error(`Baustein ${id} fehlt in bausteine.js`);
  MONTIERT.set(kern, b);
  return b;
}

/** Der Projektname aus der Analyse: voll, kurz (ohne Klammer) oder klein geschrieben. */
const projektname = (kern, form) => {
  const n = kern.analyse.projekt;
  return form === "kurz" ? n.replace(/\s*\(.*?\)/, "") : form === "klein" ? n.replace(/\s*\(.*?\)/, "").toLowerCase() : n;
};

/** Die kleinen Bausteine: (optionen, ort) → Element. `ort` ist der Baumeister (layouts.js):
 *  kern, wechseln, seiteZeigen(id), seiteName(id), aufSeite(fn), umschalten(bereich). */
export const KLEIN = {
  kennzahlen(o, { kern }) { const el = h(`<span></span>`); montiereKennzahlen(el, kern, { kompakt: !!o.kompakt }); return el; },

  /** Datum am Stichtag und die Gewerke bei der Arbeit (groß: für die Präsentation) */
  stand(o, { kern }) {
    const el = h(`<span class="pn-stand${o.gross ? " gross" : ""}"><span class="pn-stand-datum"></span><span class="pn-stand-gewerke"></span></span>`);
    const zeichnen = () => {
      if (!kern.plan) return;
      const gewerke = kern.gewerkeBei(kern.zeit);
      el.firstChild.textContent = kern.datumBei(kern.zeit, o.gross ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "numeric", year: "numeric" });
      el.lastChild.textContent = gewerke.length ? gewerke.slice(0, 4).join(" · ") : (kern.zeit >= kern.plan.arbeitstage ? kern.t("pr.fertig") : "");
    };
    kern.on("zeit", zeichnen); kern.on("plan", zeichnen); zeichnen();
    return el;
  },

  menue(o, { kern }) {
    const m = h(`<span class="menue"><span></span><span></span><button class="link menue-einstellungen">${esc(kern.t(o.einstellungen || "ei.titel"))}</button></span>`);
    montiereProjekt(m.children[0], kern, { klasse: "link" });
    montiereSprache(m.children[1], kern);
    m.children[2].onclick = () => einstellungenOeffnen(kern);
    return m;
  },

  anleitung(o, { kern }) { const el = h(`<button class="link">${kern.t(o.text || "ti.anleitung")}</button>`); el.onclick = () => hilfeOeffnen(kern); return el; },

  layoutWechsel(o, { kern, wechseln }) {
    const el = o.stil === "symbol"
      ? h(`<button aria-label="${esc(kern.t("menue"))}" title="${esc(kern.t("layout.wechseln"))}">☰</button>`)
      : h(`<button class="link">${kern.t(o.text || "ti.layout")}</button>`);
    el.onclick = wechseln;
    return el;
  },

  /** die Ansichten der 3D-Ansicht als Knöpfe */
  ansichtKnoepfe(o, { kern }) {
    const el = h(`<span class="pn-ansichten">${(kern.dienste.ansichten || []).map((a) => `<button data-a="${esc(a.id)}">${esc(a.kurz || a.name)}</button>`).join("")}</span>`);
    const markieren = (id) => el.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x.dataset.a === id));
    el.querySelectorAll("button").forEach((x) => { x.onclick = () => kern.dienste.ansicht3d?.setzeAnsicht(x.dataset.a); });
    kern.on("ansicht", markieren); markieren(kern.dienste.ansicht3d?.ansicht);
    return el;
  },

  /** Abspielen und Anhalten */
  abspielen(o, { kern }) {
    const el = h(`<button class="pn-abspielen" title="${esc(kern.t("3d.abspielen"))}">▶</button>`);
    el.onclick = () => kern.abspielen();
    kern.on("abspielen", (an) => { el.textContent = an ? "❚❚" : "▶"; });
    return el;
  },

  marke(o) { return h(`<span class="marke">${esc(o.text || "Bauablauf-Studio")}</span>`); },
  projektname(o, { kern }) { return h(`<span class="projektname">${esc(projektname(kern, o.form))}${esc(o.nach || "")}</span>`); },

  /** der Name der gezeigten Seite (das große Wort im Reiter) */
  seitenname(o, ort) { const el = h(`<span></span>`); ort.aufSeite((id) => { el.textContent = "." + ort.seiteName(id); }); return el; },

  /** Knopf zu einer Seite; ohne `text` trägt er den Namen der Seite */
  springe(o, { kern, seiteZeigen, seiteName }) { const el = h(`<button class="link">${o.text ? kern.t(o.text) : seiteName(o.seite) + " ↗"}</button>`); el.onclick = () => seiteZeigen(o.seite); return el; },

  umschalter(o, { kern, umschalten }) {
    const el = h(`<button class="link"${o.titel ? ` title="${esc(kern.t(o.titel))}"` : ""}>${kern.t(o.text || "pr.werkzeuge")}</button>`);
    el.onclick = () => umschalten(o.ziel);
    return el;
  },
};
for (const [id, d] of Object.entries(BAUSTEINE)) if (!d.einmal && !KLEIN[id]) throw new Error(`Baustein ${id} fehlt in bausteine.js`);
