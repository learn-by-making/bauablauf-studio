// Small panels that any layout can place: key figures, construction sections, crews, output
// rates, working calendar, scenarios, films, a compact trade timeline, the project file menu
// and the language switch. Each one only uses the core; texts come from kern.t (texte.js).

import { esc, datumLang } from "../tabelle.js";
import { symbol } from "../symbole.js";
import { istZwischenstand } from "../zwischenstand.js";

// a token's value; a name without a value gets the faint ink (no fixed colour)
const css = (v) => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue(v).trim() || s.getPropertyValue("--ink-faint").trim(); };
const datum = (kern, iso, format) => new Date(iso + "T00:00:00Z").toLocaleDateString(kern.locale(), { timeZone: "UTC", ...format });
const zahl = (kern, v) => v.toLocaleString(kern.locale());

/** Key figures of the current plan: duration, sections, tasks, critical tasks. */
export function montiereKennzahlen(wurzel, kern, { kompakt = false } = {}) {
  const t = kern.t;
  wurzel.classList.add("pn-kennzahlen");
  const zeichnen = () => {
    const p = kern.plan;
    if (!p) { wurzel.innerHTML = `<span class="pn-fehler">${esc(kern.fehler)}</span>`; return; }
    const w = [[t("kz.bauzeit"), `${datum(kern, p.start)} – ${datum(kern, p.ende)}`], [t("kz.wochen"), p.wochen], [t("kz.abschnitte"), p.abschnitte.length],
      [t("kz.vorgaenge"), p.vorgaenge.length], [t("kz.kritisch"), p.kritisch]];
    if (!kompakt) w.push([t("kz.bauteile"), kern.analyse.elemente.length]);
    // Soll-Ist: status date, end against the baseline, late tasks
    if (kern.zustand.statusdatum) w.push([t("kz.status"), datum(kern, kern.zustand.statusdatum)]);
    if (p.abwEnde != null) w.push([t("kz.abwEnde"), `${p.abwEnde > 0 ? "+" : ""}${p.abwEnde} ${t("tp.t")}`]);
    if (p.basisplan && p.verspaetet) w.push([t("kz.verspaetet"), p.verspaetet]);
    if (p.basisplan && p.verschoben) w.push([t("kz.verschoben"), p.verschoben]);
    wurzel.innerHTML = w.map(([k, v]) => `<span class="pn-zahl">${k} <b>${v}</b></span>`).join("");
  };
  kern.on("plan", zeichnen); kern.on("fehler", zeichnen); zeichnen();
}

/** Construction sections per building, cut lines, drawing, takt order, Gliederung, start date and the model check
 *  (elements with an uncertain assignment; a click selects them in 3D). */
export function montiereAbschnitte(wurzel, kern) {
  const A = kern.analyse, t = kern.t;
  wurzel.classList.add("pn-abschnitte");
  const unsicher = kern.unsicher();
  const zeichnen = () => {
    const z = kern.zustand;
    // Gliederung: only with a catalogue there is a choice
    const wahl = kern.gliederungen();
    const glHtml = kern.quelle === "eigen" && wahl.length > 1 ? `<p class="pn-hinweis pn-nurskizze">${t("ab.gliederung")}: ${t("q.nurSkizze")}</p>` : wahl.length < 2 ? "" : `<label class="pn-feld">${t("ab.gliederung")} <select class="pn-gliederung">${wahl.map((g) => `<option value="${g}">${t("ab.gl." + g)}</option>`).join("")}</select></label>
      <label class="pn-feld" ${kern.gliederung === "kg" ? "" : "hidden"}>${t("ab.kgEbene")} <select class="pn-kgebene"><option value="3">${t("ab.kg3")}</option><option value="2">${t("ab.kg2")}</option></select></label>
      <p class="pn-hinweis">${t("ab.glHinweis")}</p>`;
    // the model check itself is in the window Hinweise; here only a pointer to it
    const n = unsicher.reduce((s, g) => s + g.elemente.length, 0);
    const pruefHtml = `<p class="pn-hinweis pn-verweis">${n ? t("mp.titel", zahl(kern, n)) : t("mp.keine")} <button class="link" data-fenster="hinweise">${t("fe.hinweise")} →</button></p>`;
    wurzel.innerHTML = A.gebaeude.map((gb) => {
      const id = z.optionen[gb.gebaeude];
      const opts = gb.optionen.map((o) => {
        const art = o.art === "viertel" ? t("ab.viertel") : t("ab.anzahl", o.k);
        return `<option value="${o.id}" ${o.id === id ? "selected" : ""}>${o.id === gb.empfohlen ? "★ " : ""}${art} · ${t("ab.geschnitten", o.geschnitten_je_geschoss ?? o.geschnitten)}</option>`;
      }).join("");
      const r = kern.rasterVon(gb.gebaeude);
      return `<div class="pn-gebaeude" data-gb="${esc(gb.gebaeude)}"><b>${esc(gb.gebaeude)}</b> <span class="pn-hinweis">${zahl(kern, gb.flaeche)} m²</span>
        <select class="pn-option">${opts}<option value="manuell" ${id === "manuell" ? "selected" : ""}>${t("ab.eigene")}</option></select>
        <div class="pn-hinweis">${t("ab.schnitt")} x: ${r.x.map((v) => zahl(kern, v)).join(" · ") || "–"} m · y: ${r.y.map((v) => zahl(kern, v)).join(" · ") || "–"} m</div></div>`;
    }).join("") + `
      <button class="pn-zeichnen">${t("ab.zeichnen")}</button>
      <label class="pn-feld">${t("ab.reihenfolge")} <select class="pn-reihenfolge"><option value="geschossweise">${t("ab.geschossweise")}</option><option value="abschnittsweise">${t("ab.abschnittsweise")}</option></select></label>
      ${glHtml}
      <label class="pn-feld">${t("ab.baubeginn")} <input type="date" class="pn-start" value="${z.start}"></label>
      <p class="pn-hinweis">${t("ab.hinweis")}</p>${pruefHtml}`;
    wurzel.querySelector(".pn-reihenfolge").value = z.reihenfolge;
    const gl = wurzel.querySelector(".pn-gliederung");
    if (gl) {
      gl.value = kern.gliederung;
      gl.onchange = () => { const r = kern.setzeGliederung(gl.value); if (r.warnung) hinweis(r.warnung); };
      const eb = wurzel.querySelector(".pn-kgebene");
      eb.value = String(z.kgEbene);
      eb.onchange = () => { const r = kern.setzeGliederung("kg", +eb.value); if (r.warnung) hinweis(r.warnung); };
    }
    wurzel.querySelector("[data-fenster]").onclick = () => kern.dienste.fenster?.oeffnen("hinweise");
    wurzel.querySelectorAll(".pn-option").forEach((s) => {
      s.onchange = () => {
        const gb = s.closest("[data-gb]").dataset.gb;
        if (s.value === "manuell") { kern.setzeRaster(gb, kern.rasterVon(gb)); kern.dienste.zeichnen?.starten(); }
        else kern.setzeAbschnittOption(gb, s.value);
      };
    });
    wurzel.querySelector(".pn-zeichnen").onclick = () => kern.dienste.zeichnen?.starten();
    wurzel.querySelector(".pn-zeichnen").disabled = !kern.dienste.zeichnen;
    wurzel.querySelector(".pn-reihenfolge").onchange = (e) => kern.setzeReihenfolge(e.target.value);
    wurzel.querySelector(".pn-start").onchange = (e) => kern.setzeStart(e.target.value);
  };
  kern.on("plan", zeichnen); kern.on("ansichten", zeichnen); zeichnen();
}

/** Model check: elements whose trade or task was guessed with low or medium certainty; a click selects them. */
export function montiereModellpruefung(wurzel, kern) {
  const t = kern.t, unsicher = kern.unsicher();
  wurzel.classList.add("pn-modellpruefung");
  const n = unsicher.reduce((s, g) => s + g.elemente.length, 0);
  wurzel.innerHTML = !n ? `<p class="pn-hinweis">${t("mp.keine")}</p>` : `<p class="pn-hinweis">${t("mp.titel", zahl(kern, n))}. ${t("mp.waehlen")}</p>
    ${unsicher.map((g, i) => `<button class="pn-pruef-zeile" data-i="${i}" title="${esc([g.ve, g.grund].filter(Boolean).join(" · "))}">
      <span class="pn-pruef-${g.sicherheit}">${esc(t("mp." + g.sicherheit) || g.sicherheit)}</span> ${esc(t("mp.zeile", zahl(kern, g.elemente.length), g.typ))}</button>`).join("")}`;
  wurzel.querySelectorAll(".pn-pruef-zeile").forEach((b) => {
    b.onclick = () => kern.waehle({ elemente: unsicher[+b.dataset.i].elemente, quelle: "modellpruefung" });
  });
}

/** Properties of the selection: the chosen element (class, name, storey, section, task) and the chosen
 *  task (name, trade, storey, section, start, finish, duration, float). Labels right, values left on
 *  grey: the values are set by the model and the plan, they are changed where they come from. */
export function montiereEigenschaften(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("eg");
  const datum = (iso) => datumLang({ kern }, iso);
  const zeilen = (paare) => `<div class="eg-werte">${paare.filter(([, w]) => w !== undefined).map(([k, w]) =>
    `<span class="eg-k">${t(k)}</span><span class="eg-w" title="${esc(w)}">${esc(w)}</span>`).join("")}</div>`;
  const kopf = (k, i, n) => `<div class="eg-typ">${t(k)}${n > 1 ? ` <small>${t("eg.vonN", i, n)}</small>` : ""}</div>`;
  const vorgang = (s) => kern.plan?.vorgaenge.find((v) => v.schluessel === s);
  const zeichnen = () => {
    const a = kern.auswahl;
    const ids = [...(a.direkt?.size ? a.direkt : a.elemente || [])];
    const el = ids.length ? kern.analyse.elemente.find((e) => e.id === ids[0]) : null;
    const vs = [...(a.vorgaenge || [])].map(vorgang).filter(Boolean);
    let html = "";
    if (el && (a.direkt?.size || a.quelle !== "terminplan")) {
      const zu = kern.plan?.vorgaenge.filter((v) => v.elemente.includes(el.id)) || [];  // also the pieces of a split element
      html += kopf("eg.bauteil", 1, ids.length) + zeilen([["eg.klasse", el.klasse], ["eg.name", el.name || ""], ["eg.geschoss", el.geschoss || ""],
        ["eg.abschnitt", [...new Set(zu.map((v) => v.abschnitt))].join(", ")], ["eg.vorgang", zu.map((v) => v.name).join(", ")]]);
    }
    if (vs.length) {
      const v = vs[0];
      html += kopf("eg.vorgangTitel", 1, vs.length) + zeilen([["eg.name", v.name], ["eg.gewerk", v.gewerk || ""], ["eg.geschoss", v.geschoss || ""],
        ["eg.abschnitt", v.abschnitt || ""], ["eg.anfang", datum(v.start)], ["eg.ende", datum(v.ende)],
        ["eg.dauer", `${zahl(kern, v.dauerAktuell ?? v.dauer)} ${t("eg.at")}`], ["eg.puffer", v.puffer == null ? "" : `${zahl(kern, v.puffer)} ${t("eg.at")}`]]);
    }
    wurzel.innerHTML = html || `<p class="pn-hinweis">${t("eg.leer")}</p>`;
  };
  kern.on("auswahl", zeichnen); kern.on("plan", zeichnen); zeichnen();
}

/** Model outline: building › storeys › sections, as a tree. A click on a row selects its elements
 *  (3D, properties); ▸/▾ folds a branch. Sections come from the tasks of the storey. */
export function montiereGliederung(wurzel, kern) {
  const A = kern.analyse, t = kern.t;
  wurzel.classList.add("gl");
  const zu = new Set();
  let gewaehlt = null, knoten = [];
  const kurz = (name, gebaeude) => name.startsWith(gebaeude) && name.length > gebaeude.length ? name.slice(gebaeude.length).trim() : name;
  const sammeln = () => {
    const p = kern.plan, r = [];
    for (const gb of A.gebaeude) {
      const els = A.elemente.filter((e) => e.gebaeude === gb.gebaeude);
      r.push({ id: gb.gebaeude, ebene: 0, name: gb.gebaeude, elemente: els.map((e) => e.id) });
      const geschosse = (A.geschosse || []).filter((g) => g.gebaeude === gb.gebaeude).sort((a, b) => a.hoehe - b.hoehe);
      for (const g of geschosse) {
        const id = `${gb.gebaeude}|${g.name}`;
        r.push({ id, ebene: 1, name: g.name, elemente: els.filter((e) => e.geschoss === g.name).map((e) => e.id), vater: gb.gebaeude });
        const ab = new Map();
        for (const v of p?.vorgaenge || []) {
          if (v.gebaeude !== gb.gebaeude || v.geschoss !== g.name || !v.abschnitt) continue;
          if (!ab.has(v.abschnitt)) ab.set(v.abschnitt, new Set());
          v.elemente.forEach((x) => ab.get(v.abschnitt).add(x));
        }
        for (const [name, s] of [...ab].sort((a, b) => a[0].localeCompare(b[0], "de", { numeric: true })))
          r.push({ id: `${id}|${name}`, ebene: 2, name: kurz(name, gb.gebaeude), elemente: [...s], vater: id });
      }
    }
    return r;
  };
  const sichtbar = (k) => { for (let v = k.vater; v; v = knoten.find((x) => x.id === v)?.vater) if (zu.has(v)) return false; return true; };
  const zeichnen = () => {
    knoten = sammeln();
    const hatKinder = new Set(knoten.map((k) => k.vater).filter(Boolean));
    wurzel.innerHTML = `<div class="gl-baum" role="tree">${knoten.filter(sichtbar).map((k) => `<div class="gl-zeile${k.id === gewaehlt ? " an" : ""}" role="treeitem" tabindex="0" data-id="${esc(k.id)}" aria-level="${k.ebene + 1}"${hatKinder.has(k.id) ? ` aria-expanded="${!zu.has(k.id)}"` : ""} style="padding-left:${4 + k.ebene * 14}px">
      <span class="gl-klapp">${hatKinder.has(k.id) ? symbol(zu.has(k.id) ? "zugeklappt" : "aufgeklappt") : ""}</span><span class="gl-name">${esc(k.name)}</span><span class="gl-zahl">${zahl(kern, k.elemente.length)}</span></div>`).join("")}</div>`;
    wurzel.querySelectorAll(".gl-zeile").forEach((z) => {
      const k = knoten.find((x) => x.id === z.dataset.id);
      z.onclick = (e) => {
        if (e.target.closest(".gl-klapp") && hatKinder.has(k.id)) { if (zu.has(k.id)) zu.delete(k.id); else zu.add(k.id); zeichnen(); return; }
        gewaehlt = k.id; kern.waehle({ elemente: k.elemente, quelle: "gliederung" });
      };
      // Enter/Space select; → opens, ← folds a branch (or goes to its parent)
      z.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); z.click(); return; }
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const auf = e.key === "ArrowRight", kind = hatKinder.has(k.id);
        if (kind && auf === zu.has(k.id)) { if (auf) zu.delete(k.id); else zu.add(k.id); zeichnen(); wurzel.querySelector(`[data-id="${CSS.escape(k.id)}"]`)?.focus(); }
        else if (!auf && k.vater) wurzel.querySelector(`[data-id="${CSS.escape(k.vater)}"]`)?.focus();
      };
    });
  };
  kern.on("plan", zeichnen);
  kern.on("auswahl", (a) => { if (a.quelle !== "gliederung" && gewaehlt) { gewaehlt = null; zeichnen(); } else if (a.quelle === "gliederung") zeichnen(); });
  zeichnen();
}

/** Open a project file chosen by the user (menu ☰ and the Ablage). */
export async function projektDateiOeffnen(kern, f) {
  const t = kern.t;
  try {
    const text = await f.text();
    let r = kern.projektOeffnen(text, { datei: f.name });
    if (!r.geoeffnet && r.abweichungen?.length && !r.fehler) {
      if (!confirm(`${t("pj.anderesModell")}\n\n• ${r.abweichungen.join("\n• ")}\n\n${t("pj.trotzdem")}`)) return;
      r = kern.projektOeffnen(text, { trotzdem: true, datei: f.name });
    }
    if (r.geoeffnet) { hinweis(t("pj.geoeffnet", f.name, r.szenarien)); kern.melde("datei", { name: f.name, art: "geoeffnet" }); }
    else hinweis(r.fehler || t("pj.nichtGeoeffnet"), true);
  } catch (err) { hinweis(err.message, true); }
}

/** Ablage: the files the app knows in this session: the model (IFC), the project file (opened or
 *  saved), the last Zwischenstand and the last exports. A browser page cannot see the file system, so it only shows them;
 *  open and save go through the browser's dialogs. */
export function montiereAblage(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("ablage");
  let projekt = null, zwischenstand = null;
  const exporte = [];
  const uhr = (d) => d.toLocaleTimeString(kern.locale(), { hour: "2-digit", minute: "2-digit" });
  const zeile = (sym, name, status) => `<div class="ablage-zeile"><span class="ablage-sym">${sym}</span><span class="ablage-name" title="${esc(name)}">${esc(name)}</span><span class="ablage-status">${esc(status)}</span></div>`;
  const zeichnen = () => {
    wurzel.innerHTML = `<div class="ablage-gruppe">${t("ag.modell")}</div>${zeile("◇", kern.modell.ifc || kern.modell.projekt, t("ag.imProgramm"))}
      <div class="ablage-gruppe">${t("ag.projekt")}</div>${projekt ? zeile("▭", projekt.name, t(`ag.${projekt.art}`, uhr(projekt.zeit))) : `<p class="pn-hinweis">${t("ag.keinProjekt")}</p>`}
      ${zwischenstand || kern.zwischenstand ? `<div class="ablage-gruppe">${t("ag.zwischenstand")}</div>${zwischenstand ? zeile("▭", zwischenstand.name, t("ag.gespeichert", uhr(zwischenstand.zeit)))
        : `<p class="pn-hinweis">${t("ag.zwischenstandNr", String(kern.zwischenstand).padStart(2, "0"))}</p>`}` : ""}
      <div class="ablage-gruppe">${t("ag.exporte")}</div>${exporte.length ? exporte.map((x) => zeile("↓", x.name, uhr(x.zeit))).join("") : `<p class="pn-hinweis">${t("ag.keineExporte")}</p>`}
      <div class="ablage-knoepfe"><label class="ablage-oeffnen" tabindex="0" role="button" title="${esc(t("pj.oeffnenTitel"))}">${t("pj.oeffnen")} …<input type="file" accept=".json,.bauablauf.json,application/json" hidden></label>
      <button class="primaer ablage-speichern" title="${esc(t("pj.speichernTitel"))}">${t("pj.speichern")}</button></div>
      <p class="pn-hinweis">${t("ag.hinweis")}</p>`;
    const datei = wurzel.querySelector("input");
    wurzel.querySelector(".ablage-oeffnen").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); datei.click(); } };
    datei.onchange = async () => { const f = datei.files[0]; if (f) await projektDateiOeffnen(kern, f); datei.value = ""; };
    wurzel.querySelector(".ablage-speichern").onclick = () => kern.projektSpeichern();
  };
  kern.on("projekt", (e) => { if (e.art === "geoeffnet") { zwischenstand = null; zeichnen(); } });
  kern.on("datei", (d) => {
    if (d.art !== "geoeffnet" && istZwischenstand(d.name)) zwischenstand = { name: d.name, zeit: new Date() };
    else if (d.art === "geoeffnet" || /\.bauablauf\.json$/i.test(d.name)) projekt = { name: d.name, art: d.art === "geoeffnet" ? "geoeffnet" : "gespeichert", zeit: new Date() };
    else { exporte.unshift({ name: d.name, zeit: new Date() }); exporte.splice(8); }
    zeichnen();
  });
  zeichnen();
}

/** Crews per trade, grouped like the trade groups. */
export function montiereKolonnen(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-kolonnen");
  const zeichnen = () => {
    if (!kern.plan) return;
    if (kern.quelle === "eigen") { wurzel.innerHTML = `<p class="pn-hinweis pn-nurskizze">${t("q.nurSkizze")}</p>`; return; }  // belongs to the sketch
    let gruppe = "", html = "";
    for (const g of kern.gewerkListe()) {
      if (g.gruppe !== gruppe) { gruppe = g.gruppe; html += `<div class="pn-gruppe">${esc(gruppe)}</div>`; }
      html += `<label class="pn-feld">${esc(g.name)} <input type="number" min="1" max="8" value="${kern.zustand.kolonnen[g.name] || 1}" data-g="${esc(g.name)}"></label>`;
    }
    wurzel.innerHTML = html + `<p class="pn-hinweis">${t("kol.hinweis")}</p>`;
    wurzel.querySelectorAll("input").forEach((i) => { i.onchange = () => kern.setzeKolonnen(i.dataset.g, +i.value); });
  };
  kern.on("plan", () => { if (!wurzel.contains(document.activeElement)) zeichnen(); }); zeichnen();
}

/** Output rates per trade and unit (Leistungswerte): value, default and reset. */
export function montiereLeistung(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-leistung");
  const zeichnen = () => {
    if (!kern.plan) return;
    if (kern.quelle === "eigen") { wurzel.innerHTML = `<p class="pn-hinweis pn-nurskizze">${t("q.nurSkizze")}</p>`; return; }  // belongs to the sketch
    let gruppe = "", html = "", geaendert = 0;
    for (const g of kern.schrittListe()) {
      if (g.gruppe !== gruppe) { gruppe = g.gruppe; html += `<div class="pn-gruppe">${esc(gruppe)}</div>`; }
      const werte = kern.einheitenVon(g.name).map((e) => ({ e, ...kern.leistungVon(g.name, e) }));
      const eigen = werte.some((w) => w.geaendert);
      if (eigen) geaendert++;
      html += `<div class="pn-leistung-gewerk${eigen ? " pn-geaendert" : ""}"><div class="pn-leistung-kopf">${esc(g.name)}
        ${eigen ? `<button class="pn-weg pn-leistung-reset" data-g="${esc(g.name)}" title="${esc(t("lw.zuruecksetzen"))}">↺</button>` : ""}</div>
        ${werte.map((w) => `<label class="pn-feld pn-leistung-wert"><span class="pn-hinweis">${w.geaendert ? t("lw.vorgabe", zahl(kern, w.vorgabe)) : ""}</span>
          <span><input type="number" min="0.1" step="any" value="${w.wert}" data-g="${esc(g.name)}" data-e="${esc(w.e)}"> ${esc(t("lw.einheit", t.einheit(w.e)))}</span></label>`).join("")}</div>`;
    }
    wurzel.innerHTML = html + `<div class="pn-knoepfe"><button class="pn-leistung-alle" ${geaendert ? "" : "disabled"}>${t("lw.alle")}</button></div>
      <p class="pn-hinweis">${t("lw.hinweis")}</p>`;
    wurzel.querySelectorAll("input").forEach((i) => { i.onchange = () => kern.setzeLeistung(i.dataset.g, i.dataset.e, i.value === "" ? null : +i.value); });
    wurzel.querySelectorAll(".pn-leistung-reset").forEach((b) => { b.onclick = () => kern.leistungZuruecksetzen(b.dataset.g); });
    wurzel.querySelector(".pn-leistung-alle").onclick = () => kern.leistungZuruecksetzen();
  };
  kern.on("plan", () => { if (!wurzel.contains(document.activeElement)) zeichnen(); }); zeichnen();
}

/** Working calendar: state for the public holidays (or only Mon–Fri) and closures. */
export function montiereKalender(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-kalender");
  const zeichnen = () => {
    const k = kern.zustand.kalender, p = kern.plan;
    const frei = p ? p.freieTage.filter((f) => f.datum <= p.ende) : [];
    const laender = Object.entries(kern.BUNDESLAENDER).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("");
    const dez = `${(p ? p.start : kern.zustand.start).slice(0, 4)}`;
    wurzel.innerHTML = `
      <label class="pn-feld">${t("kal.land")} <select class="pn-land">${laender}<option value="">${t("kal.nurMoFr")}</option></select></label>
      <details class="pn-frei"><summary>${t("kal.frei", frei.length)}</summary>
        <ul>${frei.map((f) => `<li><span>${datum(kern, f.datum, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}</span> ${esc(t.feiertag(f.name))}</li>`).join("") || `<li>${t("kal.keine")}</li>`}</ul></details>
      <div class="pn-gruppe">${t("kal.schliesszeiten")}</div>
      <ul class="pn-schliess">${k.schliesszeiten.map((s, i) => `<li><span>${datum(kern, s.von)} – ${datum(kern, s.bis)}</span> ${esc(s.name)}
        <button class="pn-weg" data-i="${i}" title="${esc(t("kal.entfernen"))}">×</button></li>`).join("") || `<li class="pn-hinweis">${t("kal.keineSchliess")}</li>`}</ul>
      <div class="pn-schliess-neu"><input type="date" class="pn-von" aria-label="${esc(t("kal.von"))}"><span>–</span><input type="date" class="pn-bis" aria-label="${esc(t("kal.bis"))}">
        <input type="text" class="pn-name" placeholder="${esc(t("kal.namePlatzhalter"))}" aria-label="${esc(t("kal.name"))}"></div>
      <div class="pn-knoepfe"><button class="pn-hinzu">${t("kal.hinzufuegen")}</button><button class="pn-weihnacht">${t("kal.weihnachten")}</button></div>
      <p class="pn-hinweis">${t("kal.hinweis")}</p>`;
    wurzel.querySelector(".pn-land").value = k.bundesland;
    wurzel.querySelector(".pn-land").onchange = (e) => kern.setzeBundesland(e.target.value);
    wurzel.querySelectorAll(".pn-schliess .pn-weg").forEach((b) => { b.onclick = () => kern.schliesszeitEntfernen(+b.dataset.i); });
    wurzel.querySelector(".pn-hinzu").onclick = () => {
      const von = wurzel.querySelector(".pn-von").value, bis = wurzel.querySelector(".pn-bis").value || von;
      if (von) kern.schliesszeitHinzufuegen({ von, bis, name: wurzel.querySelector(".pn-name").value.trim() || t("kal.betriebsruhe") });
    };
    wurzel.querySelector(".pn-weihnacht").onclick = () =>
      kern.schliesszeitHinzufuegen({ von: `${dez}-12-24`, bis: `${+dez + 1}-01-01`, name: t("kal.weihnachtenName") });
  };
  kern.on("plan", () => { if (!wurzel.contains(document.activeElement)) zeichnen(); }); zeichnen();
}

/** Remember scenarios and compare them side by side (end, crews, peak load, cost curve); load one
 *  with a click; vary sections and crews automatically and take the proposal over. */
export function montiereSzenarien(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-szenarien");
  let varianten = null;
  const FARBEN = ["--akzent-daten", "--s2", "--s3", "--s4", "--s5", "--s6"];
  const zeichnen = () => {
    const p = kern.plan;
    if (!p) return;
    const vergleich = kern.szenarienVergleich();
    const mio = (x) => (x / 1e6).toLocaleString(kern.locale(), { maximumFractionDigits: 2 });
    const zeile = (s, i) => `<tr ${s.aktuell ? 'class="pn-aktuell"' : `data-i="${i - 1}"`}><td><i class="pn-farbe" style="background:var(${FARBEN[i % FARBEN.length]})"></i>${esc(s.name)}</td>
      <td class="n">${s.abschnitte}</td><td class="n">${s.kolonnen}</td><td class="n">${datum(kern, s.ende)}</td><td class="n">${s.wochen}</td>
      <td class="n">${s.spitze}</td><td class="n">${s.kosten ? mio(s.kosten) : "–"}</td><td>${s.aktuell ? "" : `<button class="pn-weg" title="${esc(t("sz.loeschen"))}">×</button>`}</td></tr>`;
    wurzel.innerHTML = `<div class="pn-knoepfe"><button class="primaer pn-merken">${t("sz.merken")}</button></div>
      <table class="pn-tabelle"><thead><tr><th>${t("sz.szenario")}</th><th class="n">${t("sz.ba")}</th><th class="n">${t("sz.kol")}</th><th class="n">${t("sz.ende")}</th>
        <th class="n">${t("sz.wo")}</th><th class="n" title="${esc(t("sz.spitzeTitel"))}">${t("sz.spitze")}</th><th class="n">${t("sz.mio")}</th><th></th></tr></thead>
      <tbody>${vergleich.map(zeile).join("")}</tbody></table>
      <canvas class="pn-szkurve" height="110"></canvas>
      <p class="pn-hinweis">${t("sz.hinweis")}</p>
      <details class="pn-variieren" ${varianten ? "open" : ""}><summary>${t("sz.variieren")}</summary>
        <p class="pn-hinweis">${t("sz.variierenHinweis")}</p>
        <label class="pn-feld">${t("sz.maxBa")} <select class="pn-maxba">${[1, 2, 3, 4, 6, 8].map((n) => `<option ${n === 4 ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="pn-feld">${t("sz.kolBereich")} <select class="pn-kolber"><option value="1,2,3" selected>1–3</option><option value="1,2">1–2</option><option value="1,2,3,4">1–4</option><option value="1">1</option></select></label>
        <div class="pn-knoepfe"><button class="pn-los">${t("sz.durchrechnen")}</button></div>
        <div class="pn-varianten">${varianten ? variantenTabelle() : ""}</div></details>`;
    kurve(vergleich);
    wurzel.querySelector(".pn-merken").onclick = () => kern.szenarioMerken();
    wurzel.querySelectorAll("tr[data-i]").forEach((tr) => {
      tr.onclick = (e) => { if (e.target.closest(".pn-weg")) kern.szenarioLoeschen(+tr.dataset.i); else kern.szenarioLaden(+tr.dataset.i); };
    });
    wurzel.querySelector(".pn-los").onclick = () => {
      wurzel.querySelector(".pn-varianten").textContent = t("sz.rechnet");
      setTimeout(() => {  // let the message show before the work
        varianten = kern.variieren({ maxAbschnitte: +wurzel.querySelector(".pn-maxba").value, kolonnen: wurzel.querySelector(".pn-kolber").value.split(",").map(Number) });
        zeichnen();
      }, 30);
    };
    wurzel.querySelectorAll(".pn-uebernehmen").forEach((b) => { b.onclick = () => kern.varianteUebernehmen(varianten[+b.dataset.i]); });
  };
  function variantenTabelle() {
    const zeigen = varianten.slice(0, 12), vorschlag = varianten.find((r) => r.vorschlag);
    if (vorschlag && !zeigen.includes(vorschlag)) zeigen.push(vorschlag);
    const opt = (r) => Object.entries(r.optionen).map(([g, id]) => `${kern.analyse.gebaeude.length > 1 ? g + " " : ""}${id === "q" ? t("ab.viertel") : t("ab.anzahl", +id)}`).join(" · ");
    return `<p class="pn-hinweis">${t("sz.ergebnis", varianten.length)}</p><table class="pn-tabelle"><thead><tr><th></th><th>${t("sz.ba")}</th><th class="n">${t("sz.kolJe")}</th>
      <th class="n">${t("sz.wo")}</th><th class="n">${t("sz.spitze")}</th><th class="n" title="${esc(t("sz.streuungTitel"))}">${t("sz.streuung")}</th><th></th></tr></thead><tbody>${zeigen.map((r) =>
      `<tr class="${r.vorschlag ? "pn-vorschlag" : ""}"><td>${r.vorschlag ? symbol("empfohlen") : ""}</td><td>${esc(opt(r))}</td><td class="n">${r.kolonnen}</td><td class="n">${r.wochen}</td><td class="n">${r.spitze}</td>
      <td class="n">${r.gleichmass.toLocaleString(kern.locale())}</td><td><button class="pn-uebernehmen" data-i="${varianten.indexOf(r)}">${t("sz.uebernehmen")}</button></td></tr>`).join("")}</tbody></table>`;
  }
  function kurve(vergleich) {
    const c = wurzel.querySelector(".pn-szkurve");
    const B = c.clientWidth || 300, H = 110, dpr = devicePixelRatio || 1;
    c.width = B * dpr; c.height = H * dpr;
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const max = Math.max(1, ...vergleich.map((s) => s.kosten || 0)), n = Math.max(2, ...vergleich.map((s) => s.kurve.length));
    if (max <= 1) return;
    g.font = `10px ${css("--font-ui")}`; g.fillStyle = css("--ink-faint"); g.fillText(t("sz.kurve"), 4, 10);
    vergleich.forEach((s, i) => {
      g.strokeStyle = css(FARBEN[i % FARBEN.length]); g.lineWidth = s.aktuell ? 2.5 : 1.5; g.beginPath();
      s.kurve.forEach((w, j) => { const x = 4 + j / (n - 1) * (B - 8), y = H - 4 - w.kum / max * (H - 20); j ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    });
  }
  kern.on("plan", zeichnen); kern.on("szenarien", zeichnen); kern.on("thema", zeichnen); zeichnen();
}

/** Films: in the browser (via the 3D view) or as a Blender render job. */
export function montiereFilme(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-filme");
  const zeichnen = () => {
    const ansichten = kern.dienste.ansichten || [];
    wurzel.innerHTML = `<div class="pn-haken">${ansichten.map((a) =>
      `<label><input type="checkbox" value="${esc(a.id)}" ${a.id === "gesamt" || a.id === "collage" ? "checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>
      <label class="pn-feld">${t("fi.laenge")} <input type="number" class="pn-dauer" min="5" max="120" value="20"></label>
      <label class="pn-feld">${t("fi.aufloesung")} <select class="pn-aufl"><option value="1280x720">1280 × 720</option><option value="1920x1080" selected>1920 × 1080</option></select></label>
      <div class="pn-knoepfe"><button class="primaer pn-aufnehmen">${t("fi.browser")}</button><button class="pn-auftrag">${t("fi.auftrag")}</button></div>
      <div class="pn-status" role="status"></div>
      <p class="pn-hinweis">${t("fi.hinweis")}</p>`;
    const status = wurzel.querySelector(".pn-status");
    const gewaehlt = () => [...wurzel.querySelectorAll(".pn-haken input:checked")].map((i) => i.value);
    wurzel.querySelector(".pn-aufnehmen").onclick = async (e) => {
      if (!kern.dienste.film) { status.textContent = t("fi.ohne3d"); return; }
      if (!gewaehlt().length) { status.textContent = t("fi.keineAnsicht"); return; }
      const [breite, hoehe] = wurzel.querySelector(".pn-aufl").value.split("x").map(Number);
      e.target.disabled = true;
      try {
        const r = await kern.dienste.film.aufnehmen({ ansichten: gewaehlt(), sekunden: +wurzel.querySelector(".pn-dauer").value,
          breite, hoehe, fortschritt: (x) => { status.textContent = x; } });
        status.textContent = t("fi.fertig", r.anzahl, r.endung);
      } catch (err) { status.textContent = err.message; }
      e.target.disabled = false;
    };
    wurzel.querySelector(".pn-auftrag").onclick = () => {
      if (!kern.dienste.film) return;
      kern.dienste.film.renderAuftrag({ ansichten: gewaehlt(), sekunden: +wurzel.querySelector(".pn-dauer").value });
      status.textContent = t("fi.auftragFertig");
    };
  };
  // the list of views comes from the 3D view, which may be mounted after this panel
  queueMicrotask(zeichnen);
  kern.on("ansichten", zeichnen);
}

/** Compact timeline: one row per trade, bars coloured by section; a click sets the date. */
export function montiereGewerkeZeitleiste(wurzel, kern) {
  wurzel.classList.add("pn-zeitleiste");
  wurzel.innerHTML = `<canvas></canvas><div class="pn-cursor"></div>`;
  const c = wurzel.querySelector("canvas"), g = c.getContext("2d"), cur = wurzel.querySelector(".pn-cursor");
  const LINKS = 200, ZEILE = 17, OBEN = 20, ABS = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
  let breite = 0;
  function zeichnen() {
    const p = kern.plan;
    if (!p) return;
    const gewerke = kern.analyse.gewerke.map((x) => x.name).filter((n) => p.vorgaenge.some((v) => v.gewerk === n));
    breite = Math.max(wurzel.clientWidth, 600);
    const hoehe = OBEN + gewerke.length * ZEILE + 6, dpr = devicePixelRatio || 1;
    c.width = breite * dpr; c.height = hoehe * dpr; c.style.width = breite + "px"; c.style.height = hoehe + "px";
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, breite, hoehe);
    const x = (d) => LINKS + d / p.arbeitstage * (breite - LINKS - 10);
    g.font = `11px ${css("--font-ui")}`;
    const proWoche = (breite - LINKS - 10) / p.arbeitstage * 5;  // pixels per week: a label every ≥ 46 px
    for (let w = 0; w <= p.arbeitstage; w += 5 * Math.max(1, Math.ceil(46 / proWoche))) {
      g.strokeStyle = css("--line-soft"); g.beginPath(); g.moveTo(x(w), OBEN - 6); g.lineTo(x(w), hoehe); g.stroke();
      g.fillStyle = css("--ink-faint"); g.fillText(kern.datumBei(w, { day: "2-digit", month: "2-digit" }), x(w) + 2, 12);
    }
    gewerke.forEach((n, i) => {
      const y = OBEN + i * ZEILE;
      g.fillStyle = css("--ink-muted"); g.fillText(n, 6, y + 12);
      for (const v of p.vorgaenge) if (v.gewerk === n) {
        g.fillStyle = css(ABS[(parseInt(v.abschnitt.split(" BA").pop(), 10) - 1) % 6] ?? "--ohne-abschnitt");
        g.fillRect(x(v.tagAnfang), y + 3, Math.max(2, x(v.tagEnde + 1) - x(v.tagAnfang) - 1), ZEILE - 6);
      }
    });
    cursor();
  }
  function cursor() {
    const p = kern.plan;
    if (!p) return;
    cur.style.left = (LINKS + kern.zeit / p.arbeitstage * (breite - LINKS - 10)) + "px";
    cur.style.height = c.style.height;
  }
  c.onclick = (ev) => {
    const r = c.getBoundingClientRect(), p = kern.plan;
    kern.setzeZeit((ev.clientX - r.left - LINKS) / (breite - LINKS - 10) * p.arbeitstage);
  };
  kern.on("plan", zeichnen); kern.on("zeit", cursor); kern.on("thema", zeichnen);
  new ResizeObserver(zeichnen).observe(wurzel);
}

// a short message at the bottom of the window, for the project file menu
function hinweis(text, fehler = false) {
  let el = document.querySelector(".pn-toast");
  if (!el) { el = document.createElement("div"); el.className = "pn-toast"; el.setAttribute("role", "status"); document.body.append(el); }
  el.textContent = text; el.classList.toggle("pn-fehler", fehler); el.hidden = false;
  clearTimeout(hinweis.zeit); hinweis.zeit = setTimeout(() => { el.hidden = true; }, fehler ? 10000 : 5000);
}

/** Project file entries of the ☰ menu: open a *.bauablauf.json, save the whole working state under a
 *  name of one's own. Saving under the usual name is a button of the top bar (and Ctrl+S, layouts.js). */
export function montiereProjekt(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("pn-projekt");
  wurzel.innerHTML = `<label class="pn-oeffnen" role="menuitem" title="${esc(t("pj.oeffnenTitel"))}" tabindex="0">${t("pj.oeffnen")} …<input type="file" accept=".json,.bauablauf.json,application/json" hidden></label>
    <button class="pn-speichern-unter" role="menuitem" title="${esc(t("pj.speichernUnterTitel"))}">${t("pj.speichernUnter")}</button>
    <button class="pn-zwischenstand" role="menuitem" title="${esc(t("pj.zwischenstandTitel"))}">${t("pj.zwischenstand")}</button>`;
  wurzel.querySelector(".pn-zwischenstand").onclick = () => kern.zwischenstandSpeichern();
  wurzel.querySelector(".pn-speichern-unter").onclick = () => {
    const name = prompt(t("pj.speichernUnterFrage"), kern.dateiname);
    if (name && name.trim()) kern.projektSpeichern(name.trim().replace(/\.bauablauf\.json$|\.json$/i, ""));
  };
  const datei = wurzel.querySelector("input");
  wurzel.querySelector(".pn-oeffnen").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); datei.click(); } };
  datei.onchange = async () => { const f = datei.files[0]; if (f) await projektDateiOeffnen(kern, f); datei.value = ""; };
}

/** The message "saved: <file>" after every save; once per page, with the core itself (bausteine.js). */
export function montiereProjektMeldungen(kern) {
  kern.on("projekt", (e) => {
    if (e.art === "gespeichert") hinweis(kern.t("pj.gespeichert", e.datei));
    else if (e.art === "zwischenstand") hinweis(kern.t("pj.zwischenstandGespeichert", e.datei));
  });
}

/** Language switch DE | EN. */
export function montiereSprache(wurzel, kern) {
  wurzel.classList.add("pn-sprache");
  wurzel.innerHTML = Object.keys(kern.SPRACHEN).map((s) =>
    `<button class="link${s === kern.sprache ? " an" : ""}" data-s="${s}" title="${esc(kern.SPRACHEN[s])}" lang="${s}">${s.toUpperCase()}</button>`).join("");
  wurzel.querySelectorAll("button").forEach((b) => { b.onclick = () => kern.setzeSprache(b.dataset.s); });
}
