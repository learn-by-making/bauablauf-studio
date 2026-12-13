// Algorithmic planning, what MS Project cannot do: the trade sequence as rules for all sections
// and storeys at once (lags in working or calendar days), the takt plan (a box per takt area and
// week in the trade colour: the trades run as a stair through the building) with the line-of-balance
// chart as its second view (each trade a line through sections and storeys: overtaking and congestion
// show at once), the crew load per trade and week, and the conflict check (it reports, it changes
// nothing). Only the core.
//
//   montiereRegeln(el, kern) · montiereLinienplan(el, kern) · montiereAuslastung(el, kern) · montiereKonflikte(el, kern)

import { taktmatrix, taktOrte } from "../taktmatrix.js";
import { esc } from "../tabelle.js";

// a token's value; a name without a value gets the faint ink (no fixed colour)
const css = (v) => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue(v).trim() || s.getPropertyValue("--ink-faint").trim(); };
// the trade colour of a work step: the one place in the core (kern.farbeVon, app/gewerkfarben.js), own colours included
const farbeVon = (kern, g) => kern.farbeVon(g);

/** The trade sequence as a table: predecessor → successor, link type, lag, working or calendar days, storeys above
 *  (Geschosse darüber: 0 = the same spot). */
export function montiereRegeln(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("rg");
  const zeichnen = () => {
    if (!kern.plan) return;
    if (kern.quelle === "eigen") { wurzel.innerHTML = `<p class="pn-hinweis pn-nurskizze">${t("q.nurSkizze")}</p>`; return; }  // belongs to the sketch
    const { regeln, geaendert } = kern.regeln(), gewerke = Object.keys(regeln);
    const zeilen = gewerke.flatMap((g) => regeln[g].map((r, i) => ({ g, i, r })));
    const typen = kern.LINK_TYPEN.map((x) => `<option value="${x}">${t("tp.typ." + x)}</option>`).join("");
    wurzel.innerHTML = `<p class="pn-hinweis">${t("rg.hinweis")}</p>
      <table class="pn-tabelle rg-tabelle"><thead><tr><th>${t("rg.vor")}</th><th>${t("rg.nach")}</th><th>${t("rg.typ")}</th><th class="n">${t("rg.abstand")}</th><th></th><th class="n" title="${esc(t("rg.darueberTitel"))}">${t("rg.darueber")}</th><th></th></tr></thead>
      <tbody>${zeilen.map(({ g, i, r }) => `<tr class="${geaendert.includes(g) ? "rg-eigen" : ""}" data-g="${esc(g)}" data-i="${i}">
        <td>${esc(r.vor)}${r.darueber ? `<span class="rg-hoch">${esc(t("rg.darueberText", r.darueber))}</span>` : ""}</td><td>${esc(g)}</td>
        <td><select class="rg-typ">${typen}</select></td>
        <td class="n"><input type="number" class="rg-abstand" value="${r.abstand}" step="1"></td>
        <td><select class="rg-einheit"><option value="AT">${t("rg.at")}</option><option value="KT">${t("rg.kt")}</option></select></td>
        <td class="n"><input type="number" class="rg-darueber" value="${r.darueber || 0}" min="0" step="1" title="${esc(t("rg.darueberTitel"))}"></td>
        <td><button class="pn-weg rg-weg" title="${t("rg.entfernen")}">×</button></td></tr>`).join("")}</tbody></table>
      <div class="rg-neu"><select class="rg-neu-vor">${gewerke.map((g) => `<option>${esc(g)}</option>`).join("")}</select> →
        <select class="rg-neu-nach">${gewerke.map((g) => `<option>${esc(g)}</option>`).join("")}</select>
        <label title="${esc(t("rg.darueberTitel"))}">${t("rg.darueber")} <input type="number" class="rg-neu-darueber" value="0" min="0" step="1"></label>
        <button class="rg-hinzu">${t("rg.hinzu")}</button></div>
      <div class="pn-knoepfe"><button class="rg-reset" ${geaendert.length ? "" : "disabled"}>${t("rg.reset")}</button></div>
      <p class="rg-meldung pn-status"></p>`;
    wurzel.querySelectorAll("tbody tr").forEach((tr) => {
      const r = regeln[tr.dataset.g][+tr.dataset.i];
      tr.querySelector(".rg-typ").value = r.typ; tr.querySelector(".rg-einheit").value = r.einheit;
    });
    const liste = (g) => regeln[g].map((r) => ({ ...r }));
    // after a change the table is drawn again at once (the plan event skips it while the focus is in the box), so the
    // row numbers and the lists stay those of the core
    // a refused change: drawn again from the core too, so the box shows what the core holds, with the reason below
    const setzen = (g, l) => { try { kern.setzeRegel(g, l); zeichnen(); } catch (e) { zeichnen(); wurzel.querySelector(".rg-meldung").textContent = e.message; } };
    wurzel.querySelectorAll("tbody tr").forEach((tr) => {
      const g = tr.dataset.g, i = +tr.dataset.i;
      const aendern = () => { const l = liste(g); l[i] = { ...l[i], typ: tr.querySelector(".rg-typ").value, abstand: +tr.querySelector(".rg-abstand").value || 0,
        einheit: tr.querySelector(".rg-einheit").value, darueber: Math.max(0, +tr.querySelector(".rg-darueber").value || 0) }; setzen(g, l); };
      tr.querySelectorAll("select,input").forEach((x) => { x.onchange = aendern; });
      tr.querySelector(".rg-weg").onclick = () => setzen(g, liste(g).filter((_, j) => j !== i));
    });
    wurzel.querySelector(".rg-hinzu").onclick = () => {
      const vor = wurzel.querySelector(".rg-neu-vor").value, nach = wurzel.querySelector(".rg-neu-nach").value;
      const darueber = Math.max(0, Math.round(+wurzel.querySelector(".rg-neu-darueber").value || 0));
      // a rule that exists already is refused by the core with a reason (setzen shows it)
      setzen(nach, [...liste(nach), { vor, typ: "EA", abstand: 0, einheit: "AT", ...(darueber ? { darueber } : {}) }]);
    };
    wurzel.querySelector(".rg-reset").onclick = () => kern.regelnZuruecksetzen();
  };
  kern.on("plan", () => { if (!wurzel.contains(document.activeElement)) zeichnen(); });
  zeichnen();
}

const TAKTANSICHT = "bauablauf-studio:taktansicht";  // the chosen view, kept in the browser
const ansichtLesen = () => { try { return localStorage.getItem(TAKTANSICHT) === "linienplan" ? "linienplan" : "taktplan"; } catch { return "taktplan"; } };

/** The station Takt's main window: the takt plan (box matrix, the default) and the line-of-balance chart (locations
 *  up, time across, one line per trade), switched in the window head; the choice is kept in the browser. */
export function montiereLinienplan(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("lp");
  wurzel.innerHTML = `<div class="lp-kopf" data-kopf><b class="lp-titel"></b>
    <span class="tk-umschalter" role="group" aria-label="${t("tk.ansicht")}"><button data-a="taktplan">${t("tk.taktplan")}</button><button data-a="linienplan">${t("tk.linienplan")}</button></span>
    <span class="pn-hinweis lp-hinweis"></span>
    <label><input type="checkbox" class="lp-konflikte" checked> ${t("lp.konflikte")}</label>
    <button class="link lp-verweis" data-fenster="hinweise"></button></div>
    <p class="pn-hinweis pn-nurskizze" hidden>${t("q.nurSkizze")}</p>
    <div class="lp-flaeche"><canvas></canvas></div><div class="tk-flaeche" hidden></div><div class="lp-legende"></div>`;
  const c = wurzel.querySelector("canvas"), flaeche = wurzel.querySelector(".lp-flaeche"), matrix = wurzel.querySelector(".tk-flaeche");
  let geo = null, zeigeKonflikte = true, ansicht = ansichtLesen();
  function zeichnen() {
    const plan = kern.plan, nurSkizze = kern.quelle === "eigen";  // the line of balance belongs to the sketch's trade packages
    wurzel.querySelector(".pn-nurskizze").hidden = !nurSkizze;
    flaeche.hidden = nurSkizze || ansicht !== "linienplan"; wurzel.querySelector(".lp-legende").hidden = nurSkizze;
    matrix.hidden = nurSkizze || ansicht !== "taktplan";
    if (ansicht === "taktplan") { taktplanZeichnen(); return; }
    if (!plan || nurSkizze || !flaeche.clientWidth) return;
    const p = { ...plan, vorgaenge: plan.vorgaenge.filter((v) => !v.zusatz) };  // tasks without elements have no spot
    const orte = taktOrte(p);  // the takt areas, in the same order as the takt plan
    const ortIndex = new Map(orte.map((v, i) => [`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`, i]));
    const L = 150, R = 12, O = 8, U = 24, Z = Math.max(16, Math.min(34, (flaeche.clientHeight - O - U) / orte.length));
    const B = flaeche.clientWidth, H = O + U + orte.length * Z, dpr = devicePixelRatio || 1;
    c.width = B * dpr; c.height = H * dpr; c.style.width = B + "px"; c.style.height = H + "px";
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, B, H);
    const x = (tag) => L + tag / Math.max(1, p.arbeitstage) * (B - L - R);
    const yOben = (i) => O + (orte.length - 1 - i) * Z;  // first location at the bottom
    g.font = `11px ${css("--font-ui")}`;
    orte.forEach((v, i) => {
      g.fillStyle = i % 2 ? css("--title-row") : css("--panel"); g.fillRect(L, yOben(i), B - L - R, Z);
      g.fillStyle = css("--ink-muted");
      g.fillText(`${v.geschoss} · ${v.abschnitt.split(" ").pop()}`, 4, yOben(i) + Z / 2 + 4, L - 8);
    });
    g.strokeStyle = css("--line-soft"); g.fillStyle = css("--ink-faint");
    const schritt = 5 * Math.max(1, Math.ceil(p.arbeitstage / 5 / Math.max(1, (B - L) / 60)));
    for (let d = 0; d <= p.arbeitstage; d += schritt) {
      g.beginPath(); g.moveTo(x(d), O); g.lineTo(x(d), H - U); g.stroke();
      g.fillText(kern.datumBei(d, { day: "2-digit", month: "2-digit" }), x(d) - 14, H - 8);
    }
    // conflicts at the same spot: shaded behind the lines
    if (zeigeKonflikte) for (const k of kern.konflikte) if (k.art === "ort" && k.schwere === "warnung") {
      const v = p.vorgaenge.find((x2) => x2.schluessel === k.vorgaenge[0]);
      const i = ortIndex.get(`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`);
      g.save(); g.globalAlpha = 0.22; g.fillStyle = css("--warn"); g.fillRect(x(k.von), yOben(i), x(k.bis + 1) - x(k.von), Z); g.restore();
    }
    // per trade: a diagonal through each location, joined in takt order
    const gewerke = [...new Set(p.vorgaenge.map((v) => v.gewerk))];
    const linien = [];
    for (const gw of gewerke) {
      const liste = p.vorgaenge.filter((v) => v.gewerk === gw).sort((a, b) => a.tagAnfang - b.tagAnfang);
      g.strokeStyle = farbeVon(kern, gw); g.lineWidth = 2;
      let vorher = null;
      for (const v of liste) {
        const i = ortIndex.get(`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`);
        const x1 = x(v.tagAnfang), x2 = x(v.tagEnde + 1), y1 = yOben(i) + Z - 3, y2 = yOben(i) + 3;
        if (vorher) { g.globalAlpha = 0.35; g.lineWidth = 1; g.beginPath(); g.moveTo(vorher[0], vorher[1]); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1; g.lineWidth = 2; }
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        linien.push({ v, x1, x2, y1: y2, y2: y1 });
        vorher = [x2, y2];
      }
    }
    g.lineWidth = 1;
    const cx = x(kern.zeit); g.strokeStyle = css("--warn"); g.beginPath(); g.moveTo(cx, O); g.lineTo(cx, H - U); g.stroke();
    geo = { linien, x, L, B, R, p };
    wurzel.querySelector(".lp-legende").innerHTML = gewerke.map((gw) => `<span><i style="background:${farbeVon(kern, gw)}"></i>${esc(gw)}</span>`).join("");
  }
  c.addEventListener("click", (ev) => {
    if (!geo) return;
    const r = c.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const treffer = geo.linien.find((l) => mx >= l.x1 - 3 && mx <= l.x2 + 3 && my >= l.y1 - 3 && my <= l.y2 + 3);
    if (treffer) kern.waehle({ vorgaenge: [treffer.v.schluessel], quelle: "linienplan" });
    if (mx > geo.L) kern.setzeZeit((mx - geo.L) / (geo.B - geo.L - geo.R) * geo.p.arbeitstage);
  });
  c.addEventListener("mousemove", (ev) => {
    if (!geo) return;
    const r = c.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const l = geo.linien.find((x) => mx >= x.x1 - 3 && mx <= x.x2 + 3 && my >= x.y1 - 3 && my <= x.y2 + 3);
    c.title = l ? `${l.v.name}\n${kern.datumBei(l.v.tagAnfang)} – ${kern.datumBei(l.v.tagEnde)}` : "";
  });
  // ---- the takt plan: rows = takt areas (the first at the bottom), columns = the weeks of the crew load ----
  let tk = null;  // { m, zelle (px) } of the last drawing
  const legendeZeigen = (plan) => {
    const gewerke = [...new Set(plan.vorgaenge.filter((v) => !v.zusatz).map((v) => v.gewerk))];
    wurzel.querySelector(".lp-legende").innerHTML = gewerke.map((gw) => `<span><i style="background:${farbeVon(kern, gw)}"></i>${esc(gw)}</span>`).join("");
  };
  function taktplanZeichnen() {
    const plan = kern.plan, a = kern.auslastung;
    if (!plan || !a || kern.quelle === "eigen") return;
    const m = taktmatrix(plan, a.wochen, kern.tagBei);
    // conflicts at the same spot (as the red area of the line-of-balance chart): per takt area the working days
    const konflikt = new Map();
    if (zeigeKonflikte) for (const k of kern.konflikte) if (k.art === "ort" && k.schwere === "warnung") {
      const v = plan.vorgaenge.find((x) => x.schluessel === k.vorgaenge[0]);
      if (!v) continue;
      const s = `${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`;
      konflikt.set(s, [...(konflikt.get(s) || []), [k.von, k.bis]]);
    }
    const L = 150, breite = Math.max(0, (matrix.clientWidth || wurzel.clientWidth) - L - 14);
    const zelle = Math.max(14, Math.floor(breite / Math.max(1, m.wochen.length)));
    const datum = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString(kern.locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit" });
    const ortName = (o) => `${o.geschoss} · ${o.abschnitt.split(" ").pop()}`;
    // the head: the date of a week's Monday as in the crew load, one label per group of weeks wide enough for it
    const je = Math.max(1, Math.ceil(42 / zelle));
    const kopf = m.wochen.filter((_, j) => j % je === 0).map((w, g) => `<th colspan="${Math.min(je, m.wochen.length - g * je)}" title="${esc(w.von)}">${datum(w.von)}</th>`).join("");
    const zeilen = m.orte.map((o, i) => {
      const zk = konflikt.get(o.schluessel) || [];
      return `<tr><th class="tk-ort" title="${esc(o.gebaeude)}">${esc(ortName(o))}</th>${m.zellen[i].map((z, j) => {
        if (!z.length) return "<td></td>";
        const w = m.wochen[j], gewerke = [...new Set(z.map((x) => x.vorgang.gewerk))];
        const n = gewerke.length, streifen = gewerke.map((g, s) => `${farbeVon(kern, g)} ${(s / n * 100).toFixed(2)}% ${((s + 1) / n * 100).toFixed(2)}%`).join(",");
        const warn = zk.some(([von, bis]) => von <= w.b && bis >= w.a);
        const titel = z.map((x) => `${x.vorgang.gewerk} · ${ortName(o)}\n${kern.datumBei(x.vorgang.tagAnfang)} – ${kern.datumBei(x.vorgang.tagEnde)}`).join("\n\n");
        return `<td data-i="${i}" data-j="${j}" class="tk-voll${warn ? " tk-warn" : ""}" style="background:linear-gradient(90deg,${streifen})" title="${esc(titel)}"></td>`;
      }).join("")}</tr>`;
    }).reverse().join("");  // the first takt area at the bottom
    matrix.innerHTML = `<div class="tk-rahmen" style="--tk-zelle:${zelle}px;--tk-ort:${L}px"><table class="tk-tabelle"><thead><tr><th class="tk-ort"></th>${kopf}</tr></thead>
      <tbody>${zeilen}</tbody></table><div class="tk-stichtag"></div></div>`;
    // the cells' borders and the place column's padding add to the widths: narrow the boxes until the table fits
    // (never below 14 px, then the area scrolls)
    const rahmen = matrix.querySelector(".tk-rahmen"), platz = matrix.clientWidth;
    let z = zelle;
    while (platz && z > 14 && rahmen.offsetWidth > platz) {
      z = Math.max(14, z - Math.max(1, Math.ceil((rahmen.offsetWidth - platz) / Math.max(1, m.wochen.length))));
      rahmen.style.setProperty("--tk-zelle", `${z}px`);
    }
    tk = { m, zelle: z, L };
    stichtagZeigen();
    legendeZeigen(plan);
  }
  // the cut-off date: a vertical line through the week it lies in, at its share of the week's working days
  function stichtagZeigen() {
    const linie = matrix.querySelector(".tk-stichtag"), kopf = matrix.querySelector("tbody td");
    if (!tk || !linie || !kopf) return;
    const z = kern.zeit, j = tk.m.wochen.findIndex((w) => z < w.b + 1);
    const w = tk.m.wochen[j < 0 ? tk.m.wochen.length - 1 : j], tage = Math.max(1, w.b - w.a + 1);
    const anteil = j < 0 ? 1 : Math.max(0, Math.min(1, (z - w.a) / tage));
    linie.style.left = `${kopf.offsetLeft + ((j < 0 ? tk.m.wochen.length - 1 : j) + anteil) * kopf.offsetWidth}px`;
  }
  matrix.addEventListener("click", (ev) => {
    const td = ev.target.closest("td.tk-voll");
    if (!td || !tk) return;
    const z = tk.m.zellen[+td.dataset.i][+td.dataset.j], gewerke = [...new Set(z.map((x) => x.vorgang.gewerk))];
    const r = td.getBoundingClientRect(), g = gewerke[Math.min(gewerke.length - 1, Math.floor((ev.clientX - r.left) / r.width * gewerke.length))];
    kern.waehle({ vorgaenge: z.filter((x) => x.vorgang.gewerk === g).map((x) => x.vorgang.schluessel), quelle: "taktplan" });
  });
  function ansichtSetzen(a) {
    ansicht = a;
    try { localStorage.setItem(TAKTANSICHT, a); } catch { /* private mode */ }
    const titel = a === "taktplan" ? "tk" : "lp";
    wurzel.querySelector(".lp-titel").textContent = t(`${titel}.titel`); wurzel.querySelector(".lp-hinweis").textContent = t(`${titel}.hinweis`);
    wurzel.querySelectorAll(".tk-umschalter button").forEach((b) => { b.classList.toggle("an", b.dataset.a === a); b.setAttribute("aria-pressed", b.dataset.a === a); });
    zeichnen();
  }
  wurzel.querySelectorAll(".tk-umschalter button").forEach((b) => { b.onclick = () => ansichtSetzen(b.dataset.a); });
  wurzel.querySelector(".lp-konflikte").onchange = (e) => { zeigeKonflikte = e.target.checked; zeichnen(); };
  // the list of conflicts is in the window Hinweise; here a pointer with the number of warnings
  const verweis = wurzel.querySelector(".lp-verweis");
  verweis.onclick = () => kern.dienste.fenster?.oeffnen("hinweise");
  const verweisZeigen = () => { verweis.textContent = `${t("lp.verweis", (kern.konflikte || []).filter((k) => k.schwere === "warnung").length)} →`; };
  kern.on("plan", verweisZeigen); verweisZeigen();
  let geplant = false;
  const spaeter = () => { if (geplant) return; geplant = true; requestAnimationFrame(() => { geplant = false; zeichnen(); }); };
  kern.on("plan", spaeter); kern.on("thema", spaeter);
  kern.on("zeit", () => (ansicht === "taktplan" ? stichtagZeigen() : spaeter()));
  new ResizeObserver(spaeter).observe(flaeche); new ResizeObserver(spaeter).observe(matrix);
  ansichtSetzen(ansicht);
}

/** Crew load: per trade and week the crews needed (most packages at once) against the crews it has. */
export function montiereAuslastung(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("al");
  const zeichnen = () => {
    const a = kern.auslastung;
    if (!a) return;
    const max = Math.max(1, ...a.gewerke.flatMap((g) => g.werte));
    wurzel.innerHTML = `<div class="al-kopf"><b>${t("al.titel")}</b> <span class="pn-hinweis">${t("al.hinweis", a.spitze, String(a.gleichmass).replace(".", kern.sprache === "en" ? "." : ","))}</span></div>
      <div class="al-rahmen"><table class="al-tabelle"><thead><tr><th>${t("al.gewerk")}</th><th class="n">${t("al.kol")}</th>${a.wochen.map((w, i) =>
        `<th title="${esc(w.von)}">${i % 2 ? "" : new Date(w.von + "T00:00:00Z").toLocaleDateString(kern.locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit" })}</th>`).join("")}</tr></thead>
      <tbody>${a.gewerke.map((g) => `<tr><td>${esc(g.gewerk)}</td><td class="n">${g.kolonnen}</td>${g.werte.map((n) =>
        `<td class="${n > g.kolonnen ? "al-ueber" : ""}" style="${n ? `background:color-mix(in srgb,${farbeVon(kern, g.gewerk)} ${Math.round(18 + n / max * 62)}%,transparent)` : ""}" title="${n}">${n || ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  };
  kern.on("plan", zeichnen); zeichnen();
}

/** The conflict list: same spot at the same time, lags (drying) not kept, crews double-booked. */
export function montiereKonflikte(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("kf");
  let nurWarnungen = true;
  const zeichnen = () => {
    if (!kern.plan) return;
    const alle = kern.konflikte, liste = alle.filter((k) => !nurWarnungen || k.schwere === "warnung");
    const n = (art) => alle.filter((k) => k.art === art && k.schwere === "warnung").length;
    const text = (k) => k.art === "ort" ? t("kf.ort", k.gewerke[0], k.gewerke[1], k.ort, k.tage, kern.datumBei(k.von))
      : k.art === "abstand" ? t("kf.abstand", k.gewerke[0], k.gewerke[1], k.ort, k.soll, t(k.einheit === "KT" ? "tp.kt" : "tp.t"), k.ist)
      : t("kf.kolonne", k.gewerke[0], k.vorgaenge.length, k.soll, kern.datumBei(k.von), k.tage);
    wurzel.innerHTML = `<p class="pn-hinweis">${t("kf.hinweis")}</p>
      <div class="kf-zahlen"><span class="pn-zahl">${t("kf.n.ort")} <b>${n("ort")}</b></span><span class="pn-zahl">${t("kf.n.abstand")} <b>${n("abstand")}</b></span>
        <span class="pn-zahl">${t("kf.n.kolonne")} <b>${n("kolonne")}</b></span></div>
      <label class="pn-feld"><span><input type="checkbox" class="kf-nur" ${nurWarnungen ? "checked" : ""}> ${t("kf.nurWarnungen", alle.length - alle.filter((k) => k.schwere === "warnung").length)}</span></label>
      <ul class="kf-liste">${liste.slice(0, 80).map((k, i) => `<li class="kf-${k.schwere}" data-i="${alle.indexOf(k)}">${k.schwere === "warnung" ? "⚠" : "ℹ"} ${esc(text(k))}</li>`).join("")
        || `<li class="pn-hinweis">${t("kf.keine")}</li>`}</ul>${liste.length > 80 ? `<p class="pn-hinweis">${t("kf.mehr", liste.length - 80)}</p>` : ""}`;
    wurzel.querySelector(".kf-nur").onchange = (e) => { nurWarnungen = e.target.checked; zeichnen(); };
    wurzel.querySelectorAll(".kf-liste li[data-i]").forEach((li) => {
      li.onclick = () => { const k = alle[+li.dataset.i]; kern.waehle({ vorgaenge: k.vorgaenge, quelle: "konflikte" }); kern.setzeZeit(k.von + 0.5); };
    });
  };
  kern.on("plan", zeichnen); zeichnen();
}
