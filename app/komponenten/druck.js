// Printing and PDF: the bar chart for the site wall, A4, A3 or A1 landscape, with a header
// (project, as-of date, status date, baseline), the chosen columns and time span, a legend and
// page numbers. Drawn as SVG pages (sharp at any size), printed with the browser's print dialog
// ("Als PDF speichern" gives the PDF). Registers kern.dienste.druck, so the schedule's button
// (or any layout) can open it. Only the core.
//
//   montiereDruck(kern)

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
export const PAPIER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };  // landscape, mm
const TAG = 864e5;
const tagDatum = (iso) => new Date(iso + "T00:00:00Z");

/**
 * The pages as SVG strings. opt = { papier, von, bis, spalten: [ids], titel, gliederung: true|false }.
 * Units: 1 = 0.25 mm (so a 2.4 mm text is 9.6 units).
 */
export function druckSeiten(kern, { papier = "A3", von, bis, spalten, titel = "", gliederung = true } = {}) {
  const t = kern.t, p = kern.plan, [W, H] = PAPIER[papier] || PAPIER.A3, E = 4;
  const U = kern.umgebung(), farbe = (v) => (v.stand === "fertig" ? css("--ist-fertig") : v.kritisch ? css("--krit") : css("--balken"));
  von = von || p.start; bis = bis || p.ende;
  const R = 10 * E, kopfH = 20 * E, fussH = 10 * E, skalaH = 9 * E, zeileH = 4.6 * E, schrift = 2.3 * E;
  // rows: by section › storey (summaries) or flat
  const zeilen = [];
  const gruppen = new Map();
  for (const v of p.vorgaenge) {
    if (v.ende < von || v.start > bis) continue;
    const k = gliederung ? (v.zusatz ? t("tp.gl.zusatz") : `${v.abschnitt} · ${v.geschoss}`) : "";
    if (!gruppen.has(k)) gruppen.set(k, []);
    gruppen.get(k).push(v);
  }
  for (const [k, liste] of gruppen) {
    if (gliederung) zeilen.push({ art: "summe", name: k, start: liste.reduce((m, v) => (v.start < m ? v.start : m), "9999"), ende: liste.reduce((m, v) => (v.ende > m ? v.ende : m), "") });
    for (const v of liste) zeilen.push({ art: "vorgang", v });
  }
  const sp = (spalten || []).map((id) => kern.spalte(id)).filter((s) => s && !["ind", "ampel", "nr"].includes(s.id));
  if (!sp.some((s) => s.id === "name")) sp.unshift(kern.spalte("name"));
  // predecessors are printed with the task IDs (the table's row numbers depend on its outline)
  if (sp.some((s) => s.id === "vor") && !sp.some((s) => s.id === "id")) sp.unshift(kern.spalte("id"));
  const breite = (s) => (s.id === "name" ? 62 : s.id === "vor" ? 20 : s.id === "id" ? 11 : 17) * E;
  const tabB = sp.reduce((a, s) => a + breite(s), 0);
  const x0 = R + tabB + 2 * E, x1 = W * E - R;
  const t0 = tagDatum(von), t1 = tagDatum(bis), tage = Math.max(1, (t1 - t0) / TAG + 1);
  const x = (iso) => x0 + ((tagDatum(iso) - t0) / TAG) / tage * (x1 - x0);
  const proSeite = Math.max(1, Math.floor((H * E - kopfH - fussH - skalaH - R) / zeileH));
  const seiten = [];
  const monate = t("tp.monate");
  const stand = new Date().toISOString().slice(0, 10);
  for (let s = 0; s * proSeite < zeilen.length || s === 0; s++) {
    const teil = zeilen.slice(s * proSeite, (s + 1) * proSeite), o = [];
    const y0 = R + kopfH + skalaH;
    // header
    o.push(`<text x="${R}" y="${R + 6 * E}" font-size="${5 * E}" font-weight="700">${esc(titel || t("dr.titel"))}</text>`);
    o.push(`<text x="${R}" y="${R + 12 * E}" font-size="${3 * E}">${esc(p.projekt)} · ${esc(t("dr.bauzeit", kern.datumBei(0), kern.datumBei(p.arbeitstage - 1)))}</text>`);
    const rechts = [t("dr.stand", datumText(kern, stand)), kern.zustand.statusdatum ? t("dr.status", datumText(kern, kern.zustand.statusdatum)) : "",
      p.basisplan ? t("dr.basis", p.basisplan) : ""].filter(Boolean).join(" · ");
    o.push(`<text x="${W * E - R}" y="${R + 6 * E}" font-size="${3 * E}" text-anchor="end">${esc(rechts)}</text>`);
    o.push(`<text x="${W * E - R}" y="${R + 12 * E}" font-size="${2.6 * E}" text-anchor="end" fill="#555">${esc(t("dr.zeitraum", datumText(kern, von), datumText(kern, bis)))}</text>`);
    o.push(`<line x1="${R}" x2="${W * E - R}" y1="${R + kopfH - 3 * E}" y2="${R + kopfH - 3 * E}" stroke="#222" stroke-width="${0.4 * E}"/>`);
    // column heads and time scale
    let cx = R;
    for (const c of sp) { o.push(`<text x="${cx + E}" y="${y0 - 2 * E}" font-size="${schrift}" font-weight="700">${esc(c.titel(U))}</text>`); cx += breite(c); }
    for (let d = new Date(t0); d <= t1; d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10), xx = x(iso);
      if (d.getUTCDate() === 1 || +d === +t0) {
        o.push(`<line x1="${xx}" x2="${xx}" y1="${y0 - skalaH}" y2="${y0 + teil.length * zeileH}" stroke="#999" stroke-width="${0.25 * E}"/>`);
        o.push(`<text x="${xx + E}" y="${y0 - 5 * E}" font-size="${schrift}">${monate[d.getUTCMonth()]} ${d.getUTCFullYear()}</text>`);
      }
      if (d.getUTCDay() === 1 && tage < 400) {
        o.push(`<line x1="${xx}" x2="${xx}" y1="${y0 - 3 * E}" y2="${y0 + teil.length * zeileH}" stroke="#ddd" stroke-width="${0.2 * E}"/>`);
        if ((x1 - x0) / tage * 7 > 7 * E) o.push(`<text x="${xx + 0.6 * E}" y="${y0 - 0.8 * E}" font-size="${1.8 * E}" fill="#666">${isoWoche(d)}</text>`);
      }
      if (!kern.istArbeitstag(iso) && d.getUTCDay() % 6) o.push(`<rect x="${xx}" y="${y0}" width="${(x1 - x0) / tage}" height="${teil.length * zeileH}" fill="#c0392b" opacity=".08"/>`);
    }
    o.push(`<line x1="${R}" x2="${x1}" y1="${y0}" y2="${y0}" stroke="#222" stroke-width="${0.3 * E}"/>`);
    // rows
    teil.forEach((z, i) => {
      const y = y0 + i * zeileH, ym = y + zeileH / 2;
      if (i % 2) o.push(`<rect x="${R}" y="${y}" width="${x1 - R}" height="${zeileH}" fill="#000" opacity=".035"/>`);
      if (z.art === "summe") {
        o.push(`<text x="${R + E}" y="${ym + schrift / 3}" font-size="${schrift}" font-weight="700">${esc(z.name)}</text>`);
        const a = Math.max(x0, x(z.start)), b = Math.min(x1, x(z.ende) + (x1 - x0) / tage);
        if (b > a) o.push(`<rect x="${a}" y="${ym - 0.6 * E}" width="${b - a}" height="${1.2 * E}" fill="#222"/>`);
        return;
      }
      const v = z.v;
      let cx2 = R;
      for (const c of sp) {
        const text = c.id === "name" ? (v.zusatz || v.pfad ? v.name : `${v.gewerk} ${v.geschoss}${v.teil === "boden" ? ` (${t("tp.teil.boden")})` : ""}`) : c.text(v, U);
        o.push(`<text x="${cx2 + E}" y="${ym + schrift / 3}" font-size="${schrift}"${c.rechts ? "" : ""} fill="${v.kritisch && c.id === "name" ? "#b0302a" : "#111"}">${esc(kuerzen(text, breite(c) / (schrift * 0.52)))}</text>`);
        cx2 += breite(c);
      }
      if (v.basis) {
        const a = Math.max(x0, x(v.basis.start)), b = Math.min(x1, x(v.basis.ende) + (x1 - x0) / tage);
        if (b > a) o.push(`<rect x="${a}" y="${y + zeileH - 1.4 * E}" width="${b - a}" height="${0.9 * E}" fill="#999"/>`);
      }
      const a = Math.max(x0, x(v.start)), b = Math.min(x1, x(v.ende) + (x1 - x0) / tage);
      if (b > a) {
        o.push(`<rect x="${a}" y="${y + 0.8 * E}" width="${b - a}" height="${zeileH - 2.6 * E}" fill="${farbe(v)}"/>`);
        if (v.fortschritt) o.push(`<rect x="${a}" y="${ym - 0.6 * E}" width="${(b - a) * Math.min(1, v.fortschritt / 100)}" height="${0.7 * E}" fill="#000" opacity=".45"/>`);
      }
    });
    // status date and footer with legend and page number
    const sd = kern.zustand.statusdatum;
    if (sd && sd >= von && sd <= bis) {
      const xs = x(sd) + (x1 - x0) / tage;
      o.push(`<line x1="${xs}" x2="${xs}" y1="${y0}" y2="${y0 + teil.length * zeileH}" stroke="#2f5d8c" stroke-width="${0.5 * E}" stroke-dasharray="${2 * E} ${1.2 * E}"/>`);
    }
    const yf = H * E - R - 2 * E;
    const leg = [[css("--balken"), t("dr.l.normal")], [css("--krit"), t("dr.l.kritisch")], [css("--ist-fertig"), t("dr.l.fertig")], ["#999", t("dr.l.basis")], ["#2f5d8c", t("dr.l.status")]];
    let lx = R;
    for (const [f, n] of leg) { o.push(`<rect x="${lx}" y="${yf - 2.2 * E}" width="${5 * E}" height="${2.2 * E}" fill="${f}"/><text x="${lx + 6 * E}" y="${yf}" font-size="${schrift}">${esc(n)}</text>`); lx += (8 + n.length * 1.3) * E; }
    o.push(`<text x="${W * E - R}" y="${yf}" font-size="${schrift}" text-anchor="end">${esc(t("dr.seite", s + 1, Math.max(1, Math.ceil(zeilen.length / proSeite))))} · Bauablauf-Studio</text>`);
    seiten.push(`<svg xmlns="http://www.w3.org/2000/svg" class="druck-seite" width="${W}mm" height="${H}mm" viewBox="0 0 ${W * E} ${H * E}" font-family="Arial, Helvetica, sans-serif">`
      + `<rect width="100%" height="100%" fill="#fff"/>${o.join("")}</svg>`);
  }
  return seiten;
}
const kuerzen = (s, n) => (String(s).length > n ? String(s).slice(0, Math.max(1, Math.floor(n) - 1)) + "…" : String(s));
const datumText = (kern, iso) => tagDatum(iso).toLocaleDateString(kern.locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
function isoWoche(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / TAG + 1) / 7);
}

/** The print dialog with a preview; registers kern.dienste.druck = { oeffnen, seiten }. */
export function montiereDruck(kern) {
  const t = kern.t;
  function oeffnen() {
    const p = kern.plan;
    if (!p) return;
    const saetze = kern.spaltensaetze();
    const d = document.createElement("dialog");
    d.className = "tp-dialog dr-dialog";
    d.innerHTML = `<h3>${t("dr.dialog")}</h3>
      <div class="dr-form">
        <label>${t("dr.papier")} <select class="dr-papier">${Object.keys(PAPIER).map((k) => `<option ${k === "A3" ? "selected" : ""}>${k}</option>`).join("")}</select> ${t("dr.quer")}</label>
        <label>${t("dr.von")} <input type="date" class="dr-von" value="${p.start}"></label>
        <label>${t("dr.bis")} <input type="date" class="dr-bis" value="${p.ende}"></label>
        <label>${t("dr.spalten")} <select class="dr-spalten"><option value="">${t("dr.wieTabelle")}</option>${Object.keys(saetze).map((n) =>
          `<option value="${esc(n)}">${esc(["standard", "sollist", "kosten"].includes(n) ? t("tp.satz." + n) : n)}</option>`).join("")}</select></label>
        <label><input type="checkbox" class="dr-gliederung" checked> ${t("dr.gliederung")}</label>
        <label>${t("dr.titelFeld")} <input type="text" class="dr-titel" value="${esc(t("dr.titel"))}"></label>
      </div>
      <p class="dr-info pn-hinweis"></p>
      <div class="dr-vorschau"></div>
      <form method="dialog" class="pn-knoepfe"><button value="ok" class="primaer dr-drucken">${t("dr.drucken")}</button><button value="nein">${t("dlg.abbrechen")}</button></form>`;
    document.body.append(d);
    const wert = (s) => d.querySelector(s).value;
    const optionen = () => ({ papier: wert(".dr-papier"), von: wert(".dr-von"), bis: wert(".dr-bis"), titel: wert(".dr-titel"),
      spalten: wert(".dr-spalten") ? saetze[wert(".dr-spalten")] : kern.tabelle.spalten, gliederung: d.querySelector(".dr-gliederung").checked });
    const vorschau = () => {
      const s = druckSeiten(kern, optionen());
      d.querySelector(".dr-info").textContent = t("dr.info", s.length, wert(".dr-papier"));
      d.querySelector(".dr-vorschau").innerHTML = s[0];
    };
    d.querySelectorAll("select,input").forEach((x) => { x.onchange = vorschau; });
    d.addEventListener("close", () => {
      if (d.returnValue === "ok") drucken(optionen());
      d.remove();
    });
    d.showModal();
    vorschau();
  }
  /** print the pages: a print-only container and the page size for @page */
  function drucken(opt) {
    const [W, H] = PAPIER[opt.papier] || PAPIER.A3;
    document.getElementById("druckansicht")?.remove();
    const el = document.createElement("div");
    el.id = "druckansicht";
    el.innerHTML = `<style>@page{size:${W}mm ${H}mm;margin:0}</style>` + druckSeiten(kern, opt).join("");
    document.body.append(el);
    const weg = () => { el.remove(); removeEventListener("afterprint", weg); };
    addEventListener("afterprint", weg);
    print();
  }
  kern.dienste.druck = { oeffnen, drucken, seiten: (opt) => druckSeiten(kern, opt) };
}
