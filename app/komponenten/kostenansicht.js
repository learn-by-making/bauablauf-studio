// Costs (5D): key figures (total, planned value, earned value, actual cost, SPI, CPI), the
// S-curve per week against the baseline, cost tracking per LV position / task / Los / trade /
// cost group, cash flow per week and the progress report (Leistungsmeldung) at the status date,
// each as CSV for Excel; the price table (positions without a price, benchmarks per trade or
// cost group), awarded prices from LV-Studio, and actual costs (Abschläge, Rechnungen).
// Talks only to the core (kern.js).
//
//   montiereKosten(element, kern)        (file name kostenansicht.js: the bundler names modules by file name, kosten.js is the core part)

import { fuge } from "../fugen.js";
import { esc, datumLang } from "../tabelle.js";

// a token's value; a name without a value gets the faint ink (no fixed colour)
const css = (v) => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue(v).trim() || s.getPropertyValue("--ink-faint").trim(); };
const TABELLEN = ["positionen", "vorgaenge", "lose", "gewerke", "kg", "vergabe", "wochen", "leistungsmeldung"];

export function montiereKosten(wurzel, kern) {
  const t = kern.t;
  const euro = (x, n = 0) => (x == null ? "–" : `${x.toLocaleString(kern.locale(), { maximumFractionDigits: n, minimumFractionDigits: n })} €`);
  const zahl = (x, n = 2) => (x == null ? "" : x.toLocaleString(kern.locale(), { maximumFractionDigits: n }));
  const datum = (iso) => datumLang({ kern }, iso);
  wurzel.classList.add("ko");
  wurzel.innerHTML = `
    <div class="ko-leiste" data-kopf>
      <span class="ko-zahlen"></span>
      <span class="tp-trenner"></span>
      <span class="kopf-rechts"><label>${t("ko.tabelle")} <select class="ko-wahl">${TABELLEN.map((n) => `<option value="${n}">${t("ko.t." + n)}</option>`).join("")}</select></label>
      <button class="ko-csv" title="${t("ko.csvTitel")}">CSV</button>
      <button class="ko-alle" title="${t("ko.alleTitel")}">${t("ko.alle")}</button>
      <button class="ko-json" title="${t("ko.jsonTitel")}">${t("ko.json")}</button></span>
    </div>
    <div class="ko-koerper">
      <div class="ko-haupt">
        <div class="ko-kurve"><canvas></canvas><div class="ko-legende"></div></div>
        <p class="ko-voll pn-hinweis"></p>
        <div class="ko-tabelle-rahmen"><table class="ko-tabelle"><thead></thead><tbody></tbody></table></div>
      </div>
      <aside class="ko-seite">
        <details class="ko-fach" open><summary>${t("ko.preise")}</summary>
          <p class="pn-hinweis">${t("ko.preiseHinweis")}</p>
          <div class="ko-preise"></div>
          <div class="pn-knoepfe"><button class="ko-preise-csv">${t("ko.preiseCsv")}</button>
            <label class="tp-import-label">${t("ko.preiseImport")}<input type="file" class="ko-preise-datei" accept=".csv,.txt" hidden></label></div>
        </details>
        <details class="ko-fach"><summary>${t("ko.lv")}</summary>
          <p class="pn-hinweis">${t("ko.lvHinweis")}</p>
          <div class="pn-knoepfe"><label class="tp-import-label">${t("ko.lvImport")}<input type="file" class="ko-lv-datei" accept=".json" hidden></label>
            <button class="ko-lv-weg">${t("ko.lvWeg")}</button></div>
          <p class="ko-lv-stand pn-hinweis"></p>
        </details>
        <details class="ko-fach" open><summary>${t("ko.ist")}</summary>
          <p class="pn-hinweis">${t("ko.istHinweis")}</p>
          <table class="pn-tabelle ko-ist"><thead><tr><th>${t("ko.h.datum")}</th><th class="n">${t("ko.h.betrag")}</th><th>${t("ko.h.ziel")}</th><th>${t("ko.h.text")}</th><th></th></tr></thead><tbody></tbody></table>
          <div class="ko-ist-neu"><input type="date" class="ko-i-datum"><input type="text" class="ko-i-betrag" placeholder="${esc(t("ko.h.betrag"))}">
            <input type="text" class="ko-i-ziel" placeholder="${esc(t("ko.zielPlatzhalter"))}"><input type="text" class="ko-i-text" placeholder="${esc(t("ko.textPlatzhalter"))}">
            <button class="ko-i-hinzu">+</button></div>
          <textarea class="ko-ist-text im-text" rows="3" placeholder="${esc(t("ko.istEinfuegen"))}"></textarea>
          <div class="pn-knoepfe"><button class="ko-ist-uebernehmen">${t("ko.istUebernehmen")}</button></div>
        </details>
        <p class="ko-meldung pn-status" role="status"></p>
      </aside>
    </div>`;
  const $ = (s) => wurzel.querySelector(s);
  // movable gaps: curve | table, main part | side column
  $(".ko-kurve").after(fuge({ achse: "y", variable: "--kosten-kurve", ziel: () => $(".ko-kurve"), min: 80, max: () => $(".ko-haupt").clientHeight * 0.7, name: t("fuge.name") }));
  $(".ko-seite").before(fuge({ achse: "x", variable: "--kosten-seite", ziel: () => $(".ko-seite"), richtung: -1, min: 220, max: () => $(".ko-koerper").clientWidth * 0.6, name: t("fuge.name") }));
  let wahl = "positionen";
  const meldung = (text, fehler = false) => { const m = $(".ko-meldung"); m.textContent = text; m.classList.toggle("pn-fehler", fehler); };

  function zahlen() {
    const k = kern.kosten;
    if (!k) return;
    const s = k.summen;
    const w = [[t("ko.gesamt"), euro(s.wert)], [t("ko.pv"), euro(s.pv)], [t("ko.ev"), euro(s.ev)], [t("ko.ac"), euro(s.ac)],
      ["SPI", s.spi == null ? "–" : zahl(s.spi, 2)], ["CPI", s.cpi == null ? "–" : zahl(s.cpi, 2)], [t("ko.stichtag"), datum(k.stichtag)]];
    $(".ko-zahlen").innerHTML = w.map(([a, b]) => `<span class="pn-zahl">${a} <b>${b}</b></span>`).join("");
    const v = k.vollstaendigkeit;
    const ohne = v.mengenOhnePreis.map((m) => `${zahl(m.menge, 1)} ${t.einheit(m.einheit)}`).join(" · ");
    $(".ko-voll").innerHTML = `${t("ko.voll", v.linienMitPreis, v.linien, v.elementeOhnePreis, v.elemente)}${ohne ? ` ${t("ko.vollMengen", esc(ohne))}` : ""}`
      + ` · ${Object.entries(v.quellen).map(([q, n]) => `${esc(kern.QUELLEN[q === "ohne" ? "" : q][kern.sprache === "en" ? 1 : 0])}: ${n}`).join(", ")}`
      + (k.basisplan ? ` · ${t("ko.basis", esc(k.basisplan))}` : ` · ${t("ko.ohneBasis")}`)
      + (s.acOhneZiel ? ` · ${t("ko.acOhneZiel", euro(s.acOhneZiel))}` : "");
  }

  function kurve() {
    const k = kern.kosten, c = $(".ko-kurve canvas");
    if (!k || !c.clientWidth) return;
    const B = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1;
    c.width = B * dpr; c.height = H * dpr;
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, B, H);
    const W = k.wochen, L = 64, R = 12, O = 12, U = 26;
    const max = Math.max(1, ...W.map((w) => Math.max(w.sollBasisKum, w.sollAktuellKum, w.evKum || 0, w.acKum)));
    const x = (i) => L + i / Math.max(1, W.length - 1) * (B - L - R), y = (v) => H - U - v / max * (H - U - O);
    g.font = `11px ${css("--font-ui")}`; g.strokeStyle = css("--line-soft"); g.fillStyle = css("--ink-faint");
    for (let i = 0; i <= 4; i++) {
      const v = max * i / 4; g.beginPath(); g.moveTo(L, y(v)); g.lineTo(B - R, y(v)); g.stroke();
      g.fillText(t("ko.mio", (v / 1e6).toLocaleString(kern.locale(), { maximumFractionDigits: 2 })), 4, y(v) + 4);
    }
    const schritt = Math.max(1, Math.ceil(W.length / 12));
    W.forEach((w, i) => { if (i % schritt === 0) g.fillText(w.kw.slice(5), x(i) - 10, H - 8); });
    const linien = [["sollBasisKum", "--basis", [5, 4], t("ko.l.basis")], ["sollAktuellKum", "--akzent-daten", [], t("ko.l.aktuell")],
      ["evKum", "--ist-fertig", [], t("ko.l.ev")], ["acKum", "--ist-spaet", [], t("ko.l.ac")]];
    for (const [f, farbe, strich] of linien) {
      g.strokeStyle = css(farbe); g.lineWidth = 2; g.setLineDash(strich); g.beginPath();
      let an = false;
      W.forEach((w, i) => { if (w[f] == null || (f === "acKum" && w.von > k.stichtag && i > 0 && W[i - 1].acKum === w.acKum)) return; if (an) g.lineTo(x(i), y(w[f])); else { g.moveTo(x(i), y(w[f])); an = true; } });
      g.stroke();
    }
    g.setLineDash([]); g.lineWidth = 1;
    const si = W.findIndex((w) => w.von <= k.stichtag && k.stichtag <= w.bis);
    if (si >= 0) { g.strokeStyle = css("--status"); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x(si), O); g.lineTo(x(si), H - U); g.stroke(); g.setLineDash([]); }
    $(".ko-legende").innerHTML = linien.map(([, farbe, strich, n]) => `<span><i style="background:var(${farbe})${strich.length ? ";opacity:.7" : ""}"></i>${esc(n)}</span>`).join("");
  }

  function tabelle() {
    const tab = kern.kostenTabellen()[wahl];
    const def = kern.KOSTEN_TABELLEN[wahl], spalten = def.spalten || [["gruppe", "", "", "t"], ...Array(tab.kopf.length - 1).fill(["", "", "", "m"])];
    $(".ko-tabelle thead").innerHTML = `<tr>${tab.kopf.map((h, i) => `<th class="${spalten[i]?.[3] !== "t" && spalten[i]?.[3] !== "d" ? "n" : ""}">${esc(h)}</th>`).join("")}</tr>`;
    const quelle = tab.kopf.length && spalten.findIndex((s) => s[0] === "quelle");
    // the cells are the CSV values; on screen, numbers get thousands separators (the CSV stays plain for Excel)
    const gruppiert = (c) => {
      const m = /^(-?)(\d+)([.,]\d+)?$/.exec(String(c));
      if (!m || m[2].length < 5) return c;
      return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, kern.sprache === "en" ? "," : ".") + (m[3] || "");
    };
    $(".ko-tabelle tbody").innerHTML = tab.zeilen.map((z) => `<tr${quelle >= 0 && z[quelle] === kern.QUELLEN[""][kern.sprache === "en" ? 1 : 0] ? ' class="ko-ohne"' : ""}>${z.map((c, i) => {
      const zahl = spalten[i]?.[3] !== "t" && spalten[i]?.[3] !== "d";
      return `<td class="${zahl ? "n" : ""}">${esc(zahl ? gruppiert(c) : c)}</td>`;
    }).join("")}</tr>`).join("");
  }

  function preise() {
    const zeilen = kern.preisZeilen();
    $(".ko-preise").innerHTML = zeilen.length ? `<table class="pn-tabelle"><tbody>${zeilen.map((r) => `<tr><td>${esc(t("ko.art." + r.art))}</td>
      <td title="${esc(r.schluessel)}">${esc(r.art === "position" ? `${r.schluessel} ${r.name}` : r.name)}${r.menge != null ? ` <span class="pn-hinweis">${zahl(r.menge, 1)}</span>` : ""}</td>
      <td class="n"><input type="text" class="ko-ep" data-art="${r.art}" data-s="${esc(r.schluessel)}" value="${r.ep != null ? esc(zahl(r.ep, 4)) : ""}" placeholder="${esc(t("ko.ohnePreis"))}"> €/${esc(t.einheit(r.einheit))}</td></tr>`).join("")}</tbody></table>`
      : `<p class="pn-hinweis">${t("ko.allePreise")}</p>`;
    wurzel.querySelectorAll(".ko-ep").forEach((i) => { i.onchange = () => { try { kern.setzePreis(i.dataset.art, i.dataset.s, i.value.trim() || null); } catch (e) { meldung(e.message, true); } }; });
    const n = Object.keys(kern.zustand.lvPreise).length;
    const auftraege = Object.entries(kern.zustand.lvAuftraege || {}).filter(([, x]) => x.auftragnehmer);
    $(".ko-lv-stand").textContent = (n ? t("ko.lvStand", n) : "") + auftraege.map(([los, x]) => ` Los ${los}: ${x.auftragnehmer}${x.datum ? ` (${new Date(x.datum + "T00:00:00Z").toLocaleDateString(kern.locale(), { timeZone: "UTC" })})` : ""}.`).join("");
    $(".ko-lv-weg").disabled = !n;
  }

  function istKosten() {
    $(".ko-ist tbody").innerHTML = kern.zustand.istKosten.map((k, i) => `<tr><td>${datum(k.datum)}</td><td class="n">${euro(k.betrag, 2)}</td>
      <td>${esc(kern.kostenZielText(k.ziel))}</td><td>${esc(k.text)}</td><td><button class="pn-weg" data-i="${i}" title="${esc(t("ko.istEntfernen"))}">×</button></td></tr>`).join("")
      || `<tr><td colspan="5" class="pn-hinweis">${t("ko.keineIst")}</td></tr>`;
    wurzel.querySelectorAll(".ko-ist .pn-weg").forEach((b) => { b.onclick = () => kern.istKostenEntfernen(+b.dataset.i); });
  }

  function zeichnen() {
    if (!kern.plan || !wurzel.isConnected) return;
    zahlen(); tabelle(); kurve();
    if (!wurzel.querySelector(".ko-seite").contains(document.activeElement)) { preise(); istKosten(); }
  }

  $(".ko-wahl").onchange = (e) => { wahl = e.target.value; tabelle(); };
  const csvName = (n) => `${kern.dateiname}_${kern.KOSTEN_TABELLEN[n].datei}.csv`;
  $(".ko-csv").onclick = () => kern.herunterladen(csvName(wahl), kern.kostenCsv(wahl), "text/csv;charset=utf-8");
  $(".ko-alle").onclick = () => TABELLEN.forEach((n, i) => setTimeout(() => kern.herunterladen(csvName(n), kern.kostenCsv(n), "text/csv;charset=utf-8"), i * 350));
  $(".ko-json").onclick = () => kern.herunterladen(`${kern.dateiname}_Plan.json`, kern.exportPlanJson(), "application/json");
  $(".ko-preise-csv").onclick = () => kern.herunterladen(`${kern.dateiname}_Preistabelle.csv`, kern.preiseCsv(), "text/csv;charset=utf-8");
  $(".ko-preise-datei").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = kern.preiseImportieren(await f.text());
    meldung(t("ko.preiseGelesen", r.gesetzt, r.fehler.length), r.fehler.length > 0);
    e.target.value = "";
  };
  $(".ko-lv-datei").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = kern.lvStudioImportieren(await f.text(), f.name);
      const mehr = t("ko.lvMehr", r.auftraege, r.mitAnteilen, r.ohneBauteil);
      meldung(t("ko.lvGelesen", r.zugeordnet, r.ohneTreffer.length) + (mehr ? ` ${mehr}` : "") + (r.hinweise.length ? ` ${r.hinweise.join(" ")}` : ""), r.ohneTreffer.length > 0);
    } catch (err) { meldung(err.message, true); }
    e.target.value = "";
  };
  $(".ko-lv-weg").onclick = () => kern.lvPreiseEntfernen();
  $(".ko-i-hinzu").onclick = () => {
    try {
      kern.istKostenHinzufuegen({ datum: $(".ko-i-datum").value, betrag: $(".ko-i-betrag").value, ziel: $(".ko-i-ziel").value.trim() || null, text: $(".ko-i-text").value });
      for (const s of [".ko-i-betrag", ".ko-i-ziel", ".ko-i-text"]) $(s).value = "";
      meldung("");
    } catch (err) { meldung(err.message, true); }
  };
  $(".ko-ist-uebernehmen").onclick = () => {
    const r = kern.istKostenImportieren($(".ko-ist-text").value);
    meldung(t("ko.istGelesen", r.gesetzt, r.fehler.length) + (r.fehler[0] ? ` ${t("ko.zeile", r.fehler[0].zeile)}: ${r.fehler[0].meldung}` : ""), r.fehler.length > 0);
    if (!r.fehler.length) $(".ko-ist-text").value = "";
  };
  let geplant = false;
  const spaeter = () => { if (geplant) return; geplant = true; requestAnimationFrame(() => { geplant = false; zeichnen(); }); };
  kern.on("plan", spaeter); kern.on("thema", spaeter);
  kern.on("zeit", () => { if (!kern.zustand.statusdatum) spaeter(); });
  new ResizeObserver(spaeter).observe($(".ko-kurve"));  // also when a layout shows it for the first time
  wurzel.addEventListener("gezeigt", zeichnen);  // a layout moved it into view
  zeichnen();
  return { zeichnen };
}
