// Layouts: nur noch eine Schicht zum Navigieren. Welche Bausteine wo sitzen, steht als Belegung im
// Format bauablauf-layout/1 (layout-beschreibungen.js: die eingebauten; eigene aus Dateien oder dem
// Gestalter); dieser Baumeister baut daraus jedes Layout. Die Bausteine stehen in bausteine.js, alle
// Funktionen im Kern. Doku: LAYOUTS.md.
//
//   stapel        nach LV-Studios „Stapel“: ruhiges Blatt, Schritt-Schalter oben
//   reiter        nach LV-Studios „Reiter“: nummerierte Papierreiter im grauen Rahmen
//   tisch         4D-Planungstisch: 3D und Terminplan nebeneinander, Werkzeuge rechts
//   praesentation 4D-Präsentation: großes 3D, großes Datum, Zeitleiste, Werkzeug-Schublade
//   schlicht      Test-Layout, nur Belegung und ein paar Zeilen CSS (#layout=schlicht)
//   eigen-…       eigene Layouts (im Browser; als Datei *.bauablauf-layout.json)

import { erzeugeKern } from "./kern.js";
import { t } from "./texte.js";
import { BAUSTEINE, EINGEBAUT, MASSE, SCHRIFTEN, PALETTEN, eintrag, seiteIn, zusammensetzen, layoutLesen, alteSchluesselLesen,
  dateiFormat, gestaltungLesen } from "./layout-beschreibungen.js";
import { komponentenMontieren, KLEIN, h } from "./bausteine.js";
import { montiereSprache } from "./komponenten/panels.js";
import { oeffneGestalter, technischeNamen, technischGemerkt } from "./gestalter.js";
import { tippsStarten } from "./hilfen.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** der Hash der Seite mit geänderten Werten (null entfernt) */
function hashMit(werte) {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of Object.entries(werte)) if (v == null) p.delete(k); else p.set(k, v);
  return p.toString();
}

/** Baut ein Layout aus seiner Beschreibung (zusammensetzen()) in `wurzel`.
 *  → { seite, abbauen() }: abbauen() meldet die Hörer der kleinen Bausteine ab und leert `wurzel`;
 *  die Komponenten bleiben montiert und kommen beim nächsten Bau wieder zum Einsatz (Gestalter). */
export function baueLayout(wurzel, kern, wechseln, L, { start = null } = {}) {
  const k = L.klasse, nav = L.fahrplan;
  const b = komponentenMontieren(kern);
  b.gruppenHeim();
  kern.dienste.ansicht3d?.zeigeLeisten(L.optionen?.ansicht?.leisten !== false, L.optionen?.ansicht?.zeitleiste !== false);
  document.documentElement.dataset.layout = L.rahmen;
  gestaltungAnwenden(L.gestaltung);
  // ein Kern, dessen Hörer sich beim Abbauen abmelden lassen
  const abmelden = [];
  const k2 = Object.create(kern, { on: { value: (e, fn) => { const weg = kern.on(e, fn); abmelden.push(weg); return weg; } } });
  const hoerer = [];
  let aktuell = null, platz = null, ansichtVonSeite = null;
  const seiteName = (id) => kern.t(`${nav.text}.${id}`);
  const ort = { kern: k2, wechseln, seiteZeigen, seiteName, umschalten,
    aufSeite: (fn) => { hoerer.push(fn); if (aktuell) fn(aktuell); } };

  // Kasten (Überschrift), Fach (aufklappbar im Blatt), Klappe (aufklappbar in einer Werkzeugspalte)
  const huelle = (x, el) => {
    const titel = kern.t(BAUSTEINE[x.b].titel);
    const r = x.als === "kasten" ? h(`<section class="kasten"><h2>${titel}</h2></section>`)
      : x.als === "fach" ? h(`<details class="kasten fach" ${x.offen ? "open" : ""}><summary><h2>${titel}</h2></summary></details>`)
      : h(`<details class="${k}-fach klappe" ${x.offen ? "open" : ""}><summary>${titel}</summary></details>`);
    r.append(el); return r;
  };
  function baueEintrag(e) {
    const x = eintrag(e);
    let el;
    if (x.bereich) {
      const tag = x.tag || "div";
      el = h(`<${tag} class="${k}-${x.bereich}" data-bereich="${x.bereich}"${x.blatt ? " data-blatt" : ""}${x.verborgen ? " hidden" : ""}></${tag}>`);
      if (x.flaeche) el.style.gridArea = x.flaeche;  // eigenes Raster
      x.inhalt.forEach((i) => el.append(baueEintrag(i)));
      return el;
    }
    if (x.b === "seite") return (platz = h(`<div class="seite-platz" data-baustein="seite"></div>`));
    if (x.b === "fahrplan") el = fahrplan();
    else if (BAUSTEINE[x.b]?.einmal) el = x.als && BAUSTEINE[x.b].titel ? huelle(x, b[x.b]) : b[x.b];
    else if (KLEIN[x.b]) el = KLEIN[x.b](x, ort);
    else throw new Error(`unbekannter Baustein ${x.b}`);
    if (x.klasse) el.classList.add(...x.klasse.split(" "));
    (BAUSTEINE[x.b]?.einmal ? b[x.b] : el).dataset.baustein = x.b;  // für die technischen Namen
    return el;
  }

  function fahrplan() {
    const el = h(`<nav class="${k}-navigation nav-${nav.stil}" aria-label="${t("schritte")}">${nav.stationen.map((id, i) =>
      `<button data-s="${id}">${nav.stil === "punkte" ? "<i></i>" : ""}${nav.stil === "nummern" ? String(i + 1).padStart(2, "0") + ". " : ""}${seiteName(id)}<small></small></button>`).join("")}</nav>`);
    el.querySelectorAll("button").forEach((x) => { x.onclick = () => seiteZeigen(x.dataset.s); });
    if (nav.kennzahl) {
      const zusatz = () => { const z = kern.schrittKennzahlen(); el.querySelectorAll("button").forEach((x) => { x.querySelector("small").textContent = " " + (z[x.dataset.s] || ""); }); };
      k2.on("plan", zusatz); k2.on("szenarien", zusatz); zusatz();
    }
    hoerer.push((id) => el.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x.dataset.s === id)));
    return el;
  }

  /** zeigt eine Seite am Platz „seite“; fest gesteckte Bausteine fehlen auf ihr (seiteIn) */
  function seiteZeigen(id) {
    if (!nav?.stationen.includes(id)) return;
    aktuell = id;
    const s = seiteIn(L, id);
    const teile = (liste) => liste.map(baueEintrag);
    platz.innerHTML = "";
    platz.dataset.seite = id;
    if (s.raster === "modell" && s.haupt.length) {
      const r = h(`<div class="raster-modell"></div>`); r.append(...teile(s.haupt)); platz.append(r);
    } else if (s.raster && s.haupt.length && s.seite.length) {
      const r = h(`<div class="raster-${s.raster}"><div class="haupt"></div><aside class="seite"></aside></div>`);
      r.querySelector(".haupt").append(...teile(s.haupt)); r.querySelector(".seite").append(...teile(s.seite));
      platz.append(r);
    } else {
      const alle = teile([...s.haupt, ...s.seite]);
      if (alle.length === 1) platz.append(alle[0]);
      else { const r = h(`<div class="raster-liste"></div>`); r.append(...alle); platz.append(r); }
    }
    for (const e of [...s.haupt, ...s.seite]) b[eintrag(e).b].dispatchEvent(new Event("gezeigt"));
    const a3d = kern.dienste.ansicht3d;
    if (s.ansicht3d) { a3d?.setzeAnsicht(s.ansicht3d); ansichtVonSeite = s.ansicht3d; }
    else if (ansichtVonSeite) { if (a3d?.ansicht === ansichtVonSeite) a3d.setzeAnsicht("gesamt"); ansichtVonSeite = null; }
    hoerer.forEach((fn) => fn(id));
    document.dispatchEvent(new CustomEvent("station", { detail: id }));  // Tipp beim ersten Besuch (hilfen.js)
  }

  /** zeigt oder verbirgt einen Bereich (die Werkzeug-Schublade der Präsentation) */
  function umschalten(name, an) {
    const el = wurzel.querySelector(`.${k}-${name}`);
    if (el) el.hidden = an === undefined ? !el.hidden : !an;
  }

  const rahmen = h(`<div class="${k} layout-${k}"></div>`);
  if (L.raster) Object.assign(rahmen.style, { gridTemplateColumns: L.raster.spalten, gridTemplateRows: L.raster.zeilen,
    gridTemplateAreas: L.raster.bereiche.map((z) => `"${z}"`).join(" ") });
  L.inhalt.forEach((e) => rahmen.append(baueEintrag(e)));
  wurzel.append(rahmen);
  if (nav.stationen.length) {
    const gewuenscht = start || new URLSearchParams(location.hash.slice(1)).get("schritt");
    if (nav.stationen.includes(gewuenscht)) {  // Deep-Link: auch eine verborgene Schublade öffnen
      if (!start) for (let el = platz.parentElement; el && el !== rahmen; el = el.parentElement) el.hidden = false;
      seiteZeigen(gewuenscht);
    } else seiteZeigen(nav.stationen[0]);
  }
  return {
    get seite() { return aktuell; },
    abbauen() { abmelden.forEach((weg) => weg()); wurzel.innerHTML = ""; },
  };
}

// ---- Gestaltung: Palette, Form, Farbe, Schrift, Größe, Maße als CSS-Variablen auf <html> -------------
// Die Hausgestaltung (eine Datei studio-gestaltung/1, im Browser) gilt für alle Layouts; was ein Layout
// selbst gestaltet, geht vor.
const HAUS = "bauablauf-studio:gestaltung";
export const hausLesen = () => { try { const h = JSON.parse(localStorage.getItem(HAUS)); return h && h.gestaltung ? h : null; } catch { return null; } };
const hausSchreiben = (h) => { try { if (h) localStorage.setItem(HAUS, JSON.stringify(h)); else localStorage.removeItem(HAUS); } catch { /* private mode */ } };
let gesetzt = [];
function gestaltungAnwenden(eigen = {}) {
  const g = { ...(hausLesen()?.gestaltung || {}), ...(eigen || {}) };
  const html = document.documentElement, st = html.style;
  gesetzt.forEach((v) => st.removeProperty(v)); gesetzt = [];
  const setze = (v, w) => { st.setProperty(v, w); gesetzt.push(v); };
  // eine Palette bestimmt hell/dunkel (für die Farben, die sie nicht selbst setzt); sonst gilt die Wahl
  html.dataset.themaWahl ??= html.dataset.theme || "hell";
  const pal = PALETTEN[g.palette];
  html.dataset.theme = pal ? (pal.dunkel ? "dunkel" : "hell") : html.dataset.themaWahl;
  if (pal) { html.dataset.palette = g.palette; for (const [v, w] of Object.entries(pal.farben)) setze(v, w); } else delete html.dataset.palette;
  if (g.form === "eckig") html.dataset.form = "eckig"; else delete html.dataset.form;
  if (g.akzent) { setze("--accent", g.akzent); setze("--link", g.akzent); }
  if (g.schrift) setze("--font", SCHRIFTEN[g.schrift]);
  if (g.groesse) setze("--groesse", `${g.groesse}px`);
  for (const [id, v] of Object.entries(g.masse || {})) { const m = MASSE.find((x) => x.id === id); if (m) setze(m.css, `${v}${m.einheit}`); }
}

// ---- welche Layouts es gibt ------------------------------------------------------------------------
const EIGENE = "bauablauf-studio:eigene-layouts";
// alte Schlüssel (navigation/seiten) werden beim Lesen zu fahrplan/stationen; beim nächsten Speichern stehen nur die neuen da
const eigeneLesen = () => { try { const l = JSON.parse(localStorage.getItem(EIGENE));
  return Array.isArray(l) ? l.map((x) => (x && x.datei ? { ...x, datei: alteSchluesselLesen(x.datei) } : x)) : []; } catch { return []; } };
const eigeneSchreiben = (l) => { try { localStorage.setItem(EIGENE, JSON.stringify(l)); } catch { /* private mode */ } };

/** Alle Layouts: die eingebauten (Name und Text aus texte.js) und die eigenen. id → { name, text, datei, eigen, versteckt } */
export function layouts() {
  const r = {};
  for (const [id, d] of Object.entries(EINGEBAUT)) r[id] = { get name() { return t(`layout.${id}.name`); }, get text() { return t(`layout.${id}.text`); }, datei: d, versteckt: !!d.versteckt };
  for (const { id, datei } of eigeneLesen()) r[id] = { name: datei.name || t("wahl.eigen"), get text() { return t("wahl.eigenText", t(`layout.${datei.rahmen}.name`)); }, datei, eigen: true };
  return r;
}

const MINIATUR = {
  stapel: `<svg viewBox="0 0 160 100"><rect x="1" y="1" width="158" height="98" rx="4" class="m-blatt"/><rect x="8" y="8" width="8" height="6" class="m-strich"/>
    <rect x="22" y="9" width="26" height="4" rx="2" class="m-linie"/>${[0, 1, 2, 3, 4].map((i) => `<circle cx="${64 + i * 15}" cy="9" r="1.6" class="m-${i === 2 ? "voll" : "leer"}"/><rect x="${59 + i * 15}" y="13" width="10" height="1.5" class="m-linie"/>`).join("")}
    ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="8" y="${26 + i * 11}" width="${i % 3 ? 120 : 70}" height="2" class="m-${i === 1 ? "akzent" : "linie"}"/>`).join("")}</svg>`,
  reiter: `<svg viewBox="0 0 160 100"><rect x="1" y="1" width="158" height="98" rx="3" class="m-rahmen"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${6 + i * 30}" y="10" width="28" height="8" rx="2" class="m-${i === 2 ? "papier" : "reiter"}"/>`).join("")}
    <rect x="6" y="18" width="148" height="76" class="m-papier"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="14" y="${30 + i * 10}" width="${i % 2 ? 110 : 128}" height="2" class="m-strich"/>`).join("")}<rect x="14" y="82" width="34" height="6" class="m-strich"/></svg>`,
  tisch: `<svg viewBox="0 0 160 100"><rect x="1" y="1" width="158" height="98" rx="4" class="m-blatt"/><rect x="6" y="10" width="62" height="58" class="m-3d"/>
    <rect x="72" y="10" width="56" height="58" class="m-leer2"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${78 + i * 5}" y="${16 + i * 8}" width="${16 + (i % 3) * 6}" height="4" class="m-${i % 2 ? "akzent" : "strich"}"/>`).join("")}
    <rect x="132" y="10" width="22" height="84" class="m-leer2"/><rect x="6" y="72" width="122" height="22" class="m-leer2"/></svg>`,
  praesentation: `<svg viewBox="0 0 160 100"><rect x="1" y="1" width="158" height="98" rx="4" class="m-3d"/><rect x="10" y="10" width="44" height="7" class="m-weiss"/>
    <polygon points="50,72 80,40 110,56 110,80 80,92 50,84" class="m-haus"/>${[0, 1, 2, 3].map((i) => `<rect x="${92 + i * 16}" y="10" width="13" height="5" rx="2" class="m-weiss"/>`).join("")}
    <rect x="10" y="88" width="140" height="4" rx="2" class="m-weiss"/></svg>`,
};

/** Start: choose a layout (remembered), light or dark, then build it. */
export function starte(analyse, pfade) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const kern = erzeugeKern(analyse, { pfade, sprache: hash.get("sprache") });
  window.bauablauf = kern;  // for the console and for scripted layouts
  tippsStarten(kern);
  document.documentElement.lang = kern.sprache;
  // another language: build the page again (the working state is kept in the browser)
  kern.on("sprache", (s) => {
    const neu = new URLSearchParams(location.hash.slice(1)); neu.set("sprache", s); neu.delete("t");
    location.hash = neu.toString(); location.reload();
  });
  const merken = (layout, thema) => { try { localStorage.setItem("bauablauf-studio:layout", JSON.stringify({ layout, thema })); } catch { /* private mode */ } };
  const wahl = (() => { try { return JSON.parse(localStorage.getItem("bauablauf-studio:layout")) || null; } catch { return null; } })();
  const app = document.getElementById("app");
  let gebaut = null;
  /** neu laden: so läuft keine alte 3D-Ansicht im Hintergrund weiter */
  const neuLaden = (layout, thema, extra = {}) => {
    if (layout) merken(layout, thema);
    location.hash = hashMit({ layout: null, thema: null, schritt: null, t: null, gestalten: null, ...extra }); location.reload();
  };
  const bauen = (layout, thema) => {
    const L = layouts()[layout];
    if (!L) return waehlen(undefined, thema);
    document.documentElement.dataset.theme = document.documentElement.dataset.themaWahl = thema;
    merken(layout, thema);
    app.innerHTML = "";
    gebaut = baueLayout(app, kern, () => waehlen(layout, thema), zusammensetzen(L.datei).beschreibung);
    if (hash.get("t")) kern.setzeZeit(+hash.get("t") * kern.plan.arbeitstage);
    if (hash.get("gestalten")) gestalten(layout, thema);
  };
  /** Gestalter: ein eigenes Layout bearbeiten (ein eingebautes wird vorher kopiert); Vorschau live */
  function gestalten(layout, thema) {
    let L = layouts()[layout], id = layout;
    if (!L.eigen) {
      id = `eigen-${Date.now().toString(36)}`;
      const datei = { ...JSON.parse(JSON.stringify(L.datei)), name: t("layout.kopie", L.name) };
      delete datei.versteckt;
      eigeneSchreiben([...eigeneLesen(), { id, datei }]);
      merken(id, thema);
      try { history.replaceState(null, "", "#" + hashMit({ layout: id, gestalten: 1 })); } catch { /* file:// */ }
      L = layouts()[id];
    }
    oeffneGestalter({ kern, datei: L.datei,
      vorschau(datei) {
        const seite = gebaut?.seite;
        gebaut?.abbauen();
        gebaut = baueLayout(app, kern, () => {}, zusammensetzen(datei).beschreibung, { start: seite });
      },
      speichern(datei) { eigeneSchreiben(eigeneLesen().map((x) => (x.id === id ? { id, datei } : x))); },
      schliessen() { neuLaden(id, thema); },
    });
  }
  function waehlen(aktuell = "stapel", thema = "hell") {
    if (gebaut) return neuLaden(null, thema, { wahl: 1 });  // the chooser without a running layout behind it
    document.documentElement.dataset.layout = "wahl";
    const alle = layouts(), haus = hausLesen();
    if (!alle[aktuell] || alle[aktuell].versteckt) aktuell = "stapel";
    app.innerHTML = `<div class="wahl"><div class="wahl-karte">
      <div class="wahl-marke">Bauablauf-Studio <span class="wahl-sprache"></span></div>
      <h1>${t("wahl.frage")}</h1>
      <p>${t("wahl.text")}</p>
      <div class="wahl-raster">${Object.entries(alle).filter(([, l]) => !l.versteckt).map(([k, l]) => `<button class="wahl-layout${k === aktuell ? " an" : ""}${l.eigen ? " eigen" : ""}" data-layout-karte="${esc(k)}">
        <span class="wahl-mini ${esc(l.datei.rahmen)}">${MINIATUR[l.datei.rahmen] || ""}</span><b>${esc(l.name)}</b><span>${esc(l.text)}</span>
        ${l.eigen ? `<span class="wahl-weg" role="button" tabindex="0" title="${esc(t("wahl.loeschen"))}">×</span>` : ""}</button>`).join("")}</div>
      <div class="wahl-fuss"><span>${t("wahl.thema")}</span><button class="wahl-thema${thema === "hell" ? " an" : ""}" data-t="hell">${t("wahl.hell")}</button>
        <button class="wahl-thema${thema === "dunkel" ? " an" : ""}" data-t="dunkel">${t("wahl.dunkel")}</button>
        <span class="wahl-eigen"><label class="link wahl-datei" tabindex="0">${t("wahl.dateiOeffnen")}<input type="file" accept=".json" hidden></label>
        <button class="wahl-gestalten" title="${esc(t("wahl.gestaltenTitel"))}">${t("wahl.gestalten")}</button></span>
        <button class="primaer wahl-los">${t("wahl.oeffnen")}</button></div>
      <p class="wahl-meldung" role="status"></p>
      ${haus ? `<p class="wahl-haus">${t("wahl.haus", esc(haus.name || t("wahl.hausOhneName")))} <button class="link wahl-haus-weg">${t("wahl.hausWeg")}</button></p>` : ""}
    </div></div>`;
    montiereSprache(app.querySelector(".wahl-sprache"), kern);
    let l = aktuell, th = thema;
    app.querySelectorAll(".wahl-layout").forEach((x) => { x.onclick = (e) => {
      if (e.target.closest(".wahl-weg")) {
        if (confirm(t("wahl.loeschenFrage", alle[x.dataset.layoutKarte].name))) {
          eigeneSchreiben(eigeneLesen().filter((y) => y.id !== x.dataset.layoutKarte)); waehlen(aktuell === x.dataset.layoutKarte ? "stapel" : aktuell, th);
        }
        return;
      }
      l = x.dataset.layoutKarte; app.querySelectorAll(".wahl-layout").forEach((y) => y.classList.toggle("an", y === x));
    }; });
    app.querySelectorAll(".wahl-thema").forEach((x) => { x.onclick = () => { th = x.dataset.t; app.querySelectorAll(".wahl-thema").forEach((y) => y.classList.toggle("an", y === x)); }; });
    app.querySelector(".wahl-los").onclick = () => bauen(l, th);
    app.querySelector(".wahl-gestalten").onclick = () => { hash.set("gestalten", 1); bauen(l, th); };
    const hausWeg = app.querySelector(".wahl-haus-weg");
    if (hausWeg) hausWeg.onclick = () => { hausSchreiben(null); waehlen(l, th); };
    const datei = app.querySelector(".wahl-datei input");
    app.querySelector(".wahl-datei").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); datei.click(); } };
    datei.onchange = async () => {
      const f = datei.files[0]; if (!f) return;
      try {
        const text = await f.text();
        if (dateiFormat(text) === "studio-gestaltung") {
          const g = gestaltungLesen(text);
          hausSchreiben({ name: g.name || f.name.replace(/(\.studio-gestaltung)?\.json$/, ""), gestaltung: g.gestaltung });
          waehlen(l, th);
          app.querySelector(".wahl-meldung").textContent = t("wahl.hausGelesen", f.name, g.hinweise.length);
          return;
        }
        const r = layoutLesen(text);
        const id = `eigen-${Date.now().toString(36)}`;
        eigeneSchreiben([...eigeneLesen(), { id, datei: { ...r.datei, name: r.datei.name || f.name.replace(/(\.bauablauf-layout)?\.json$/, "") } }]);
        waehlen(id, th);
        app.querySelector(".wahl-meldung").textContent = t("wahl.gelesen", f.name, r.hinweise.length);
      } catch (err) { app.querySelector(".wahl-meldung").textContent = err.schluessel ? t(err.schluessel) : err.message; }
    };
  }
  // technische Namen von Bereichen und Bausteinen: Alt+T oder #technisch=1 (auch im Gestalter)
  addEventListener("keydown", (e) => { if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === "t") { e.preventDefault(); technischeNamen(); } });
  if (hash.get("technisch") || technischGemerkt()) queueMicrotask(() => technischeNamen(true));
  const vorgabe = hash.get("layout");
  if (hash.get("wahl")) { try { history.replaceState(null, "", "#" + hashMit({ wahl: null })); } catch { /* file:// */ } waehlen(wahl?.layout, wahl?.thema); }
  else if (vorgabe && layouts()[vorgabe]) bauen(vorgabe, hash.get("thema") || wahl?.thema || "hell");
  else if (wahl && layouts()[wahl.layout]) bauen(wahl.layout, wahl.thema);
  else waehlen();
  return kern;
}
