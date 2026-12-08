// Quantity takeoff: the model's quantities grouped by bill-of-quantities position (from the
// IFC cost schedules), trade, DIN 276 cost group, storey, construction section or IFC class,
// down to the single element with the source of its quantity. With the schedule's cut-off
// date it shows how much is built by then. Talks only to the core (kern.js).
//
//   montiereMengen(element, kern)

// the CSV keeps German number format (for LV Studio and Excel in German), the screen follows the language
import { esc } from "../tabelle.js";
import { symbol } from "../symbole.js";

const zahlDe = (v, n = 2) => (v ?? 0).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

export function montiereMengen(wurzel, kern) {
  const A = kern.analyse, t = kern.t;
  const zahl = (v, n = 2) => (v ?? 0).toLocaleString(kern.locale(), { minimumFractionDigits: n, maximumFractionDigits: n });
  const euro = (v) => (v == null ? "" : `${zahl(v)} €`);
  const KG_NAMEN = { "3": t("mg.kg3"), "4": t("mg.kg4") };
  const hatLv = (A.positionen || []).length > 0;
  wurzel.classList.add("mg");
  wurzel.innerHTML = `
    <div class="mg-leiste" data-kopf>
      <label>${t("tp.gliederung")} <select class="mg-gliederung">
        ${hatLv ? `<option value="lv">${t("mg.g.lv")}</option>` : ""}
        <option value="gewerk">${t("mg.g.gewerk")}</option><option value="kg">${t("mg.g.kg")}</option>
        <option value="geschoss">${t("mg.g.geschoss")}</option><option value="abschnitt">${t("mg.g.abschnitt")}</option><option value="klasse">${t("mg.g.klasse")}</option></select></label>
      <input type="search" class="mg-suche" placeholder="${t("tp.suchen")}" aria-label="${t("mg.suchenTitel")}">
      <label><input type="checkbox" class="mg-stand" checked> ${t("mg.stand")}</label>
      <span class="mg-stichtag"></span>
      <span class="mg-trenner"></span>
      <span class="kopf-rechts"><button class="mg-auf" title="${t("mg.auf")}" aria-label="${t("mg.auf")}">${symbol("alleAuf")}</button><button class="mg-zu" title="${t("tp.zuTitel")}" aria-label="${t("tp.zuTitel")}">${symbol("alleZu")}</button>
      <button class="mg-csv">${t("mg.csv")}</button></span>
    </div>
    <div class="mg-scroll"><table class="mg-tabelle"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>`;
  const $ = (s) => wurzel.querySelector(s);
  let gliederung = hatLv ? "lv" : "gewerk", suche = "", stand = true;
  const offen = new Set();
  const nachId = new Map(A.elemente.map((e) => [e.id, e]));
  // an element's section (a split slab: the one of its largest share), and the sections of a split one with their shares
  let abschnittVon = new Map(), abschnitteText = new Map();

  /** the part of an element built at the cut-off: its tasks' progress, weighted by its share in each */
  function anteilErbracht(id, erbracht) {
    const vs = kern.vorgaengeVonElement(id);
    return vs.length ? vs.reduce((s, { v, anteil }) => s + anteil * (erbracht.get(v.schluessel) || 0), 0) : 1;
  }
  const mengenText = (summen) => Object.entries(summen).filter(([, m]) => m).map(([e, m]) => `${zahl(m)} ${esc(e)}`).join(" · ");

  function gruppen() {
    const s = suche.toLowerCase();
    const passt = (e) => !s || `${e.name} ${e.klasse} ${e.gewerk} ${e.geschoss}`.toLowerCase().includes(s);
    if (gliederung === "lv") {
      return A.positionen.filter((p) => !s || `${p.oz} ${p.kurztext}`.toLowerCase().includes(s)).map((p) => ({
        schluessel: `lv:${p.oz}`, oz: p.oz, titel: p.kurztext, los: p.los, einheit: p.einheit, menge: p.menge, ep: p.ep,
        elemente: p.elemente.map((id) => nachId.get(id)).filter(Boolean),
      }));
    }
    const schl = {
      gewerk: (e) => e.gewerk, kg: (e) => `${e.kg} · ${KG_NAMEN[e.kg[0]] ? KG_NAMEN[e.kg[0]].split(" – ")[1] : ""}`,
      geschoss: (e) => `${e.gebaeude} · ${e.geschoss}`, abschnitt: (e) => abschnittVon.get(e.id) || t("mg.ohneVorgang"),
      klasse: (e) => `${e.klasse}${e.typ ? "." + e.typ : ""}`,
    }[gliederung];
    const m = new Map();
    for (const e of A.elemente) {
      if (!passt(e)) continue;
      const k = schl(e);
      if (!m.has(k)) m.set(k, { schluessel: `${gliederung}:${k}`, titel: k, elemente: [] });
      m.get(k).elemente.push(e);
    }
    return [...m.values()].sort((a, b) => a.titel.localeCompare(b.titel, "de", { numeric: true }));
  }

  function zeichnen() {
    const plan = kern.plan;
    if (!plan) return;
    const erbracht = kern.erbrachtBis(kern.zeit);
    $(".mg-stichtag").textContent = stand ? t("tp.stichtag", kern.datumBei(kern.zeit)) : "";
    const sel = kern.auswahl.elemente;
    const lv = gliederung === "lv";
    $(".mg-tabelle thead").innerHTML = `<tr>${lv ? `<th>${t("mg.h.oz")}</th><th>${t("mg.h.kurztext")}</th><th class="n">${t("mg.h.menge")}</th><th>${t("mg.h.einh")}</th><th class="n">${t("mg.h.ep")}</th><th class="n">${t("mg.h.gp")}</th>`
      : `<th></th><th>${t("mg.h.gruppe")}</th><th class="n" colspan="2">${t("mg.h.menge")}</th><th></th><th></th>`}
      <th class="n">${t("tp.h.bauteile")}</th>${stand ? `<th class="n">${t("mg.h.erbracht")}</th><th class="n">%</th>` : ""}<th>${t("mg.h.herkunft")}</th></tr>`;
    let gpSumme = 0, gpErbracht = 0;
    const zeilen = [];
    for (const g of gruppen()) {
      const auf = offen.has(g.schluessel);
      const ids = g.elemente.map((e) => e.id);
      const markiert = ids.length && ids.every((id) => sel.has(id));
      // done share: weighted by each element's own quantity
      const gesamt = g.elemente.reduce((s, e) => s + e.menge, 0) || 1;
      const anteil = g.elemente.length ? g.elemente.reduce((s, e) => s + e.menge * anteilErbracht(e.id, erbracht), 0) / gesamt : 0;
      if (lv) {
        const gp = g.ep != null ? g.menge * g.ep : null;
        gpSumme += gp || 0; gpErbracht += (gp || 0) * anteil;
        zeilen.push(`<tr class="mg-gruppe${markiert ? " mg-sel" : ""}" data-g="${esc(g.schluessel)}">
          <td><button class="mg-klapp">${g.elemente.length ? symbol(auf ? "aufgeklappt" : "zugeklappt") : ""}</button>${esc(g.oz)}</td><td>${esc(g.titel)}</td>
          <td class="n">${zahl(g.menge, 3)}</td><td>${esc(g.einheit)}</td><td class="n">${euro(g.ep)}</td><td class="n">${euro(gp)}</td>
          <td class="n">${g.elemente.length || "–"}</td>
          ${stand ? `<td class="n">${zahl(g.menge * anteil, 2)}</td><td class="n">${Math.round(anteil * 100)} %</td>` : ""}
          <td class="mg-herkunft">${g.elemente.length ? t("mg.verknuepft") : t("mg.fest")}</td></tr>`);
      } else {
        const summen = {}, summenErbracht = {};
        for (const e of g.elemente) {
          summen[e.einheit] = (summen[e.einheit] || 0) + e.menge;
          summenErbracht[e.einheit] = (summenErbracht[e.einheit] || 0) + e.menge * anteilErbracht(e.id, erbracht);
        }
        zeilen.push(`<tr class="mg-gruppe${markiert ? " mg-sel" : ""}" data-g="${esc(g.schluessel)}">
          <td><button class="mg-klapp">${symbol(auf ? "aufgeklappt" : "zugeklappt")}</button></td><td>${esc(g.titel)}</td>
          <td class="n" colspan="2">${mengenText(summen)}</td><td></td><td></td><td class="n">${g.elemente.length}</td>
          ${stand ? `<td class="n">${mengenText(summenErbracht)}</td><td class="n">${Math.round(anteil * 100)} %</td>` : ""}<td></td></tr>`);
      }
      if (auf) for (const e of g.elemente) {
        const a = anteilErbracht(e.id, erbracht);
        zeilen.push(`<tr class="mg-element${sel.has(e.id) ? " mg-sel" : ""}" data-e="${esc(e.id)}">
          <td></td><td class="mg-einzug">${esc(e.name || e.klasse)} <span class="mg-zusatz">${esc(e.klasse)} · ${esc(e.geschoss)} · ${esc((abschnittVon.get(e.id) || "").split(" ").pop())}</span></td>
          <td class="n">${zahl(e.menge, 3)}</td><td>${esc(e.einheit)}</td><td></td><td></td><td></td>
          ${stand ? `<td class="n">${zahl(e.menge * a, 3)}</td><td class="n">${Math.round(a * 100)} %</td>` : ""}
          <td class="mg-herkunft" title="${esc(e.grund)}">${esc(e.mengenquelle)}</td></tr>`);
      }
    }
    $(".mg-tabelle tbody").innerHTML = zeilen.join("");
    $(".mg-tabelle tfoot").innerHTML = lv ? `<tr><td></td><td>${t("mg.summe")}</td><td></td><td></td><td></td><td class="n">${euro(gpSumme)}</td><td></td>
      ${stand ? `<td class="n" colspan="2">${t("mg.erbrachtSumme", euro(gpErbracht))}</td>` : ""}<td></td></tr>` : "";
  }

  $(".mg-tabelle tbody").addEventListener("click", (ev) => {
    const tr = ev.target.closest("tr");
    if (!tr) return;
    if (tr.dataset.g) {
      const g = gruppen().find((x) => x.schluessel === tr.dataset.g);
      if (ev.target.closest(".mg-klapp") || tr.classList.contains("mg-sel")) {
        offen.has(tr.dataset.g) ? offen.delete(tr.dataset.g) : offen.add(tr.dataset.g);
        zeichnen(); return;
      }
      kern.waehle({ elemente: g.elemente.map((e) => e.id), quelle: "mengen" });
    } else if (tr.dataset.e) {
      const v = kern.vorgangVonElement(tr.dataset.e);
      kern.waehle({ elemente: [tr.dataset.e], vorgaenge: v ? [v.schluessel] : [], quelle: "mengen" });
    }
  });
  $(".mg-gliederung").onchange = (e) => { gliederung = e.target.value; offen.clear(); zeichnen(); };
  $(".mg-suche").oninput = (e) => { suche = e.target.value; zeichnen(); };
  $(".mg-stand").onchange = (e) => { stand = e.target.checked; zeichnen(); };
  $(".mg-auf").onclick = () => { for (const g of gruppen()) offen.add(g.schluessel); zeichnen(); };
  $(".mg-zu").onclick = () => { offen.clear(); zeichnen(); };
  $(".mg-csv").onclick = () => {
    // one row per element and group: the shape of LV Studio's quantity lists
    const erbracht = kern.erbrachtBis(kern.zeit);
    const z = ["Gruppe;OZ;Kurztext;Bauteil;GlobalId;IFC-Klasse;Geschoss;Bauabschnitt;Gewerk;KG;Menge;Einheit;Herkunft;erbracht zum Stichtag"];
    for (const g of gruppen()) for (const e of g.elemente) {
      z.push([g.titel, g.oz || "", g.oz ? g.titel : "", e.name, e.id, e.klasse, e.geschoss, abschnitteText.get(e.id) || abschnittVon.get(e.id) || "", e.gewerk, e.kg,
        zahlDe(e.menge, 3), e.einheit, e.mengenquelle, zahlDe(e.menge * anteilErbracht(e.id, erbracht), 3)]
        .map((x) => String(x).replace(/;/g, ",")).join(";"));
    }
    kern.herunterladen(`${kern.dateiname}_Mengen_${gliederung}.csv`, "﻿" + z.join("\n") + "\n", "text/csv");
  };

  function neuerPlan(plan) {
    abschnittVon = new Map(); abschnitteText = new Map();
    for (const v of plan.vorgaenge) for (const id of v.elemente) {
      const vs = kern.vorgaengeVonElement(id);
      abschnittVon.set(id, vs[0]?.v.abschnitt ?? v.abschnitt);
      if (vs.length > 1 && !abschnitteText.has(id)) abschnitteText.set(id, vs.map((x) => `${x.v.abschnitt} (${Math.round(x.anteil * 100)} %)`).join(", "));
    }
    zeichnen();
  }
  kern.on("plan", neuerPlan);
  let geplant = false;
  kern.on("zeit", () => { if (stand && !geplant) { geplant = true; requestAnimationFrame(() => { geplant = false; zeichnen(); }); } });
  kern.on("auswahl", (a) => {
    if (a.quelle !== "mengen" && a.elemente.size) {  // open the groups that hold the picked elements
      for (const g of gruppen()) if (g.elemente.some((e) => a.elemente.has(e.id)) && a.elemente.size < 40) offen.add(g.schluessel);
    }
    zeichnen();
    if (a.quelle !== "mengen") wurzel.querySelector(".mg-sel")?.scrollIntoView({ block: "center" });
  });
  if (kern.plan) neuerPlan(kern.plan);
  return { zeichnen };
}
