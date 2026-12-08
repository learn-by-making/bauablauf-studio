// Bausteine: was eine Layout-Beschreibung (layout-beschreibungen.js) an einen Ort setzen kann.
// Die großen Komponenten werden einmal montiert und wandern zwischen den Orten; die kleinen
// (Kennzahlen, Knöpfe, Datum …) entstehen an jedem Ort neu. Alles spricht nur mit dem Kern.

import { BAUSTEINE } from "./layout-beschreibungen.js";
import { hilfeOeffnen, logoLesen, logoSetzen, LOGO_MAX } from "./hilfen.js";
import { montiere3D } from "./komponenten/ansicht3d.js";
import { montiereTerminplan } from "./komponenten/terminplan.js";
import { montiereMengen } from "./komponenten/mengen.js";
import { montiereKosten } from "./komponenten/kostenansicht.js";
import { montiereDruck } from "./komponenten/druck.js";
import { montiereRegeln, montiereLinienplan, montiereAuslastung, montiereKonflikte } from "./komponenten/takt.js";
import { montiereKennzahlen, montiereAbschnitte, montiereKolonnen, montiereLeistung, montiereKalender, montiereSzenarien,
         montiereFilme, montiereGewerkeZeitleiste, montiereProjekt, montiereSprache, montiereModellpruefung, montiereEigenschaften,
         montiereGliederung, montiereAblage, montiereProjektMeldungen } from "./komponenten/panels.js";
import { symbol, LOGO } from "./symbole.js";
import { fuge } from "./fugen.js";
import { esc } from "./tabelle.js";

export const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// ---- hell oder dunkel: gemerkt im Browser; #thema=dunkel geht vor -------------------------------------
const THEMA = "bauablauf-studio:thema";
/** die gemerkte Wahl; ein Eintrag aus der Zeit der Layouts (bauablauf-studio:layout) zählt mit */
export function themaLesen() {
  const hash = new URLSearchParams(location.hash.slice(1)).get("thema");
  if (hash === "hell" || hash === "dunkel") return hash;
  try {
    const x = localStorage.getItem(THEMA) || JSON.parse(localStorage.getItem("bauablauf-studio:layout") || "null")?.thema;
    return x === "dunkel" ? "dunkel" : "hell";
  } catch { return "hell"; }
}
/** setzt und merkt hell/dunkel; die Komponenten zeichnen ihre Flächen neu (Ereignis „thema“) */
export function themaSetzen(kern, thema) {
  document.documentElement.dataset.theme = thema;
  try { localStorage.setItem(THEMA, thema); } catch { /* private mode */ }
  kern.melde("thema", thema);
}

// ---- Skin: wie die App aussieht (Schrift, Ecken, Linien, Auswahl), nie was wo steht. `data-skin` am
// Wurzelelement, Standard ohne Attribut; gemerkt im Browser; #skin=… geht vor. Das CSS steht in studio.html.
const SKIN = "bauablauf-studio:skin";
export const SKINS = ["standard", "system-os", "system-ms", "architekt"];
/** die Namen, in jeder Sprache gleich */
export const SKIN_NAMEN = { standard: "Standard", "system-os": "System OS", "system-ms": "System MS", architekt: "Architekt" };
export function skinLesen() {
  const hash = new URLSearchParams(location.hash.slice(1)).get("skin");
  if (SKINS.includes(hash)) return hash;
  try { const x = localStorage.getItem(SKIN); return SKINS.includes(x) ? x : "standard"; } catch { return "standard"; }
}
/** das Attribut am Wurzelelement; Standard hat keins */
export function skinAnwenden(skin) {
  if (skin === "standard" || !SKINS.includes(skin)) delete document.documentElement.dataset.skin;
  else document.documentElement.dataset.skin = skin;
}
/** setzt und merkt den Skin; ein #skin= im Link folgt der Wahl. Die Zeichenflächen lesen ihre Farben neu
 *  (Ereignis „thema“), und noch einmal, sobald die Schrift des Skins geladen ist. */
export function skinSetzen(kern, skin) {
  skinAnwenden(skin);
  try { localStorage.setItem(SKIN, skin); } catch { /* private mode */ }
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.has("skin")) { hash.set("skin", skin); history.replaceState(null, "", "#" + hash.toString()); }
  const thema = document.documentElement.dataset.theme;
  kern.melde("thema", thema);
  void document.body.offsetHeight;  // layout now, so the skin's font starts loading before fonts.ready is asked
  document.fonts?.ready.then(() => kern.melde("thema", thema));
}

/** Ein Symbolknopf (Kopfleiste, Leisten): das Symbol, der Name beim Zeigen. */
const symbolKnopf = (name, text, klasse = "") =>
  h(`<button class="symbol ${klasse}" title="${esc(text)}" aria-label="${esc(text)}">${symbol(name)}</button>`);

const MONTIERT = new WeakMap();
/** Die Komponenten, die es nur einmal gibt: montiert beim ersten Bau, damit 3D und Druck ihre Dienste
 *  anmelden, bevor ein anderer Baustein sie braucht; jeder weitere Bau nimmt dieselben.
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
  montiereProjektMeldungen(kern);
  // Linienplan und Auslastung als eine Fläche
  b.takt = h(`<div class="baustein baustein-takt raster-takt"></div>`);
  const linien = h(`<div class="baustein baustein-linienplan"></div>`), last = h(`<div class="baustein baustein-auslastung"></div>`);
  montiereLinienplan(linien, kern); montiereAuslastung(last, kern);
  b.takt.append(linien, fuge({ achse: "y", variable: "--takt-auslastung", ziel: () => last, richtung: -1, min: 60, max: () => b.takt.clientHeight * 0.75, name: kern.t("fuge.name") }), last);
  montiereRegeln(platz("regeln"), kern);
  montiereKonflikte(platz("konflikte"), kern);
  montiereGewerkeZeitleiste(platz("zeitleiste"), kern);
  montiereAbschnitte(platz("abschnitte"), kern);
  montiereKolonnen(platz("kolonnen"), kern);
  montiereLeistung(platz("leistung"), kern);
  montiereKalender(platz("kalender"), kern);
  montiereSzenarien(platz("szenarien"), kern);
  montiereFilme(platz("filme"), kern);
  montiereEigenschaften(platz("eigenschaften"), kern);
  montiereModellpruefung(platz("modellpruefung"), kern);
  montiereGliederung(platz("gliederung"), kern);
  montiereAblage(platz("ablage"), kern);
  for (const [id, d] of Object.entries(BAUSTEINE)) if (d.einmal && !b[id]) throw new Error(`Baustein ${id} fehlt in bausteine.js`);
  MONTIERT.set(kern, b);
  return b;
}

/** Der Projektname aus der Analyse: voll, kurz (ohne Klammer) oder klein geschrieben. */
const projektname = (kern, form) => {
  const n = kern.analyse.projekt;
  return form === "kurz" ? n.replace(/\s*\(.*?\)/, "") : form === "klein" ? n.replace(/\s*\(.*?\)/, "").toLowerCase() : n;
};

/** Ein Knopf mit Text, oder mit `symbol` ein Symbol der Leiste: der Name beim Zeigen, ausgeklappt daneben. */
const leistenKnopf = (name, text) =>
  h(`<button class="symbol leiste-knopf" title="${esc(text)}" aria-label="${esc(text)}">${symbol(name)}<span class="leiste-name">${esc(text)}</span></button>`);
const knopf = (o, text) => (o.symbol ? leistenKnopf(o.symbol, text) : h(`<button class="link">${text}</button>`));

/** Die kleinen Bausteine: (optionen, ort) → Element. `ort` ist der Baumeister (layouts.js):
 *  kern, seiteZeigen(id), seiteName(id), aufSeite(fn), fenster (offen, oeffnen, schliessen, umschalten, beimWechsel). */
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

  /** ☰: Projekt öffnen, speichern unter, Sprache, Einstellungen, Anleitung, Über. Esc, ein Klick daneben
   *  oder auf einen Eintrag schließt es. */
  menue(o, { kern, fenster }) {
    const t = kern.t;
    const m = h(`<span class="menue"></span>`);
    const knopf = symbolKnopf("menue", t("menue"), "menue-knopf");
    knopf.setAttribute("aria-haspopup", "menu"); knopf.setAttribute("aria-expanded", "false");
    const liste = h(`<div class="menue-liste" role="menu" aria-label="${esc(t("menue"))}" hidden>
      <span class="menue-projekt"></span>
      <div class="menue-zeile"><span>${t("menue.sprache")}</span><span class="menue-sprache"></span></div>
      <button class="menue-einstellungen" role="menuitem">${t("ei.titel")} …</button>
      <button class="menue-anleitung" role="menuitem">${t("ti.anleitung")}</button>
      <button class="menue-ueber" role="menuitem">${t("menue.ueber")}</button></div>`);
    montiereProjekt(liste.querySelector(".menue-projekt"), kern);
    montiereSprache(liste.querySelector(".menue-sprache"), kern);
    const zeigen = (an) => { liste.hidden = !an; knopf.setAttribute("aria-expanded", String(an)); knopf.classList.toggle("an", an); };
    knopf.onclick = () => zeigen(liste.hidden);
    liste.querySelector(".menue-einstellungen").onclick = () => fenster.oeffnen("einstellungen");
    liste.querySelector(".menue-anleitung").onclick = () => hilfeOeffnen(kern);
    liste.querySelector(".menue-ueber").onclick = () => hilfeOeffnen(kern, "hilfe-ueber");
    // ein Eintrag schließt das Menü; die Datei-Auswahl erst nach ihrem Dialog (change)
    liste.addEventListener("click", (e) => { if (e.target.closest("button")) zeigen(false); });
    liste.addEventListener("change", () => zeigen(false));
    const daneben = (e) => {
      if (!m.isConnected) { removeEventListener("pointerdown", daneben, true); removeEventListener("keydown", esc_); return; }
      if (!m.contains(e.target)) zeigen(false);
    };
    const esc_ = (e) => { if (e.key === "Escape" && !liste.hidden) { zeigen(false); knopf.focus(); } };
    addEventListener("pointerdown", daneben, true); addEventListener("keydown", esc_);
    m.append(knopf, liste);
    return m;
  },

  /** ↶ ↷: gesperrt, wenn nichts zurückzunehmen oder zu wiederholen ist */
  verlauf(o, { kern }) {
    const el = h(`<span class="verlauf"></span>`);
    const zurueck = symbolKnopf("rueckgaengig", kern.t("tp.undo"), "verlauf-zurueck"), vor = symbolKnopf("wiederholen", kern.t("tp.redo"), "verlauf-vor");
    zurueck.onclick = () => kern.rueckgaengig(); vor.onclick = () => kern.wiederholen();
    const stand = () => { zurueck.disabled = !kern.verlauf.rueckgaengig; vor.disabled = !kern.verlauf.wiederholen; };
    kern.on("verlauf", stand); stand();
    el.append(zurueck, vor);
    return el;
  },

  /** in den Präsentationsmodus (Kopfleiste) und zurück (Ecke der Bühne, auch Esc) */
  praesentation(o, { kern, aktionen }) { const el = symbolKnopf("praesentation", kern.t("kopf.praesentation"), "praesentation"); el.onclick = () => aktionen?.praesentation(); return el; },
  zurueck(o, { kern, aktionen }) { const el = symbolKnopf("schliessen", kern.t("kopf.zurueck"), "zurueck"); el.onclick = () => aktionen?.standard(); return el; },

  speichern(o, { kern }) { const el = symbolKnopf("speichern", kern.t("pj.speichernTitel"), "speichern"); el.onclick = () => kern.projektSpeichern(); return el; },

  /** hell ↔ dunkel; die Wahl bleibt im Browser */
  thema(o, { kern }) {
    const el = symbolKnopf("thema", kern.t("kopf.thema"), "thema");
    const stand = () => el.setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "dunkel"));
    el.onclick = () => { themaSetzen(kern, document.documentElement.dataset.theme === "dunkel" ? "hell" : "dunkel"); stand(); };
    stand();
    return el;
  },

  /** Vollbild ↔ Verkleinern: ein Knopf, der wechselt */
  vollbild(o, { kern }) {
    const el = h(`<button class="symbol vollbild"></button>`);
    const stand = () => {
      const voll = !!document.fullscreenElement, text = kern.t(voll ? "kopf.verkleinern" : "kopf.vollbild");
      el.innerHTML = symbol(voll ? "verkleinern" : "vollbild"); el.title = text; el.setAttribute("aria-label", text);
    };
    el.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    // abgemeldet, sobald der Knopf nicht mehr im Dokument ist (Wechsel Standard ↔ Präsentation)
    const wechsel = () => { if (!el.isConnected) { document.removeEventListener("fullscreenchange", wechsel); return; } stand(); };
    document.addEventListener("fullscreenchange", wechsel); stand();
    return el;
  },

  anleitung(o, { kern }) { const el = knopf(o, kern.t(o.text || "ti.anleitung")); el.onclick = () => hilfeOeffnen(kern); return el; },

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
    const el = h(`<button class="pn-abspielen" title="${esc(kern.t("3d.abspielen"))}" aria-label="${esc(kern.t("3d.abspielen"))}"></button>`);
    el.onclick = () => kern.abspielen();
    const stand = (an) => { el.innerHTML = symbol(an ? "anhalten" : "abspielen"); };
    kern.on("abspielen", stand); stand(kern.laeuft);  // a film may already run (Standard → presentation)
    return el;
  },

  marke(o) { return h(`<span class="marke">${esc(o.text || "Bauablauf-Studio")}</span>`); },
  projektname(o, { kern }) { return h(`<span class="projektname">${esc(projektname(kern, o.form))}${esc(o.nach || "")}</span>`); },

  /** Symbol der Leiste für ein Fenster: öffnet oder schließt es; markiert, solange das Fenster offen ist */
  fensterKnopf(o, { kern, fenster }) {
    const el = leistenKnopf(o.symbol, kern.t(o.text));
    el.dataset.fenster = o.fenster;
    el.onclick = () => fenster.umschalten(o.fenster);
    fenster.beimWechsel(() => { const an = fenster.offen(o.fenster); el.classList.toggle("an", an); el.setAttribute("aria-pressed", String(an)); });
    return el;
  },

  /** oberstes Symbol der Leiste: klappt sie aus (Namen neben den Symbolen) und wieder ein. Nur das Symbol, ohne
   *  Namen daneben; die Pfeile zeigen dorthin, wohin die Leiste sich bewegt (rechte Leiste gespiegelt, im CSS). */
  leisteKnopf(o, { kern }) {
    const el = leistenKnopf("ausklappen", kern.t("le.ausklappen"));
    el.classList.add("leiste-klappen"); el.querySelector(".leiste-name").remove();
    el.onclick = () => {
      const leiste = el.closest("[data-bereich]"), offen = leiste.classList.toggle("offen");
      const text = kern.t(offen ? "le.einklappen" : "le.ausklappen");
      el.innerHTML = symbol(offen ? "einklappen" : "ausklappen");
      el.title = text; el.setAttribute("aria-label", text); el.setAttribute("aria-expanded", String(offen));
    };
    el.setAttribute("aria-expanded", "false");
    return el;
  },

  /** unten in der linken Leiste: das eigene Logo aus den Einstellungen (linksbündig, so breit wie die eingeklappte
   *  Leiste, daneben wahlweise ein Text), sonst das Standard-Logo mit „learnbymaking“ */
  logo() {
    const el = h(`<span class="logo"></span>`);
    const zeigen = () => {
      const eigen = logoLesen(), text = eigen ? eigen.text : "learnbymaking";
      el.classList.toggle("eigen", !!eigen); el.title = text;
      el.innerHTML = `<img alt="${esc(text)}" src="${eigen ? esc(eigen.bild) : LOGO}">${text ? `<span class="leiste-name">${esc(text)}</span>` : ""}`;
    };
    document.addEventListener("logo", zeigen); zeigen();
    return el;
  },

  /** Inhalt des Fensters Einstellungen: der Skin (im Browser), das eigene Logo (für jedes Projekt, im Browser)
   *  und die Gewerkfarben dieses Projekts (im Kern: ein Rückgängig-Schritt je Änderung, gespeichert mit dem Projekt). */
  einstellungen(o, { kern }) {
    const t = kern.t;
    const el = h(`<div class="ei"><section class="kasten ei-darstellung"><h2>${t("ei.darstellung")}</h2>
      <label class="pn-feld"><span>${t("ei.skin")}</span><select class="ei-skin">${SKINS.map((s) => `<option value="${s}">${SKIN_NAMEN[s]}</option>`).join("")}</select></label>
      <p class="pn-hinweis">${t("ei.skinText")}</p></section>
      <section class="kasten"><h2>${t("ei.logo")}</h2>
      <p class="pn-hinweis">${t("ei.logoText")}</p>
      <div class="ei-logo-bild"></div>
      <div class="pn-knoepfe"><label class="tp-import-label">${t("ei.logoWaehlen")}<input type="file" class="ei-logo-datei" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden></label>
        <button class="ei-logo-weg">${t("ei.logoStandard")}</button></div>
      <label class="pn-feld"><span>${t("ei.logoNeben")}</span><input type="text" class="ei-logo-text" maxlength="40" placeholder="${esc(t("ei.logoNebenLeer"))}"></label>
      <p class="pn-hinweis ei-meldung" role="status"></p></section>
      <section class="kasten ei-farben"><h2>${t("ei.farben")}</h2>
      <p class="pn-hinweis">${t("ei.farbenText")}</p>
      <ul class="ei-farben-liste"></ul>
      <div class="pn-knoepfe"><button class="ei-farben-alle">${t("ei.farbenAlle")}</button></div></section></div>`);
    const $ = (s) => el.querySelector(s), melde = (m) => { $(".ei-meldung").textContent = m || ""; };
    $(".ei-skin").value = document.documentElement.dataset.skin || "standard";
    $(".ei-skin").onchange = (ev) => skinSetzen(kern, ev.target.value);
    const zeigen = () => {
      const eigen = logoLesen();
      $(".ei-logo-bild").innerHTML = eigen ? `<img alt="" src="${esc(eigen.bild)}">` : `<span class="pn-hinweis">${t("ei.logoKeins")}</span>`;
      $(".ei-logo-weg").disabled = !eigen; $(".ei-logo-text").disabled = !eigen;
      if (document.activeElement !== $(".ei-logo-text")) $(".ei-logo-text").value = eigen ? eigen.text : "";
    };
    $(".ei-logo-datei").onchange = (ev) => {
      const datei = ev.target.files[0]; ev.target.value = "";
      if (!datei) return;
      if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(datei.type)) return melde(t("ei.logoArt"));
      if (datei.size > LOGO_MAX) return melde(t("ei.logoGross", Math.round(LOGO_MAX / 1024)));
      const leser = new FileReader();
      leser.onload = () => melde(logoSetzen({ bild: String(leser.result), text: logoLesen()?.text || "" }) ? "" : t("ei.logoVoll"));
      leser.readAsDataURL(datei);
    };
    $(".ei-logo-weg").onclick = () => { logoSetzen(null); melde(""); };
    $(".ei-logo-text").oninput = (ev) => { const eigen = logoLesen(); if (eigen) logoSetzen({ ...eigen, text: ev.target.value.trim() }); };
    document.addEventListener("logo", zeigen); zeigen();
    // Gewerkfarben: je Gewerk des Plans Farbfeld, Name, Pipette (wo der Browser sie hat) und Zurücksetzen
    const pipette = typeof window.EyeDropper === "function";
    const farbenZeigen = () => {
      const zeilen = kern.gewerkfarben();
      $(".ei-farben-liste").innerHTML = zeilen.map((g) => `<li data-name="${esc(g.name)}" class="${g.eigen ? "eigen" : ""}">
        <input type="color" value="${esc(g.farbe)}" aria-label="${esc(t("ei.farbeVon", g.name))}"><span title="${esc(g.name)}">${esc(g.name)}</span>
        ${pipette ? `<button class="ei-pipette" title="${esc(t("ei.pipetteTitel"))}">${t("ei.pipette")}</button>` : ""}
        <button class="ei-farbe-zurueck" title="${esc(t("ei.farbeZurueckTitel", g.standard))}" ${g.eigen ? "" : "disabled"}>${t("ei.farbeZurueck")}</button></li>`).join("");
      $(".ei-farben-alle").disabled = !kern.eigeneGewerkfarben;  // also own colours the plan does not show now
      el.querySelectorAll(".ei-farben-liste li").forEach((li) => {
        const name = li.dataset.name;
        li.querySelector("input").onchange = (ev) => kern.setzeGewerkfarbe(name, ev.target.value);
        li.querySelector(".ei-farbe-zurueck").onclick = () => kern.setzeGewerkfarbe(name, null);
        const p = li.querySelector(".ei-pipette");
        if (p) p.onclick = async () => {
          try { const r = await new window.EyeDropper().open(); kern.setzeGewerkfarbe(name, r.sRGBHex); } catch { /* Esc: nothing picked */ }
        };
      });
    };
    $(".ei-farben-alle").onclick = () => kern.gewerkfarbenZuruecksetzen();
    kern.on("plan", farbenZeigen); farbenZeigen();
    return el;
  },

  /** Knopf zu einer Station; ohne `text` trägt er den Namen der Station */
  springe(o, { kern, seiteZeigen, seiteName }) { const el = knopf(o, o.text ? kern.t(o.text) : seiteName(o.seite) + " ↗"); el.onclick = () => seiteZeigen(o.seite); return el; },

};
for (const [id, d] of Object.entries(BAUSTEINE)) if (!d.einmal && !KLEIN[id]) throw new Error(`Baustein ${id} fehlt in bausteine.js`);
