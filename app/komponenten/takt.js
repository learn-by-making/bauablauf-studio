// Algorithmic planning, what MS Project cannot do: the trade sequence as rules for all sections
// and storeys at once (lags in working or calendar days), the line-of-balance chart (each trade a
// line through sections and storeys: overtaking and congestion show at once), the crew load per
// trade and week, and the conflict check (it reports, it changes nothing). Only the core.
//
//   montiereRegeln(el, kern) · montiereLinienplan(el, kern) · montiereAuslastung(el, kern) · montiereKonflikte(el, kern)

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
// a colour per trade: the six section colours, then darker and lighter variants
const FARBEN = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#7b4fc9", "#8a5a2b", "#0a8ea0", "#c0392b",
  "#5b6f84", "#b5a000", "#d4529b", "#3d9970", "#ff851b", "#39cccc", "#85144b", "#605ca8"];
// a colour per trade (or work step, cost group) in plan order
const farbeVon = (kern, g) => FARBEN[Math.max(0, kern.gewerkListe().findIndex((x) => x.name === g || x.name === String(g).replace(/ \([^)]*\)$/, ""))) % FARBEN.length];

/** The trade sequence as a table: predecessor → successor, link type, lag, working or calendar days. */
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
      <table class="pn-tabelle rg-tabelle"><thead><tr><th>${t("rg.vor")}</th><th>${t("rg.nach")}</th><th>${t("rg.typ")}</th><th class="n">${t("rg.abstand")}</th><th></th><th></th></tr></thead>
      <tbody>${zeilen.map(({ g, i, r }) => `<tr class="${geaendert.includes(g) ? "rg-eigen" : ""}" data-g="${esc(g)}" data-i="${i}">
        <td>${esc(r.vor)}</td><td>${esc(g)}</td>
        <td><select class="rg-typ">${typen}</select></td>
        <td class="n"><input type="number" class="rg-abstand" value="${r.abstand}" step="1"></td>
        <td><select class="rg-einheit"><option value="AT">${t("rg.at")}</option><option value="KT">${t("rg.kt")}</option></select></td>
        <td><button class="pn-weg rg-weg" title="${t("rg.entfernen")}">×</button></td></tr>`).join("")}</tbody></table>
      <div class="rg-neu"><select class="rg-neu-vor">${gewerke.map((g) => `<option>${esc(g)}</option>`).join("")}</select> →
        <select class="rg-neu-nach">${gewerke.map((g) => `<option>${esc(g)}</option>`).join("")}</select>
        <button class="rg-hinzu">${t("rg.hinzu")}</button></div>
      <div class="pn-knoepfe"><button class="rg-reset" ${geaendert.length ? "" : "disabled"}>${t("rg.reset")}</button></div>
      <p class="rg-meldung pn-status"></p>`;
    wurzel.querySelectorAll("tbody tr").forEach((tr) => {
      const r = regeln[tr.dataset.g][+tr.dataset.i];
      tr.querySelector(".rg-typ").value = r.typ; tr.querySelector(".rg-einheit").value = r.einheit;
    });
    const liste = (g) => regeln[g].map((r) => ({ ...r }));
    const setzen = (g, l) => { try { kern.setzeRegel(g, l); } catch (e) { wurzel.querySelector(".rg-meldung").textContent = e.message; } };
    wurzel.querySelectorAll("tbody tr").forEach((tr) => {
      const g = tr.dataset.g, i = +tr.dataset.i;
      const aendern = () => { const l = liste(g); l[i] = { ...l[i], typ: tr.querySelector(".rg-typ").value, abstand: +tr.querySelector(".rg-abstand").value || 0,
        einheit: tr.querySelector(".rg-einheit").value }; setzen(g, l); };
      tr.querySelectorAll("select,input").forEach((x) => { x.onchange = aendern; });
      tr.querySelector(".rg-weg").onclick = () => setzen(g, liste(g).filter((_, j) => j !== i));
    });
    wurzel.querySelector(".rg-hinzu").onclick = () => {
      const vor = wurzel.querySelector(".rg-neu-vor").value, nach = wurzel.querySelector(".rg-neu-nach").value;
      if (liste(nach).some((r) => r.vor === vor)) return;
      setzen(nach, [...liste(nach), { vor, typ: "EA", abstand: 0, einheit: "AT" }]);
    };
    wurzel.querySelector(".rg-reset").onclick = () => kern.regelnZuruecksetzen();
  };
  kern.on("plan", () => { if (!wurzel.contains(document.activeElement)) zeichnen(); });
  zeichnen();
}

/** Line-of-balance chart: locations (building, storey, section) up, time across, one line per trade. */
export function montiereLinienplan(wurzel, kern) {
  const t = kern.t;
  wurzel.classList.add("lp");
  wurzel.innerHTML = `<div class="lp-kopf"><b>${t("lp.titel")}</b><span class="pn-hinweis">${t("lp.hinweis")}</span>
    <label><input type="checkbox" class="lp-konflikte" checked> ${t("lp.konflikte")}</label></div>
    <p class="pn-hinweis pn-nurskizze" hidden>${t("q.nurSkizze")}</p>
    <div class="lp-flaeche"><canvas></canvas></div><div class="lp-legende"></div>`;
  const c = wurzel.querySelector("canvas"), flaeche = wurzel.querySelector(".lp-flaeche");
  let geo = null, zeigeKonflikte = true;
  function zeichnen() {
    const plan = kern.plan, nurSkizze = kern.quelle === "eigen";  // the line of balance belongs to the sketch's trade packages
    wurzel.querySelector(".pn-nurskizze").hidden = !nurSkizze;
    flaeche.hidden = nurSkizze; wurzel.querySelector(".lp-legende").hidden = nurSkizze;
    if (!plan || nurSkizze || !flaeche.clientWidth) return;
    const p = { ...plan, vorgaenge: plan.vorgaenge.filter((v) => !v.zusatz) };  // tasks without elements have no spot
    const orte = [...new Map(p.vorgaenge.map((v) => [`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`, v])).values()]
      .sort((a, b) => b.gebaeude.localeCompare(a.gebaeude) || a.geschossIndex - b.geschossIndex || parseInt(a.abschnitt.split(" BA").pop()) - parseInt(b.abschnitt.split(" BA").pop()));
    const ortIndex = new Map(orte.map((v, i) => [`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`, i]));
    const L = 150, R = 12, O = 8, U = 24, Z = Math.max(16, Math.min(34, (flaeche.clientHeight - O - U) / orte.length));
    const B = flaeche.clientWidth, H = O + U + orte.length * Z, dpr = devicePixelRatio || 1;
    c.width = B * dpr; c.height = H * dpr; c.style.width = B + "px"; c.style.height = H + "px";
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, B, H);
    const x = (tag) => L + tag / Math.max(1, p.arbeitstage) * (B - L - R);
    const yOben = (i) => O + (orte.length - 1 - i) * Z;  // first location at the bottom
    g.font = "11px system-ui, sans-serif";
    orte.forEach((v, i) => {
      g.fillStyle = i % 2 ? css("--bg-2") : css("--bg"); g.fillRect(L, yOben(i), B - L - R, Z);
      g.fillStyle = css("--fg-2");
      g.fillText(`${v.geschoss} · ${v.abschnitt.split(" ").pop()}`, 4, yOben(i) + Z / 2 + 4, L - 8);
    });
    g.strokeStyle = css("--line"); g.fillStyle = css("--fg-3");
    const schritt = 5 * Math.max(1, Math.ceil(p.arbeitstage / 5 / Math.max(1, (B - L) / 60)));
    for (let d = 0; d <= p.arbeitstage; d += schritt) {
      g.beginPath(); g.moveTo(x(d), O); g.lineTo(x(d), H - U); g.stroke();
      g.fillText(kern.datumBei(d, { day: "2-digit", month: "2-digit" }), x(d) - 14, H - 8);
    }
    // conflicts at the same spot: shaded behind the lines
    if (zeigeKonflikte) for (const k of kern.konflikte) if (k.art === "ort" && k.schwere === "warnung") {
      const v = p.vorgaenge.find((x2) => x2.schluessel === k.vorgaenge[0]);
      const i = ortIndex.get(`${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`);
      g.fillStyle = "rgba(210,59,47,.22)"; g.fillRect(x(k.von), yOben(i), x(k.bis + 1) - x(k.von), Z);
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
    const cx = x(kern.zeit); g.strokeStyle = css("--krit"); g.beginPath(); g.moveTo(cx, O); g.lineTo(cx, H - U); g.stroke();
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
  wurzel.querySelector(".lp-konflikte").onchange = (e) => { zeigeKonflikte = e.target.checked; zeichnen(); };
  let geplant = false;
  const spaeter = () => { if (geplant) return; geplant = true; requestAnimationFrame(() => { geplant = false; zeichnen(); }); };
  kern.on("plan", spaeter); kern.on("zeit", spaeter);
  new ResizeObserver(spaeter).observe(flaeche);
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
