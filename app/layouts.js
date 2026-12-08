// Das Layout: nur eine Schicht zum Navigieren. Welche Bausteine wo sitzen, steht als Belegung in
// layout-beschreibungen.js (STANDARD); dieser Baumeister baut daraus die Oberfläche. Die Bausteine
// stehen in bausteine.js, alle Funktionen im Kern. Doku: LAYOUTS.md.

import { erzeugeKern } from "./kern.js";
import { t } from "./texte.js";
import { BAUSTEINE, eintrag, seiteIn, zusammensetzen, STANDARD, PRAESENTATION } from "./layout-beschreibungen.js";
import { komponentenMontieren, KLEIN, h, themaLesen, skinLesen, skinAnwenden } from "./bausteine.js";
import { symbol } from "./symbole.js";
import { tippsStarten } from "./hilfen.js";
import { fuge, fugenAnwenden } from "./fugen.js";

/** Baut das Layout aus seiner Beschreibung (zusammensetzen()) in `wurzel`.
 *  → { seite, abbauen() }: abbauen() meldet die Hörer der kleinen Bausteine ab und leert `wurzel`;
 *  die Komponenten bleiben montiert und kommen beim nächsten Bau wieder zum Einsatz. */
export function baueLayout(wurzel, kern, L, { start = null, aktionen = {} } = {}) {
  const k = L.klasse, st = L.stationen;
  const b = komponentenMontieren(kern);
  b.gruppenHeim();
  // the components outlive a build: the full-screen buttons a previous build put into their heads go
  for (const el of Object.values(b)) if (el instanceof Element) el.querySelectorAll(".haupt-vollbild").forEach((x) => x.remove());
  kern.dienste.ansicht3d?.zeigeLeisten(L.optionen?.ansicht?.leisten !== false, L.optionen?.ansicht?.zeitleiste !== false);
  document.documentElement.dataset.layout = L.rahmen;
  // ein Kern, dessen Hörer sich beim Abbauen abmelden lassen
  const abmelden = [];
  const k2 = Object.create(kern, { on: { value: (e, fn) => { const weg = kern.on(e, fn); abmelden.push(weg); return weg; } } });
  const hoerer = [];
  let aktuell = null, platz = null, kaesten = null, spalte = null, ansichtVonSeite = null;
  const seiteName = (id) => kern.t(`ti.${id}`);

  // ---- Fenster der Leisten: ein Symbol öffnet sein Fenster oben in seiner Spalte (links oder rechts). Ein
  // offenes Fenster derselben Spalte ohne Sperre wird dabei ersetzt; ein gesperrtes bleibt, das neue
  // stapelt sich darunter (LV-Studio).
  const fensterEl = {}, gesperrt = new Set(), beimWechsel = [];
  let reihe = 0;
  const fenster = {
    offen: (id) => !!fensterEl[id] && !fensterEl[id].hidden,
    oeffnen(id) {
      if (!fensterEl[id]) return;
      const spalteVon = fensterEl[id].parentElement;
      for (const [x, el] of Object.entries(fensterEl)) if (x !== id && el.parentElement === spalteVon && !el.hidden && !gesperrt.has(x)) el.hidden = true;
      if (fensterEl[id].hidden) { fensterEl[id].hidden = false; fensterEl[id].style.order = String(++reihe); }
      gewechselt();
    },
    schliessen(id) { if (fensterEl[id]) { fensterEl[id].hidden = true; gewechselt(); } },
    umschalten(id) { if (fenster.offen(id)) fenster.schliessen(id); else fenster.oeffnen(id); },
    beimWechsel(fn) { beimWechsel.push(fn); fn(); },
  };
  kern.dienste.fenster = fenster;
  /** eine Spalte ist da, solange eines ihrer Fenster offen ist oder (rechts) die Station Kästen hat */
  function gewechselt() {
    const spalten = new Set([spalte, ...Object.values(fensterEl).map((el) => el.parentElement)].filter(Boolean));
    for (const sp of spalten) sp.hidden = !((sp === spalte && kaesten?.childElementCount) || Object.values(fensterEl).some((el) => el.parentElement === sp && !el.hidden));
    beimWechsel.forEach((fn) => fn());
  }
  function fensterBauen(x) {
    const titel = kern.t(x.fenster), id = x.bereich, links = x.andocken === "links";
    const el = h(`<section class="fenster ${k}-${id}" data-bereich="${id}" data-blatt data-fenster="${id}" aria-label="${titel}" hidden>
      <header class="fenster-kopf"><b>${titel}</b><span class="fenster-knoepfe">
        <button class="symbol fenster-sperre" title="${kern.t("fe.sperren")}" aria-label="${kern.t("fe.sperren")}" aria-pressed="false">${symbol("sperre")}</button>
        <button class="symbol fenster-andocken" title="${kern.t(links ? "fe.links" : "fe.rechts")}" aria-label="${kern.t(links ? "fe.links" : "fe.rechts")}" aria-pressed="true" disabled>${symbol(links ? "andockenLinks" : "andockenRechts")}</button>
        <button class="symbol fenster-zu" title="${kern.t("fe.schliessen")}" aria-label="${kern.t("fe.schliessen")}">${symbol("schliessen")}</button></span></header>
      <div class="fenster-inhalt"></div></section>`);
    x.inhalt.forEach((i) => el.querySelector(".fenster-inhalt").append(baueEintrag(i)));
    const sperre = el.querySelector(".fenster-sperre");
    sperre.onclick = () => { const an = !gesperrt.has(id); if (an) gesperrt.add(id); else gesperrt.delete(id); sperre.setAttribute("aria-pressed", String(an)); };
    el.querySelector(".fenster-zu").onclick = () => fenster.schliessen(id);
    fensterEl[id] = el;
    return el;
  }
  const ort = { kern: k2, seiteZeigen, seiteName, fenster, aktionen, aufSeite: (fn) => { hoerer.push(fn); if (aktuell) fn(aktuell); } };

  // ---- Vollbild des Hauptfensters: rechts in seinem Kopf (dem Kopf der Komponente, data-kopf); zeigt die
  // Station ohne die Spalten links und rechts
  const vollKnoepfe = new Set();
  let hauptVoll = false;
  function vollKnopf(kopf) {
    let k = kopf.querySelector(":scope > .haupt-vollbild, :scope > .kopf-rechts > .haupt-vollbild");
    if (!k) {
      k = h(`<button class="symbol haupt-vollbild"></button>`); k.onclick = () => vollbildSetzen(!hauptVoll);
      (kopf.querySelector(":scope > .kopf-rechts") || kopf).append(k); vollKnoepfe.add(k); vollbildSetzen(hauptVoll);
    }
    return k;
  }
  function vollbildSetzen(an) {
    hauptVoll = an;
    wurzel.querySelector(`.${k}`)?.classList.toggle("hauptvoll", an);
    const text = kern.t(an ? "kopf.verkleinern" : "kopf.vollbild");
    for (const x of vollKnoepfe) { x.innerHTML = symbol(an ? "verkleinern" : "vollbild"); x.title = text; x.setAttribute("aria-label", text); }
  }

  // Kasten (Überschrift) oder Fach (aufklappbar)
  const huelle = (x, el) => {
    const titel = kern.t(BAUSTEINE[x.b].titel);
    const r = x.als === "fach" ? h(`<details class="kasten fach" ${x.offen ? "open" : ""}><summary><h2>${titel}</h2></summary></details>`)
      : h(`<section class="kasten"><h2>${titel}</h2></section>`);
    r.append(el); return r;
  };
  function baueEintrag(e) {
    const x = eintrag(e);
    let el;
    if (x.bereich && x.fenster) return fensterBauen(x);
    if (x.bereich) {
      const tag = x.tag || "div";
      el = h(`<${tag} class="${k}-${x.bereich}" data-bereich="${x.bereich}"${x.blatt ? " data-blatt" : ""}${x.verborgen ? " hidden" : ""}></${tag}>`);
      x.inhalt.forEach((i) => el.append(baueEintrag(i)));
      return el;
    }
    if (x.b === "seite") return (platz = h(`<div class="seite-platz" data-baustein="seite"></div>`));
    if (x.b === "kaesten") return (kaesten = h(`<div class="kaesten-platz" data-baustein="kaesten"></div>`));
    if (x.b === "stationen") el = stationen();
    else if (BAUSTEINE[x.b]?.einmal) el = x.als && BAUSTEINE[x.b].titel ? huelle(x, b[x.b]) : b[x.b];
    else if (KLEIN[x.b]) el = KLEIN[x.b](x, ort);
    else throw new Error(`unbekannter Baustein ${x.b}`);
    if (x.klasse) el.classList.add(...x.klasse.split(" "));
    (BAUSTEINE[x.b]?.einmal ? b[x.b] : el).dataset.baustein = x.b;
    return el;
  }

  /** die Reiter der Stationen, mit der Kennzahl je Station */
  function stationen() {
    const el = h(`<nav class="stationen ${k}-stationen" aria-label="${t("stationen")}">${st.liste.map((id) =>
      `<button data-s="${id}">${seiteName(id)}<small></small></button>`).join("")}</nav>`);
    el.querySelectorAll("button").forEach((x) => { x.onclick = () => seiteZeigen(x.dataset.s); });
    if (st.kennzahl) {
      const zusatz = () => { const z = kern.schrittKennzahlen(); el.querySelectorAll("button").forEach((x) => { x.querySelector("small").textContent = z[x.dataset.s] ? " " + z[x.dataset.s] : ""; }); };
      k2.on("plan", zusatz); k2.on("szenarien", zusatz); zusatz();
    }
    hoerer.push((id) => el.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x.dataset.s === id)));
    return el;
  }

  /** zeigt eine Station am Platz „seite“, ihre Kästen am Platz „kaesten“ (rechte Spalte, unter den
   *  Fenstern); fest gesteckte Bausteine fehlen auf ihr (seiteIn) */
  function seiteZeigen(id) {
    if (!st?.liste.includes(id)) return;
    aktuell = id;
    const s = seiteIn(L, id);
    const teile = (liste) => liste.map(baueEintrag);
    platz.innerHTML = "";
    platz.dataset.seite = id;
    if (kaesten) { kaesten.innerHTML = ""; kaesten.dataset.seite = id; }
    const seitlich = !!kaesten && s.raster !== "modell" && s.haupt.length > 0 && s.seite.length > 0;
    if (s.raster === "modell" && s.haupt.length) {
      const r = h(`<div class="raster-modell"></div>`), haupt = teile(s.haupt); r.append(...haupt); platz.append(r);
      // die Fuge über dem untersten Fenster (Zeitleiste): ziehen ändert seine Höhe
      if (haupt.length > 1) haupt.at(-1).before(fuge({ achse: "y", variable: "--modell-zeit", ziel: () => haupt.at(-1), richtung: -1, min: 60, max: () => r.clientHeight * 0.75, name: kern.t("fuge.name") }));
    } else if (seitlich) {
      const haupt = teile(s.haupt);
      if (haupt.length === 1) platz.append(haupt[0]); else { const r = h(`<div class="raster-liste"></div>`); r.append(...haupt); platz.append(r); }
      kaesten.append(...teile(s.seite));
    } else if (s.raster && s.haupt.length && s.seite.length) {
      const r = h(`<div class="raster-${s.raster}"><div class="haupt"></div><aside class="seite"></aside></div>`);
      r.querySelector(".haupt").append(...teile(s.haupt)); r.querySelector(".seite").append(...teile(s.seite));
      platz.append(r);
    } else {
      const alle = teile([...s.haupt, ...s.seite]);
      if (alle.length === 1) platz.append(alle[0]);
      else { const r = h(`<div class="raster-liste"></div>`); r.append(...alle); platz.append(r); }
    }
    spalte?.classList.toggle("breit", seitlich && s.raster.split(" ").includes("breit"));
    // nur eine Station mit `vollbild` hat den Vollbild-Knopf im Kopf ihres Hauptfensters; sonst bliebe das
    // Vollbild einer anderen Station an, ohne Knopf zum Verlassen
    vollKnoepfe.forEach((x) => { x.hidden = true; });
    if (!s.vollbild && hauptVoll) vollbildSetzen(false);
    if (s.vollbild) for (const e of s.haupt) { const el = b[eintrag(e).b], kopf = el.matches("[data-kopf]") ? el : el.querySelector("[data-kopf]"); if (kopf) vollKnopf(kopf).hidden = false; }
    gewechselt();
    for (const e of [...s.haupt, ...s.seite]) b[eintrag(e).b].dispatchEvent(new Event("gezeigt"));
    const a3d = kern.dienste.ansicht3d;
    if (s.ansicht3d) { a3d?.setzeAnsicht(s.ansicht3d); ansichtVonSeite = s.ansicht3d; }
    else if (ansichtVonSeite) { if (a3d?.ansicht === ansichtVonSeite) a3d.setzeAnsicht("gesamt"); ansichtVonSeite = null; }
    hoerer.forEach((fn) => fn(id));
    document.dispatchEvent(new CustomEvent("station", { detail: id }));  // Tipp beim ersten Besuch (hilfen.js)
  }

  const rahmen = h(`<div class="${k} layout-${k}"></div>`);
  L.inhalt.forEach((e) => rahmen.append(baueEintrag(e)));
  spalte = kaesten?.parentElement?.closest("[data-bereich]:not([data-blatt])") || null;
  // Fugen zwischen den Spalten und der Fläche: ziehen ändert die Breite der Spalte
  const spalteLinks = rahmen.querySelector(`.${k}-spalte-links`), breiteMax = () => rahmen.clientWidth * 0.6;
  if (spalteLinks) rahmen.append(fuge({ achse: "x", variable: "--left-col-w", ziel: () => spalteLinks, min: 180, max: breiteMax, name: kern.t("fuge.name") }));
  if (spalte) rahmen.append(fuge({ achse: "x", variable: () => (spalte.classList.contains("breit") ? "--right-col-breit" : "--right-col-w"), ziel: () => spalte, richtung: -1, min: 220, max: breiteMax, name: kern.t("fuge.name") }));
  rahmen.querySelectorAll(":scope > .fuge").forEach((f, i) => f.classList.add(spalteLinks && i === 0 ? "fuge-links" : "fuge-rechts"));
  wurzel.append(rahmen);
  if (st.liste.length) {
    const gewuenscht = start || new URLSearchParams(location.hash.slice(1)).get("schritt");
    seiteZeigen(st.liste.includes(gewuenscht) ? gewuenscht : st.liste[0]);
  }
  return {
    get seite() { return aktuell; },
    abbauen() { abmelden.forEach((weg) => weg()); wurzel.innerHTML = ""; },
  };
}

// ---- Tastenkürzel für die ganze App, an dieser einen Stelle ----------------------------------------------
// Strg+Z rückgängig, Strg+Y (oder Strg+Umschalt+Z) wiederholen, Strg+S Projekt speichern, Strg+Umschalt+S
// Zwischenstand speichern. In einem Eingabefeld gehören Strg+Z/Y dem Feld; Strg+S speichert überall. Nicht hinter einem offenen Dialog.
export function tastenkuerzel(kern) {
  addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const taste = e.key.toLowerCase();
    if (taste === "s") { e.preventDefault(); if (e.repeat) return; if (e.shiftKey) kern.zwischenstandSpeichern(); else kern.projektSpeichern(); return; }  // a held key saves once
    if (taste !== "z" && taste !== "y") return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector("dialog[open]")) return;
    e.preventDefault();
    if (taste === "y" || e.shiftKey) kern.wiederholen(); else kern.rueckgaengig();
  });
}

/** Start: das Layout bauen. Ein alter Hash (#layout=…, #gestalten, #technisch) schadet nicht. */
export function starte(analyse, pfade) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const kern = erzeugeKern(analyse, { pfade, sprache: hash.get("sprache") });
  window.bauablauf = kern;  // for the console and for scripts
  tippsStarten(kern);
  tastenkuerzel(kern);
  document.documentElement.lang = kern.sprache;
  // another language: build the page again (the working state is kept in the browser)
  kern.on("sprache", (s) => {
    const neu = new URLSearchParams(location.hash.slice(1)); neu.set("sprache", s); neu.delete("t");
    location.hash = neu.toString(); location.reload();
  });
  document.documentElement.dataset.theme = themaLesen();
  skinAnwenden(skinLesen());
  fugenAnwenden();
  const app = document.getElementById("app");
  app.innerHTML = "";
  // Standard und der Präsentationsmodus: dieselben Komponenten, je ein Bau; Esc führt zurück
  let gebaut = null, station = null;
  const aktionen = {
    praesentation() { station = gebaut?.seite; gebaut?.abbauen(); gebaut = baueLayout(app, kern, zusammensetzen(PRAESENTATION).beschreibung, { aktionen }); },
    standard() { gebaut?.abbauen(); gebaut = baueLayout(app, kern, zusammensetzen(STANDARD).beschreibung, { start: station, aktionen }); },
    get modus() { return document.documentElement.dataset.layout; },
  };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && aktionen.modus === "praesentation" && !document.querySelector("dialog[open]")) { e.preventDefault(); aktionen.standard(); }
  });
  gebaut = baueLayout(app, kern, zusammensetzen(STANDARD).beschreibung, { aktionen });
  // Inter ist eingebettet; sobald die Schrift bereit ist, zeichnen die Flächen (Canvas) ihre Texte damit neu
  document.fonts?.ready.then(() => kern.melde("thema", document.documentElement.dataset.theme));
  if (hash.get("t")) kern.setzeZeit(+hash.get("t") * kern.plan.arbeitstage);
  return kern;
}
