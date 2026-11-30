// Layout-Gestalter: eine Seitenleiste, die eine Belegung (bauablauf-layout/1) bearbeitet. Rahmen
// (auch ein eigenes Raster), Fahrplan (Stationen und Stil), Gestaltung (Palette, Form, Farbe, Schrift,
// Größe, Maße; laden und weitergeben als studio-gestaltung/1) und je Bereich eine Liste der Bausteine (↑ ↓, in einen anderen Bereich, entfernen,
// hinzufügen). Jede Änderung baut das Layout dahinter neu (Vorschau); was nirgends sitzt, fängt
// zusammensetzen() unter „Weitere“ auf, und die Leiste sagt es. „Technische Namen“ (auch Alt+T)
// zeigt die Namen der Bereiche und Bausteine, wie sie in der Datei stehen, in der Leiste und als
// Schilder über dem Layout.
//
//   oeffneGestalter({ kern, datei, vorschau(datei), speichern(datei), schliessen() })
//   technischeNamen(an?)   ein/aus (ohne Wert: umschalten), gemerkt im Browser

import { BAUSTEINE, PLAETZE, RAHMEN, EINGEBAUT, SEITEN, MASSE, SCHRIFTEN, PALETTEN, FORMEN, blaetter, eintrag, rahmenVon, rasterPruefen,
         zusammensetzen, layoutText, gestaltungLesen, gestaltungText } from "./layout-beschreibungen.js";
import { t } from "./texte.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const kopie = (x) => JSON.parse(JSON.stringify(x));
const STILE = ["punkte", "nummern", "pillen", "liste"];
const ALS = ["", "kasten", "fach", "klappe"];

// ---- technische Namen ----------------------------------------------------------------------------------
const MERKER = "bauablauf-studio:technisch";
let technischAn = false, schicht = null, takt = null;
/** war „technische Namen“ beim letzten Mal an? */
export const technischGemerkt = () => { try { return localStorage.getItem(MERKER) === "1"; } catch { return false; } };
export const technischIst = () => technischAn;

/** Rechteck eines Elements; bei display:contents das der Kinder zusammen (oder null). */
function rechteck(el) {
  const r = el.getBoundingClientRect();
  if (r.width || r.height) return r;
  const rs = [...el.children].map(rechteck).filter(Boolean);
  if (!rs.length) return null;
  const l = Math.min(...rs.map((x) => x.left)), o = Math.min(...rs.map((x) => x.top));
  return { left: l, top: o, width: Math.max(...rs.map((x) => x.right)) - l, height: Math.max(...rs.map((x) => x.bottom)) - o,
    right: Math.max(...rs.map((x) => x.right)), bottom: Math.max(...rs.map((x) => x.bottom)) };
}
function schilder() {
  const app = document.getElementById("app");
  if (!schicht || !app) return;
  const kasten = (el, name, klasse) => {
    const r = rechteck(el);
    if (!r || r.width < 2 || r.height < 2) return "";
    return `<div class="${klasse}" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px"><span>${esc(name)}</span></div>`;
  };
  schicht.innerHTML = [...app.querySelectorAll("[data-blatt]")].map((el) => kasten(el, el.dataset.bereich, "bl")).join("")
    + [...app.querySelectorAll("[data-baustein]")].map((el) => kasten(el, el.dataset.baustein, "bs")).join("");
}
export function technischeNamen(an = !technischAn) {
  technischAn = an;
  try { localStorage.setItem(MERKER, an ? "1" : "0"); } catch { /* private mode */ }
  document.documentElement.classList.toggle("technisch", an);
  clearInterval(takt);
  if (an) {
    if (!schicht) { schicht = document.createElement("div"); schicht.id = "technisch"; schicht.setAttribute("aria-hidden", "true"); document.body.append(schicht); }
    schilder(); takt = setInterval(schilder, 400);
  } else { schicht?.remove(); schicht = null; }
  document.dispatchEvent(new CustomEvent("technisch", { detail: an }));
}

/** verborgene Bereiche eines Rahmens (Ziele für einen Umschalter) */
const verborgene = (datei) => {
  const r = [];
  const gehe = (l) => l.forEach((x) => { if (x.verborgen) r.push(x.bereich); if (x.bereiche) gehe(x.bereiche); });
  gehe(rahmenVon(datei).bauplan);
  return r;
};

// ---- der Gestalter ------------------------------------------------------------------------------------
export function oeffneGestalter({ kern, datei, vorschau, speichern, schliessen }) {
  let d = kopie(datei);
  d.bereiche ||= {};
  d.fahrplan = { stationen: [], stil: "pillen", text: "ti", kennzahl: true, ...(d.fahrplan || {}) };
  let gespeichert = true, zeit = null, meldung = "", rasterFehler = "";
  const el = document.createElement("aside");
  el.id = "gestalter"; el.className = "ge"; el.setAttribute("aria-label", t("ge.titel"));
  document.body.append(el);
  document.body.classList.add("ge-offen");
  // Namen: freundlich, mit „technischen Namen“ dazu die Id aus der Datei
  const mitId = (name, id) => (technischAn ? `${esc(name)} <code>${esc(id)}</code>` : esc(name));
  const bsName = (id) => t(`bs.${id}`);
  const blName = (bl) => { const n = t(`ber.${bl}`); return n === `ber.${bl}` ? bl : n; };

  const geaendert = ({ neu = true } = {}) => {
    gespeichert = false; meldung = "";
    zeichnen();
    if (neu) { clearTimeout(zeit); zeit = setTimeout(() => vorschau(kopie(d)), 120); }
  };

  function gestaltungHtml() {
    const g = d.gestaltung || {}, rahmen = rahmenVon(d).id;
    const masse = MASSE.filter((m) => !m.rahmen || m.rahmen === rahmen);
    const wahl = (a, werte, text) => `<select data-a="${a}"><option value="">${t("ge.wieRahmen")}</option>${werte.map((w) =>
      `<option value="${w}" ${g[a] === w ? "selected" : ""}>${esc(t(text + w))}${technischAn ? ` · ${w}` : ""}</option>`).join("")}</select>`;
    return `<h3>${t("ge.gestaltung")}</h3>
      <label class="pn-feld">${mitId(t("ge.palette"), "palette")} ${wahl("palette", Object.keys(PALETTEN), "ge.palette.")}</label>
      <label class="pn-feld">${mitId(t("ge.form"), "form")} ${wahl("form", FORMEN, "ge.form.")}</label>
      <label class="pn-feld">${t("ge.akzent")} <span><input type="checkbox" data-a="akzent-an" ${g.akzent ? "checked" : ""} title="${esc(t("ge.eigenerWert"))}">
        <input type="color" data-a="akzent" value="${esc(g.akzent || "#2f5d8c")}" ${g.akzent ? "" : "disabled"}></span></label>
      <label class="pn-feld">${t("ge.schrift")} <select data-a="schrift"><option value="">${t("ge.wieRahmen")}</option>${Object.keys(SCHRIFTEN).map((s) =>
        `<option value="${s}" ${g.schrift === s ? "selected" : ""}>${t("ge.schrift." + s)}</option>`).join("")}</select></label>
      <label class="pn-feld">${t("ge.groesse")} <span><input type="range" min="12" max="18" step="1" data-a="groesse" value="${g.groesse || 14}"> <b>${g.groesse ? g.groesse + " px" : t("ge.wieRahmen")}</b></span></label>
      ${masse.map((m) => { const v = g.masse?.[m.id];
        return `<label class="pn-feld ge-mass">${mitId(t("ge.mass." + m.id), m.id)} <span><input type="range" min="${m.min}" max="${m.max}" step="${m.schritt || 1}" data-a="mass" data-m="${m.id}" value="${v ?? m.vorgabe}">
          <b>${v != null ? `${v} ${m.einheit}` : t("ge.wieRahmen")}</b>${v != null ? `<button class="pn-weg" data-a="mass-weg" data-m="${m.id}" title="${esc(t("ge.zuruecksetzen"))}">↺</button>` : ""}</span></label>`; }).join("")}
      <div class="pn-knoepfe"><label class="ge-knopf" tabindex="0" title="${esc(t("ge.gestaltungLadenTitel"))}">${t("ge.gestaltungLaden")}<input type="file" accept=".json" data-a="gestaltung-laden" hidden></label>
        <button data-a="gestaltung-datei" title="${esc(t("ge.gestaltungDateiTitel"))}">${t("ge.gestaltungDatei")}</button>
        ${g && Object.keys(g).length ? `<button data-a="gestaltung-weg">${t("ge.gestaltungWeg")}</button>` : ""}</div>`;
  }

  function rasterHtml() {
    if (d.rahmen !== "raster") return "";
    const r = rahmenVon(d).raster;
    return `<h3>${t("ge.raster")}</h3>
      <p class="pn-hinweis">${t("ge.rasterHinweis")}</p>
      <label class="pn-feld">${t("ge.spalten")} <input data-a="r-spalten" value="${esc(r.spalten)}"></label>
      <label class="pn-feld">${t("ge.zeilen")} <input data-a="r-zeilen" value="${esc(r.zeilen)}"></label>
      <label class="ge-block">${t("ge.rasterBereiche")}<textarea data-a="r-bereiche" rows="${Math.max(3, r.bereiche.length + 1)}" spellcheck="false">${esc((d.raster?.bereiche || r.bereiche).join("\n"))}</textarea></label>
      ${rasterFehler ? `<p class="ge-warnung ge-status">${esc(rasterFehler)}</p>` : ""}`;
  }

  function zeichnen() {
    const { aufgefangen, hinweise } = zusammensetzen(d);
    const namen = blaetter(d.rahmen, d);
    for (const n of namen) d.bereiche[n] ||= [];
    const platziert = new Set(namen.flatMap((n) => d.bereiche[n]).map((e) => eintrag(e).b));
    const frei = [...PLAETZE, ...Object.keys(BAUSTEINE)].filter((id) => !((BAUSTEINE[id]?.einmal || PLAETZE.includes(id)) && platziert.has(id))
      && !(id === "umschalter" && !verborgene(d).length));
    const nav = d.fahrplan;
    const seitenReihe = [...nav.stationen.filter((s) => SEITEN[s]), ...Object.keys(SEITEN).filter((s) => !nav.stationen.includes(s))];

    const zusatz = (x, bl, i) => {
      const def = BAUSTEINE[x.b];
      if (def?.einmal && def.titel)
        return `<select data-a="als" data-bl="${esc(bl)}" data-i="${i}" title="${esc(t("ge.als"))}">${ALS.map((a) => `<option value="${a}" ${(x.als || "") === a ? "selected" : ""}>${t("ge.als." + (a || "ohne"))}</option>`).join("")}</select>`;
      if (x.b === "springe")
        return `<select data-a="seite" data-bl="${esc(bl)}" data-i="${i}">${Object.keys(SEITEN).map((s) => `<option value="${s}" ${x.seite === s ? "selected" : ""}>${esc(t("ti." + s))}</option>`).join("")}</select>`;
      if (x.b === "umschalter")
        return `<select data-a="ziel" data-bl="${esc(bl)}" data-i="${i}">${verborgene(d).map((v) => `<option value="${esc(v)}" ${x.ziel === v ? "selected" : ""}>${esc(blName(v))}</option>`).join("")}</select>`;
      return "";
    };
    const zeile = (bl, e, i, n) => {
      const x = eintrag(e);
      return `<li><span class="ge-name">${mitId(bsName(x.b), x.b)}</span>${zusatz(x, bl, i)}
        <span class="ge-knoepfe"><button data-a="hoch" data-bl="${esc(bl)}" data-i="${i}" ${i ? "" : "disabled"} title="${esc(t("ge.hoch"))}">↑</button><button data-a="runter" data-bl="${esc(bl)}" data-i="${i}" ${i < n - 1 ? "" : "disabled"} title="${esc(t("ge.runter"))}">↓</button>
        <select data-a="nach" data-bl="${esc(bl)}" data-i="${i}" title="${esc(t("ge.nach"))}"><option value="">→</option>${namen.filter((m) => m !== bl).map((m) => `<option value="${esc(m)}">${esc(blName(m))}</option>`).join("")}</select>
        <button data-a="weg" data-bl="${esc(bl)}" data-i="${i}" title="${esc(t("ge.weg"))}">×</button></span></li>`;
    };

    const offen = [...el.querySelectorAll("details[data-teil]")].reduce((o, x) => ({ ...o, [x.dataset.teil]: x.open }), {});
    const teil = (id, titel, inhalt, vorgabe = true) => `<details data-teil="${id}" ${(offen[id] ?? vorgabe) ? "open" : ""}><summary><h3>${titel}</h3></summary>${inhalt}</details>`;
    el.innerHTML = `
      <header class="ge-kopf"><b>${t("ge.titel")}</b>
        <label class="ge-technisch" title="${esc(t("ge.technischTitel"))}"><input type="checkbox" data-a="technisch" ${technischAn ? "checked" : ""}> ${t("ge.technisch")}</label>
        <button class="link" data-a="schliessen">${t("ge.schliessen")}</button></header>
      <div class="ge-inhalt">
        <label class="pn-feld">${t("ge.name")} <input class="ge-name-feld" value="${esc(d.name || "")}"></label>
        <label class="pn-feld">${t("ge.rahmen")} <select data-a="rahmen">${Object.keys(RAHMEN).map((r) => `<option value="${r}" ${d.rahmen === r ? "selected" : ""}>${esc(t(`layout.${r}.name`))}${technischAn ? ` · ${r}` : ""}</option>`).join("")}</select></label>
        <p class="pn-hinweis">${t("ge.rahmenHinweis")}</p>
        <div class="ge-status ${aufgefangen.length ? "ge-warnung" : "ge-gut"}" role="status">${aufgefangen.length
          ? t("ge.aufgefangen", aufgefangen.map((id) => (technischAn ? id : bsName(id))).join(", "))
          : t("ge.vollstaendig")}${hinweise.length ? `<br>${t("ge.hinweise", hinweise.map((h) => h.wert).join(", "))}` : ""}</div>
        ${rasterHtml()}
        ${teil("fahrplan", t("ge.fahrplan"), `
          <label class="pn-feld">${t("ge.stil")} <select data-a="stil">${STILE.map((s) => `<option value="${s}" ${nav.stil === s ? "selected" : ""}>${t("ge.stil." + s)}</option>`).join("")}</select></label>
          <label class="pn-feld">${t("ge.seitennamen")} <select data-a="text"><option value="ti" ${nav.text === "ti" ? "selected" : ""}>${esc(t("ti.terminplan"))}</option><option value="schritt" ${nav.text === "schritt" ? "selected" : ""}>${esc(t("schritt.terminplan"))}</option></select></label>
          <label><input type="checkbox" data-a="kennzahl" ${nav.kennzahl ? "checked" : ""}> ${t("ge.kennzahl")}</label>
          <ol class="ge-seiten">${seitenReihe.map((s) => { const an = nav.stationen.includes(s), i = nav.stationen.indexOf(s);
            return `<li class="${an ? "" : "ge-aus"}"><label><input type="checkbox" data-a="seite-an" data-s="${s}" ${an ? "checked" : ""}> ${mitId(t("ti." + s), s)}</label>
              ${an ? `<span class="ge-knoepfe"><button data-a="seite-hoch" data-s="${s}" ${i ? "" : "disabled"}>↑</button><button data-a="seite-runter" data-s="${s}" ${i < nav.stationen.length - 1 ? "" : "disabled"}>↓</button></span>` : ""}</li>`; }).join("")}</ol>`)}
        ${teil("gestaltung", t("ge.gestaltung"), gestaltungHtml().replace(/^<h3>.*?<\/h3>/s, ""), false)}
        ${teil("bereiche", t("ge.bereiche"), namen.map((bl) => { const liste = d.bereiche[bl];
          return `<section class="ge-bereich"><h4>${mitId(blName(bl), bl)}</h4><ol>${liste.map((e, i) => zeile(bl, e, i, liste.length)).join("")}</ol>
            <select data-a="dazu" data-bl="${esc(bl)}"><option value="">${t("ge.dazu")}</option>${frei.map((id) => `<option value="${id}">${esc(bsName(id))}${technischAn ? ` · ${id}` : ""}</option>`).join("")}</select></section>`; }).join(""))}
      </div>
      <footer class="ge-fuss"><button class="primaer" data-a="speichern">${t("ge.speichern")}</button><button data-a="datei">${t("ge.datei")}</button>
        <span class="ge-meldung" role="status">${esc(meldung)}</span></footer>`;
    el.querySelector(".ge-name-feld").oninput = (e) => { d.name = e.target.value; gespeichert = false; };
  }

  /** neues Raster aus den Feldern; Bausteine verschwundener Bereiche wandern in den ersten */
  function rasterUebernehmen() {
    const neu = { spalten: el.querySelector("[data-a=r-spalten]").value, zeilen: el.querySelector("[data-a=r-zeilen]").value,
      bereiche: el.querySelector("[data-a=r-bereiche]").value.split("\n").map((z) => z.trim()).filter(Boolean) };
    const p = rasterPruefen(neu);
    if (p.fehler) { rasterFehler = t("ge.rasterFehler." + p.fehler, p.wert); zeichnen(); return; }
    rasterFehler = "";
    const alt = blaetter("raster", d);
    d.raster = p.raster;
    const ziel = rahmenVon(d).vorgabe.weitere;
    for (const n of alt) if (!p.namen.includes(n)) { (d.bereiche[ziel] ||= []).push(...(d.bereiche[n] || [])); delete d.bereiche[n]; }
    geaendert();
  }

  const liste = (bl) => d.bereiche[bl];
  const g = () => (d.gestaltung ||= {});
  el.addEventListener("click", (e) => {
    const k = e.target.closest("button[data-a]"); if (!k) return;
    const { a, bl, s, m } = k.dataset, i = +k.dataset.i, nav = d.fahrplan;
    if (a === "hoch" || a === "runter") { const l = liste(bl), j = a === "hoch" ? i - 1 : i + 1; [l[i], l[j]] = [l[j], l[i]]; geaendert(); }
    else if (a === "weg") { liste(bl).splice(i, 1); geaendert(); }
    else if (a === "seite-hoch" || a === "seite-runter") {
      const l = nav.stationen, i2 = l.indexOf(s), j = a === "seite-hoch" ? i2 - 1 : i2 + 1; [l[i2], l[j]] = [l[j], l[i2]]; geaendert();
    }
    else if (a === "mass-weg") { delete g().masse?.[m]; geaendert(); }
    else if (a === "gestaltung-weg") { delete d.gestaltung; geaendert(); }
    else if (a === "speichern") { speichern(kopie(d)); gespeichert = true; meldung = t("ge.gespeichert"); zeichnen(); }
    else if (a === "gestaltung-datei") {
      const name = (d.name || "gestaltung").replace(/[^\p{L}\p{N}_-]+/gu, "_");
      kern.herunterladen(`${name}.studio-gestaltung.json`, gestaltungText(d.gestaltung, d.name || ""), "application/json");
    }
    else if (a === "datei") {
      const name = (d.name || "layout").replace(/[^\p{L}\p{N}_-]+/gu, "_");
      kern.herunterladen(`${name}.bauablauf-layout.json`, layoutText(d), "application/json");
    }
    else if (a === "schliessen") {
      if (!gespeichert && !confirm(t("ge.verwerfen"))) return;
      clearTimeout(zeit); document.removeEventListener("technisch", neuZeichnen);
      el.remove(); document.body.classList.remove("ge-offen"); schliessen();
    }
  });
  el.addEventListener("keydown", (e) => {
    const l = e.target.closest?.("label.ge-knopf");
    if (l && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); l.querySelector("input").click(); }
  });
  el.addEventListener("input", (e) => {
    const k = e.target.closest("[data-a]"); if (!k) return;
    const { a, m } = k.dataset;
    // beim Ziehen nur Wert und Vorschau, die Leiste erst beim Loslassen (change) neu
    if (a === "groesse") g().groesse = +k.value;
    else if (a === "mass") (g().masse ||= {})[m] = +k.value;
    else if (a === "akzent") g().akzent = k.value;
    else return;
    const b = k.parentElement.querySelector("b");
    if (b) b.textContent = a === "groesse" ? `${k.value} px` : `${k.value} ${MASSE.find((x) => x.id === m)?.einheit || ""}`;
    gespeichert = false; clearTimeout(zeit); zeit = setTimeout(() => vorschau(kopie(d)), 120);
  });
  el.addEventListener("change", (e) => {
    const k = e.target.closest("[data-a]"); if (!k || k.tagName === "BUTTON") return;
    const { a, bl, s } = k.dataset, i = +k.dataset.i, nav = d.fahrplan, v = k.value;
    if (a === "technisch") technischeNamen(k.checked);
    else if (a === "groesse" || a === "mass" || a === "akzent") geaendert();
    else if (a === "nach" && v) { const [x] = liste(bl).splice(i, 1); d.bereiche[v].push(x); geaendert(); }
    else if (a === "dazu" && v) {
      const neu = v === "springe" ? { b: "springe", seite: nav.stationen[0] || "terminplan" }
        : v === "umschalter" ? { b: "umschalter", ziel: verborgene(d)[0] } : v;
      liste(bl).push(neu); geaendert();
    }
    else if (a === "als" || a === "seite" || a === "ziel") {
      const x = { ...eintrag(liste(bl)[i]) };
      if (v) x[a] = v; else delete x[a];
      liste(bl)[i] = Object.keys(x).length === 1 ? x.b : x; geaendert();
    }
    else if (a === "rahmen") {
      // die Belegung des neuen Rahmens; Farbe, Schrift, Größe und allgemeine Maße bleiben
      const alt = d.gestaltung;
      d = { ...kopie(EINGEBAUT[v]), name: d.name }; delete d.versteckt;
      if (alt) { d.gestaltung = { ...alt }; if (alt.masse) d.gestaltung.masse = Object.fromEntries(Object.entries(alt.masse).filter(([id]) => !MASSE.find((x) => x.id === id)?.rahmen)); }
      geaendert();
    }
    else if (a === "r-spalten" || a === "r-zeilen" || a === "r-bereiche") rasterUebernehmen();
    else if (a === "akzent-an") { if (k.checked) g().akzent = el.querySelector("[data-a=akzent]").value; else delete g().akzent; geaendert(); }
    else if (a === "schrift" || a === "palette" || a === "form") { if (v) g()[a] = v; else delete g()[a]; geaendert(); }
    else if (a === "gestaltung-laden") {
      const f = k.files[0]; if (!f) return;
      f.text().then((text) => {
        let text2;
        try {
          // die gemeinsamen Teile ersetzen; die Maße des Layouts bleiben
          const r = gestaltungLesen(text), masse = d.gestaltung?.masse;
          d.gestaltung = { ...r.gestaltung, ...(masse ? { masse } : {}) };
          geaendert();
          text2 = t("ge.gestaltungGelesen", f.name, r.hinweise.length);
        } catch (err) { text2 = err.schluessel ? t(err.schluessel) : err.message; }
        meldung = text2; zeichnen();
      });
    }
    else if (a === "stil") { nav.stil = v; geaendert(); }
    else if (a === "text") { nav.text = v; geaendert(); }
    else if (a === "kennzahl") { nav.kennzahl = k.checked; geaendert(); }
    else if (a === "seite-an") { if (k.checked) nav.stationen.push(s); else nav.stationen = nav.stationen.filter((x) => x !== s); geaendert(); }
  });
  const neuZeichnen = () => zeichnen();
  document.addEventListener("technisch", neuZeichnen);
  zeichnen();
  return { get datei() { return kopie(d); } };
}
