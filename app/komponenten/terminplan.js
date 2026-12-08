// Schedule view after MS Project's "Gantt chart": task table with outline (summary tasks),
// timescale bar chart with critical path, baseline, progress, status date and link arrows,
// editing in cells and by dragging bars. The table works like a spreadsheet: columns from the
// core's column model (show/hide, order, width, column sets, own columns), cell ranges with
// Ctrl+C / Ctrl+V to and from Excel, fill-down (Ctrl+D), Delete, bulk edit, CSV export.
// Soll-Ist: status date, several baselines, variance columns with a traffic light, import of
// actuals with a preview. Talks only to the core (kern.js).
//
//   montiereTerminplan(element, kern)

import { esc, datumKurz } from "../tabelle.js";
import { symbol } from "../symbole.js";

// a token's value; a name without a value gets the faint ink (no fixed colour)
const css = (v) => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue(v).trim() || s.getPropertyValue("--ink-faint").trim(); };
const ZEILE = 20;  // row height of table and chart (design system: 20 px)
const TAG_MS = 864e5;
const ZOOM = { tage: 26, wochen: 9, monate: 2.6 };  // pixels per calendar day
// tasks without elements (Zusatzvorgänge) get a group of their own (ZUSATZ, named tp.gl.zusatz) and no
// second level (null: the rows sit directly in the group)
const ZUSATZ = "\u0000zusatz";
const GLIEDERUNG = {  // names: tp.gl.<key> in texte.js
  abschnitt: { stufen: [(v) => (v.zusatz ? ZUSATZ : v.abschnitt), (v) => (v.zusatz ? null : v.geschoss)] },
  geschoss: { stufen: [(v) => (v.zusatz ? ZUSATZ : `${v.gebaeude} · ${v.geschoss}`), (v) => (v.zusatz ? null : v.abschnitt)] },
  gewerk: { stufen: [(v) => v.gewerk, (v) => (v.zusatz ? null : v.abschnitt)] },
  // by Vergabeeinheit (the plan's tasks carry ve): storey › Vergabeeinheit, or Vergabeeinheit › storey
  geschossVe: { nurVe: true, stufen: [(v) => (v.zusatz ? ZUSATZ : `${v.gebaeude} · ${v.geschoss}`), (v) => (v.zusatz ? null : v.ve || OHNE_VE)] },
  ve: { nurVe: true, stufen: [(v) => v.ve || OHNE_VE, (v) => (v.zusatz ? null : `${v.gebaeude} · ${v.geschoss}`)] },
  flach: { stufen: [] },
  // an own schedule (the model's): the file's summary tasks, as deep as they go (stufen built in zeilenBauen)
  modell: { nurModell: true, stufen: [] },
};
const OHNE_VE = "\u0000ohneVe";
const FILTER = ["alle", "kritisch", "verspaetet", "begonnen", "fertig", "geaendert", "auswahl", "laufend"];
const AMPEL = { plan: "--ist-plan", verspaetet: "--ist-spaet", verschoben: "--ist-verschoben", voraus: "--ist-voraus", fertig: "--ist-fertig", offen: "--ist-offen" };
const tagDatum = (iso) => new Date(iso + "T00:00:00Z");
const isoVon = (d) => d.toISOString().slice(0, 10);
const plusTag = (iso, n = 1) => { const d = tagDatum(iso); d.setUTCDate(d.getUTCDate() + n); return isoVon(d); };

export function montiereTerminplan(wurzel, kern) {
  const t = kern.t;
  const deDatum = (iso) => datumKurz({ kern }, iso);
  wurzel.classList.add("tp");
  wurzel.innerHTML = `
    <div class="tp-leiste" data-kopf>
      <label class="tp-quelle-label" title="${t("tp.quelleTitel")}" hidden>${t("tp.quelle")} <select class="tp-quelle"></select></label>
      <span class="tp-ohnevorgang" hidden></span>
      <label>${t("tp.gliederung")} <select class="tp-gliederung"></select></label>
      <label>${t("tp.filter")} <select class="tp-filter">${FILTER.map((f) => `<option value="${f}">${t("tp.f." + f)}</option>`).join("")}</select></label>
      <input type="search" class="tp-suche" placeholder="${t("tp.suchen")}" aria-label="${t("tp.suchenTitel")}">
      <label>${t("tp.zoom")} <select class="tp-zoom"><option value="tage">${t("tp.z.tage")}</option><option value="wochen" selected>${t("tp.z.wochen")}</option><option value="monate">${t("tp.z.monate")}</option></select></label>
      <label>${t("tp.balken")} <select class="tp-balkenfarbe"><option value="kritisch">${t("tp.b.kritisch")}</option><option value="sollist">${t("tp.b.sollist")}</option><option value="abschnitt">${t("tp.b.abschnitt")}</option><option value="gruppe">${t("tp.b.gruppe")}</option></select></label>
      <label>${t("tp.satz")} <select class="tp-satz"></select></label>
      <span class="tp-trenner"></span>
      <span class="kopf-rechts"><button class="tp-auf" title="${t("tp.aufTitel")}" aria-label="${t("tp.aufTitel")}">${symbol("alleAuf")}</button><button class="tp-zu" title="${t("tp.zuTitel")}" aria-label="${t("tp.zuTitel")}">${symbol("alleZu")}</button>
      <span class="tp-mehr-ort"><button class="tp-mehr" title="${t("tp.mehrTitel")}" aria-label="${t("tp.mehrTitel")}" aria-haspopup="true" aria-expanded="false">${symbol("mehr")}</button>
      <div class="tp-mehr-liste" hidden>
        <div class="tp-mehr-zeile"><span class="tp-gruppe" data-gruppe="tp-sollist"><label title="${t("tp.statusTitel")}">${t("tp.status")} <input type="date" class="tp-status"></label>
        <button class="tp-status-stichtag" title="${t("tp.statusStichtagTitel")}">${t("tp.statusStichtag")}</button>
        <button class="tp-status-weg pn-weg" title="${t("tp.statusWeg")}">×</button>
        <label>${t("tp.basisplan")} <select class="tp-basisplan"></select></label>
        <button class="tp-basis" title="${t("tp.basisNeuTitel")}">${t("tp.basisNeu")}</button>
        <button class="tp-basis-weg pn-weg" title="${t("tp.basisWeg")}">×</button></span></div>
        <div class="tp-mehr-zeile"><span class="tp-gruppe" data-gruppe="tp-spalten"><button class="tp-spalten" title="${t("tp.spaltenTitel")}">${t("tp.spalten")}</button>
        <button class="tp-gemeinsam" title="${t("tp.gemeinsamTitel")}">${t("tp.gemeinsam")}</button></span>
        <label>${t("tp.sucheIn")} <select class="tp-sucheIn"></select></label>
        <label><input type="checkbox" class="tp-kolonnen"> ${t("tp.kolonnen")}</label></div>
        <div class="tp-mehr-zeile"><span class="tp-gruppe" data-gruppe="tp-austausch"><button class="tp-istimport" title="${t("tp.istImportTitel")}">${t("tp.istImport")}</button>
        <button class="tp-csv" title="${t("tp.csvTitel")}">${t("tp.csv")}</button>
        <button class="tp-drucken" title="${t("tp.druckenTitel")}">${t("tp.drucken")}</button>
        <button class="tp-export">MS Project (.xml)</button>
        <label class="tp-import-label">${t("tp.import")}<input type="file" class="tp-import" accept=".xml" hidden></label>
        <label class="tp-import-label" title="${t("tp.fbTitel")}">${t("tp.fb")}<input type="file" class="tp-fb" accept=".json" hidden></label>
        <button class="tp-fb-weg pn-weg" title="${t("tp.fbWeg")}">×</button></span></div>
        <div class="tp-mehr-zeile"><button class="tp-zusatzknopf" title="${t("tp.zusatzTitel")}">${t("tp.zusatz")}</button>
        <button class="tp-reset" title="${t("tp.resetTitel")}">${t("tp.reset")}</button></div>
      </div></span></span>
    </div>
    <div class="tp-meldung" role="status"></div>
    <div class="tp-koerper">
      <div class="tp-links"><table class="tp-tabelle"><colgroup></colgroup><thead><tr></tr></thead><tbody></tbody></table></div>
      <div class="tp-griff" title="${t("tp.griff")}"></div>
      <div class="tp-rechts">
        <div class="tp-kopf"><canvas class="tp-skala"></canvas></div>
        <div class="tp-scroll"><canvas class="tp-gantt"></canvas><div class="tp-cursor"></div><div class="tp-statuslinie"></div></div>
      </div>
    </div>`;
  // „…“: the rarer tools of the schedule; stays open while working in it, a click outside or Esc closes it
  const mehr = wurzel.querySelector(".tp-mehr"), mehrListe = wurzel.querySelector(".tp-mehr-liste");
  const mehrZeigen = (an) => {
    mehrListe.hidden = !an; mehr.setAttribute("aria-expanded", String(an)); mehr.classList.toggle("an", an);
    if (!an) return;
    const r = mehr.getBoundingClientRect();  // fixed: the one-line head clips what overflows it
    mehrListe.style.top = `${r.bottom + 2}px`; mehrListe.style.right = `${Math.max(4, innerWidth - r.right)}px`;
  };
  mehr.onclick = () => mehrZeigen(mehrListe.hidden);
  addEventListener("pointerdown", (e) => { if (!mehrListe.hidden && !e.target.closest(".tp-mehr-ort") && !e.target.closest("dialog")) mehrZeigen(false); }, true);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !mehrListe.hidden && !document.querySelector("dialog[open]")) mehrZeigen(false); });
  // toolbar groups a layout may move elsewhere (bausteine.js); look there too
  const gruppen = Object.fromEntries([...wurzel.querySelectorAll(".tp-gruppe")].map((g) => [g.dataset.gruppe, g]));
  const $ = (s) => wurzel.querySelector(s) || Object.values(gruppen).map((g) => g.querySelector(s)).find(Boolean);
  const tabelleEl = $(".tp-tabelle"), tbody = $(".tp-tabelle tbody"), kopfZeile = $(".tp-tabelle thead tr"), colgroup = $(".tp-tabelle colgroup");
  const links = $(".tp-links"), scroll = $(".tp-scroll"), kopf = $(".tp-kopf");
  const gc = $(".tp-gantt"), sc = $(".tp-skala");
  // the outline: by Vergabeeinheit when the plan's tasks carry one (storey › Vergabeeinheit), else section › storey;
  // the user's choice holds until the plan no longer offers it
  let gliederung = "abschnitt", gliederungGewaehlt = false, letzteQuelle = null, filter = "alle", suche = "", sucheIn = "alle", zoom = "wochen", farbe = "kritisch", kolonnenZeigen = false;
  let sortierung = null;  // { id, ab: 1 | -1 }
  const zu = new Set();
  let zeilen = [], alleZeilen = [], nummer = new Map(), nachNummer = new Map(), balken = [], t0 = null, spalten = [];
  const kontext = () => ({ nummer, nachNummer });
  const u = () => kern.umgebung(kontext());

  // ---- columns from the core ------------------------------------------------------------------------
  function spaltenLesen() {
    const alle = new Map(kern.spalten().map((s) => [s.id, s]));
    spalten = kern.tabelle.spalten.map((id) => alle.get(id)).filter(Boolean);
    if (!spalten.some((s) => s.id === "name")) spalten.unshift(alle.get("name"));
  }
  const breite = (sp) => kern.tabelle.breiten[sp.id] || sp.breite || 80;
  function kopfBauen() {
    spaltenLesen();
    const U = u();
    colgroup.innerHTML = spalten.map((sp) => `<col style="width:${breite(sp)}px">`).join("");
    tabelleEl.style.width = spalten.reduce((s, sp) => s + breite(sp), 0) + "px";
    kopfZeile.innerHTML = spalten.map((sp, i) => {
      const pfeil = sortierung?.id === sp.id ? (sortierung.ab > 0 ? "▲" : "▼") : "⇅";
      return `<th class="${sp.rechts ? "n" : ""}" data-i="${i}" title="${esc(t("tp.kopfTitel", sp.titelLang ? sp.titelLang(U) : ""))}">`
        + `<span class="tp-th-text">${esc(sp.titel(U))}</span><button class="tp-sort${sortierung?.id === sp.id ? " an" : ""}" title="${t("tp.sortieren")}">${pfeil}</button><span class="tp-breite"></span></th>`;
    }).join("");
    $(".tp-sucheIn").innerHTML = `<option value="alle">${t("tp.sucheAlle")}</option>` + spalten.filter((s) => !["ind", "ampel"].includes(s.id))
      .map((s) => `<option value="${s.id}">${esc(s.titel(U))}</option>`).join("");
    $(".tp-sucheIn").value = spalten.some((s) => s.id === sucheIn) ? sucheIn : "alle";
    const saetze = kern.spaltensaetze();
    $(".tp-satz").innerHTML = Object.keys(saetze).map((n) => `<option value="${esc(n)}">${esc(saetze === null ? n : ["standard", "sollist", "kosten"].includes(n) ? t("tp.satz." + n) : n)}</option>`).join("");
    $(".tp-satz").value = kern.tabelle.satz in saetze ? kern.tabelle.satz : "standard";
  }

  // ---- rows: outline with summaries, MS Project style IDs ----------------------------------------
  function zeilenBauen(plan) {
    const mitVe = plan.vorgaenge.some((v) => v.ve), tiefe = Math.max(0, ...plan.vorgaenge.map((v) => v.pfad?.length || 0));
    if (plan.quelle !== letzteQuelle) { letzteQuelle = plan.quelle; gliederungGewaehlt = false; }  // a new source: its own default outline
    const geht = (k) => (mitVe || !GLIEDERUNG[k].nurVe) && (tiefe > 0 || !GLIEDERUNG[k].nurModell);
    if (!gliederungGewaehlt || !geht(gliederung)) gliederung = tiefe ? "modell" : mitVe ? "geschossVe" : "abschnitt";
    const wahl = $(".tp-gliederung"), optionen = Object.keys(GLIEDERUNG).filter(geht);
    if ([...wahl.options].map((o) => o.value).join() !== optionen.join()) wahl.innerHTML = optionen.map((k) => `<option value="${k}">${t("tp.gl." + k)}</option>`).join("");
    wahl.value = gliederung;
    const stufen = gliederung === "modell" ? Array.from({ length: tiefe }, (_, i) => (v) => v.pfad?.[i] ?? null) : GLIEDERUNG[gliederung].stufen;
    const U = u();
    const sortSp = sortierung && spalten.find((s) => s.id === sortierung.id);
    const sortiert = (liste) => {
      if (!sortSp) return liste;
      const w = (v) => sortSp.wert(v, U);
      return [...liste].sort((a, b) => {
        const x = w(a), y = w(b);
        if (x == null || x === "") return 1; if (y == null || y === "") return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "de", { numeric: true })) * sortierung.ab;
      });
    };
    const alle = [{ art: "summe", ebene: 0, schluessel: "P", name: plan.projekt, kinder: plan.vorgaenge }];
    const gruppieren = (liste, ebene, pfad) => {
      if (ebene >= stufen.length) { for (const v of sortiert(liste)) alle.push({ art: "vorgang", ebene: ebene + 1, v, schluessel: v.schluessel }); return; }
      const gruppen = new Map(), direkt = [];
      for (const v of liste) { const k = stufen[ebene](v); if (k === null) { direkt.push(v); continue; } if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(v); }
      for (const v of sortiert(direkt)) alle.push({ art: "vorgang", ebene: ebene + 1, v, schluessel: v.schluessel });
      for (const [k, teil] of gruppen) {
        const s = `${pfad}/${k}`;
        alle.push({ art: "summe", ebene: ebene + 1, schluessel: s, name: k === ZUSATZ ? t("tp.gl.zusatz") : k === OHNE_VE ? t("tp.gl.ohneVe") : k, kinder: teil });
        gruppieren(teil, ebene + 1, s);
      }
    };
    gruppieren(plan.vorgaenge, 0, "P");
    nummer = new Map(); nachNummer = new Map();
    alle.forEach((z, i) => { z.nr = i; if (z.art === "vorgang") { nummer.set(z.schluessel, i); nachNummer.set(i, z.schluessel); } });
    for (const z of alle) if (z.art === "summe") {
      const k = z.kinder;
      z.start = k.reduce((m, v) => (v.start < m ? v.start : m), "9999-12-31");
      z.ende = k.reduce((m, v) => (v.ende > m ? v.ende : m), "0000-01-01");
      z.tagAnfang = Math.min(...k.map((v) => v.tagAnfang)); z.tagEnde = Math.max(...k.map((v) => v.tagEnde));
      const sum = k.reduce((s, v) => s + v.dauer, 0);
      z.fortschritt = sum ? k.reduce((s, v) => s + v.dauer * (v.fortschritt || 0), 0) / sum : 0;
      z.kritisch = k.some((v) => v.kritisch);
      z.elemente = new Set(k.flatMap((v) => v.elemente)).size;  // a slab split by section counts once
      if (z.kinder.every((v) => v.basis)) {
        z.basis = { start: k.reduce((m, v) => (v.basis.start < m ? v.basis.start : m), "9999"),
                    ende: k.reduce((m, v) => (v.basis.ende > m ? v.basis.ende : m), "") };
      }
    }
    alleZeilen = alle;
    // filter and collapse
    const s = suche.toLowerCase(), stichtag = kern.zeit, sel = kern.auswahl.vorgaenge;
    const suchSpalten = sucheIn === "alle" ? spalten : spalten.filter((x) => x.id === sucheIn);
    const gefunden = (v) => !s || (sucheIn === "alle" && v.name.toLowerCase().includes(s))
      || suchSpalten.some((x) => String(x.text(v, U) ?? "").toLowerCase().includes(s));
    const passt = (v) => (filter === "alle" || (filter === "kritisch" && v.kritisch) || (filter === "geaendert" && v.geaendert)
      || (filter === "verspaetet" && v.abw?.ampel === "verspaetet") || (filter === "fertig" && v.stand === "fertig")
      || (filter === "begonnen" && v.stand === "laufend")
      || (filter === "auswahl" && sel.has(v.schluessel)) || (filter === "laufend" && v.tagAnfang <= stichtag && stichtag <= v.tagEnde + 1))
      && gefunden(v);
    const sichtbar = [];
    const offenePfade = [];
    for (const z of alle) {
      while (offenePfade.length && offenePfade[offenePfade.length - 1].ebene >= z.ebene) offenePfade.pop();
      const versteckt = offenePfade.some((p) => zu.has(p.schluessel));
      if (z.art === "summe") {
        offenePfade.push(z);
        if (!versteckt && z.kinder.some(passt)) sichtbar.push(z);
      } else if (!versteckt && passt(z.v)) sichtbar.push(z);
    }
    return sichtbar;
  }

  // ---- table ---------------------------------------------------------------------------------------
  let bereich = null;  // cell range { a: {z, s}, f: {z, s} } in visible rows × visible columns
  const grenzen = () => bereich && { z0: Math.min(bereich.a.z, bereich.f.z), z1: Math.max(bereich.a.z, bereich.f.z),
    s0: Math.min(bereich.a.s, bereich.f.s), s1: Math.max(bereich.a.s, bereich.f.s) };
  function tabelle() {
    const sel = kern.auswahl.vorgaenge, U = u(), g = grenzen();
    const imBereich = (zi, si) => g && zi >= g.z0 && zi <= g.z1 && si >= g.s0 && si <= g.s1;
    tbody.innerHTML = zeilen.map((z, zi) => {
      if (z.art === "summe") {
        const markiert = z.kinder.length && z.kinder.every((v) => sel.has(v.schluessel));
        return `<tr class="tp-summe e${z.ebene}${markiert ? " tp-sel" : ""}" data-s="${esc(z.schluessel)}" data-z="${zi}">${spalten.map((sp, si) => {
          const kl = `${sp.rechts ? "n" : ""}${imBereich(zi, si) ? " tp-zelle" : ""}`;
          if (sp.id === "name") return `<td class="tp-name${kl}" style="padding-left:${6 + z.ebene * 14}px"><button class="tp-klapp" data-s="${esc(z.schluessel)}">${symbol(zu.has(z.schluessel) ? "zugeklappt" : "aufgeklappt")}</button>${esc(z.name)}</td>`;
          return `<td class="${kl}">${esc(sp.summe ? sp.summe(z, U) : "")}</td>`;
        }).join("")}</tr>`;
      }
      const v = z.v;
      return `<tr class="tp-vorgang${v.kritisch ? " tp-krit" : ""}${v.stand === "fertig" ? " tp-fertig" : ""}${sel.has(v.schluessel) ? " tp-sel" : ""}" data-v="${esc(v.schluessel)}" data-z="${zi}">${spalten.map((sp, si) => {
        const kl = [sp.rechts && "n", sp.setzen && "tp-edit", imBereich(zi, si) && "tp-zelle", sp.id === "puffer" && v.puffer <= 0 && v.stand !== "fertig" && "tp-null",
          sp.id === "vor" && "tp-vor", sp.id === "ind" && "tp-ind", sp.id.startsWith("abw") && (sp.wert(v, U) > 0 ? "tp-spaet" : sp.wert(v, U) < 0 ? "tp-frueh" : "")].filter(Boolean).join(" ");
        if (sp.id === "name") return `<td class="tp-name ${kl}" style="padding-left:${6 + z.ebene * 14 + 16}px" title="${esc(v.name)}">${v.zusatz || v.pfad  // a Zusatzvorgang or a task of an own schedule: its own name
          ? `${esc(v.name)}<span class="tp-zusatz"> ${esc(v.gewerk)}</span>`
          : `${esc(v.gewerk)}<span class="tp-zusatz"> ${esc(v.geschoss)} · ${esc(v.abschnitt.split(" ").pop())}${v.teil === "boden" ? ` · ${esc(t("tp.teil.boden"))}` : ""}</span>`}</td>`;
        const titel = sp.id === "vor" && v.links.some((l) => l.art === "kolonne") ? ` title="${esc(t("tp.kolonneAuf", v.links.filter((l) => l.art === "kolonne").map((l) => nummer.get(l.von)).join(", ")))}"` : "";
        return `<td class="${kl}" data-sp="${esc(sp.id)}"${titel}>${sp.html ? sp.html(v, U) : esc(sp.text(v, U))}</td>`;
      }).join("")}</tr>`;
    }).join("");
  }
  /** only the range marks, without rebuilding the rows (while dragging) */
  function markieren() {
    const g = grenzen();
    tbody.querySelectorAll("tr").forEach((tr, zi) => tr.querySelectorAll("td").forEach((td, si) => {
      td.classList.toggle("tp-zelle", !!g && zi >= g.z0 && zi <= g.z1 && si >= g.s0 && si <= g.s1);
    }));
  }
  const zelleVon = (td) => ({ z: +td.closest("tr").dataset.z, s: td.cellIndex });
  /** the task keys of rows z0…z1 (summary rows skipped) and the column ids of s0…s1 */
  function bereichInhalt(g = grenzen()) {
    const schluessel = zeilen.slice(g.z0, g.z1 + 1).filter((z) => z.art === "vorgang").map((z) => z.schluessel);
    return { schluessel, ids: spalten.slice(g.s0, g.s1 + 1).map((s) => s.id) };
  }
  function bereichAuswaehlen() {
    const { schluessel } = bereichInhalt();
    if (schluessel.length) kern.waehle({ vorgaenge: schluessel, quelle: "terminplan" });
  }

  function bearbeiten(td, start = null) {
    const tr = td.closest("tr"), schluessel = tr.dataset.v, sp = spalten[td.cellIndex];
    const v = kern.plan.vorgaenge.find((x) => x.schluessel === schluessel);
    if (!v || !sp?.setzen || td.querySelector("input,select")) return;
    const U = u();
    let html;
    if (sp.art === "datum") {
      const wert = sp.id === "anfang" ? (v.nichtVor || v.start) : sp.wert(v, U) || "";
      html = `<input class="tp-eingabe" type="date" value="${esc(wert)}">`;
    } else if (sp.art === "auswahl" && sp.optionen) {
      const w = sp.wert(v, U);
      html = `<select class="tp-eingabe"><option value=""></option>${sp.optionen.map((o) => `<option${o === w ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    } else {
      const wert = start ?? (sp.kopie ? sp.kopie(v, U) : sp.text(v, U));
      html = `<input class="tp-eingabe" type="text" value="${esc(wert)}">`;
    }
    td.innerHTML = html;
    const inp = td.firstChild;
    inp.focus(); if (start == null) inp.select?.();
    let fertig = false;
    const ende = (uebernehmen) => {
      if (fertig) return; fertig = true;
      if (!uebernehmen) { tabelle(); return; }
      try {
        const x = inp.value.trim();
        kern.zelleSetzen(schluessel, sp.id, x, kontext());
        if (sp.id === "anfang" && x) meldung(t("tp.einschrGesetzt", deDatum(x)));
      } catch (e) { meldung(e.message, true); tabelle(); }
    };
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { ende(true); bewegen(1, 0); }
      if (e.key === "Tab") { e.preventDefault(); ende(true); bewegen(0, e.shiftKey ? -1 : 1); }
      if (e.key === "Escape") ende(false);
      e.stopPropagation();
    });
    inp.addEventListener("blur", () => ende(true));
    if (inp.tagName === "SELECT") inp.addEventListener("change", () => ende(true));
  }
  function bewegen(dz, ds, erweitern = false) {
    if (!bereich) return;
    const z = Math.max(0, Math.min(zeilen.length - 1, bereich.f.z + dz)), s = Math.max(0, Math.min(spalten.length - 1, bereich.f.s + ds));
    bereich = erweitern ? { a: bereich.a, f: { z, s } } : { a: { z, s }, f: { z, s } };
    markieren();
    const tr = tbody.rows[z];
    if (tr) { const y = tr.offsetTop; if (y < scroll.scrollTop + 40 || y > scroll.scrollTop + scroll.clientHeight - 30) scroll.scrollTop = Math.max(0, y - scroll.clientHeight / 3); }
  }

  // mouse: click selects a cell and its row, Shift+click or dragging selects a range,
  // Ctrl+click adds rows, a click on the selected cell (or a double click) edits it
  let ziehenZellen = false, aktiv = false, warAnker = false;
  tbody.addEventListener("mousedown", (ev) => {
    const klapp = ev.target.closest(".tp-klapp");
    if (klapp) { const s = klapp.dataset.s; zu.has(s) ? zu.delete(s) : zu.add(s); neu(); return; }
    const td = ev.target.closest("td"), tr = ev.target.closest("tr");
    if (!td || !tr || ev.target.closest("input,select")) return;
    aktiv = true;
    const c = zelleVon(td);
    warAnker = bereich && bereich.a.z === c.z && bereich.a.s === c.s && bereich.a.z === bereich.f.z && bereich.a.s === bereich.f.s;
    if (ev.shiftKey && bereich) { bereich = { a: bereich.a, f: c }; markieren(); bereichAuswaehlen(); ev.preventDefault(); return; }
    bereich = { a: c, f: c };
    ziehenZellen = true;
    ev.preventDefault();
    const plus = ev.ctrlKey || ev.metaKey;
    const keys = tr.dataset.v ? [tr.dataset.v] : (zeilen.find((z) => z.schluessel === tr.dataset.s)?.kinder || []).map((v) => v.schluessel);
    const neuSel = plus ? [...new Set([...kern.auswahl.vorgaenge, ...keys])] : keys;
    kern.waehle({ vorgaenge: neuSel, quelle: "terminplan" });
    const erster = kern.plan.vorgaenge.find((v) => v.schluessel === keys[0]);
    if (erster && !plus) kern.setzeZeit(Math.max(kern.zeit, erster.tagAnfang + 0.5));
  });
  tbody.addEventListener("mouseover", (ev) => {
    if (!ziehenZellen) return;
    const td = ev.target.closest("td");
    if (!td) return;
    const c = zelleVon(td);
    if (c.z !== bereich.f.z || c.s !== bereich.f.s) { bereich = { a: bereich.a, f: c }; markieren(); }
  });
  addEventListener("mouseup", () => {
    if (!ziehenZellen) return;
    ziehenZellen = false;
    const g = grenzen();
    if (g.z0 !== g.z1) bereichAuswaehlen();
  });
  tbody.addEventListener("click", (ev) => {
    const td = ev.target.closest("td.tp-edit");
    if (td && warAnker && !ev.shiftKey) bearbeiten(td);
  });
  tbody.addEventListener("dblclick", (ev) => { const td = ev.target.closest("td.tp-edit"); if (td) bearbeiten(td); });
  wurzel.addEventListener("mousedown", (ev) => { if (ev.target.isConnected && !ev.target.closest(".tp-tabelle")) aktiv = !!ev.target.closest(".tp-leiste") && aktiv; });
  document.addEventListener("mousedown", (ev) => { if (ev.target.isConnected && !wurzel.contains(ev.target)) aktiv = false; });  // a re-rendered row is detached

  // header: click = whole column (Shift: several), ⇅ = sort, right edge = width
  kopfZeile.addEventListener("mousedown", (ev) => {
    const th = ev.target.closest("th");
    if (!th) return;
    const i = +th.dataset.i, sp = spalten[i];
    if (ev.target.closest(".tp-breite")) {
      ev.preventDefault();
      const x0 = ev.clientX, b0 = breite(sp), col = colgroup.children[i];
      const zug = (e) => { const b = Math.max(24, b0 + e.clientX - x0); col.style.width = b + "px"; tabelleEl.style.width = (tabelleEl.offsetWidth + b - col.offsetWidth) + "px"; };
      const los = (e) => { removeEventListener("pointermove", zug); removeEventListener("pointerup", los); kern.setzeSpaltenbreite(sp.id, b0 + e.clientX - x0); };
      addEventListener("pointermove", zug); addEventListener("pointerup", los);
      return;
    }
    if (ev.target.closest(".tp-sort")) {
      sortierung = sortierung?.id !== sp.id ? { id: sp.id, ab: 1 } : sortierung.ab > 0 ? { id: sp.id, ab: -1 } : null;
      kopfBauen(); neu(); return;
    }
    aktiv = true; ev.preventDefault();
    const s0 = ev.shiftKey && bereich ? bereich.a.s : i;
    bereich = { a: { z: 0, s: s0 }, f: { z: zeilen.length - 1, s: i } };
    markieren();
  });

  // keyboard: Ctrl+C / Ctrl+V go through the copy and paste events (Excel's clipboard text)
  const tippen = (e) => wurzel.offsetParent && aktiv && bereich && !e.target.closest?.("input,textarea,select,dialog");
  addEventListener("copy", (e) => {
    if (!tippen(e)) return;
    const { schluessel, ids } = bereichInhalt();
    e.clipboardData.setData("text/plain", kern.zellenText(schluessel, ids, kontext()));
    e.preventDefault();
    meldung(t("tp.kopiert", schluessel.length, ids.length));
  });
  addEventListener("paste", (e) => {
    if (!tippen(e)) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    einfuegen(text);
  });
  function einfuegen(text) {
    const g = grenzen(), einzeln = !/[\t\n]/.test(text.replace(/\r?\n$/, ""));
    // a single value fills the selected range; a block starts at the range's top left cell
    const ziel = einzeln && (g.z0 !== g.z1 || g.s0 !== g.s1) ? g : { ...g, z1: zeilen.length - 1, s1: spalten.length - 1 };
    const { schluessel, ids } = bereichInhalt(ziel);
    const r = kern.zellenEinfuegen({ zeilen: schluessel, spalten: ids, text, kontext: kontext() });
    rueckmeldung(r, t("tp.eingefuegt", r.gesetzt, r.uebersprungen));
  }
  function rueckmeldung(r, ok) {
    if (r.zurueckgenommen) meldung(t("tp.zurueckgenommen"), true);
    else if (r.fehler.length) meldung(`${ok} ${t("tp.einfuegenFehler", r.fehler.length, r.fehler[0].meldung)}`, true);
    else meldung(ok);
  }
  addEventListener("keydown", (e) => {
    if (!wurzel.offsetParent || e.target.closest("input,textarea,select") || document.querySelector("dialog[open]")) return;
    const strg = e.ctrlKey || e.metaKey;
    if (!tippen(e)) return;
    const g = grenzen();
    if (strg && e.key.toLowerCase() === "d") {
      e.preventDefault();
      const { schluessel, ids } = bereichInhalt();
      const r = kern.ausfuellen(schluessel, ids, kontext());
      rueckmeldung(r, t("tp.ausgefuellt", r.gesetzt));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const { schluessel, ids } = bereichInhalt();
      const r = kern.zellenLeeren(schluessel, ids.filter((id) => kern.spalte(id)?.setzen), kontext());
      rueckmeldung(r, t("tp.geleert", r.gesetzt));
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      const td = tbody.rows[g.z0]?.cells[g.s0];
      if (td?.classList.contains("tp-edit")) bearbeiten(td);
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      bewegen({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0, { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0, e.shiftKey);
      if (!e.shiftKey) bereichAuswaehlen();
    } else if (e.key === "Escape") { bereich = null; markieren(); }
    else if (e.key.length === 1 && !strg && !e.altKey) {  // typing starts editing, as in Excel
      const td = tbody.rows[g.z0]?.cells[g.s0];
      if (td?.classList.contains("tp-edit") && !["datum", "auswahl"].includes(spalten[g.s0].art)) { e.preventDefault(); bearbeiten(td, e.key); }
    }
  });

  // ---- Gantt ----------------------------------------------------------------------------------------
  const px = () => ZOOM[zoom];
  const xVon = (iso) => (tagDatum(iso) - t0) / TAG_MS * px();
  const datumVonX = (x) => isoVon(new Date(t0.getTime() + Math.round(x / px()) * TAG_MS));
  function gantt() {
    const plan = kern.plan;
    t0 = tagDatum(plan.start); t0.setUTCDate(t0.getUTCDate() - t0.getUTCDay() + 1 - 7);  // Monday a week before
    const ende = tagDatum(plan.ende); ende.setUTCDate(ende.getUTCDate() + 21);
    const B = Math.max(scroll.clientWidth, (ende - t0) / TAG_MS * px()), H = Math.max(zeilen.length * ZEILE, scroll.clientHeight - 2);
    const dpr = devicePixelRatio || 1;
    for (const [c, w, h] of [[gc, B, H], [sc, B, 40]]) { c.width = w * dpr; c.height = h * dpr; c.style.width = w + "px"; c.style.height = h + "px"; }
    const g = gc.getContext("2d"), k = sc.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0); k.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, B, H); k.clearRect(0, 0, B, 40);
    // timescale: two tiers; weekends shaded (zoom "Tage"), holidays and closures always
    k.font = `11px ${css("--font-ui")}`; k.fillStyle = css("--ink-muted"); k.strokeStyle = css("--line-soft");
    const monate = t("tp.monate");
    for (let d = new Date(t0); d <= ende; d.setUTCDate(d.getUTCDate() + 1)) {
      const x = (d - t0) / TAG_MS * px();
      const wochenende = d.getUTCDay() === 0 || d.getUTCDay() === 6;
      if (wochenende ? zoom === "tage" : !kern.istArbeitstag(isoVon(d))) { g.fillStyle = css(wochenende ? "--wochenende" : "--feiertag"); g.fillRect(x, 0, Math.max(px(), 2), H); }
      if (d.getUTCDate() === 1 || +d === +t0) {
        k.beginPath(); k.moveTo(x, 0); k.lineTo(x, 20); k.stroke();
        k.fillText(zoom === "monate" ? `${monate[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : `${monate[d.getUTCMonth()]} ${d.getUTCFullYear()}`, x + 4, 14);
      }
      if (zoom === "tage") { k.fillText(String(d.getUTCDate()), x + 7, 34); }
      if (d.getUTCDay() === 1 && zoom === "wochen") {
        const kw = isoWoche(d);
        k.beginPath(); k.moveTo(x, 22); k.lineTo(x, 40); k.stroke(); k.fillText(`${t("tp.kw")} ${kw}`, x + 4, 34);
        g.strokeStyle = css("--line-soft"); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      }
    }
    k.beginPath(); k.moveTo(0, 20.5); k.lineTo(B, 20.5); k.moveTo(0, 39.5); k.lineTo(B, 39.5); k.stroke();
    // rows, bars
    balken = [];
    const sel = kern.auswahl.vorgaenge;
    const farben = { krit: css("--warn"), normal: css("--balken"), summe: css("--ink"), basis: css("--basis"),
                     fort: css("--balken-fortschritt"), sel: css("--sel") };
    const ABS = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"], GRP = ["Rohbau", "Hülle", "TGA", "Innenausbau"];
    zeilen.forEach((z, i) => {
      const y = i * ZEILE;
      if (z.art === "vorgang" && sel.has(z.schluessel)) { g.fillStyle = farben.sel; g.fillRect(0, y, B, ZEILE); }
      const a = xVon(z.art === "summe" ? z.start : z.v.start), e = xVon(z.art === "summe" ? z.ende : z.v.ende) + px();
      const basis = z.art === "summe" ? z.basis : z.v.basis;
      if (basis) { g.fillStyle = farben.basis; g.fillRect(xVon(basis.start), y + 15, xVon(basis.ende) + px() - xVon(basis.start), 3); }
      if (z.art === "summe") {
        g.fillStyle = farben.summe;
        g.fillRect(a, y + 6, e - a, 5);
        g.beginPath(); g.moveTo(a, y + 6); g.lineTo(a + 5, y + 6); g.lineTo(a, y + 14); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(e, y + 6); g.lineTo(e - 5, y + 6); g.lineTo(e, y + 14); g.closePath(); g.fill();
        return;
      }
      const v = z.v;
      g.fillStyle = farbe === "kritisch" ? (v.stand === "fertig" ? css("--ist-fertig") : v.kritisch ? farben.krit : farben.normal)
        : farbe === "sollist" ? css(AMPEL[v.abw?.ampel || (v.stand === "fertig" ? "fertig" : "offen")])
        : farbe === "abschnitt" ? css(ABS[(parseInt(v.abschnitt.split(" BA").pop(), 10) - 1) % 6] ?? "--ohne-abschnitt")
        : css(ABS[Math.max(0, GRP.indexOf(v.gruppe))]);
      g.fillRect(a, y + 3, Math.max(3, e - a - 1), 11);
      if (v.fortschritt) { g.fillStyle = farben.fort; g.fillRect(a, y + 7, (e - a - 1) * Math.min(100, v.fortschritt) / 100, 3); }
      if (v.nichtVor) { g.fillStyle = css("--ink"); g.fillText("📌", xVon(v.nichtVor) - 6, y + 13); }
      if (px() >= 9) { g.fillStyle = css("--ink-muted"); g.font = `11px ${css("--font-ui")}`; g.fillText(v.pfad ? v.name : `${v.gewerk}`, e + 4, y + 13); }
      balken.push({ z, v, a, e, y });
    });
    // link arrows (finish/start ends by type)
    const pos = new Map(balken.map((b) => [b.v.schluessel, b]));
    g.lineWidth = 1;
    for (const b of balken) for (const l of b.v.links) {
      if (l.art === "kolonne" && !kolonnenZeigen) continue;
      const p = pos.get(l.von);
      if (!p) continue;
      const typ = l.typ || "EA";
      const x1 = typ[0] === "E" ? p.e : p.a, y1 = p.y + 8;
      const x2 = typ[1] === "A" ? b.a : b.e, y2 = b.y + 8;
      g.strokeStyle = g.fillStyle = l.art === "kolonne" ? css("--ink-faint") : (b.v.kritisch && p.v.kritisch && farbe === "kritisch" ? farben.krit : css("--ink-muted"));
      g.setLineDash(l.art === "kolonne" ? [3, 3] : []);
      g.beginPath(); g.moveTo(x1, y1);
      const xm = typ[1] === "A" ? Math.max(x1 + 6, x2 - 6) : Math.max(x1, x2) + 6;
      g.lineTo(xm, y1); g.lineTo(xm, y2 + (y2 > y1 ? -6 : 6)); g.lineTo(x2, y2 + (y2 > y1 ? -6 : 6));
      g.stroke(); g.setLineDash([]);
      g.beginPath(); const dy = y2 > y1 ? -6 : 6;
      g.moveTo(x2, y2 + dy / 1.5); g.lineTo(x2 - 4, y2 + dy * 1.6); g.lineTo(x2 + 4, y2 + dy * 1.6); g.closePath(); g.fill();
    }
    cursor();
  }
  function isoWoche(d) {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / TAG_MS + 1) / 7);
  }
  function cursor() {
    if (!kern.plan || !t0) return;
    const c = $(".tp-cursor");
    const iso = kern.isoBei(kern.zeit);
    c.style.left = xVon(iso) + (kern.zeit % 1) * px() + "px";
    c.style.height = gc.style.height;
    c.title = t("tp.stichtag", deDatum(iso));
    // the status date: a dashed line at the end of that day
    const s = $(".tp-statuslinie"), sd = kern.zustand.statusdatum;
    s.hidden = !sd;
    if (sd) { s.style.left = xVon(plusTag(sd)) + "px"; s.style.height = gc.style.height; s.title = t("tp.statusLinie", deDatum(sd)); }
  }

  // dragging bars: body = move (start constraint), right end = duration
  let ziehen = null;
  gc.addEventListener("pointerdown", (ev) => {
    const r = gc.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    const b = balken.find((h) => y >= h.y + 2 && y <= h.y + 18 && x >= h.a - 2 && x <= h.e + 4);
    if (!b) {  // click into the chart: set the date
      const iso = datumVonX(x);
      kern.setzeZeit(Math.max(0, kern.tagBei(iso)));
      return;
    }
    kern.waehle({ vorgaenge: [b.v.schluessel], quelle: "terminplan" });
    ziehen = { b, x0: x, art: x > b.e - 6 ? "dauer" : "verschieben", dx: 0 };
    gc.setPointerCapture(ev.pointerId);
  });
  gc.addEventListener("pointermove", (ev) => {
    const r = gc.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (!ziehen) {
      const b = balken.find((h) => y >= h.y + 2 && y <= h.y + 18 && x >= h.a - 2 && x <= h.e + 4);
      gc.style.cursor = b ? (x > b.e - 6 ? "ew-resize" : "grab") : "default";
      gc.title = b ? t("tp.balkenTitel", b.v.name, deDatum(b.v.start), deDatum(b.v.ende), b.v.dauerAktuell ?? b.v.dauer, b.v.puffer) : "";
      return;
    }
    ziehen.dx = x - ziehen.x0;
    const g = gc.getContext("2d"); gantt();
    const { b } = ziehen;
    g.save(); g.globalAlpha = 0.45; g.fillStyle = css("--ink");
    if (ziehen.art === "verschieben") g.fillRect(b.a + ziehen.dx, b.y + 3, b.e - b.a, 11);
    else g.fillRect(b.a, b.y + 3, Math.max(px(), b.e - b.a + ziehen.dx), 11);
    g.restore();
  });
  gc.addEventListener("pointerup", () => {
    if (!ziehen) return;
    const { b, dx, art } = ziehen;
    ziehen = null;
    if (Math.abs(dx) < px() / 2) { gantt(); return; }
    if (art === "verschieben") {
      let iso = datumVonX(b.a + dx);
      for (let i = 0; i < 400 && !kern.istArbeitstag(iso); i++) iso = plusTag(iso);  // to the next working day
      kern.aendereVorgang(b.v.schluessel, { nichtVor: iso });
      meldung(t("tp.verschoben", b.v.gewerk, deDatum(iso)));
    } else {
      const neueTage = Math.max(1, b.v.dauer + Math.round(dx / px() * 5 / 7));
      kern.aendereVorgang(b.v.schluessel, { dauer: neueTage });
    }
  });

  // ---- dialogs ----------------------------------------------------------------------------------------
  function dialog(klasse, html) {
    const d = document.createElement("dialog");
    d.className = `tp-dialog ${klasse}`;
    d.innerHTML = html;
    document.body.append(d);
    d.addEventListener("close", () => d.remove());
    d.showModal();
    return d;
  }
  /** a small question with one text field; resolves to the text or null */
  function frage(titel, vorschlag = "") {
    return new Promise((fertig) => {
      const d = dialog("tp-frage", `<form method="dialog"><label>${esc(titel)}<input type="text" value="${esc(vorschlag)}"></label>
        <div class="pn-knoepfe"><button value="ok" class="primaer">${t("dlg.ok")}</button><button value="nein" formnovalidate>${t("dlg.abbrechen")}</button></div></form>`);
      const inp = d.querySelector("input"); inp.select();
      d.addEventListener("close", () => fertig(d.returnValue === "ok" ? inp.value.trim() : null));
    });
  }

  function spaltenDialog() {
    const d = dialog("tp-spaltendialog", `<h3>${t("sp.titel")}</h3>
      <div class="pn-knoepfe"><select class="sp-satz"></select><button class="sp-merken">${t("sp.satzMerken")}</button><button class="sp-satzweg pn-weg" title="${t("sp.satzLoeschen")}">×</button></div>
      <ol class="sp-liste"></ol>
      <p class="pn-hinweis">${t("sp.hinweis")}</p>
      <fieldset class="sp-neu"><legend>${t("sp.eigene")}</legend>
        <label>${t("sp.name")} <input type="text" class="sp-name" placeholder="${esc(t("sp.namePlatzhalter"))}"></label>
        <label>${t("sp.typ")} <select class="sp-typ">${kern.FELD_TYPEN.map((x) => `<option value="${x}">${t("feld.typ." + x)}</option>`).join("")}</select></label>
        <label class="sp-opt" hidden>${t("sp.optionen")} <input type="text" class="sp-optionen" placeholder="${esc(t("sp.optionenPlatzhalter"))}"></label>
        <button class="sp-anlegen">${t("sp.anlegen")}</button></fieldset>
      <form method="dialog"><button class="primaer">${t("sp.fertig")}</button></form>`);
    const zeichnen = () => {
      const U = u(), alle = kern.spalten(), sichtbar = kern.tabelle.spalten.filter((id) => alle.some((s) => s.id === id));
      const reihe = [...sichtbar.map((id) => alle.find((s) => s.id === id)), ...alle.filter((s) => !sichtbar.includes(s.id))];
      d.querySelector(".sp-liste").innerHTML = reihe.map((s) => `<li draggable="true" data-id="${esc(s.id)}">
        <label><input type="checkbox" ${sichtbar.includes(s.id) ? "checked" : ""} ${s.id === "name" ? "disabled" : ""}> ${esc(s.titel(U))}
        <span class="pn-hinweis">${esc(s.titelLang ? s.titelLang(U) : "")}</span></label>
        <span><button class="sp-hoch pn-weg" title="${t("sp.hoch")}">↑</button><button class="sp-runter pn-weg" title="${t("sp.runter")}">↓</button>
        ${s.eigen ? `<button class="sp-weg pn-weg" title="${t("sp.loeschen")}">🗑</button>` : ""}</span></li>`).join("");
      const saetze = kern.spaltensaetze();
      d.querySelector(".sp-satz").innerHTML = Object.keys(saetze).map((n) => `<option value="${esc(n)}">${esc(["standard", "sollist", "kosten"].includes(n) ? t("tp.satz." + n) : n)}</option>`).join("");
      d.querySelector(".sp-satz").value = kern.tabelle.satz;
      d.querySelector(".sp-satzweg").disabled = ["standard", "sollist", "kosten"].includes(kern.tabelle.satz);
    };
    const reihenfolge = () => [...d.querySelectorAll(".sp-liste li")].filter((li) => li.querySelector("input").checked).map((li) => li.dataset.id);
    d.querySelector(".sp-liste").addEventListener("change", () => kern.setzeSpalten(reihenfolge()));
    d.querySelector(".sp-liste").addEventListener("click", (e) => {
      const li = e.target.closest("li");
      if (!li) return;
      if (e.target.closest(".sp-hoch") && li.previousElementSibling) li.parentNode.insertBefore(li, li.previousElementSibling);
      else if (e.target.closest(".sp-runter") && li.nextElementSibling) li.parentNode.insertBefore(li.nextElementSibling, li);
      else if (e.target.closest(".sp-weg")) {
        const sp = kern.spalte(li.dataset.id);
        if (confirm(t("sp.loeschenFrage", sp.titel(u())))) kern.feldLoeschen(li.dataset.id.slice(2));
        return;
      } else return;
      kern.setzeSpalten(reihenfolge());
    });
    let gezogen = null;
    d.querySelector(".sp-liste").addEventListener("dragstart", (e) => { gezogen = e.target.closest("li"); });
    d.querySelector(".sp-liste").addEventListener("dragover", (e) => {
      const li = e.target.closest("li");
      if (!gezogen || !li || li === gezogen) return;
      e.preventDefault();
      const r = li.getBoundingClientRect();
      li.parentNode.insertBefore(gezogen, e.clientY > r.top + r.height / 2 ? li.nextSibling : li);
    });
    d.querySelector(".sp-liste").addEventListener("drop", (e) => { e.preventDefault(); gezogen = null; kern.setzeSpalten(reihenfolge()); });
    d.querySelector(".sp-satz").onchange = (e) => kern.spaltensatzWaehlen(e.target.value);
    d.querySelector(".sp-merken").onclick = async () => {
      const n = await frage(t("sp.satzFrage"));
      if (n) try { kern.spaltensatzMerken(n); } catch (err) { meldung(err.message, true); }
    };
    d.querySelector(".sp-satzweg").onclick = () => kern.spaltensatzLoeschen(kern.tabelle.satz);
    d.querySelector(".sp-typ").onchange = (e) => { d.querySelector(".sp-opt").hidden = e.target.value !== "auswahl"; };
    d.querySelector(".sp-anlegen").onclick = () => {
      kern.feldAnlegen({ name: d.querySelector(".sp-name").value, typ: d.querySelector(".sp-typ").value, optionen: d.querySelector(".sp-optionen").value });
      d.querySelector(".sp-name").value = ""; d.querySelector(".sp-optionen").value = "";
    };
    const aus = kern.on("tabelle", zeichnen), aus2 = kern.on("plan", zeichnen);
    d.addEventListener("close", () => { aus(); aus2(); });
    zeichnen();
  }

  function gemeinsamDialog() {
    const sel = [...kern.auswahl.vorgaenge];
    if (!sel.length) { meldung(t("gm.keine"), true); return; }
    const U = u(), bearbeitbar = kern.spalten().filter((s) => s.setzen);
    const d = dialog("tp-gemeinsam", `<form method="dialog"><h3>${t("gm.titel", sel.length)}</h3>
      <label>${t("gm.spalte")} <select class="gm-spalte">${bearbeitbar.map((s) => `<option value="${esc(s.id)}">${esc(s.titel(U))}</option>`).join("")}</select></label>
      <label>${t("gm.wert")} <span class="gm-feld"></span></label>
      <p class="pn-hinweis">${t("gm.hinweis")}</p>
      <div class="pn-knoepfe"><button value="ok" class="primaer">${t("dlg.ok")}</button><button value="nein">${t("dlg.abbrechen")}</button></div></form>`);
    const feld = () => {
      const sp = kern.spalte(d.querySelector(".gm-spalte").value);
      d.querySelector(".gm-feld").innerHTML = sp.art === "datum" ? `<input type="date">`
        : sp.art === "auswahl" && sp.optionen ? `<select><option value=""></option>${sp.optionen.map((o) => `<option>${esc(o)}</option>`).join("")}</select>` : `<input type="text">`;
    };
    d.querySelector(".gm-spalte").onchange = feld; feld();
    d.addEventListener("close", () => {
      if (d.returnValue !== "ok") return;
      const id = d.querySelector(".gm-spalte").value, wert = d.querySelector(".gm-feld > *").value;
      const r = kern.gemeinsamSetzen(sel, id, wert, kontext());
      rueckmeldung(r, t("tp.eingefuegt", r.gesetzt, r.uebersprungen));
    });
  }

  /** Zusatzvorgänge: on/off, name, who does it, duration, LV items; the place in the plan is shown */
  function zusatzDialog() {
    const d = dialog("tp-zusatzdialog", `<h3>${t("zu.titel")}</h3><p class="pn-hinweis">${t("zu.hinweis")}</p>
      <table class="pn-tabelle"><thead><tr><th>${t("zu.h.an")}</th><th>${t("zu.h.name")}</th><th>${t("zu.h.gewerk")}</th>
        <th class="n">${t("zu.h.dauer")}</th><th>${t("zu.h.anker")}</th><th title="${esc(t("zu.ozTitel"))}">${t("zu.h.oz")}</th></tr></thead><tbody></tbody></table>
      <datalist id="tp-zu-gewerke"><option value="Gerüstarbeiten"><option value="Rohbau"><option value="Baulogistik"><option value="Baustelle"><option value="Reinigung"></datalist>
      <div class="pn-knoepfe"><button class="zu-reset">${t("zu.zuruecksetzen")}</button></div>
      <form method="dialog"><button class="primaer">${t("zu.fertig")}</button></form>`);
    const namen = () => Object.fromEntries(kern.zusatz().map((e) => [e.id, e.name]));
    const lage = (e) => {
      const [art, rest = ""] = e.anker.split(/:(.*)/);
      if (art === "zwischen") { const [a, b] = rest.split(","), n = namen(); return t("zu.anker.zwischen", n[a] || a, n[b] || b); }
      return art === "vor" || art === "nach" || art === "mit" ? t(`zu.anker.${art}`, rest.split(",").join(" / ")) : t(`zu.anker.${art}`);
    };
    const zeichnen = () => {
      const plan = kern.plan;
      d.querySelector("tbody").innerHTML = kern.zusatz().map((e) => {
        const v = plan?.vorgaenge.find((x) => x.schluessel === e.schluessel), spanne = e.anker.startsWith("zwischen:");
        return `<tr data-id="${esc(e.id)}"><td><input type="checkbox" class="zu-an" ${e.aus ? "" : "checked"}></td>
          <td><input type="text" class="zu-name" value="${esc(e.name)}"></td>
          <td><input type="text" class="zu-gewerk" list="tp-zu-gewerke" value="${esc(e.gewerk)}"></td>
          <td class="n">${spanne ? `<span title="${esc(t("zu.folgt"))}">${v ? v.dauer : "–"}</span>` : `<input type="number" class="zu-dauer" min="1" step="1" value="${e.dauer}"${e.anker.startsWith("mit:") ? ` title="${esc(t("zu.nachlauf"))}"` : ""}>`}</td>
          <td>${esc(lage(e))}${!e.aus && !e.imPlan ? ` <span class="pn-hinweis">${esc(t("zu.nichtImPlan"))}</span>` : ""}</td>
          <td><input type="text" class="zu-oz" value="${esc(e.oz.join("; "))}" title="${esc(t("zu.ozTitel"))}"></td></tr>`;
      }).join("");
    };
    d.querySelector("tbody").addEventListener("change", (ev) => {
      const tr = ev.target.closest("tr"), id = tr?.dataset.id, c = ev.target.classList;
      if (!id) return;
      try {
        if (c.contains("zu-an")) kern.setzeZusatz(id, { aus: !ev.target.checked });
        else if (c.contains("zu-name")) kern.setzeZusatz(id, { name: ev.target.value.trim() || id });
        else if (c.contains("zu-gewerk")) kern.setzeZusatz(id, { gewerk: ev.target.value.trim() });
        else if (c.contains("zu-dauer")) kern.setzeZusatz(id, { dauer: Math.round(+ev.target.value) });
        else if (c.contains("zu-oz")) kern.setzeZusatz(id, { oz: ev.target.value });
      } catch (err) { meldung(err.message, true); zeichnen(); }
    });
    d.querySelector(".zu-reset").onclick = () => kern.zusatzZuruecksetzen();
    const aus = kern.on("plan", zeichnen);
    d.addEventListener("close", aus);
    zeichnen();
  }

  const istKurz = (i) => !i ? t("ist.kurz.offen") : i.ende ? t("ist.kurz.fertig", deDatum(i.anfang), deDatum(i.ende))
    : `${t("ist.kurz.ab", deDatum(i.anfang))}${i.prozent ? ` · ${Math.round(i.prozent)} %` : ""}${i.rest != null ? ` · ${t("ist.kurz.rest", i.rest)}` : ""}`;
  function importDialog() {
    const d = dialog("tp-importdialog", `<h3>${t("im.titel")}</h3><p class="pn-hinweis">${t("im.hinweis")}</p>
      <textarea class="im-text" rows="7" spellcheck="false" placeholder="Vorgang-Nr&#9;Ist-Anfang&#9;Ist-Ende&#9;Menge/%"></textarea>
      <div class="pn-knoepfe"><label class="tp-import-label">${t("im.datei")}<input type="file" class="im-datei" accept=".csv,.txt,.tsv" hidden></label>
        <button class="im-vorschau">${t("im.vorschau")}</button></div>
      <div class="im-ergebnis"></div>
      <form method="dialog" class="pn-knoepfe"><button value="ok" class="primaer im-ok" disabled>${t("im.uebernehmen", 0)}</button><button value="nein">${t("dlg.abbrechen")}</button></form>`);
    const text = d.querySelector(".im-text");
    const vorschau = () => {
      const r = kern.istImportVorschau(text.value);
      const fehlerhaft = r.zeilen.filter((z) => z.fehler).length;
      d.querySelector(".im-ergebnis").innerHTML = `<p>${t("im.zusammen", r.zeilen.length, fehlerhaft, r.aenderungen)}</p>
        <div class="im-tabelle"><table class="pn-tabelle"><thead><tr><th class="n">${t("im.h.zeile")}</th><th>${t("im.h.vorgang")}</th><th>${t("im.h.vorher")}</th><th>${t("im.h.nachher")}</th><th>${t("im.h.meldung")}</th></tr></thead>
        <tbody>${r.zeilen.map((z) => `<tr class="${z.fehler ? "im-fehler" : ""}"><td class="n">${z.nr}</td><td>${esc(z.vorgang ? `${z.vorgang.id} ${z.vorgang.name}` : z.roh.join(" · "))}${z.ziel?.art === "element" ? ` <span class="pn-hinweis">(${esc(z.ziel.id)})</span>` : ""}</td>
          <td>${z.fehler ? "" : esc(istKurz(z.vorher))}</td><td>${z.fehler ? "" : esc(istKurz(z.nachher))}</td><td>${esc(z.fehler || "")}</td></tr>`).join("")}</tbody></table></div>`;
      const ok = d.querySelector(".im-ok");
      ok.disabled = !r.aenderungen; ok.textContent = r.aenderungen ? t("im.uebernehmen", r.aenderungen) : t("im.keine");
    };
    d.querySelector(".im-vorschau").onclick = vorschau;
    text.addEventListener("input", () => { clearTimeout(text._z); text._z = setTimeout(vorschau, 300); });
    d.querySelector(".im-datei").onchange = async (e) => { const f = e.target.files[0]; if (f) { text.value = await f.text(); vorschau(); } };
    d.addEventListener("close", () => {
      if (d.returnValue !== "ok") return;
      try { const r = kern.istImportieren(text.value); meldung(t("im.fertig", r.zeilen, r.fehler), r.fehler > 0); }
      catch (err) { meldung(err.message, true); }
    });
  }

  // ---- toolbar ----------------------------------------------------------------------------------------
  const meldungEl = $(".tp-meldung");
  let meldungZeit = null;
  function meldung(text, fehler = false) {
    meldungEl.textContent = text; meldungEl.classList.toggle("tp-fehler", fehler);
    clearTimeout(meldungZeit); meldungZeit = setTimeout(() => { meldungEl.textContent = ""; }, fehler ? 12000 : 7000);
  }
  $(".tp-quelle").onchange = (e) => {
    try { const r = kern.quelleWaehlen(e.target.value); if (r.warnung) meldung(r.warnung); } catch (err) { meldung(err.message, true); }
    leisteStand();
  };
  $(".tp-gliederung").onchange = (e) => { gliederung = e.target.value; gliederungGewaehlt = true; zu.clear(); bereich = null; neu(); };
  $(".tp-filter").onchange = (e) => { filter = e.target.value; bereich = null; neu(); };
  $(".tp-suche").oninput = (e) => { suche = e.target.value; bereich = null; neu(); };
  $(".tp-sucheIn").onchange = (e) => { sucheIn = e.target.value; if (suche) neu(); };
  $(".tp-zoom").onchange = (e) => { zoom = e.target.value; gantt(); };
  $(".tp-balkenfarbe").onchange = (e) => { farbe = e.target.value; gantt(); };
  $(".tp-kolonnen").onchange = (e) => { kolonnenZeigen = e.target.checked; gantt(); };
  $(".tp-auf").onclick = () => { zu.clear(); neu(); };
  $(".tp-zu").onclick = () => { for (const z of alleZeilen) if (z.art === "summe" && z.ebene >= 1) zu.add(z.schluessel); neu(); };
  $(".tp-status").onchange = (e) => { try { kern.setzeStatusdatum(e.target.value || null); } catch (err) { meldung(err.message, true); } };
  $(".tp-status-stichtag").onclick = () => kern.setzeStatusdatum(kern.isoBei(Math.max(0, Math.ceil(kern.zeit) - 1)));
  $(".tp-status-weg").onclick = () => kern.setzeStatusdatum(null);
  $(".tp-basisplan").onchange = (e) => kern.basisplanWaehlen(e.target.value === "" ? null : +e.target.value);
  $(".tp-basis").onclick = async () => {
    const n = await frage(t("tp.basisFrage"), t("tp.basisVorschlag", deDatum(kern.zustand.statusdatum || isoVon(new Date()))));
    if (n == null) return;
    kern.basisplanFestlegen(n);
    meldung(t("tp.basisGespeichert", kern.basisplan.name));
  };
  $(".tp-basis-weg").onclick = () => { const b = kern.basisplan; if (b && confirm(t("tp.basisLoeschenFrage", b.name))) kern.basisplanLoeschen(); };
  $(".tp-satz").onchange = (e) => kern.spaltensatzWaehlen(e.target.value);
  $(".tp-spalten").onclick = spaltenDialog;
  $(".tp-gemeinsam").onclick = gemeinsamDialog;
  $(".tp-istimport").onclick = importDialog;
  $(".tp-csv").onclick = () => {
    const csv = kern.tabelleCsv({ zeilen: zeilen.map((z) => (z.art === "summe" ? z : { art: "vorgang", schluessel: z.schluessel })), spalten: spalten.map((s) => s.id), kontext: kontext() });
    kern.herunterladen(`${kern.dateiname}_Terminplan.csv`, csv, "text/csv;charset=utf-8");
  };
  $(".tp-reset").onclick = () => { kern.alleAenderungenZuruecksetzen(); meldung(t("tp.verworfen")); };
  $(".tp-zusatzknopf").onclick = zusatzDialog;
  $(".tp-drucken").onclick = () => kern.dienste.druck?.oeffnen();  // registered by komponenten/druck.js
  $(".tp-export").onclick = () => kern.herunterladen(`${kern.dateiname}_Terminplan.xml`, kern.exportMsProject(), "application/xml");
  $(".tp-import").onchange = async (e) => {
    const datei = e.target.files[0];
    if (!datei) return;
    try { const r = kern.importMsProject(await datei.text()); meldung(t("tp.importiertIst", r.gefunden, r.geaendert, r.ist)); }
    catch (err) { meldung(err.message, true); }
    e.target.value = "";
  };
  $(".tp-fb").onchange = async (e) => {
    const datei = e.target.files[0];
    if (!datei) return;
    try { const r = kern.fruehesterBeginnImportieren(await datei.text(), datei.name); meldung(t("tp.fbGelesen", r.lose, r.vorgaenge, r.spaeter, r.ohneTreffer), r.ohneTreffer.length > 0); }
    catch (err) { meldung(err.message, true); }
    e.target.value = "";
  };
  $(".tp-fb-weg").onclick = () => kern.fruehesterBeginnEntfernen();
  function leisteStand() {
    const z = kern.zustand;
    $(".tp-reset").disabled = !Object.keys(z.aenderungen).length;
    $(".tp-status").value = z.statusdatum || "";
    $(".tp-status-weg").disabled = !z.statusdatum;
    $(".tp-basisplan").innerHTML = `<option value="">${t("tp.basisKeiner")}</option>` + z.basisplaene.map((b, i) => `<option value="${i}">${esc(b.name)}</option>`).join("");
    $(".tp-basisplan").value = z.basisAktiv == null ? "" : String(z.basisAktiv);
    $(".tp-basis-weg").disabled = z.basisAktiv == null;
    $(".tp-fb-weg").disabled = !z.fruehesterBeginn;
    // the source: offered only when the model carries a schedule
    const modell = kern.terminplaeneImModell(), q = $(".tp-quelle"), eigen = kern.quelle === "eigen";
    $(".tp-quelle-label").hidden = !modell.length;
    if (modell.length) {
      q.innerHTML = `<option value="skizze">${t("tp.q.skizze")}</option><option value="eigen">${esc(t("tp.q.modell", modell[0].vorgaenge))}</option>`;
      q.value = kern.quelle;
    }
    const ohne = eigen ? kern.plan?.ohneVorgang?.length || 0 : 0;
    $(".tp-ohnevorgang").hidden = !ohne;
    $(".tp-ohnevorgang").textContent = ohne ? t("tp.ohneVorgang", ohne) : "";
    // the Zusatzvorgänge belong to the sketch: an own schedule has its own site set-up, scaffold and handover
    $(".tp-zusatzknopf").disabled = eigen;
    $(".tp-zusatzknopf").title = eigen ? t("q.nurSkizze") : t("tp.zusatzTitel");
  }

  // splitter between table and chart, like MS Project
  const koerper = $(".tp-koerper");
  $(".tp-griff").addEventListener("pointerdown", (ev) => {
    const start = ev.clientX, b = links.getBoundingClientRect().width;
    const zug = (e) => { koerper.style.gridTemplateColumns = `${Math.max(160, b + e.clientX - start)}px 6px 1fr`; };
    const los = () => { removeEventListener("pointermove", zug); removeEventListener("pointerup", los); gantt(); };
    addEventListener("pointermove", zug); addEventListener("pointerup", los);
  });
  // scroll sync: table and chart share the vertical position, header follows horizontally
  scroll.addEventListener("scroll", () => { links.scrollTop = scroll.scrollTop; kopf.scrollLeft = scroll.scrollLeft; });
  links.addEventListener("wheel", (e) => { if (e.shiftKey) return; scroll.scrollTop += e.deltaY; e.preventDefault(); }, { passive: false });

  function neu() {
    if (!kern.plan) return;
    zeilen = zeilenBauen(kern.plan);
    if (bereich && (bereich.a.z >= zeilen.length || bereich.f.z >= zeilen.length || bereich.f.s >= spalten.length)) bereich = null;
    tabelle(); gantt(); leisteStand();
  }
  kern.on("plan", neu);
  kern.on("verlauf", leisteStand);
  kern.on("thema", () => gantt());
  kern.on("tabelle", () => { kopfBauen(); neu(); });
  kern.on("zeit", () => { cursor(); if (filter === "laufend") neu(); });
  kern.on("fehler", (f) => meldung(f, true));
  kern.on("auswahl", (a) => {
    if (filter === "auswahl") neu(); else { tabelle(); gantt(); }
    if (a.quelle !== "terminplan" && a.vorgaenge.size) {
      const i = zeilen.findIndex((z) => z.art === "vorgang" && a.vorgaenge.has(z.schluessel));
      if (i >= 0) scroll.scrollTop = Math.max(0, i * ZEILE - scroll.clientHeight / 3);
    }
  });
  new ResizeObserver(() => kern.plan && gantt()).observe(scroll);
  kopfBauen();
  neu();
  return { gruppen, neu, get bereich() { return bereich; }, waehleZellen(a, f) { bereich = { a, f }; aktiv = true; markieren(); }, einfuegen };
}
