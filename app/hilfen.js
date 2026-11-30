// Hilfen: die Anleitung, die Einstellungen und die Tipps auf dem Bildschirm (Katalog: tipps.js).
//
// - Tipp beim Zeigen: nach 500 ms auf einem Fahrplan-Knopf, der Überschrift eines Kastens, Fachs
//   oder einer Klappe, einer Leisten-Gruppe oder einem kleinen Baustein; auch beim Tastaturfokus.
//   Esc schließt. Eine Blase, die keine Klicks fängt.
// - Fenster beim ersten Besuch einer Station: einmal, nicht modal, × oder Esc; Schließen oder die
//   Station verlassen gilt als gesehen. Nie im Gestalter.
// - Einstellungen (im Menü jedes Layouts): Tipps an/aus, alle Tipps wieder zeigen, technische Namen.
//   Gemerkt im Browser (bauablauf-studio:tipps).
//
//   tippsStarten()  einmal je Seite        hilfeOeffnen(kern, ziel?)        einstellungenOeffnen(kern)

import { BAUSTEINE } from "./layout-beschreibungen.js";
import { tippAm, tippKatalog, erstbesuchTipp } from "./tipps.js";
import { technischeNamen, technischIst } from "./gestalter.js";
import { t } from "./texte.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const h = (html) => { const x = document.createElement("template"); x.innerHTML = html.trim(); return x.content.firstElementChild; };

// ---- Schalter ------------------------------------------------------------------------------------
const MERKER = "bauablauf-studio:tipps";
/** { aus, gesehen[] } aus dem Browser */
export function tippsSchalter() {
  try { const s = JSON.parse(localStorage.getItem(MERKER)); return { aus: !!s?.aus, gesehen: Array.isArray(s?.gesehen) ? s.gesehen : [] }; }
  catch { return { aus: false, gesehen: [] }; }
}
function schalterSetzen(neu, { aufraeumen = true } = {}) {
  const s = { ...tippsSchalter(), ...neu };
  try { localStorage.setItem(MERKER, JSON.stringify(s)); } catch { /* private mode */ }
  if (s.aus && aufraeumen) { blaseWeg(); fensterWeg(false); }
  return s;
}

// ---- Anleitung -----------------------------------------------------------------------------------
/** Öffnet die Anleitung; `ziel` (z. B. hilfe-3c) springt zu einem Abschnitt. Am Ende: alle Tipps. */
export function hilfeOeffnen(kern, ziel = null) {
  let d = document.getElementById("hilfe");
  if (!d) {
    const tipps = tippKatalog().map((x) => `<dt>${esc(t(x.titel))}</dt><dd>${esc(t(x.lang || x.kurz))}</dd>`).join("");
    d = h(`<dialog id="hilfe" class="hilfe"><div class="hilfe-text">${kern.t("hilfe")}
      <h4 id="hilfe-tipps">${t("tipps.alle")}</h4><dl class="hilfe-tipps">${tipps}</dl></div>
      <form method="dialog" class="hilfe-fuss"><button class="primaer">${kern.t("hilfe.ok")}</button>
      <button type="button" class="link hilfe-einstellungen">${t("ei.titel")} …</button></form></dialog>`);
    // Sprungziele: „3c · Takt …“ → hilfe-3c
    d.querySelectorAll(".hilfe-text h4:not([id])").forEach((x) => { const m = x.textContent.match(/^(\w+) ·/); if (m) x.id = `hilfe-${m[1]}`; });
    d.querySelector(".hilfe-einstellungen").onclick = () => { d.close(); einstellungenOeffnen(kern); };
    document.body.append(d);
  }
  if (!d.open) d.showModal();
  const z = ziel && d.querySelector(`#${CSS.escape(ziel)}`);
  if (z) z.scrollIntoView({ block: "start" }); else d.querySelector(".hilfe-text").scrollTop = 0;
}

// ---- Einstellungen -------------------------------------------------------------------------------
export function einstellungenOeffnen(kern) {
  document.getElementById("einstellungen")?.remove();
  const s = tippsSchalter();
  const d = h(`<dialog id="einstellungen" class="hilfe einstellungen" aria-labelledby="ei-titel">
    <h3 id="ei-titel">${t("ei.titel")}</h3>
    <label class="ei-zeile"><input type="checkbox" data-ei="tipps" ${s.aus ? "" : "checked"}> <span><b>${t("ei.tipps")}</b><br><small>${t("ei.tippsText")}</small></span></label>
    <p class="ei-zeile"><button type="button" data-ei="wieder">${t("ei.wieder")}</button> <small class="ei-meldung" role="status"></small></p>
    <label class="ei-zeile"><input type="checkbox" data-ei="technisch" ${technischIst() ? "checked" : ""}> <span><b>${t("ge.technisch")}</b><br><small>${t("ei.technischText")}</small></span></label>
    <form method="dialog"><button class="primaer">${t("ei.schliessen")}</button></form></dialog>`);
  d.querySelector("[data-ei=tipps]").onchange = (e) => schalterSetzen({ aus: !e.target.checked });
  d.querySelector("[data-ei=wieder]").onclick = () => {
    schalterSetzen({ aus: false, gesehen: [] });
    d.querySelector("[data-ei=tipps]").checked = true;
    d.querySelector(".ei-meldung").textContent = t("ei.wiederGemacht");
  };
  d.querySelector("[data-ei=technisch]").onchange = (e) => technischeNamen(e.target.checked);
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}

// ---- Tipp beim Zeigen ----------------------------------------------------------------------------
let blase = null, zeit = null, zuletzt = null, kernJetzt = null;
/** Der Anker unter einem Element, oder null (Gestalter, Dialoge und große Flächen haben keinen). */
function ankerAm(el) {
  if (!(el instanceof Element) || el.closest(".ge, dialog, .tipp-fenster, #technisch, .wahl")) return null;
  const knopf = el.closest("nav[class*=-navigation] button[data-s]");
  if (knopf) return { el: knopf, anker: `station:${knopf.dataset.s}` };
  const kopf = el.closest(".kasten > h2, details > summary");
  const inhalt = kopf?.parentElement.querySelector(":scope > [data-baustein]");
  if (inhalt) return { el: kopf, anker: `baustein:${inhalt.dataset.baustein}` };
  const gruppe = el.closest("[data-gruppe]");
  if (gruppe) return { el: gruppe, anker: `baustein:${gruppe.dataset.gruppe}` };
  const klein = el.closest("[data-baustein]");
  if (klein && BAUSTEINE[klein.dataset.baustein] && !BAUSTEINE[klein.dataset.baustein].einmal) return { el: klein, anker: `baustein:${klein.dataset.baustein}` };
  return null;
}
function blaseWeg() {
  clearTimeout(zeit); zeit = null;
  if (zuletzt) { zuletzt.el.removeAttribute("aria-describedby"); zuletzt = null; }
  if (blase) blase.hidden = true;
}
function blaseZeigen(a) {
  const x = tippAm(a.anker);
  if (!x || tippsSchalter().aus || document.body.classList.contains("ge-offen")) return;
  blase ||= document.body.appendChild(h(`<div id="tipp-blase" class="tipp-blase" role="tooltip" hidden></div>`));
  blase.innerHTML = `<b>${esc(t(x.titel))}</b> ${esc(t(x.kurz))}${technischIst() ? ` <code>${esc(x.ziel)}</code>` : ""}`;
  blase.hidden = false;
  const r = a.el.getBoundingClientRect(), b = blase.getBoundingClientRect();
  const unten = r.bottom + 8 + b.height < innerHeight;
  blase.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left))}px`;
  blase.style.top = `${unten ? r.bottom + 6 : Math.max(8, r.top - b.height - 6)}px`;
  a.el.setAttribute("aria-describedby", "tipp-blase");
  zuletzt = a;
}
function zeigen(e) {
  const a = ankerAm(e.target);
  if (a?.el === zuletzt?.el && a) return;
  blaseWeg();
  if (!a || tippsSchalter().aus) return;
  zuletzt = a;
  zeit = setTimeout(() => blaseZeigen(a), 500);
}

// ---- Fenster beim ersten Besuch ------------------------------------------------------------------
let fenster = null;
function fensterWeg(gesehen = true) {
  if (!fenster) return;
  if (gesehen) { const s = tippsSchalter(); schalterSetzen({ gesehen: [...new Set([...s.gesehen, fenster.dataset.station])] }); }
  fenster.remove(); fenster = null;
}
function station(id) {
  if (fenster && fenster.dataset.station !== id) fensterWeg();
  const s = tippsSchalter();
  const x = erstbesuchTipp(id, { ...s, gestalter: document.body.classList.contains("ge-offen"), offen: fenster?.dataset.station });
  if (!x) return;
  fenster = h(`<section class="tipp-fenster" role="dialog" aria-modal="false" aria-labelledby="tipp-fenster-titel" data-station="${esc(id)}">
    <header><b id="tipp-fenster-titel">${esc(t(x.titel))}</b><button class="link tipp-zu" aria-label="${esc(t("pr.schliessen"))}" title="${esc(t("pr.schliessen"))}">×</button></header>
    <p>${esc(t(x.lang))}</p>
    <footer>${x.mehr ? `<button class="link tipp-mehr">${t("tipps.mehr")}</button>` : ""}<button class="link tipp-aus">${t("tipps.keineMehr")}</button></footer></section>`);
  fenster.querySelector(".tipp-zu").onclick = () => fensterWeg();
  fenster.querySelector(".tipp-mehr")?.addEventListener("click", () => { fensterWeg(); hilfeOeffnen(kernJetzt, x.mehr); });
  fenster.querySelector(".tipp-aus").onclick = () => {
    // die Meldung bleibt kurz stehen und sagt, wo man die Tipps wieder einschaltet
    const el = fenster; el.querySelector("p").textContent = t("tipps.ausGemacht"); el.querySelector("footer").remove();
    schalterSetzen({ aus: true }, { aufraeumen: false }); blaseWeg();
    setTimeout(() => { if (fenster === el) fensterWeg(false); }, 4000);
  };
  document.body.append(fenster);
}

let gestartet = false;
/** Hörer für Tipps und Erstbesuch; einmal je Seite. Die Stationen meldet layouts.js (Ereignis „station“). */
export function tippsStarten(kern) {
  kernJetzt = kern;
  if (gestartet) return;
  gestartet = true;
  document.addEventListener("pointerover", zeigen);
  document.addEventListener("focusin", zeigen);
  document.addEventListener("pointerdown", blaseWeg, true);
  document.addEventListener("scroll", blaseWeg, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (blase && !blase.hidden) blaseWeg();
    else if (fenster && !document.querySelector("dialog[open]")) fensterWeg();
  });
  // erst nach dem Bau entscheiden: der Gestalter öffnet sich gleich danach (#gestalten=1)
  document.addEventListener("station", (e) => queueMicrotask(() => station(e.detail)));
}
