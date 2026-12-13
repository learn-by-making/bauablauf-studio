// Bauablauf-Studio — the core. Everything the app can do, without any user interface.
//
// A layout (or a script, or a test) creates one core and talks only to it:
//
//   const kern = erzeugeKern(analyse, { pfade, speicherSchluessel });
//   kern.on("plan", (plan) => …);           // events: plan, auswahl, zeit, fehler, verlauf, tabelle, thema, datei, …
//   kern.setzeKolonnen("Trockenbau", 2);    // commands change the scenario and re-plan
//   kern.aendereVorgang(schluessel, { dauer: 6, vor: [{ von, typ: "EA", abstand: 2 }] });
//   kern.setzeIst(schluessel, { anfang: "2027-04-12", menge: 640 });   // actuals (Soll-Ist)
//   kern.gemeinsam(() => { … several commands … });                    // one undo step
//
// Components (3D view, schedule, quantities, panels) are mounted into any element and only
// use this API, so a custom layout is just a different arrangement of the same components.
//
// The core also runs without a browser (Node, tests): pass { speichern: false } and nothing is
// read from or written to localStorage.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { planen, msProjectXml, msProjectLesen, LEISTUNG, LINK_TYPEN, BUNDESLAENDER,
         feiertage, leistungen, leistungswert, regelnVon, konfliktePruefen, auslastung, fruehesterBeginnVon, NACH,
         ZUSATZ_STANDARD, ZUSATZ_ANKER, zusatzVon, faecher, gliederungVon, hatKatalog, vorgabeLeistung, veKurz, eigenVon,
         elementVorgaenge, stueckId, stueckTeilen } from "./engine.js";
import { t, setzeSprache, aktuelleSprache, locale, SPRACHEN } from "./texte.js";
import { FELD_TYPEN, JE_GLIEDERUNG, neuerZustand as neuerZustandVon, zustandErgaenzen,
         eigenBereinigen, istBereinigen, optionenBereinigen,
         projektLesen, projektSchreiben, tabelleBereinigen, planweg, planKosten, planJson, kalenderVonZustand, gewerkListeVon } from "./planweg.js";
import { farbeIn, farbenVon, farbeLesen, standardFarbe, OHNE_FARBE } from "./gewerkfarben.js";
import { naechsteNummer, zwischenstandName, arbeitsdateiName, nummerBeimOeffnen, nummernLesen, heute } from "./zwischenstand.js";
import { SPALTEN_SAETZE, eingebauteSpalten, feldSpalte, tabelleLesen, tabelleSchreiben, datumLesen, zahlLesen, zahlText, datumLang } from "./tabelle.js";
import { lvStudioLesen, fruehesterBeginnLesen } from "./formate/lvstudio.js";
import { preiseLesen, preiseCsv as preiseCsvVon } from "./formate/preise-csv.js";
import { istKostenLesen } from "./formate/istkosten-csv.js";
import { istListeLesen } from "./formate/ist-csv.js";
import { kostenTabellen, kostenCsv, KOSTEN_TABELLEN, QUELLEN } from "./kosten.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
// facts, not planning variants: they stay when a remembered scenario is loaded
// (the Gliederung too: the actuals, changes and baselines belong to it)
const FAKTEN = ["ist", "istElemente", "statusdatum", "basisplaene", "basisAktiv", "felder", "feldwerte", "preise", "lvPreise", "lvAuftraege", "istKosten", "fruehesterBeginn",
  "gliederung", "kgEbene", "ablage", "quelle", "eigen", "gewerkfarben"];

/** the model's name as a file name ("Bürohaus Ziegelhof (fiktiv)" → "Buerohaus_Ziegelhof") */
const dateinameVon = (analyse) => analyse.projekt.replace(/\s*\(.*?\)/g, "").replace(/[äöüÄÖÜß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss" })[c])
  .replace(/\W+/g, "_");

export function erzeugeKern(analyse, { pfade = {}, speicherSchluessel = null, speichern = true, sprache = null } = {}) {
  // ---- events ------------------------------------------------------------------------
  const hoerer = {};
  const on = (ereignis, fn) => { (hoerer[ereignis] ||= new Set()).add(fn); return () => hoerer[ereignis].delete(fn); };
  const melde = (ereignis, daten) => hoerer[ereignis]?.forEach((fn) => { try { fn(daten); } catch (e) { console.error(e); } });

  // ---- storage (per viewer, best effort) ---------------------------------------------
  const speicher = {
    lesen(k, d) { if (!speichern) return d; try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    schreiben(k, v) { if (!speichern) return; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode, Node */ } },
  };
  // language: given (e.g. from the link #sprache=en), else the last choice, else German
  setzeSprache(sprache || speicher.lesen("bauablauf-studio:sprache", "de"));
  const SCHLUESSEL = speicherSchluessel || `bauablauf-studio:${analyse.projekt}`;

  // ---- scenario state: everything that defines a plan (the fields and their cleanup: planweg.js)
  const neuerZustand = () => neuerZustandVon(analyse);
  const ergaenzen = (alt) => zustandErgaenzen(analyse, alt);
  const gespeichert = speicher.lesen(SCHLUESSEL, null);
  let z = ergaenzen(gespeichert?.z);
  let szenarien = (gespeichert?.szenarien || []).map((s) => ({ ...s, z: ergaenzen(s.z) }));
  let tabelle = tabelleBereinigen(gespeichert?.tabelle);
  // the project file: its name without ending (the working file) and the last Zwischenstand number;
  // neither is an undo step
  let arbeitsdatei = typeof gespeichert?.arbeitsdatei === "string" && gespeichert.arbeitsdatei ? gespeichert.arbeitsdatei : null;
  // the last Zwischenstand number per working file's name (an old single number: the working file of then)
  const nummern = nummernLesen(gespeichert, arbeitsdatei || dateinameVon(analyse));
  let zwischenstand = nummern[arbeitsdatei || dateinameVon(analyse)] || 0;
  let plan = null, fehler = null;
  const verlauf = { zurueck: [], vor: [] };
  const elementNach = new Map(analyse.elemente.map((e) => [e.id, e]));


  /** The table's view (not undoable, saved with the project): visible columns, widths, column sets. */
  const kalenderJetzt = () => kalenderVonZustand(z);
  const meldungVon = (e) => (e.schluessel ? t(e.schluessel, ...(e.werte || [])) : e.message);
  const sichern = () => speicher.schreiben(SCHLUESSEL, { z, szenarien, tabelle, arbeitsdatei: arbeitsdatei || undefined,
    zwischenstaende: Object.keys(nummern).length ? nummern : undefined });

  function berechnen() {
    try {
      plan = planweg(analyse, z);  // with the chosen baseline and the variances
      fehler = null;
      melde("plan", plan);
    } catch (e) {
      fehler = meldungVon(e);
      melde("fehler", fehler);
    }
    sichern();
  }
  // every command is undoable: snapshot the scenario before changing it (opening a project
  // file also replaces the saved scenarios, so its snapshot holds them too)
  const schnappschuss = (mitSzenarien) => JSON.stringify(mitSzenarien ? { z, szenarien } : { z });
  function zurueckholen(eintrag) {
    const e = JSON.parse(eintrag);
    z = e.z;
    if (e.szenarien) { szenarien = e.szenarien; melde("szenarien", szenarien); }
    return !!e.szenarien;
  }
  let tiefe = 0;  // > 0 inside kern.gemeinsam(): the commands become one undo step
  /** run a change as one undoable step; false if it broke the plan and was taken back */
  function befehl(fn, { mitSzenarien = false } = {}) {
    if (tiefe) { fn(); return true; }
    const vorher = schnappschuss(mitSzenarien);
    try { fn(); } catch (e) { zurueckholen(vorher); throw e; }  // invalid input: nothing changed
    verlauf.zurueck.push(vorher);
    if (verlauf.zurueck.length > 100) verlauf.zurueck.shift();
    verlauf.vor = [];
    berechnen();
    let ok = true;
    if (fehler) {  // a change that breaks the plan (e.g. a cycle) is taken back at once
      zurueckholen(verlauf.zurueck.pop());
      const meldung = fehler;
      berechnen();
      melde("fehler", meldung);
      ok = false;
    }
    melde("verlauf", { rueckgaengig: verlauf.zurueck.length, wiederholen: verlauf.vor.length });
    return ok;
  }
  // undo/redo: move one snapshot from one stack to the other
  function verschieben(von, nach) {
    if (!von.length) return;
    const e = von.pop();
    nach.push(schnappschuss(JSON.parse(e).szenarien !== undefined));
    zurueckholen(e);
    berechnen(); melde("verlauf", kern.verlauf);
  }

  /** the colour a step would have without its own one, the other own colours as they are (what „Zurücksetzen“ gives) */
  const zurueckGaebe = (name) => {
    const { [name]: _, ...andere } = z.gewerkfarben;
    const namen = Object.keys(plan?.farben || {});
    return (namen.includes(name) ? farbenVon(namen, andere)[name] : null) ?? standardFarbe(name);
  };

  // ---- actuals (Soll-Ist) ---------------------------------------------------------------------
  const vorgangVon = (s) => plan?.vorgaenge.find((v) => v.schluessel === s) || null;
  const fehlerText = (schluessel, ...werte) => new Error(t(schluessel, ...werte));
  const datumText = (iso) => datumLang({ kern }, iso);
  const leer = (x) => x === null || x === undefined || x === "";
  /**
   * The new actuals of one task after a change { anfang, ende, rest, prozent, menge } (null
   * removes a field). Keeps them consistent: an Ist-Ende means 100 %, a quantity becomes the %,
   * a started task gets an Ist-Anfang. Throws a translated error when they do not fit.
   */
  function istRechnen(v, alt, werte) {
    const n = { ...(alt || {}) }, hat = (k) => Object.prototype.hasOwnProperty.call(werte, k);
    const S = z.statusdatum;
    const datum = (k) => {
      const d = werte[k];
      if (leer(d)) return null;
      const iso = ISO.test(d) ? d : datumLesen(d);
      if (!iso) throw fehlerText("ist.datum", d);
      return iso;
    };
    if (hat("anfang") && leer(werte.anfang)) return {};  // no Ist-Anfang: not started
    if (hat("menge")) {
      if (leer(werte.menge)) delete n.prozent;
      else {
        const m = typeof werte.menge === "number" ? werte.menge : zahlLesen(werte.menge, aktuelleSprache());
        if (!v.mengeGesamt) throw fehlerText("ist.keineMenge");
        if (!(m >= 0) || m > v.mengeGesamt * 1.0005) throw fehlerText("ist.menge", v.mengeGesamt.toLocaleString(locale()), t.einheit(v.einheit));
        n.prozent = Math.min(100, m / v.mengeGesamt * 100);
      }
    }
    if (hat("prozent")) {
      if (leer(werte.prozent)) delete n.prozent;
      else { const p = +werte.prozent; if (!(p >= 0 && p <= 100)) throw fehlerText("ist.prozent"); n.prozent = p; }
    }
    if (hat("rest")) {
      if (leer(werte.rest)) delete n.rest;
      else { const r = Math.round(+werte.rest); if (!(r >= 0)) throw fehlerText("ist.rest"); n.rest = r; }
    }
    if (hat("anfang")) n.anfang = datum("anfang");
    if (hat("ende")) {
      const e = datum("ende");
      if (e) n.ende = e;
      else { delete n.ende; if (n.prozent >= 100) delete n.prozent; }
    }
    // consistency
    const prozentNeu = hat("prozent") || hat("menge");
    if (hat("ende") && n.ende) { n.prozent = 100; delete n.rest; }
    else if ((prozentNeu && n.prozent >= 100) || (hat("rest") && n.rest === 0)) {
      n.prozent = 100; delete n.rest;
      if (!n.ende) {
        const e = S && v.ende > S ? S : v.ende;
        n.ende = n.anfang && e < n.anfang ? n.anfang : e;
      }
    } else if ((prozentNeu && n.prozent < 100) || (hat("rest") && n.rest > 0)) {
      delete n.ende;
      if (n.prozent >= 100) n.prozent = Math.max(0, Math.round((1 - n.rest / Math.max(1, v.dauer)) * 100));
    }
    if (!(n.prozent > 0)) delete n.prozent;
    if ((n.ende || n.prozent > 0 || n.rest != null) && !n.anfang) {
      // started: from the baseline's (or the plan's) start, at the latest the status date
      let a = v.stand !== "offen" ? v.start : (v.basis?.start || v.start);
      if (S && a > S) a = S;
      if (n.ende && a > n.ende) a = n.ende;
      n.anfang = a;
    }
    for (const k of ["anfang", "ende"]) if (n[k]) {
      if (S && n[k] > S) throw fehlerText("ist.nachStatus", datumText(n[k]), datumText(S));
      if (n[k] < z.start) throw fehlerText("ist.vorBeginn", datumText(n[k]), datumText(z.start));
    }
    if (n.anfang && n.ende && n.ende < n.anfang) throw fehlerText("ist.endeVorAnfang", datumText(n.ende), datumText(n.anfang));
    return n;
  }
  function istAnwenden(s, werte, ziel = z) {
    const v = vorgangVon(s);
    if (!v) throw fehlerText("ist.unbekannt", s);
    const n = istRechnen(v, ziel.ist[s], werte);
    if (Object.keys(n).length) ziel.ist[s] = n; else delete ziel.ist[s];
  }
  /** weight of an element in its task: the working days its quantity takes */
  function gewicht(v, id) {
    const el = elementNach.get(id);
    return el && el.menge > 0 ? Math.max(1e-6, faecher(analyse, z).tage(el)) : 1e-6;
  }
  /**
   * A task's actuals from the feedback on its elements (3D view or an import by GlobalId).
   * Feedback only adds to what the task already has (an earlier start, more %, the finish once
   * all elements are done); after a reset (mischen = false) it is counted from the elements alone.
   */
  function istAusElementen(v, ziel = z, mischen = true) {
    let summe = 0, fertig = 0, anfang = null, ende = null, alle = true, irgendeins = false;
    for (const id of v.elemente) {
      // a split element counts with its share, and with the feedback on its piece in this task's section
      const w = gewicht(v, id) * (v.anteile?.[id]?.anteil ?? 1), m = meldungIn(ziel, id, v);
      summe += w;
      if (m) { irgendeins = true; if (!anfang || m.anfang < anfang) anfang = m.anfang; }
      if (m?.ende) { fertig += w; if (!ende || m.ende > ende) ende = m.ende; } else alle = false;
    }
    const alt = mischen ? ziel.ist[v.schluessel] || {} : {};
    if (!irgendeins) { if (!mischen) delete ziel.ist[v.schluessel]; return; }
    if (alt.anfang && alt.anfang < anfang) anfang = alt.anfang;
    if (alt.ende) return void (ziel.ist[v.schluessel] = { ...alt, anfang });  // already finished
    if (alle) { ziel.ist[v.schluessel] = { anfang, ende, prozent: 100 }; return; }
    const p = Math.max(alt.prozent || 0, Math.min(99.9, Math.round(fertig / summe * 1000) / 10));
    const n = { ...alt, anfang };
    if (p > 0) n.prozent = p;
    ziel.ist[v.schluessel] = n;
  }
  /** the feedback that counts for an element in a task: on its piece in the task's section (split elements), else on all of it */
  const meldungIn = (ziel, id, v) => (v.anteile?.[id] && ziel.istElemente[stueckId(id, v.abschnitt)]) || ziel.istElemente[id];
  /**
   * Feedback on elements. An id is an element (all of it: every task it is in) or "<id>|<section>", the piece of a split
   * element in one section (only that piece's task). Feedback on all of an element replaces that on its pieces.
   */
  function elementeAnwenden(ids, art, datum, ziel = z, anfang = null) {
    const S = z.statusdatum;
    if (art !== "offen") {
      if (!ISO.test(datum || "")) throw fehlerText("ist.datum", datum ?? "");
      if (S && datum > S) throw fehlerText("ist.nachStatus", datumText(datum), datumText(S));
      if (datum < z.start) throw fehlerText("ist.vorBeginn", datumText(datum), datumText(z.start));
    }
    const betroffen = new Map();
    for (const id of ids) {
      const { id: el, abschnitt } = stueckTeilen(id);
      const alle = elementVorgaenge(plan).get(el) || [];
      const vs = (abschnitt ? alle.filter((x) => x.v.abschnitt === abschnitt) : alle).map((x) => x.v);
      if (!vs.length) continue;
      for (const v of vs) betroffen.set(v.schluessel, v);
      if (!abschnitt) for (const x of alle) if (x.v.anteile?.[el]) delete ziel.istElemente[stueckId(el, x.v.abschnitt)];
      const alt = ziel.istElemente[id] || {};
      if (art === "offen") delete ziel.istElemente[id];
      else if (art === "begonnen") ziel.istElemente[id] = { anfang: datum };
      else {
        let a = anfang || alt.anfang || datum;
        if (a > datum) a = datum;
        ziel.istElemente[id] = { anfang: a, ende: datum };
      }
    }
    for (const v of betroffen.values()) istAusElementen(v, ziel, art !== "offen");
    return betroffen.size;
  }

  // ---- reading actuals from a list (CSV, pasted from Excel; read by formate/ist-csv.js) ---------
  /** the task or element a row names: V012 / 12, a task key, a task name or an element GlobalId */
  function zielVon(text, art) {
    const s = String(text || "").trim();
    if (!s) return null;
    const vorgang = (v) => (v ? { art: "vorgang", v } : null);
    if (art === "element" || elementNach.has(s)) {  // a GlobalId (22 characters) is never a task's ID or name
      const v = elementNach.has(s) ? kern.vorgangVonElement(s) : null;
      return v ? { art: "element", id: s, v } : null;
    }
    const nr = /^v?0*(\d+)$/i.exec(s);
    if ((art === "id" || !art) && nr) return vorgang(plan.vorgaenge.find((v) => +v.id.slice(1) === +nr[1]));
    const klein = s.toLowerCase();
    return vorgang(plan.vorgaenge.find((v) => v.schluessel === s) || plan.vorgaenge.find((v) => v.name.toLowerCase() === klein));
  }
  /** run an import of actuals on a target ({ist, istElemente}); returns one entry per row */
  function istListeLaufen(text, ziel) {
    const gelesen = istListeLesen(text, aktuelleSprache());
    const zeilen = gelesen.zeilen.map(({ nr, roh, ziele, werte, fehler }) => {
      const zeile = { nr, roh, ziel: null, werte: {}, fehler: null };
      try {
        let ziel_ = null;  // the first candidate that names a task or an element
        for (const k of ziele) if (!ziel_) ziel_ = zielVon(k.text, k.art);
        if (!ziel_) throw fehlerText("ist.import.unbekannt", roh.find((c) => String(c).trim()) || "");
        zeile.ziel = ziel_;
        zeile.werte = werte;
        if (fehler) throw new Error(fehler);
        if (ziel_.art === "element") {
          if (werte.ende) elementeAnwenden([ziel_.id], "fertig", werte.ende, ziel, werte.anfang || null);
          else if (werte.anfang) elementeAnwenden([ziel_.id], "begonnen", werte.anfang, ziel);
          else throw fehlerText("ist.import.elementDatum");
        } else istAnwenden(ziel_.v.schluessel, werte, ziel);
      } catch (e) { zeile.fehler = e.message; }
      return zeile;
    });
    return { zeilen, kopf: gelesen.kopf };
  }
  const istKopie = () => ({ ist: JSON.parse(JSON.stringify(z.ist)), istElemente: JSON.parse(JSON.stringify(z.istElemente)) });

  // ---- selection and time (shared by all views) ---------------------------------------------
  let auswahl = { vorgaenge: new Set(), elemente: new Set(), direkt: new Set(), stuecke: new Set(), quelle: null };
  let zeit = 0, laeuft = false, letzte = 0;
  const elementeVon = (schluessel) => vorgangVon(schluessel)?.elemente || [];
  /** select tasks and elements; elemente = the ones picked themselves (auswahl.direkt), the
   *  selection also holds all elements of the selected tasks (auswahl.elemente); stuecke = pieces of split
   *  elements picked themselves ("<id>|<section>", auswahl.stuecke; their elements are in direkt too) */
  function waehle({ vorgaenge = [], elemente = [], stuecke = [], quelle = null } = {}) {
    const direkt = new Set([...elemente, ...stuecke.map((s) => stueckTeilen(s).id)]);
    const alle = new Set(direkt);
    for (const s of vorgaenge) for (const e of elementeVon(s)) alle.add(e);
    auswahl = { vorgaenge: new Set(vorgaenge), elemente: alle, direkt, stuecke: new Set(stuecke), quelle };
    melde("auswahl", auswahl);
  }
  /**
   * The ids to report for the selection: "direkt" = the elements and pieces picked themselves (a piece for a split
   * element picked as a piece), "vorgaenge" = also every element of the selected tasks, a split one as its piece in that
   * task's section — so feedback on a task's elements counts for that task only.
   */
  function meldeIds(art = "direkt") {
    const a = auswahl, out = new Set(a.stuecke);
    const mitStueck = new Set([...a.stuecke].map((s) => stueckTeilen(s).id));
    for (const id of a.direkt) if (!mitStueck.has(id)) out.add(id);
    if (art === "vorgaenge") for (const s of a.vorgaenge) {
      const v = vorgangVon(s);
      for (const id of v?.elemente || []) if (!a.direkt.has(id)) out.add(v.anteile?.[id] ? stueckId(id, v.abschnitt) : id);
    }
    return [...out];
  }
  function setzeZeit(t) {
    zeit = Math.max(0, Math.min(plan ? plan.arbeitstage : 0, t));
    melde("zeit", zeit);
  }
  function schleife(jetzt) {
    if (!laeuft) return;
    const dt = letzte ? (jetzt - letzte) / 1000 : 0;
    letzte = jetzt;
    setzeZeit(zeit + dt * Math.max(5, plan.arbeitstage / 30));  // the whole schedule in about 30 s
    if (zeit >= plan.arbeitstage) { laeuft = false; melde("abspielen", false); return; }
    requestAnimationFrame(schleife);
  }
  function abspielen(an = !laeuft) {
    laeuft = an && !!plan;
    if (laeuft) { if (zeit >= plan.arbeitstage) zeit = 0; letzte = 0; requestAnimationFrame(schleife); }
    melde("abspielen", laeuft);
  }

  // ---- the table like a spreadsheet -------------------------------------------------------------
  const eingebaut = eingebauteSpalten();
  const zusatzSpalten = new Map();
  /** the environment column functions get; kontext = { nummer, nachNummer } of the table */
  function umgebung(kontext = {}) {
    let { nummer, nachNummer } = kontext;
    if (!nummer) {  // without a table (scripts): the number of the ID, V012 → 12
      nummer = new Map((plan?.vorgaenge || []).map((v) => [v.schluessel, +v.id.slice(1)]));
      nachNummer = new Map([...nummer].map(([s, n]) => [n, s]));
    }
    return { kern, t, nummer, nachNummer };
  }
  function zellenAnwenden(paare, kontext) {
    const u = umgebung(kontext), fehlerListe = [];
    let gesetzt = 0, uebersprungen = 0;
    const ok = kern.gemeinsam(() => {
      for (const { schluessel, spalte, text } of paare) {
        const sp = kern.spalte(spalte);
        if (!sp?.setzen || !vorgangVon(schluessel)) { uebersprungen++; continue; }
        try { sp.setzen(schluessel, text, u); gesetzt++; } catch (e) { fehlerListe.push({ schluessel, spalte, text, meldung: e.message }); }
      }
    });
    return { gesetzt: ok ? gesetzt : 0, uebersprungen, fehler: fehlerListe, zurueckgenommen: !ok };
  }
  const zellText = (sp, v, u) => (sp.kopie ? sp.kopie(v, u) : sp.text(v, u));

  // ---- costs (5D) ------------------------------------------------------------------------------------
  let kostenCache = null, kostenVon = null;
  function kostenJetzt() {
    if (!plan) return null;
    const k = [plan, Math.round(zeit * 10)].join("|"), schl = `${verlauf.zurueck.length}|${verlauf.vor.length}|${k}`;
    if (kostenVon !== plan || kostenCache?._schl !== schl) {
      kostenCache = planKosten(analyse, plan, z, { zeit });
      Object.defineProperty(kostenCache, "_schl", { value: schl, enumerable: false });
      kostenVon = plan;
    }
    return kostenCache;
  }
  /** an actual-cost target from text: "V012" (task), "1.01.0010" (position), "1" or "Los 1" (Los) */
  function kostenZielVon(text) {
    const s = String(text || "").trim();
    if (!s) return null;
    const nr = /^v0*(\d+)$/i.exec(s);
    if (nr) { const v = plan.vorgaenge.find((x) => +x.id.slice(1) === +nr[1]); return v ? { art: "vorgang", schluessel: v.schluessel } : null; }
    if ((analyse.positionen || []).some((p) => p.oz === s)) return { art: "position", oz: s };
    const los = /^(?:los|lv|lot)?\s*0*(\d+)\b/i.exec(s);
    if (los) return { art: "los", los: los[1] };
    const v = plan.vorgaenge.find((x) => x.name.toLowerCase() === s.toLowerCase());
    return v ? { art: "vorgang", schluessel: v.schluessel } : null;
  }
  const zielText = (ziel) => (!ziel ? "" : ziel.art === "vorgang" ? vorgangVon(ziel.schluessel)?.id || ziel.schluessel : ziel.art === "position" ? ziel.oz : `Los ${ziel.los}`);
  /** the price table's rows: positions without a price from the model or LV-Studio, and benchmarks per trade/cost group and unit */
  function preisZeilen() {
    const zeilen = [];
    for (const p of analyse.positionen || []) if ((!(p.ep > 0) && z.lvPreise[p.oz] == null) || z.preise.positionen[p.oz] != null) zeilen.push({ art: "position", schluessel: p.oz, name: p.kurztext || "", einheit: p.einheit || "", ep: z.preise.positionen[p.oz] ?? null });
    const inPos = new Set((analyse.positionen || []).flatMap((p) => p.elemente || []));
    const g = new Map(), k = new Map();
    for (const e of analyse.elemente) {
      if (inPos.has(e.id)) continue;
      g.set(`${e.gewerk}|${e.einheit}`, (g.get(`${e.gewerk}|${e.einheit}`) || 0) + (e.menge || 0));
      k.set(`${e.kg}|${e.einheit}`, (k.get(`${e.kg}|${e.einheit}`) || 0) + (e.menge || 0));
    }
    for (const [art, m] of [["gewerk", g], ["kg", k]]) for (const [schl, menge] of [...m].sort((a, b) => a[0].localeCompare(b[0], "de", { numeric: true }))) {
      const [name, einheit] = schl.split("|");
      zeilen.push({ art, schluessel: schl, name, einheit, menge: Math.round(menge * 1000) / 1000, ep: z.preise[art][schl] ?? null });
    }
    return zeilen;
  }

  // ---- Gliederung: by Vergabeeinheit, cost group or trade --------------------------------------------
  const gliederungJetzt = () => gliederungVon(analyse, z.gliederung);
  // the name under which a Gliederung's or the own schedule's facts are set aside
  const ablageName = (g = gliederungJetzt(), ebene = z.kgEbene, quelle = z.quelle) => (quelle === "eigen" ? "eigen" : g === "kg" ? `kg${ebene}` : g);
  /** inside a command: set the facts of the tasks now in use aside under `alt` and bring back those of `neu` */
  function tauschen(alt, neu) {
    z.ablage[alt] = Object.fromEntries(JE_GLIEDERUNG.map((k) => [k, z[k]]));
    const zurueck = z.ablage[neu];
    delete z.ablage[neu];
    const leer = { aenderungen: {}, ist: {}, basisplaene: [], basisAktiv: null, feldwerte: {} };
    for (const k of JE_GLIEDERUNG) z[k] = zurueck ? zurueck[k] : leer[k];
    return !!zurueck;
  }
  /** a set of tasks used for the first time: the feedback per element gives them their actuals */
  function istAusRueckmeldung() {
    if (Object.keys(z.istElemente).length) for (const v of planen(analyse, z).vorgaenge) if (v.elemente.some((id) => meldungIn(z, id, v))) istAusElementen(v, z, false);
  }
  /**
   * The working calendar an own schedule brings: its file's (Monday–Friday and its exception times as closures, no public
   * holidays), or null when it has none or works other days than the app's calendar can (Monday–Friday).
   */
  function kalenderVonEigen(e) {
    const k = e?.kalender;
    if (!k || k.wochentage.join() !== "1,2,3,4,5") return null;
    return { bundesland: "", schliesszeiten: k.ausnahmen.map((a) => ({ ...a })) };
  }
  /**
   * switch the source (and, with `vorher`, change the own schedule in the same step); the facts go with their tasks, and
   * so does the working calendar: the own schedule takes its file's calendar the first time, each side keeps its own
   */
  function quelleSetzen(q, vorher = null) {
    const alt = ablageName(), neu = ablageName(undefined, undefined, q);
    if (alt === neu && !vorher) return { geaendert: false, warnung: null };
    const mitFakten = mitFaktenJetzt();
    const ok = befehl(() => {
      if (vorher) vorher();
      if (alt !== neu) {
        const kalender = z.kalender, kalZurueck = z.ablage[neu]?.kalender;
        const zurueck = tauschen(alt, neu);
        z.ablage[alt].kalender = kalender;
        z.kalender = kalZurueck || (q === "eigen" && kalenderVonEigen(z.eigen)) || kalender;
        z.quelle = q;
        if (!zurueck) istAusRueckmeldung();
      } else if (vorher && q === "eigen") z.kalender = kalenderVonEigen(z.eigen) || z.kalender;  // a new own schedule: its calendar
    });
    let warnung = null;
    if (ok && alt !== neu && mitFakten && !gewarntQuelle) {
      gewarntQuelle = true;
      warnung = t("q.warnung", t(`q.${alt === "eigen" ? "eigen" : "skizze"}`));
      melde("hinweis", warnung);
    }
    return { geaendert: ok, warnung };
  }
  let gewarntQuelle = false;
  const mitFaktenJetzt = () => JE_GLIEDERUNG.some((k) => (Array.isArray(z[k]) ? z[k].length > 0 : !!z[k] && typeof z[k] === "object" && Object.keys(z[k]).length > 0));
  let gewarnt = false;
  /** the elements whose work step and Vergabeeinheit (with a catalogue) or trade the analysis is unsure of, by type */
  function unsicher() {
    const katalog = hatKatalog(analyse), zeile = new Map((analyse.katalog || []).map((r) => [r.id, r]));
    const gruppen = new Map();
    for (const el of analyse.elemente) {
      const s = katalog ? (el.art ? el.art_sicherheit || "niedrig" : "niedrig") : el.sicherheit;
      if (s === "hoch" || !s) continue;
      const r = zeile.get(el.art), typ = katalog ? (r ? r.name : t("mp.ohneTyp")) : el.gewerk;
      const grund = katalog ? el.art_grund || "" : el.grund || "";
      const k = `${s}|${typ}|${grund}`;
      if (!gruppen.has(k)) gruppen.set(k, { sicherheit: s, typ, ve: katalog ? el.ve || "" : "", grund, elemente: [] });
      gruppen.get(k).elemente.push(el.id);
    }
    return [...gruppen.values()].sort((a, b) => (a.sicherheit === b.sicherheit ? 0 : a.sicherheit === "niedrig" ? -1 : 1) || b.elemente.length - a.elemente.length);
  }

  const kern = {
    analyse, pfade,
    get plan() { return plan; },
    get fehler() { return fehler; },
    get zustand() { return z; },
    get auswahl() { return auswahl; },
    get zeit() { return zeit; },
    get laeuft() { return laeuft; },
    get szenarien() { return szenarien; },
    get verlauf() { return { rueckgaengig: verlauf.zurueck.length, wiederholen: verlauf.vor.length }; },
    LEISTUNG, LINK_TYPEN, FELD_TYPEN,
    dienste: {},  // capabilities registered by components, e.g. dienste.film (3D view), dienste.zeichnen
    on, melde,
    /** several commands as one undo step (and one recalculation); false if taken back */
    gemeinsam: (fn) => befehl(() => { tiefe++; try { fn(); } finally { tiefe--; } }),

    // ---- construction sections and takt ----
    setzeAbschnittOption: (gebaeude, id) => befehl(() => {
      z.optionen[gebaeude] = id; delete z.schnitte[gebaeude]; delete z.querschnitte[gebaeude];
    }),
    setzeSchnitte: (gebaeude, haupt, quer) => befehl(() => {
      if (haupt) z.schnitte[gebaeude] = haupt;
      if (quer) z.querschnitte[gebaeude] = quer;
    }),
    /** drawn cut lines {x: [...], y: [...]} — switches the building to "manuell"; the same lines again are no step */
    setzeRaster: (gebaeude, raster) => {
      const alt = z.raster[gebaeude], gleich = (a, b) => a.length === b.length && a.every((c, i) => c === b[i]);
      if (z.optionen[gebaeude] === "manuell" && alt && gleich(alt.x, raster.x) && gleich(alt.y, raster.y)) return true;
      return befehl(() => { z.raster[gebaeude] = { x: [...raster.x], y: [...raster.y] }; z.optionen[gebaeude] = "manuell"; });
    },
    /** cut lines currently in use for a building, as a grid {x, y} (starting point for drawing) */
    rasterVon(gebaeude) {
      if (z.optionen[gebaeude] === "manuell" && z.raster[gebaeude]) return z.raster[gebaeude];
      const gb = analyse.gebaeude.find((g) => g.gebaeude === gebaeude);
      const id = plan?.szenario.optionen[gebaeude] || z.optionen[gebaeude];
      const o = gb.optionen.find((x) => x.id === id);
      const r = { x: [], y: [] };
      if (o) {
        r[o.achse] = [...(z.schnitte[gebaeude] || o.schnitte)];
        if (o.art === "viertel") r[o.quer] = [...(z.querschnitte[gebaeude] || o.querschnitte)];
      }
      return r;
    },
    setzeReihenfolge: (r) => befehl(() => { z.reihenfolge = r; }),
    /** the Gliederung that applies: "vergabe", "kg" or "gewerk" */
    get gliederung() { return gliederungJetzt(); },
    /** the ones this model offers (by Vergabeeinheit and by cost group only with a catalogue) */
    gliederungen: () => (hatKatalog(analyse) ? ["vergabe", "kg", "gewerk"] : ["gewerk"]),
    /**
     * Switch the Gliederung ("vergabe" | "kg" | "gewerk"; by cost group at kgEbene 3 or 2). The task keys change: the
     * actuals, own changes, baselines and own column values of the old one are set aside (zustand.ablage) and those
     * of the new one come back, so switching back loses nothing; one used for the first time gets the actuals
     * reported per element. Undoable. → { geaendert, warnung } (warnung: a text the first time facts are set aside
     * in this session, also sent as the event "hinweis").
     */
    setzeGliederung(g, kgEbene = z.kgEbene) {
      const ziel = gliederungVon(analyse, g), ebene = +kgEbene === 2 ? 2 : 3;
      const alt = ablageName(), neu = ablageName(ziel, ebene);
      if (alt === neu && (z.gliederung === ziel || g !== ziel)) return { geaendert: false, warnung: null };  // nothing to do, or not offered
      const mitFakten = mitFaktenJetzt();
      const ok = befehl(() => {
        if (alt !== neu) {
          const zurueck = tauschen(alt, neu);
          z.gliederung = ziel; z.kgEbene = ebene;
          if (!zurueck) istAusRueckmeldung();
        } else { z.gliederung = ziel; z.kgEbene = ebene; }  // with an own schedule: the sketch's Gliederung, for later
      });
      let warnung = null;
      if (ok && alt !== neu && mitFakten && !gewarnt) {
        gewarnt = true;
        warnung = t("gl.warnung", t(`gl.${alt.startsWith("kg") ? "kg" : alt}`));
        melde("hinweis", warnung);
      }
      return { geaendert: ok, warnung };
    },

    // ---- where the tasks come from: the sketch or an own schedule ----
    /** "skizze" (the app sketches the tasks from the analysis) or "eigen" (an own schedule, e.g. the model's) */
    get quelle() { return eigenVon(z) ? "eigen" : "skizze"; },
    /** the model's own work schedules (analysis, IfcWorkSchedule): [{ name, vorgaenge (tasks without summaries), elemente }] */
    terminplaeneImModell: () => (Array.isArray(analyse.terminplaene) ? analyse.terminplaene : []).map((p) => {
      const eltern = new Set(p.vorgaenge.map((v) => v.eltern).filter((x) => x != null));
      return { name: p.name, vorgaenge: p.vorgaenge.filter((v) => !eltern.has(v.id)).length,
               elemente: new Set(p.vorgaenge.flatMap((v) => v.elemente || [])).size };
    }),
    /**
     * Plan from the model's work schedule i (analyse.terminplaene[i]): its tasks, durations and links become the own
     * schedule (zustand.eigen) and the source switches to it; the start of works becomes the schedule's start. The facts
     * of the sketch are set aside and come back with quelleWaehlen("skizze"). Undoable. → { geaendert, warnung }.
     */
    terminplanAusModell(i = 0) {
      const p = (analyse.terminplaene || [])[i];
      if (!p) throw fehlerText("q.keinPlan");
      const eigen = eigenBereinigen({ name: p.name, herkunft: "modell", start: p.start, kalender: p.kalender, vorgaenge: p.vorgaenge });
      if (!eigen) throw fehlerText("q.keinPlan");
      return quelleSetzen("eigen", () => { z.eigen = eigen; if (eigen.start) z.start = eigen.start; });
    },
    /** switch between the sketch and the own schedule; each keeps its actuals, changes, baselines and own column values */
    quelleWaehlen(q) {
      if (q === "eigen" && !z.eigen) {
        if ((analyse.terminplaene || []).length) return kern.terminplanAusModell(0);
        throw fehlerText("q.keinPlan");
      }
      return quelleSetzen(q === "eigen" ? "eigen" : "skizze");
    },
    /** the trades the crews are set for, in plan order, [{ name, gruppe }]: trades, work steps or cost groups */
    gewerkListe: () => gewerkListeVon(analyse, z, plan),

    // ---- trade colours: the one place for "colour of this step" (app/gewerkfarben.js) ----
    /** the colour of a work step, trade or cost group of the plan: the project's own, else app/gewerke.js */
    /** (a name the plan does not have: a work step's standard colour, else its own colour, else OHNE_FARBE, a grey no trade has) */
    farbeVon: (name) => farbeIn(plan?.farben, name) ?? z.gewerkfarben[name] ?? OHNE_FARBE,
    /** the rows of the settings: every work step (trade, cost group) of the plan, in its order, without the additional
     *  tasks (Baustelle, Gerüstarbeiten …), [{ name, farbe, standard, eigen }]; farbe = the colour that applies,
     *  standard = what „Zurücksetzen“ would give now (the same as farbe without an own colour) */
    gewerkfarben() {
      const f = plan?.farben || {}, vorgaenge = plan?.vorgaenge || [];
      // every trade the plan colours, minus those that come only from additional tasks of the sketch (in an own
      // schedule every task counts); a name with an own colour stays, so it can be changed and reset
      const sonst = new Set([...gewerkListeVon(analyse, z, plan).map((g) => g.name), ...vorgaenge.filter((v) => !v.zusatz).map((v) => v.gewerk)]);
      const nurZusatz = (name) => plan?.quelle !== "eigen" && !sonst.has(name) && vorgaenge.some((v) => v.zusatz && v.gewerk === name);
      return Object.keys(f).filter((name) => !nurZusatz(name) || z.gewerkfarben[name])
        .map((name) => ({ name, farbe: f[name], standard: zurueckGaebe(name), eigen: !!z.gewerkfarben[name] }));
    },
    /** how many own colours are stored, also of steps the plan does not show now (another Gliederung, another model) */
    get eigeneGewerkfarben() { return Object.keys(z.gewerkfarben).length; },
    /** an own colour for a step ("#rrggbb"); null, or its standard colour, goes back to the standard */
    setzeGewerkfarbe: (name, farbe) => {
      const f = farbe === null ? null : farbeLesen(farbe);
      if (farbe !== null && !f) return false;
      const ohne = zurueckGaebe(name);
      if ((f === null || f === ohne) && !z.gewerkfarben[name]) return false;
      if (f === z.gewerkfarben[name]) return false;
      return befehl(() => { if (f === null || f === ohne) delete z.gewerkfarben[name]; else z.gewerkfarben[name] = f; });
    },
    /** every step back to its standard colour */
    gewerkfarbenZuruecksetzen: () => (Object.keys(z.gewerkfarben).length ? befehl(() => { z.gewerkfarben = {}; }) : false),
    /** the work steps (or trades) that rules and output rates are set for, [{ name, gruppe }]: those with elements */
    schrittListe() {
      const F = faecher(analyse, z), da = new Set(analyse.elemente.map((el) => (F.gliederung === "gewerk" ? el.gewerk : F.fach(el).stufe)));
      return F.schritte.filter((s) => da.has(s.name));
    },
    /** elements the analysis is unsure of (their catalogue type, else their trade): [{ sicherheit, typ, ve, grund, elemente }] */
    unsicher,
    veKurz,
    setzeKolonnen: (gewerk, n) => befehl(() => { z.kolonnen[gewerk] = Math.max(1, Math.round(n) || 1); }),
    setzeStart: (datum) => befehl(() => { if (ISO.test(datum)) z.start = datum; }),

    // ---- output rates (Leistungswerte) per trade and unit ----
    /** rate per crew and working day; null or "" goes back to the default */
    setzeLeistung: (gewerk, einheit, wert) => befehl(() => {
      const r = { ...(z.leistung[gewerk] || {}) };
      const vorgabe = vorgabeLeistung(analyse, z, gewerk, einheit);
      if (wert === null || wert === "" || !(+wert > 0) || +wert === vorgabe) delete r[einheit]; else r[einheit] = +wert;
      if (Object.keys(r).length) z.leistung[gewerk] = r; else delete z.leistung[gewerk];
    }),
    /** one trade back to the default rates, or all trades without an argument */
    leistungZuruecksetzen: (gewerk) => befehl(() => { if (gewerk) delete z.leistung[gewerk]; else z.leistung = {}; }),
    /** { wert, vorgabe, geaendert } for a trade and unit */
    leistungVon(gewerk, einheit) {
      const vorgabe = vorgabeLeistung(analyse, z, gewerk, einheit), eigen = z.leistung[gewerk]?.[einheit];
      return { wert: eigen ?? vorgabe, vorgabe, geaendert: eigen != null };
    },
    /** the units a trade's elements are measured in, in this model */
    einheitenVon(gewerk) {
      const F = faecher(analyse, z);
      return [...new Set(analyse.elemente.filter((e) => (F.gliederung === "gewerk" ? e.gewerk : F.fach(e).stufe) === gewerk).map((e) => e.einheit))];
    },

    // ---- working calendar: public holidays of a state, closures ----
    /** "BE", "BY", … or "" for Monday–Friday without holidays */
    setzeBundesland: (land) => befehl(() => { if (land === "" || BUNDESLAENDER[land]) z.kalender.bundesland = land; }),
    schliesszeitHinzufuegen: ({ von, bis, name = "" }) => befehl(() => {
      if (!ISO.test(von)) return;
      if (!ISO.test(bis) || bis < von) bis = von;
      z.kalender.schliesszeiten = [...z.kalender.schliesszeiten, { von, bis, name }].sort((a, b) => a.von.localeCompare(b.von));
    }),
    schliesszeitEntfernen: (i) => befehl(() => { z.kalender.schliesszeiten = z.kalender.schliesszeiten.filter((_, j) => j !== i); }),
    get kalender() { return kalenderJetzt(); },
    BUNDESLAENDER, feiertage,
    istArbeitstag: (iso) => kalenderJetzt().istArbeitstag(iso),
    /** why a day is off ("Wochenende", a holiday's name, a closure's name), or "" */
    freiGrund: (iso) => kalenderJetzt().frei(iso),

    // ---- single tasks (like editing a row in MS Project) ----
    /** change = { dauer?, vor?: [{von, typ, abstand}], nichtVor?: "YYYY-MM-DD"|null, fortschritt? (= setzeIst prozent) } */
    aendereVorgang: (schluessel, aenderung) => befehl(() => {
      const { fortschritt, ...rest } = aenderung;
      if ("fortschritt" in aenderung) istAnwenden(schluessel, { prozent: fortschritt || null });
      // a Zusatzvorgang keeps its duration in its entry (one place, also for its dialog)
      const zu = String(schluessel).startsWith("zusatz|") && z.zusatz.find((e) => `zusatz|${e.id}` === schluessel);
      if (zu && "dauer" in rest) {
        const d = rest.dauer == null || rest.dauer === "" ? ZUSATZ_STANDARD.find((e) => e.id === zu.id)?.dauer ?? zu.dauer : Math.round(+rest.dauer);
        if (!(d >= 1)) throw fehlerText("tp.dauerMin");
        zu.dauer = d;
        delete rest.dauer;
      }
      const a = { ...(z.aenderungen[schluessel] || {}) };
      for (const [k, v] of Object.entries(rest)) {
        if (v === null || v === undefined || v === "") delete a[k]; else a[k] = v;
      }
      const auto = vorgangVon(schluessel);
      if (a.dauer && auto && a.dauer === auto.dauerBerechnet) delete a.dauer;
      if (Object.keys(a).length) z.aenderungen[schluessel] = a; else delete z.aenderungen[schluessel];
    }),
    vorgangZuruecksetzen: (schluessel) => befehl(() => { delete z.aenderungen[schluessel]; }),

    // ---- tasks without building elements (Zusatzvorgänge): site set-up, scaffold, cleaning, handover ----
    /** the list: [{ id, name, gewerk, dauer, anker, oz, aus, schluessel, imPlan }] (imPlan: its anchor found tasks) */
    zusatz: () => z.zusatz.map((e) => ({ ...JSON.parse(JSON.stringify(e)), aus: !!e.aus, schluessel: `zusatz|${e.id}`,
      imPlan: !!plan?.vorgaenge.some((v) => v.zusatz === e.id), standard: ZUSATZ_STANDARD.some((s) => s.id === e.id) })),
    /**
     * Change, add or remove one: setzeZusatz(id, { name, gewerk, dauer, anker, oz, aus }) changes the
     * fields given (a new id adds an entry, anchored "ende" unless said otherwise); null removes it.
     */
    setzeZusatz: (id, werte) => befehl(() => {
      if (!/^[\w-]+$/.test(String(id || ""))) throw fehlerText("zu.id", String(id ?? ""));
      const i = z.zusatz.findIndex((e) => e.id === id);
      if (werte === null) { if (i >= 0) z.zusatz.splice(i, 1); return; }
      const neu = { ...(i >= 0 ? z.zusatz[i] : { id, name: id, gewerk: "", dauer: 5, anker: "ende", oz: [] }), ...(werte || {}), id };
      if (!ZUSATZ_ANKER.test(neu.anker || "")) throw fehlerText("zu.anker", String(neu.anker ?? ""));
      if (werte && "dauer" in werte && !(Math.round(+werte.dauer) >= 1)) throw fehlerText("tp.dauerMin");
      if (typeof neu.oz === "string") neu.oz = neu.oz.split(/[;,\s]+/).filter(Boolean);
      const [e] = zusatzVon([neu]);
      if (i >= 0) z.zusatz[i] = e; else z.zusatz.push(e);
    }),
    /** back to the default list */
    zusatzZuruecksetzen: () => befehl(() => { z.zusatz = zusatzVon(null); }),
    alleAenderungenZuruecksetzen: () => befehl(() => { z.aenderungen = {}; }),

    // ---- Soll-Ist: actuals, status date ----
    /**
     * Actuals of one or several tasks: { anfang, ende, rest, prozent, menge } ("YYYY-MM-DD",
     * working days, %, quantity in the task's main unit). null removes a field; an empty
     * anfang means "not started". Throws (nothing changed) when a value does not fit, e.g. an
     * Ist-Ende before the Ist-Anfang or after the status date.
     */
    setzeIst: (schluessel, werte) => befehl(() => {
      for (const s of Array.isArray(schluessel) ? schluessel : [schluessel]) istAnwenden(s, werte);
    }),
    /** actuals of one task (or all) and its elements' feedback back to "not started" */
    istZuruecksetzen: (schluessel) => befehl(() => {
      if (!schluessel) { z.ist = {}; z.istElemente = {}; return; }
      delete z.ist[schluessel];
      const v = vorgangVon(schluessel);
      for (const id of elementeVon(schluessel)) { delete z.istElemente[id]; if (v?.anteile?.[id]) delete z.istElemente[stueckId(id, v.abschnitt)]; }
    }),
    /** "YYYY-MM-DD" or null: work up to the end of this day is actual, the rest is rescheduled after it */
    setzeStatusdatum: (datum) => befehl(() => {
      if (datum && !ISO.test(datum)) throw fehlerText("ist.datum", datum);
      z.statusdatum = datum || null;
    }),
    /**
     * Feedback on elements (3D view): art "fertig" (finished on datum), "begonnen" (started on
     * datum) or "offen" (back to nothing). The tasks follow: Ist-Anfang = first start, % = the
     * share of finished elements (weighted by working days), Ist-Ende when all are finished.
     * datum defaults to the status date, else the cut-off date. Returns the number of tasks.
     */
    elementeMelden(ids, { art = "fertig", datum = null } = {}) {
      let n = 0;
      befehl(() => { n = elementeAnwenden(ids, art, datum || z.statusdatum || kern.isoBei(Math.floor(zeit))); });
      return n;
    },
    /** feedback of one element: { anfang, ende } or null; with a section, of its piece there (split elements), else of all of it */
    istVonElement: (id, abschnitt = null) => (abschnitt && z.istElemente[stueckId(id, abschnitt)]) || z.istElemente[id] || null,
    /**
     * Read actuals from a list (CSV or pasted from Excel) without changing anything. Columns by
     * header (Vorgang-Nr/ID, Name, GlobalId; Ist-Anfang; Ist-Ende; Menge or %; Restdauer), or
     * without one: Vorgang; Ist-Anfang; Ist-Ende; Menge/%. Returns { zeilen: [{ nr, ziel, werte,
     * vorher, nachher, fehler }], kopf, aenderungen } — what would change, per row.
     */
    istImportVorschau(text) {
      const ziel = istKopie(), r = istListeLaufen(text, ziel);
      for (const zeile of r.zeilen) if (zeile.ziel) {
        const s = zeile.ziel.v.schluessel;
        zeile.vorher = z.ist[s] || null; zeile.nachher = ziel.ist[s] || null;
        zeile.vorgang = { schluessel: s, id: zeile.ziel.v.id, name: zeile.ziel.v.name };
      }
      const geaendert = new Set(Object.keys({ ...z.ist, ...ziel.ist }).filter((s) => JSON.stringify(z.ist[s]) !== JSON.stringify(ziel.ist[s])));
      return { zeilen: r.zeilen, kopf: r.kopf, aenderungen: geaendert.size };
    },
    /** take the actuals of such a list over (one undo step); rows with errors are skipped */
    istImportieren(text) {
      let r = null;
      befehl(() => { r = istListeLaufen(text, z); });
      return { zeilen: r.zeilen.length, fehler: r.zeilen.filter((x) => x.fehler).length };
    },
    /**
     * Soll-Ist of every task at a working day (the cut-off date): Map key → { soll, ist,
     * stand: "fertig" | "plan" | "verspaetet" | "voraus" | "offen" }. Soll = share done by then
     * after the chosen baseline (else the plan); Ist = the actuals up to the status date, after
     * it the rescheduled plan (forecast).
     */
    sollIstBei(tag) {
      const m = new Map();
      if (!plan) return m;
      const kal = kalenderJetzt(), tb = (iso) => kal.zuTag(plan.start, iso);
      const tS = z.statusdatum ? tb(z.statusdatum) + (kal.istArbeitstag(z.statusdatum) ? 1 : 0) : null;  // first day after it
      const anteil = (a, e) => Math.max(0, Math.min(1, (tag - a) / Math.max(1, e + 1 - a)));
      for (const v of plan.vorgaenge) {
        const b = v.basis;
        const soll = b ? anteil(tb(b.start), tb(b.ende) - (kal.istArbeitstag(b.ende) ? 0 : 1)) : anteil(v.tagAnfang, v.tagEnde);
        let ist;
        if (v.stand === "fertig" && tag >= v.tagEnde + 1) ist = 1;
        else if (tS !== null && tag <= tS) {  // the past: actuals
          ist = v.stand === "offen" ? 0 : v.stand === "fertig" ? anteil(v.tagAnfang, v.tagEnde)
            : (v.fortschritt / 100) * Math.max(0, Math.min(1, (tag - v.tagAnfang) / Math.max(1, tS - v.tagAnfang)));
        } else if (tS !== null && v.stand === "laufend") {  // after the status date: remaining work as planned
          const p = v.fortschritt / 100, r0 = Math.max(tS, v.tagAnfang);
          ist = p + (1 - p) * Math.max(0, Math.min(1, (tag - r0) / Math.max(1, v.tagEnde + 1 - r0)));
        } else ist = anteil(v.tagAnfang, v.tagEnde);
        const diff = (ist - soll) * Math.max(1, b?.dauer || v.dauer);  // in working days
        const stand = ist >= 1 ? "fertig" : ist <= 0 && soll <= 0 ? "offen" : diff < -0.5 ? "verspaetet" : diff > 0.5 ? "voraus" : "plan";
        m.set(v.schluessel, { soll, ist, stand });
      }
      return m;
    },

    // ---- baselines: several, one of them compared and drawn ----
    /** save the current plan as a baseline (a name that exists is replaced) and compare with it */
    basisplanFestlegen: (name) => befehl(() => {
      const vorgaenge = Object.fromEntries(plan.vorgaenge.map((v) => [v.schluessel, { start: v.start, ende: v.ende, dauer: v.dauerAktuell ?? v.dauer }]));
      const n = String(name || "").trim() || t("bp.name", z.basisplaene.length + 1);
      const i = z.basisplaene.findIndex((b) => b.name === n);
      const eintrag = { name: n, datum: z.statusdatum || new Date().toISOString().slice(0, 10), vorgaenge };
      if (i >= 0) z.basisplaene[i] = eintrag; else z.basisplaene.push(eintrag);
      z.basisAktiv = i >= 0 ? i : z.basisplaene.length - 1;
    }),
    /** compare with baseline i (null: none) */
    basisplanWaehlen: (i) => befehl(() => { z.basisAktiv = i != null && z.basisplaene[i] ? i : null; }),
    basisplanUmbenennen: (i, name) => befehl(() => { if (z.basisplaene[i] && String(name).trim()) z.basisplaene[i].name = String(name).trim(); }),
    /** delete baseline i (default: the one compared) */
    basisplanLoeschen: (i = z.basisAktiv) => befehl(() => {
      if (i == null || !z.basisplaene[i]) return;
      z.basisplaene.splice(i, 1);
      z.basisAktiv = z.basisAktiv === i ? null : z.basisAktiv > i ? z.basisAktiv - 1 : z.basisAktiv;
    }),
    get basisplaene() { return z.basisplaene; },
    /** the baseline compared and drawn, or null */
    get basisplan() { return z.basisAktiv != null ? z.basisplaene[z.basisAktiv] : null; },

    // ---- own columns (Text, Zahl, Datum, Auswahl) ----
    /** a new column { name, typ, optionen } → its id ("f1"); it is shown at once */
    feldAnlegen({ name = "", typ = "text", optionen = [] } = {}) {
      if (!FELD_TYPEN.includes(typ)) throw fehlerText("feld.typUnbekannt", typ);
      const id = `f${Math.max(0, ...z.felder.map((f) => +f.id.slice(1))) + 1}`;
      befehl(() => { z.felder.push({ id, name: String(name).trim() || t("feld.name", z.felder.length + 1), typ, optionen: optionenBereinigen(optionen) }); });
      if (!tabelle.spalten.includes(`f:${id}`)) kern.setzeSpalten([...tabelle.spalten, `f:${id}`]);
      return id;
    },
    /** rename a column or change its choices { name, optionen }; values not in the choices are removed */
    feldAendern: (id, { name, optionen } = {}) => befehl(() => {
      const f = z.felder.find((x) => x.id === id);
      if (!f) return;
      if (name != null && String(name).trim()) f.name = String(name).trim();
      if (optionen != null) {
        f.optionen = optionenBereinigen(optionen);
        if (f.typ === "auswahl") for (const w of Object.values(z.feldwerte)) if (w[id] != null && !f.optionen.includes(w[id])) delete w[id];
      }
    }),
    feldLoeschen: (id) => befehl(() => {
      z.felder = z.felder.filter((f) => f.id !== id);
      for (const [s, w] of Object.entries(z.feldwerte)) { delete w[id]; if (!Object.keys(w).length) delete z.feldwerte[s]; }
    }),
    /** value of an own column for one or several tasks (number, "YYYY-MM-DD", a choice, text; null clears) */
    setzeFeld: (schluessel, id, wert) => befehl(() => {
      const f = z.felder.find((x) => x.id === id);
      if (!f) throw fehlerText("feld.unbekannt", id);
      let w = wert;
      if (leer(w)) w = null;
      else if (f.typ === "zahl") { w = typeof w === "number" ? w : zahlLesen(w, aktuelleSprache()); if (!Number.isFinite(w)) throw fehlerText("tab.zahlUnklar", wert); }
      else if (f.typ === "datum") { w = ISO.test(w) ? w : datumLesen(w); if (!w) throw fehlerText("ist.datum", wert); }
      else if (f.typ === "auswahl") { w = f.optionen.find((o) => o.toLowerCase() === String(wert).trim().toLowerCase()); if (!w) throw fehlerText("feld.keineOption", wert, f.optionen.join(", ")); }
      else w = String(w);
      for (const s of Array.isArray(schluessel) ? schluessel : [schluessel]) {
        const alt = { ...(z.feldwerte[s] || {}) };
        if (w === null) delete alt[id]; else alt[id] = w;
        if (Object.keys(alt).length) z.feldwerte[s] = alt; else delete z.feldwerte[s];
      }
    }),

    // ---- the table: columns, column sets, cells, copy and paste ----
    /** all columns: built-in, own fields, and the ones registered by other modules */
    spalten: () => [...eingebaut, ...z.felder.map(feldSpalte), ...zusatzSpalten.values()],
    spalte: (id) => kern.spalten().find((s) => s.id === id) || null,
    /** add a column (see tabelle.js), e.g. costs per task; it appears in the column dialog */
    spalteRegistrieren(def) { zusatzSpalten.set(def.id, def); melde("tabelle", tabelle); },
    /** the table's view: { satz, spalten: [ids in order], breiten: {id: px}, saetze: {name: ids} } */
    get tabelle() { return tabelle; },
    /** the built-in sets and the user's own: { name: [ids] } */
    spaltensaetze: () => ({ ...SPALTEN_SAETZE, ...tabelle.saetze }),
    setzeSpalten(ids) { tabelle = { ...tabelle, spalten: [...new Set(ids)] }; sichern(); melde("tabelle", tabelle); },
    setzeSpaltenbreite(id, px) { tabelle = { ...tabelle, breiten: { ...tabelle.breiten, [id]: Math.max(24, Math.round(px)) } }; sichern(); melde("tabelle", tabelle); },
    spaltensatzWaehlen(name) {
      const s = kern.spaltensaetze()[name];
      if (!s) return;
      tabelle = { ...tabelle, satz: name, spalten: [...s] }; sichern(); melde("tabelle", tabelle);
    },
    /** keep the visible columns as a named set (the built-in names cannot be overwritten) */
    spaltensatzMerken(name) {
      const n = String(name || "").trim();
      if (!n || SPALTEN_SAETZE[n]) throw fehlerText("tab.satzName");
      tabelle = { ...tabelle, satz: n, saetze: { ...tabelle.saetze, [n]: [...tabelle.spalten] } }; sichern(); melde("tabelle", tabelle);
    },
    spaltensatzLoeschen(name) {
      const saetze = { ...tabelle.saetze }; delete saetze[name];
      tabelle = { ...tabelle, saetze, satz: tabelle.satz === name ? "standard" : tabelle.satz }; sichern(); melde("tabelle", tabelle);
    },
    /** the environment a column's functions get ({ kern, t, nummer, nachNummer }) */
    umgebung,
    /** set one cell from text, as typed (one undo step); throws when it does not fit */
    zelleSetzen(schluessel, spalte, text, kontext) {
      const sp = kern.spalte(spalte);
      if (!sp?.setzen) throw fehlerText("tab.nichtBearbeitbar", sp ? sp.titel(umgebung(kontext)) : spalte);
      const u = umgebung(kontext);
      return befehl(() => sp.setzen(schluessel, text, u));
    },
    /** cells of tasks × columns as tab-separated text (Excel), optionally with a header row */
    zellenText(schluessel, spalten, kontext, { kopf = false } = {}) {
      const u = umgebung(kontext), sp = spalten.map((id) => kern.spalte(id)).filter(Boolean);
      const zeilen = schluessel.map((s) => vorgangVon(s)).filter(Boolean).map((v) => sp.map((c) => zellText(c, v, u)));
      if (kopf) zeilen.unshift(sp.map((c) => c.titel(u)));
      return tabelleSchreiben(zeilen, "\t");
    },
    /**
     * Paste tab-separated text (from Excel) into the cells starting at a task and a column:
     * zeilen = the task keys from there down, spalten = the column ids from there right. A single
     * value fills all of them. Columns that cannot be edited are skipped. One undo step.
     * Returns { gesetzt, uebersprungen, fehler: [{ schluessel, spalte, text, meldung }], zurueckgenommen }.
     */
    zellenEinfuegen({ zeilen, spalten, text, kontext }) {
      const daten = tabelleLesen(text, "\t"), paare = [];
      if (!daten.length) return { gesetzt: 0, uebersprungen: 0, fehler: [] };
      const einzeln = daten.length === 1 && daten[0].length === 1;
      const nZ = einzeln ? zeilen.length : Math.min(daten.length, zeilen.length);
      for (let i = 0; i < nZ; i++) {
        const nS = einzeln ? spalten.length : Math.min(daten[i].length, spalten.length);
        for (let j = 0; j < nS; j++) paare.push({ schluessel: zeilen[i], spalte: spalten[j], text: einzeln ? daten[0][0] : daten[i][j] });
      }
      return zellenAnwenden(paare, kontext);
    },
    /** fill down (Ctrl+D): the first task's cells into the others, per column */
    ausfuellen(zeilen, spalten, kontext) {
      const u = umgebung(kontext), erste = vorgangVon(zeilen[0]);
      if (!erste) return { gesetzt: 0, uebersprungen: 0, fehler: [] };
      const paare = [];
      for (const id of spalten) {
        const sp = kern.spalte(id);
        if (!sp) continue;
        const text = zellText(sp, erste, u);
        for (const s of zeilen.slice(1)) paare.push({ schluessel: s, spalte: id, text });
      }
      return zellenAnwenden(paare, kontext);
    },
    /** one value into one column for many tasks (bulk edit); "" clears */
    gemeinsamSetzen: (zeilen, spalte, text, kontext) => zellenAnwenden(zeilen.map((s) => ({ schluessel: s, spalte, text })), kontext),
    /** clear cells (Delete key) */
    zellenLeeren: (zeilen, spalten, kontext) => zellenAnwenden(zeilen.flatMap((s) => spalten.map((spalte) => ({ schluessel: s, spalte, text: "" }))), kontext),
    /**
     * The table as CSV for Excel (";", UTF-8 with BOM): zeilen = [{ art: "vorgang", schluessel }
     * or { art: "summe", … summary row }] as shown, spalten = the visible column ids.
     */
    tabelleCsv({ zeilen, spalten, kontext }) {
      const u = umgebung(kontext), sp = spalten.map((id) => kern.spalte(id)).filter(Boolean);
      const daten = [sp.map((c) => c.titel(u))];
      for (const r of zeilen) {
        if (r.art === "summe") { daten.push(sp.map((c) => (c.summe ? c.summe(r, u) : ""))); continue; }
        const v = vorgangVon(r.schluessel);
        if (v) daten.push(sp.map((c) => zellText(c, v, u)));
      }
      return "﻿" + tabelleSchreiben(daten, ";") + "\r\n";
    },

    // ---- algorithmic planning: rules, conflicts, crew load ----
    /**
     * The trade sequence as a table: { gewerk: [{ vor, typ, abstand, einheit }] } for the trades of
     * this model (defaults from NACH, finish-start without lag), plus geaendert: [trades with own rules].
     */
    regeln() {
      const F = faecher(analyse, z), schritte = kern.schrittListe().map((s) => s.name), da = new Set(schritte);
      const alle = regelnVon(z.regeln, F.nach, F.darueber), out = {};
      for (const g of schritte) out[g] = (alle[g] || []).filter((r) => da.has(r.vor) || F.nach[r.vor]);
      return { regeln: out, geaendert: Object.keys(z.regeln) };
    },
    /** the predecessors of one trade for every section and storey, e.g. [{ vor: "Estrich", typ: "EA", abstand: 21, einheit: "KT" }]; null = default */
    setzeRegel: (gewerk, liste) => befehl(() => {
      if (liste == null) { delete z.regeln[gewerk]; return; }
      for (const r of liste) if (r.vor === gewerk) throw fehlerText("rg.selbst", gewerk);
      const neu = regelnVon({ [gewerk]: liste })[gewerk];
      // one rule per predecessor and storeys above (Geschosse darüber); two with a different number may stand side by
      // side. Doubles a file already has (0.2.0 drops darueber when it saves) never block a change that adds none.
      const doppelte = (l) => l.filter((r, i) => l.findIndex((x) => x.vor === r.vor && (+x.darueber || 0) === (+r.darueber || 0)) !== i);
      const F = faecher(analyse, z), roh = liste.filter((r) => r && r.vor);
      if (doppelte(roh).length > doppelte(regelnVon(z.regeln, F.nach, F.darueber)[gewerk] || []).length) {
        const d = doppelte(roh).at(-1);
        throw fehlerText("rg.doppelt", d.vor, gewerk, Math.round(+d.darueber || 0));
      }
      z.regeln[gewerk] = neu;
    }),
    regelnZuruecksetzen: () => befehl(() => { z.regeln = {}; }),
    /** conflicts of the current plan (they only report): see konfliktePruefen in engine.js */
    get konflikte() {
      if (!plan) return [];
      if (plan._konflikte) return plan._konflikte;
      Object.defineProperty(plan, "_konflikte", { value: konfliktePruefen(plan, { kolonnen: z.kolonnen }), enumerable: false });
      return plan._konflikte;
    },
    /** crews needed per trade and week against the crews it has (see auslastung in engine.js) */
    get auslastung() {
      if (!plan) return null;
      if (plan._auslastung) return plan._auslastung;
      Object.defineProperty(plan, "_auslastung", { value: auslastung(plan, { kolonnen: z.kolonnen, kalender: kalenderJetzt() }), enumerable: false });
      return plan._auslastung;
    },

    // ---- scenarios side by side, automatic variation ----
    /**
     * The current plan and the remembered scenarios side by side: [{ name, aktuell, ende, wochen,
     * arbeitstage, abschnitte, kolonnen, spitze, gleichmass, kosten, kurve: [{ von, kum }] }]
     * (kurve = planned cost per week, cumulative). Each scenario is planned again with today's
     * calendar, actuals and status date (the facts), so they compare fairly.
     */
    szenarienVergleich() {
      const zeile = (name, zz, aktuell) => {
        const p = aktuell ? plan : planweg(analyse, { ...zz, ...Object.fromEntries(FAKTEN.map((k) => [k, z[k]])) });
        const a = auslastung(p, { kolonnen: zz.kolonnen, kalender: kalenderJetzt() });
        const k = planKosten(analyse, p, z, { zeit: p.arbeitstage });
        const gewerke = [...new Set(p.vorgaenge.filter((v) => !v.zusatz).map((v) => v.gewerk))];
        return { name, aktuell, ende: p.ende, wochen: p.wochen, arbeitstage: p.arbeitstage, abschnitte: p.abschnitte.length,
          kolonnen: gewerke.reduce((s, g) => s + (zz.kolonnen[g] || 1), 0), spitze: a.spitze, gleichmass: a.gleichmass,
          kosten: k.summen.wert, kurve: k.wochen.map((w) => ({ von: w.von, kum: w.sollAktuellKum })) };
      };
      return [zeile(t("sz.aktuell"), z, true), ...szenarien.map((s) => { try { return zeile(s.name, s.z, false); } catch { return null; } }).filter(Boolean)];
    },
    /**
     * Try combinations and propose the best: for every building each section option with at most
     * maxAbschnitte sections, times the same number of crews for every trade (kolonnen, e.g. [1, 2, 3]).
     * Ranked by duration; the proposal is the steadiest crew load (smallest spread) among those
     * within toleranz (5 %) of the shortest. Changes nothing. → [{ optionen, kolonnen, arbeitstage,
     * ende, wochen, abschnitte, spitze, gleichmass, vorschlag }]
     */
    variieren({ maxAbschnitte = 4, kolonnen = [1, 2, 3], toleranz = 0.05, grenze = 400 } = {}) {
      const gebaeude = analyse.gebaeude.map((g) => ({ name: g.gebaeude, optionen: g.optionen.filter((o) => o.k <= maxAbschnitte).map((o) => o.id) }));
      let kombis = [{}];
      for (const g of gebaeude) kombis = kombis.flatMap((k) => (g.optionen.length ? g.optionen : [z.optionen[g.name]]).map((id) => ({ ...k, [g.name]: id })));
      const gewerke = kern.gewerkListe().map((g) => g.name), kal = kalenderJetzt(), out = [];
      for (const optionen of kombis) for (const n of kolonnen) {
        if (out.length >= grenze) break;
        const kol = Object.fromEntries(gewerke.map((g) => [g, n]));
        try {
          const p = planen(analyse, { ...z, optionen, schnitte: {}, querschnitte: {}, kolonnen: kol });
          const a = auslastung(p, { kolonnen: kol, kalender: kal });
          out.push({ optionen, kolonnen: n, arbeitstage: p.arbeitstage, ende: p.ende, wochen: p.wochen, abschnitte: p.abschnitte.length,
            spitze: a.spitze, gleichmass: a.gleichmass, vorschlag: false });
        } catch { /* a combination that does not plan (cycle) is left out */ }
      }
      out.sort((a, b) => a.arbeitstage - b.arbeitstage || a.gleichmass - b.gleichmass);
      if (out.length) {
        const nah = out.filter((r) => r.arbeitstage <= out[0].arbeitstage * (1 + toleranz));
        nah.reduce((m, r) => (r.gleichmass < m.gleichmass ? r : m), nah[0]).vorschlag = true;
      }
      return out;
    },
    /** take a variant over (section options and crews): one undo step */
    varianteUebernehmen: (r) => befehl(() => {
      for (const [g, id] of Object.entries(r.optionen)) { z.optionen[g] = id; delete z.schnitte[g]; delete z.querschnitte[g]; }
      for (const g of kern.gewerkListe().map((x) => x.name)) z.kolonnen[g] = r.kolonnen;
    }),

    // ---- costs (5D): prices, LV-Studio, actual costs, evaluation and tables ----
    /** the cost evaluation (bauablauf-kosten/1, see kosten.js) at the status date or cut-off date */
    get kosten() { return kostenJetzt(); },
    /** a unit price in the user's table: art "position" (OZ), "gewerk" ("Gewerk|Einheit") or "kg" ("KG|Einheit"); null clears */
    setzePreis: (art, schluessel, ep) => befehl(() => {
      if (!["position", "gewerk", "kg"].includes(art)) throw fehlerText("kosten.art", art);
      const ziel = z.preise[art === "position" ? "positionen" : art];
      if (leer(ep)) { delete ziel[schluessel]; return; }
      const n = typeof ep === "number" ? ep : zahlLesen(ep, aktuelleSprache());
      if (!(n >= 0)) throw fehlerText("tab.zahlUnklar", ep);
      ziel[schluessel] = n;
    }),
    /** rows of the price table: positions without a price and benchmarks per trade / cost group and unit */
    preisZeilen,
    /** the price table as CSV (Art; Schlüssel; Bezeichnung; Einheit; Menge; EP), to fill in Excel */
    preiseCsv: () => preiseCsvVon(preisZeilen(), aktuelleSprache()),
    /** the price table read back (formate/preise-csv.js); one undo step. → { gesetzt, fehler: [{ zeile, meldung }] } */
    preiseImportieren(text) {
      const { zeilen, fehler } = preiseLesen(text, aktuelleSprache());
      befehl(() => {
        for (const { art, schluessel, ep } of zeilen) {
          const ziel = z.preise[art === "position" ? "positionen" : art];
          if (ep == null) delete ziel[schluessel];
          else ziel[schluessel] = ep;
        }
      });
      return { gesetzt: zeilen.filter((r) => r.ep != null).length, fehler };
    },
    /**
     * Awarded prices from LV-Studio's lv.json (lvstudio-lv/1): per OZ the Auftragspreis (X86/X84),
     * else the LV's own unit price. Matched to the model's positions by the full OZ (with its Los).
     * They go before the IFC cost schedule. Optional, if LV-Studio writes them: lvs[].auftrag (who
     * the Los is awarded to) and mengenzeilen[].anteil with elementId (how the position's quantity
     * splits over the model's elements; only known elements count, shares of the others are
     * reported in ohneBauteil). → { zugeordnet, ohneTreffer: [oz], auftraege, mitAnteilen, ohneBauteil, hinweise }
     */
    lvStudioImportieren(text, datei = "") {
      const { lvPreise, lvAuftraege, bericht } = lvStudioLesen(text, analyse, datei);
      befehl(() => { z.lvPreise = lvPreise; z.lvAuftraege = lvAuftraege; });
      return bericht;
    },
    lvPreiseEntfernen: () => befehl(() => { z.lvPreise = {}; z.lvAuftraege = {}; }),
    /**
     * LV-Studio's earliest start per Los (lvstudio-fruehester-beginn/1: award date + lead time) as
     * "Anfang nicht früher als" for the tasks of that Los (the later of it and the user's own date).
     * Replaces an earlier file; one undo step. → { lose, vorgaenge, ohneTreffer: [los/gewerk], spaeter }
     * (spaeter = tasks that now start later than before)
     */
    fruehesterBeginnImportieren(text, datei = "") {
      const neu = fruehesterBeginnLesen(text, datei);
      const vorher = new Map(plan.vorgaenge.map((v) => [v.schluessel, v.start]));
      befehl(() => { z.fruehesterBeginn = neu; });
      const betroffen = plan.vorgaenge.filter((v) => v.nichtVorLv);
      const getroffen = new Set(betroffen.map((v) => `${v.nichtVorLv.los}|${v.nichtVorLv.gewerk}`));
      const vorgabe = fruehesterBeginnVon(analyse, neu);
      const erreicht = new Set(plan.vorgaenge.map((v) => vorgabe(v)).filter(Boolean).map((l) => `${l.los}|${l.gewerk}`));
      return { lose: neu.lose.length, vorgaenge: betroffen.length,
               ohneTreffer: neu.lose.filter((l) => !erreicht.has(`${l.los}|${l.gewerk}`)).map((l) => (l.los ? `Los ${l.los}` : l.gewerk)),
               spaeter: plan.vorgaenge.filter((v) => vorher.has(v.schluessel) && v.start > vorher.get(v.schluessel)).length };
    },
    fruehesterBeginnEntfernen: () => befehl(() => { z.fruehesterBeginn = null; }),
    /** an actual cost (Abschlag, Rechnung): { datum, betrag, ziel: "V012" | "1.01.0010" | "Los 1" | object, text } */
    istKostenHinzufuegen: ({ datum, betrag, ziel = null, text = "" }) => befehl(() => {
      const d = ISO.test(datum || "") ? datum : datumLesen(datum);
      if (!d) throw fehlerText("ist.datum", datum ?? "");
      const b = typeof betrag === "number" ? betrag : zahlLesen(betrag, aktuelleSprache());
      if (!Number.isFinite(b)) throw fehlerText("tab.zahlUnklar", betrag);
      const zi = typeof ziel === "object" && ziel ? ziel : kostenZielVon(ziel);
      if (ziel && !zi) throw fehlerText("kosten.zielUnklar", ziel);
      z.istKosten = [...z.istKosten, { datum: d, betrag: b, ziel: zi, text: String(text || "") }].sort((a, c) => a.datum.localeCompare(c.datum));
    }),
    istKostenEntfernen: (i) => befehl(() => { z.istKosten = z.istKosten.filter((_, j) => j !== i); }),
    /**
     * paste actual costs from Excel: Datum; Betrag; Los/OZ/Vorgang; Text (read by formate/istkosten-csv.js);
     * the targets are resolved here; one undo step. → { gesetzt, fehler: [{ zeile, meldung }] in line order }
     */
    istKostenImportieren(text) {
      const { zeilen, fehler } = istKostenLesen(text, aktuelleSprache());
      let gesetzt = 0;
      kern.gemeinsam(() => {
        for (const { zeile, datum, betrag, ziel, text } of zeilen) {
          const zi = kostenZielVon(ziel);
          if (ziel && !zi) { fehler.push({ zeile, meldung: t("kosten.zielUnklar", ziel) }); continue; }
          kern.istKostenHinzufuegen({ datum, betrag, ziel: zi, text }); gesetzt++;
        }
      });
      return { gesetzt, fehler: fehler.sort((a, b) => a.zeile - b.zeile) };
    },
    /** the target of an actual cost as text (V012, OZ, Los 1) */
    kostenZielText: zielText,
    /** the export tables, formatted for the current language: { name: { datei, kopf, zeilen } } */
    kostenTabellen: () => kostenTabellen(kostenJetzt(), aktuelleSprache()),
    /** one export table as CSV (";", UTF-8 BOM): positionen, vorgaenge, lose, gewerke, kg, wochen, leistungsmeldung */
    kostenCsv: (name) => kostenCsv(kostenTabellen(kostenJetzt(), aktuelleSprache())[name]),
    KOSTEN_TABELLEN, QUELLEN,

    // ---- baseline, undo ----
    rueckgaengig: () => verschieben(verlauf.zurueck, verlauf.vor),
    wiederholen: () => verschieben(verlauf.vor, verlauf.zurueck),
    zuruecksetzen: () => befehl(() => { z = neuerZustand(); }),

    // ---- scenarios ----
    szenarioMerken(name) {
      szenarien.push({ name: name || t("szenario.name", szenarien.length + 1), z: JSON.parse(JSON.stringify(z)),
        abschnitte: plan.abschnitte.length, ende: plan.ende, wochen: plan.wochen, kritisch: plan.kritisch,
        kolonnen: kern.kolonnenSumme() });
      sichern();
      melde("szenarien", szenarien);
    },
    /** load a scenario; the actuals, status date, baselines and own columns stay as they are */
    szenarioLaden: (i) => befehl(() => {
      const fakten = Object.fromEntries(FAKTEN.map((k) => [k, z[k]]));
      z = { ...ergaenzen(JSON.parse(JSON.stringify(szenarien[i].z))), ...fakten };
    }),
    szenarioLoeschen(i) { szenarien.splice(i, 1); sichern(); melde("szenarien", szenarien); },
    kolonnenSumme: () => (plan ? [...new Set(plan.vorgaenge.filter((v) => !v.zusatz).map((v) => v.gewerk))] : []).reduce((s, g) => s + (z.kolonnen[g] || 1), 0),

    // ---- selection, time ----
    waehle, meldeIds, setzeZeit, abspielen, stueckId,
    /** an element's task; for a slab split by section the task of its largest share */
    vorgangVonElement: (id) => elementVorgaenge(plan).get(id)?.[0]?.v || null,
    /** all tasks of an element with its share in each: [{ v, anteil, bereich }], the largest first (bereich null: not split) */
    vorgaengeVonElement: (id) => elementVorgaenge(plan).get(id) || [],

    // ---- export / import ----
    exportMsProject: () => msProjectXml(plan),
    /** the plan (bauablauf-plan/1) with the cost evaluation (kosten: bauablauf-kosten/1) */
    exportPlanJson: () => planJson(analyse, z, { zeit, plan }),
    /** MS Project XML back in: durations, predecessors, constraints, actuals and the status date */
    importMsProject(xmlText) {
      let r;
      try { r = msProjectLesen(xmlText, plan); } catch (e) { throw new Error(meldungVon(e)); }
      const { aenderungen, gefunden } = r;
      befehl(() => {
        z.aenderungen = { ...z.aenderungen, ...aenderungen };
        if (r.mitIst) {  // the file holds actuals: it is the truth for the tasks it has
          for (const s of r.schluessel) { const e = istBereinigen(r.ist[s]); if (e) z.ist[s] = e; else delete z.ist[s]; }
        }
        if (r.statusdatum) z.statusdatum = r.statusdatum;
      });
      return { gefunden, geaendert: Object.keys(aenderungen).length, ist: Object.keys(r.ist).length, statusdatum: r.statusdatum };
    },
    /** stand of the work at a working day: share of each task done by then (0…1) */
    erbrachtBis(tag) {
      const m = new Map();
      for (const v of plan?.vorgaenge || []) m.set(v.schluessel, Math.max(0, Math.min(1, (tag - v.tagAnfang + 1) / v.dauerAktuell)));
      return m;
    },
    /** date of a working day, formatted for the current language */
    datumBei(tag, format) {
      return new Date(kern.isoBei(tag) + "T00:00:00Z").toLocaleDateString(locale(), { timeZone: "UTC", ...format });
    },
    /** date of a working day as "YYYY-MM-DD" */
    isoBei: (tag) => kalenderJetzt().zuDatum(plan ? plan.start : z.start, tag),
    /** working day of a date (a day off counts as the next working day) */
    tagBei: (iso) => kalenderJetzt().zuTag(plan ? plan.start : z.start, iso),
    /** trades at work on a working day, in schedule order (empty before the start and after the end) */
    gewerkeBei(tag) {
      return [...new Set((plan?.vorgaenge || []).filter((v) => v.tagAnfang <= tag && tag < v.tagEnde + 1).map((v) => v.gewerk))];
    },
    /** one short figure per step (Schritt), for any layout's navigation: { modell: "29 Wo.", … } */
    schrittKennzahlen() {
      if (!plan) return {};
      const pos = (analyse.positionen || []).length;
      return { modell: t("st.wo", plan.wochen), abschnitte: t("st.ba", plan.abschnitte.length), terminplan: t("st.vorg", plan.vorgaenge.length),
        takt: t("st.konflikte", kern.konflikte.filter((k) => k.schwere === "warnung").length),
        mengen: pos ? t("st.pos", pos) : t("st.bauteile", analyse.elemente.length),
        kosten: t("st.mio", ((kern.kosten?.summen.wert || 0) / 1e6).toLocaleString(locale(), { maximumFractionDigits: 2 })) };
    },

    // ---- language ----
    get sprache() { return aktuelleSprache(); },
    SPRACHEN, t, locale,
    /** switch the language; layouts rebuild on the "sprache" event */
    setzeSprache(s) {
      if (!SPRACHEN[s] || s === aktuelleSprache()) return;
      setzeSprache(s); speicher.schreiben("bauablauf-studio:sprache", s); melde("sprache", s);
    },

    // ---- project file: the whole working state in one JSON file ----
    /** model identity, written into the project file and checked when opening one */
    modell: { projekt: analyse.projekt, ifc: String(pfade.ifc || "").split(/[\\/]/).pop(), elemente: analyse.elemente.length },
    exportProjekt() {
      return projektSchreiben({ modell: kern.modell, zustand: z, szenarien, tabelle, auswertung: kostenJetzt(),
        ansicht: { zeit: plan && plan.arbeitstage ? Math.round(zeit / plan.arbeitstage * 1000) / 1000 : 1 }, zwischenstand });
    },
    /** the working project file's name without ending: the opened file's (without "Stand NN date"), else the model's */
    get arbeitsdatei() { return arbeitsdatei || kern.dateiname; },
    /** the last Zwischenstand number of this project (0 = none yet) */
    get zwischenstand() { return zwischenstand; },
    /** download the project file; `name` without ending, by default the working file's (Speichern unter …) */
    projektSpeichern(name = kern.arbeitsdatei) {
      const datei = `${name}.bauablauf.json`;
      kern.herunterladen(datei, kern.exportProjekt(), "application/json");
      melde("projekt", { art: "gespeichert", datei });
    },
    /** download a numbered copy as a backup ("<working file> Stand 03 2026-12-07.bauablauf.json"); the number
     *  counts up in the project (not an undo step), the working file keeps its name. Returns the file name. */
    zwischenstandSpeichern(datum = heute()) {
      zwischenstand = naechsteNummer(zwischenstand); nummern[kern.arbeitsdatei] = zwischenstand; sichern();
      const datei = zwischenstandName(kern.arbeitsdatei, zwischenstand, datum);
      kern.herunterladen(datei, kern.exportProjekt(), "application/json");
      melde("projekt", { art: "zwischenstand", datei, nummer: zwischenstand });
      return datei;
    },
    /**
     * Open a project file (text), format bauablauf-projekt/3, or the older /2 and /1 (migrated: % complete
     * becomes an actual, the one baseline the first of the list). Throws on a file that is not a
     * project. For another model it returns { geoeffnet: false, abweichungen } unless
     * trotzdem = true. Undoable. datei = the file's name: the working file becomes it without the ending
     * and without "Stand NN date" (a Zwischenstand), so the next save does not overwrite the copy.
     */
    projektOeffnen(text, { trotzdem = false, datei = null } = {}) {
      const { zustand: neu, szenarien: neueSzenarien, abweichungen, tabelle: neueTabelle, ansicht, zwischenstand: nummer } = projektLesen(analyse, text, kern.modell);
      if (abweichungen.length && !trotzdem) return { geoeffnet: false, abweichungen };
      befehl(() => { z = neu; szenarien = neueSzenarien; }, { mitSzenarien: true });
      melde("szenarien", szenarien);
      if (z !== neu) return { geoeffnet: false, abweichungen, fehler: t("projekt.planFehler") };  // taken back by befehl()
      if (datei) arbeitsdatei = arbeitsdateiName(datei) || null;
      zwischenstand = nummerBeimOeffnen(nummer, nummern[kern.arbeitsdatei]);
      if (zwischenstand) nummern[kern.arbeitsdatei] = zwischenstand;
      sichern();
      if (neueTabelle) { tabelle = neueTabelle; sichern(); melde("tabelle", tabelle); }
      if (plan && ansicht) setzeZeit(ansicht.zeit * plan.arbeitstage);
      melde("projekt", { art: "geoeffnet" });
      return { geoeffnet: true, abweichungen, szenarien: szenarien.length };
    },
    herunterladen(name, inhalt, typ = "application/octet-stream") {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(inhalt instanceof Blob ? inhalt : new Blob([inhalt], { type: typ }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();  // stays on this computer
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      melde("datei", { name, art: "export" });  // the Ablage lists it
    },
    dateiname: dateinameVon(analyse),
  };
  // cost columns for the schedule table (column set "kosten")
  const euro = (u, x) => (x == null ? "" : `${zahlText(u, x, 0)} €`);
  const kv = (v) => kostenJetzt()?.vorgaenge.find((x) => x.schluessel === v.schluessel);
  for (const [id, feld, titel] of [["kostenWert", "wert", "tp.h.kosten"], ["kostenPv", "pv", "tp.h.kostenPv"], ["kostenEv", "ev", "tp.h.kostenEv"], ["kostenAc", "ac", "tp.h.kostenAc"]]) {
    kern.spalteRegistrieren({ id, titel: (u) => u.t(titel), titelLang: (u) => u.t(titel + "Titel"), art: "zahl", breite: 84, rechts: true,
      wert: (v) => kv(v)?.[feld] ?? 0, text: (v, u) => euro(u, kv(v)?.[feld]), kopie: (v) => String(kv(v)?.[feld] ?? "").replace(".", aktuelleSprache() === "en" ? "." : ","),
      summe: (zz, u) => euro(u, zz.kinder.reduce((s, v) => s + (kv(v)?.[feld] || 0), 0)) });
  }
  berechnen();
  zeit = plan ? plan.arbeitstage : 0;
  return kern;
}
