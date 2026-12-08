// Costs in the schedule (5D), without any user interface. As in iTWO, costs do not come from
// the schedule but from the bill of quantities and the quantities; the schedule spreads them
// over time:
//
//   cost line  = an LV position (from the IFC cost schedule or LV-Studio) or, for elements in
//                no position, a cost benchmark per trade + unit or cost group + unit
//   element    → task (schedule), so a task's cost = Σ (quantity of its elements × unit price)
//   planned value (geplanter Wert) = cost × share planned by then after the baseline
//   earned value (erbrachter Wert) = quantity done × unit price (actuals up to the status date)
//   actual cost (Ist-Kosten)       = the payments entered (Abschläge, Rechnungen)
//
// Price sources, highest first, shown per line as "quelle": "lvstudio" (awarded price from an
// LV-Studio lv.json, lvstudio-lv/1), "ifc" (IfcCostSchedule unit price), "position" (the user's
// price table, for a position without a price), "gewerk" / "kg" (the user's cost benchmarks per
// trade or cost group and unit), "" (no price: counted, so the curves say how complete they are).
// No prices are bundled: the user's table starts empty.
//
// kostenAuswerten(...) → bauablauf-kosten/1 (all numbers already rounded, so every writer shows
// the same, and with the columns of the export tables, `tabellen`); kostenTabellen(kosten, sprache) → the export
// tables; kostenCsv(t) → CSV text. scripts/tabellen.py writes the same CSV from the same JSON, reading the columns
// from it (tests/kosten.test.mjs compares).
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { elementVorgaenge, stueckId } from "./engine.js";

export const KOSTEN_FORMAT = "bauablauf-kosten/1";
const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
const klemme = (x) => Math.max(0, Math.min(1, x));
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** the Los of an OZ in LV-Studio's notation: the first part ("1.01.0010" → "1") */
export const losVonOz = (oz) => String(oz || "").split(".")[0] || "";

/**
 * Evaluate the costs. z = the core's state ({ preise, lvPreise, lvAuftraege, istKosten, statusdatum, istElemente });
 * zeit = the cut-off date in working days (used when there is no status date);
 * tagBei(iso) = working day of a date (a day off counts as the next working day).
 */
export function kostenAuswerten(analyse, plan, z, { tagBei, isoBei, zeit = 0 }) {
  const preise = z.preise || {}, lv = z.lvPreise || {};
  // an element's tasks with its share in each (a slab split by section has several, engine.js abschnitteVon)
  const vorgaengeVon = elementVorgaenge(plan);
  const elemente = new Map(analyse.elemente.map((e) => [e.id, e]));
  // the day the figures are taken at: the end of the status date, else the cut-off date
  const statusT = z.statusdatum ? tagBei(plusTage(z.statusdatum, 1)) : null;  // first working day after it
  const stichT = statusT ?? zeit;
  const stichtag = z.statusdatum || isoBei(Math.max(0, Math.ceil(zeit) - 1));
  const anteil = (a, e, t) => klemme((t - a) / Math.max(1, e - a + 1));
  const basisTage = new Map(plan.vorgaenge.map((v) => [v.schluessel, v.basis ? [tagBei(v.basis.start), tagBei(v.basis.ende)] : [v.tagAnfang, v.tagEnde]]));
  const sollBasis = (v, t) => { const [a, e] = basisTage.get(v.schluessel); return anteil(a, e, t); };
  const sollAktuell = (v, t) => anteil(v.tagAnfang, v.tagEnde, t);
  // actual share of a task at t (t ≤ the status date): linear from the actual start to the % reached
  const istAnteil = (v, t) => {
    if (v.stand === "offen") return 0;
    if (v.stand === "fertig") return anteil(v.tagAnfang, v.tagEnde, t);
    return ((v.fortschritt || 0) / 100) * klemme((t - v.tagAnfang) / Math.max(1, stichT - v.tagAnfang));
  };
  // feedback on the piece of a split element in this task's section, else on the whole element
  const elementFertig = (id, v, t) => {
    const m = (v && z.istElemente?.[stueckId(id, v.abschnitt)]) || z.istElemente?.[id];
    return m?.ende && tagBei(m.ende) + 1 <= t;
  };
  const istEl = (id, v, t) => (elementFertig(id, v, t) ? 1 : v ? istAnteil(v, t) : 0);

  // ---- cost lines ----------------------------------------------------------------------------------
  const linien = [];
  const inPosition = new Set();
  for (const p of analyse.positionen || []) {
    const lvp = lv[p.oz];
    // LV-Studio's Mengenzeilen (elementId + anteil) say how the position's quantity splits over
    // the elements; without them the elements' own quantities do
    const lvAnteile = Object.entries(lvp?.anteile || {}).filter(([id, w]) => elemente.has(id) && w > 0);
    const lvSumme = lvAnteile.reduce((s, [, w]) => s + w, 0);
    const els = lvAnteile.length ? lvAnteile.map(([id]) => elemente.get(id)) : (p.elemente || []).map((id) => elemente.get(id)).filter(Boolean);
    els.forEach((e) => inPosition.add(e.id));
    const summe = els.reduce((s, e) => s + (e.menge || 0), 0);
    const [ep, quelle] = lvp && lvp.ep != null ? [lvp.ep, "lvstudio"] : p.ep != null && p.ep > 0 ? [p.ep, "ifc"]
      : preise.positionen?.[p.oz] != null ? [preise.positionen[p.oz], "position"] : [null, ""];
    linien.push({ id: `pos:${p.oz}`, art: "position", oz: p.oz, los: losVonOz(p.oz), lvName: p.los || "", kurztext: p.kurztext || "",
      einheit: p.einheit || "", menge: p.menge || 0, ep, quelle, kg: els[0]?.kg || "", verteilung: lvAnteile.length ? "lvstudio" : "modell",
      anteile: lvAnteile.length ? lvAnteile.map(([id, w]) => ({ id, q: (p.menge || 0) * w / lvSumme }))
        : els.map((e) => ({ id: e.id, q: summe > 0 ? (p.menge || 0) * (e.menge || 0) / summe : (p.menge || 0) / els.length })) });
  }
  // elements in no position: a line per trade and unit (or cost group and unit, if priced so)
  const rest = new Map();
  for (const e of analyse.elemente) {
    if (inPosition.has(e.id)) continue;
    const g = `${e.gewerk}|${e.einheit}`, k = `${e.kg}|${e.einheit}`;
    const [schl, ep, quelle] = preise.gewerk?.[g] != null ? [`gewerk:${g}`, preise.gewerk[g], "gewerk"]
      : preise.kg?.[k] != null ? [`kg:${k}`, preise.kg[k], "kg"] : [`gewerk:${g}`, null, ""];
    if (!rest.has(schl)) {
      const [name, einheit] = schl.slice(schl.indexOf(":") + 1).split("|");
      rest.set(schl, { id: schl, art: schl.startsWith("kg:") ? "kg" : "gewerk", oz: "", los: "", lvName: "", kurztext: name, einheit,
        menge: 0, ep, quelle, kg: schl.startsWith("kg:") ? name : e.kg, verteilung: "modell", anteile: [] });
    }
    const l = rest.get(schl);
    l.menge += e.menge || 0;
    l.anteile.push({ id: e.id, q: e.menge || 0 });
  }
  linien.push(...[...rest.values()].sort((a, b) => a.id.localeCompare(b.id, "de")));

  // ---- values per line and per task --------------------------------------------------------------------
  const proVorgang = new Map(plan.vorgaenge.map((v) => [v.schluessel, { wert: 0, pv: 0, ev: 0, ohnePreis: 0, mengeOhnePreis: 0, linien: new Map() }]));
  // a position named in a task's oz (site set-up, scaffold: Zusatzvorgänge) is earned with that task's progress
  const ozVorgang = new Map();
  for (const v of plan.vorgaenge) for (const oz of v.oz || []) if (!ozVorgang.has(oz)) ozVorgang.set(oz, v);
  for (const l of linien) if (ozVorgang.has(l.oz) && !l.anteile.length) l.anteile = [{ id: null, q: l.menge }];
  // the tasks a line's quantity of one element goes to, with the element's share in each (none: in no task)
  const vorgaengeFuer = (l, id) => (ozVorgang.has(l.oz) ? [{ v: ozVorgang.get(l.oz), anteil: 1 }] : vorgaengeVon.get(id) || []);
  const istFuer = (l, id, v, t) => (ozVorgang.has(l.oz) ? istAnteil(v, t) : istEl(id, v, t));
  let ohneVorgang = 0;
  for (const l of linien) {
    l.sollMenge = 0; l.istMenge = 0;
    for (const { id, q: menge } of l.anteile) {
      const ziele = vorgaengeFuer(l, id);
      if (!ziele.length) { l.istMenge += menge * istFuer(l, id, null, stichT); if (l.ep != null) ohneVorgang += menge * l.ep; continue; }
      for (const { v, anteil: a } of ziele) {  // a split element: its quantity by its share in each task
        const q = menge * a;
        const soll = q * sollBasis(v, stichT), ist = q * istFuer(l, id, v, stichT);
        l.sollMenge += soll; l.istMenge += ist;
        const pv = proVorgang.get(v.schluessel);
        if (l.ep == null) { pv.ohnePreis++; pv.mengeOhnePreis += q; continue; }
        pv.wert += q * l.ep; pv.pv += soll * l.ep; pv.ev += ist * l.ep;
        pv.linien.set(l.id, (pv.linien.get(l.id) || 0) + q * l.ep);
      }
    }
    l.wert = l.ep != null ? l.menge * l.ep : null;
    l.pv = l.ep != null ? l.sollMenge * l.ep : null;
    l.ev = l.ep != null ? l.istMenge * l.ep : null;
    l.ac = 0;
  }

  // ---- actual costs: per position directly; per task or Los spread by value -----------------------------------
  const nachId = new Map(linien.map((l) => [l.id, l]));
  const acVorgang = new Map();
  let acSumme = 0, acBis = 0, acOhneZiel = 0;
  const ist = (z.istKosten || []).filter((k) => ISO.test(k.datum) && Number.isFinite(+k.betrag));
  for (const k of ist) {
    const betrag = +k.betrag;
    acSumme += betrag;
    if (k.datum > stichtag) continue;  // after the cut-off: in the weekly curve only
    acBis += betrag;
    const verteilen = (ziele) => {
      const summe = ziele.reduce((s, [, w]) => s + w, 0);
      if (!summe) { acOhneZiel += betrag; return; }
      for (const [l, w] of ziele) l.ac += betrag * w / summe;
    };
    if (k.ziel?.art === "position" && nachId.has(`pos:${k.ziel.oz}`)) nachId.get(`pos:${k.ziel.oz}`).ac += betrag;
    else if (k.ziel?.art === "vorgang" && proVorgang.has(k.ziel.schluessel)) {
      acVorgang.set(k.ziel.schluessel, (acVorgang.get(k.ziel.schluessel) || 0) + betrag);
      verteilen([...proVorgang.get(k.ziel.schluessel).linien].map(([id, w]) => [nachId.get(id), w]));
    } else if (k.ziel?.art === "los") verteilen(linien.filter((l) => l.art === "position" && l.los === String(k.ziel.los)).map((l) => [l, l.ev || l.wert || 0]));
    else acOhneZiel += betrag;
  }
  // a task's actual cost: its own entries, plus its share of position and Los entries (by value)
  const acProVorgang = new Map();
  for (const [s, pv] of proVorgang) {
    let ac = 0;
    for (const [id, w] of pv.linien) { const l = nachId.get(id); if (l.wert) ac += l.ac * w / l.wert; }
    acProVorgang.set(s, ac);
  }

  // ---- tables -------------------------------------------------------------------------------------------------
  const zeileWerte = (x) => ({ wert: r2(x.wert || 0), pv: r2(x.pv || 0), ev: r2(x.ev || 0), ac: r2(x.ac || 0),
    abwTermin: r2((x.ev || 0) - (x.pv || 0)), abwKosten: r2((x.ev || 0) - (x.ac || 0)) });
  const positionen = linien.map((l) => ({
    id: l.id, art: l.art, los: l.los, oz: l.oz, lv: l.lvName, kurztext: l.kurztext, einheit: l.einheit, kg: l.kg,
    ep: l.ep != null ? r2(l.ep) : null, quelle: l.quelle, menge: r3(l.menge), sollMenge: r3(l.sollMenge), istMenge: r3(l.istMenge),
    ...zeileWerte(l), elemente: l.anteile.filter((a) => a.id).length, verteilung: l.verteilung,
  }));
  const vorgaenge = plan.vorgaenge.map((v) => {
    const pv = proVorgang.get(v.schluessel);
    return { schluessel: v.schluessel, id: v.id, name: v.name, gewerk: v.gewerk, abschnitt: v.abschnitt, geschoss: v.geschoss,
      start: v.start, ende: v.ende, ...zeileWerte({ ...pv, ac: acProVorgang.get(v.schluessel) }), ohnePreis: pv.ohnePreis };
  });
  const gruppieren = (schl) => {
    const m = new Map();
    for (const p of positionen) {
      const k = schl(p);
      if (!m.has(k)) m.set(k, { gruppe: k, wert: 0, pv: 0, ev: 0, ac: 0, ohnePreis: 0 });
      const g = m.get(k);
      for (const f of ["wert", "pv", "ev", "ac"]) g[f] += p[f];
      if (p.ep == null) g.ohnePreis += p.elemente;
    }
    return [...m.values()].map((g) => ({ ...g, ...zeileWerte(g) })).sort((a, b) => String(a.gruppe).localeCompare(String(b.gruppe), "de", { numeric: true }));
  };
  const gewerkVonLinie = new Map();
  for (const l of linien) {
    const n = new Map();
    for (const { id } of l.anteile) { const g = elemente.get(id)?.gewerk; if (g) n.set(g, (n.get(g) || 0) + 1); }
    gewerkVonLinie.set(l.id, ozVorgang.get(l.oz)?.gewerk || [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || "");
  }
  // per Los also who it is awarded to (lvstudio-lv/1 lvs[].auftrag), if LV-Studio said so
  const lose = gruppieren((p) => (p.art === "position" ? `${p.los} ${p.lv}`.trim() : "—")).map((g) => {
    const los = g.gruppe === "—" ? "" : String(g.gruppe).split(" ")[0], a = z.lvAuftraege?.[los];
    return { ...g, los, auftragnehmer: a?.auftragnehmer || "", auftragDatum: a?.datum || null };
  });
  const gewerke = gruppieren((p) => gewerkVonLinie.get(p.id));
  const kg = gruppieren((p) => p.kg || "—");
  // per Vergabeeinheit (the catalogue's, from the analysis): a line by its task's, else by most of its elements'
  const veVonLinie = new Map();
  for (const l of linien) {
    const n = new Map();
    for (const { id } of l.anteile) { const ve = elemente.get(id)?.ve; if (ve) n.set(ve, (n.get(ve) || 0) + 1); }
    veVonLinie.set(l.id, ozVorgang.get(l.oz)?.ve || [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || "—");
  }
  const vergabe = gruppieren((p) => veVonLinie.get(p.id));

  // ---- weeks: planned (baseline, current), earned, actual cost ---------------------------------------------
  const wochen = [];
  const anfang = montag(plan.start);
  const letzter = [plan.ende, ...plan.vorgaenge.map((v) => v.basis?.ende || ""), ...ist.map((k) => k.datum)].reduce((m, d) => (d > m ? d : m), plan.ende);
  const kum = { sollBasis: 0, sollAktuell: 0, ev: 0, ac: 0 };
  let vorher = { sollBasis: 0, sollAktuell: 0, ev: 0 };
  const werte = [...proVorgang].map(([s, pv]) => [plan.vorgaenge.find((v) => v.schluessel === s), pv.wert]).filter(([, w]) => w > 0);
  for (let von = anfang, i = 0; von <= letzter && i < 600; von = plusTage(von, 7), i++) {
    const bis = plusTage(von, 6), t = tagBei(plusTage(von, 7));
    const jetzt = { sollBasis: 0, sollAktuell: 0, ev: 0 };
    for (const [v, w] of werte) { jetzt.sollBasis += w * sollBasis(v, t); jetzt.sollAktuell += w * sollAktuell(v, t); }
    const evBekannt = t <= stichT || von <= stichtag;
    if (evBekannt) for (const [v] of werte) for (const [id, w] of proVorgang.get(v.schluessel).linien) {
      const l = nachId.get(id);
      let ev = 0;
      for (const a of l.anteile) {
        const ziel = vorgaengeFuer(l, a.id).find((x) => x.v === v);
        if (ziel) ev += a.q * ziel.anteil * l.ep * istFuer(l, a.id, v, Math.min(t, stichT));
      }
      jetzt.ev += ev * (w ? 1 : 0);
    }
    const acWoche = ist.filter((k) => k.datum >= von && k.datum <= bis).reduce((s, k) => s + +k.betrag, 0);
    kum.ac += acWoche;
    wochen.push({ kw: isoWoche(von), von, bis,
      sollBasis: r2(jetzt.sollBasis - vorher.sollBasis), sollAktuell: r2(jetzt.sollAktuell - vorher.sollAktuell),
      ev: evBekannt ? r2(jetzt.ev - vorher.ev) : null, ac: r2(acWoche),
      sollBasisKum: r2(jetzt.sollBasis), sollAktuellKum: r2(jetzt.sollAktuell), evKum: evBekannt ? r2(jetzt.ev) : null, acKum: r2(kum.ac) });
    vorher = jetzt;
  }

  // ---- totals and completeness --------------------------------------------------------------------------------
  const summe = (f) => r2(positionen.reduce((s, p) => s + (p[f] || 0), 0));
  const mitPreis = linien.filter((l) => l.ep != null), ohne = linien.filter((l) => l.ep == null);
  const summen = { wert: summe("wert"), pv: summe("pv"), ev: summe("ev"), ac: r2(acBis),
    acGesamt: r2(acSumme), acOhneZiel: r2(acOhneZiel), ohneVorgang: r2(ohneVorgang) };
  summen.spi = summen.pv ? r3(summen.ev / summen.pv) : null;
  summen.cpi = summen.ac ? r3(summen.ev / summen.ac) : null;
  const vollstaendigkeit = {
    linien: linien.length, linienMitPreis: mitPreis.length,
    elemente: analyse.elemente.length,
    elementeOhnePreis: new Set(ohne.flatMap((l) => l.anteile.map((a) => a.id).filter(Boolean))).size,
    mengenOhnePreis: Object.entries(ohne.reduce((m, l) => { m[l.einheit] = (m[l.einheit] || 0) + l.menge; return m; }, {})).map(([e, m]) => ({ einheit: e, menge: r3(m) })),
    quellen: linien.reduce((m, l) => { m[l.quelle || "ohne"] = (m[l.quelle || "ohne"] || 0) + 1; return m; }, {}),
  };
  const leistungsmeldung = positionen.filter((p) => p.art === "position").map((p) => ({
    los: p.los, oz: p.oz, lv: p.lv, kurztext: p.kurztext, einheit: p.einheit, menge: p.menge, sollMenge: p.sollMenge, istMenge: p.istMenge,
    prozent: p.menge ? Math.round(p.istMenge / p.menge * 1000) / 10 : 0, ep: p.ep, betrag: p.ev, quelle: p.quelle,
  }));
  return { format: KOSTEN_FORMAT, waehrung: "EUR", stichtag, statusdatum: z.statusdatum || null, basisplan: plan.basisplan || null,
    summen, vollstaendigkeit, positionen, vorgaenge, lose, gewerke, kg, vergabe, wochen, leistungsmeldung, tabellen: tabellenSpalten() };
}

function plusTage(iso, n) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function montag(iso) { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
function isoWoche(iso) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)).padStart(2, "0")}`;
}

// ---- export tables (the columns travel in the evaluation as `tabellen`; scripts/tabellen.py formats them alike) ---

/** column: [field, German header, English header, kind] — kind: t text, d date, m money, q quantity, p percent, r ratio */
export const KOSTEN_TABELLEN = {
  positionen: { datei: "Kostenverfolgung_Positionen", spalten: [
    ["los", "Los", "Lot", "t"], ["oz", "OZ", "Item", "t"], ["kurztext", "Kurztext", "Short text", "t"], ["einheit", "Einheit", "Unit", "t"],
    ["ep", "EP", "Unit price", "m"], ["quelle", "Preisquelle", "Price source", "t"], ["menge", "Menge gesamt", "Total quantity", "q"],
    ["sollMenge", "Soll-Menge bis Stichtag (Basisplan)", "Planned quantity to date (baseline)", "q"], ["istMenge", "Ist-Menge", "Actual quantity", "q"],
    ["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"], ["ev", "Erbrachter Wert", "Earned value", "m"],
    ["ac", "Ist-Kosten", "Actual cost", "m"], ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
    ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"]] },
  vorgaenge: { datei: "Kostenverfolgung_Vorgaenge", spalten: [
    ["id", "ID", "ID", "t"], ["name", "Vorgang", "Task", "t"], ["gewerk", "Gewerk", "Trade", "t"], ["start", "Anfang", "Start", "d"], ["ende", "Ende", "Finish", "d"],
    ["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"], ["ev", "Erbrachter Wert", "Earned value", "m"],
    ["ac", "Ist-Kosten", "Actual cost", "m"], ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
    ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"], ["ohnePreis", "Bauteile ohne Preis", "Elements without price", "t"]] },
  lose: { datei: "Kostenverfolgung_Lose", gruppe: ["Los", "Lot"] },
  gewerke: { datei: "Kostenverfolgung_Gewerke", gruppe: ["Gewerk", "Trade"] },
  kg: { datei: "Kostenverfolgung_KG", gruppe: ["Kostengruppe", "Cost group"] },
  vergabe: { datei: "Kostenverfolgung_Vergabeeinheiten", gruppe: ["Vergabeeinheit", "Work package (Vergabeeinheit)"] },
  wochen: { datei: "Mittelabfluss_Wochen", spalten: [
    ["kw", "KW", "Week", "t"], ["von", "von", "from", "d"], ["bis", "bis", "to", "d"],
    ["sollBasis", "Soll Basisplan", "Planned (baseline)", "m"], ["sollAktuell", "Soll aktuell", "Planned (current)", "m"], ["ev", "Erbracht", "Earned", "m"], ["ac", "Ist-Kosten", "Actual cost", "m"],
    ["sollBasisKum", "Soll Basisplan kumuliert", "Planned (baseline) cumulative", "m"], ["sollAktuellKum", "Soll aktuell kumuliert", "Planned (current) cumulative", "m"],
    ["evKum", "Erbracht kumuliert", "Earned cumulative", "m"], ["acKum", "Ist-Kosten kumuliert", "Actual cost cumulative", "m"]] },
  leistungsmeldung: { datei: "Leistungsmeldung", spalten: [
    ["los", "Los", "Lot", "t"], ["oz", "OZ", "Item", "t"], ["kurztext", "Kurztext", "Short text", "t"], ["einheit", "Einheit", "Unit", "t"],
    ["menge", "LV-Menge", "BoQ quantity", "q"], ["sollMenge", "Soll-Menge bis Stichtag (Basisplan)", "Planned quantity to date (baseline)", "q"],
    ["istMenge", "Menge bis Stichtag", "Quantity to date", "q"], ["prozent", "%", "%", "p"],
    ["ep", "EP", "Unit price", "m"], ["betrag", "Betrag bis Stichtag", "Amount to date", "m"], ["quelle", "Preisquelle", "Price source", "t"]] },
};
const GRUPPE_SPALTEN = [["wert", "Gesamtwert", "Total value", "m"], ["pv", "Geplanter Wert", "Planned value", "m"], ["ev", "Erbrachter Wert", "Earned value", "m"],
  ["ac", "Ist-Kosten", "Actual cost", "m"], ["abwTermin", "Abweichung Termin (EW−GW)", "Schedule variance (EV−PV)", "m"],
  ["abwKosten", "Abweichung Kosten (EW−IK)", "Cost variance (EV−AC)", "m"], ["ohnePreis", "Bauteile ohne Preis", "Elements without price", "t"]];
export const QUELLEN = { lvstudio: ["LV-Studio (Auftrag)", "LV-Studio (award)"], ifc: ["IFC-Kostenplan", "IFC cost schedule"],
  position: ["Preistabelle (Position)", "Price table (item)"], gewerk: ["Kennwert Gewerk", "Benchmark trade"], kg: ["Kennwert KG", "Benchmark cost group"],
  "": ["ohne Preis", "no price"] };

const spaltenVon = (def) => def.spalten || [["gruppe", def.gruppe[0], def.gruppe[1], "t"], ...GRUPPE_SPALTEN];

/**
 * The columns of every export table as the evaluation carries them (`tabellen`, so scripts/tabellen.py only formats):
 * { name: { datei, spalten: [{ schluessel, titel: { de, en }, art }] } }
 */
export function tabellenSpalten() {
  return Object.fromEntries(Object.entries(KOSTEN_TABELLEN).map(([name, def]) => [name, { datei: def.datei,
    spalten: spaltenVon(def).map(([schluessel, de, en, art]) => ({ schluessel, titel: { de, en }, art })) }]));
}

/** the export tables of an evaluation: { name: { datei, kopf: [..], zeilen: [[..]] } }, values formatted */
export function kostenTabellen(kosten, sprache = "de") {
  const en = sprache === "en" ? 1 : 0;
  const zahl = (x, n) => (x == null ? "" : (en ? x.toFixed(n) : x.toFixed(n).replace(".", ",")));
  const datum = (d) => (!d ? "" : en ? d : `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`);
  const zelle = (wert, art, feld) => (art === "m" ? zahl(wert, 2) : art === "q" ? zahl(wert, 3) : art === "p" ? zahl(wert, 1) : art === "r" ? zahl(wert, 3)
    : art === "d" ? datum(wert) : feld === "quelle" ? QUELLEN[wert || ""][en] : String(wert ?? ""));
  const out = {};
  for (const [name, def] of Object.entries(KOSTEN_TABELLEN)) {
    const spalten = spaltenVon(def);
    out[name] = { datei: def.datei, kopf: spalten.map((s) => s[1 + en]), zeilen: (kosten[name] || []).map((r) => spalten.map(([f, , , a]) => zelle(r[f], a, f))) };
  }
  return out;
}

/** CSV for German Excel: ";" separated, UTF-8 with BOM, CRLF */
export function kostenCsv(tabelle) {
  const zelle = (s) => (/[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "﻿" + [tabelle.kopf, ...tabelle.zeilen].map((z) => z.map(zelle).join(";")).join("\r\n") + "\r\n";
}
