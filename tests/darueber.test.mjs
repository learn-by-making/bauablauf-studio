// A sequence rule over storeys (Geschosse darüber, field `darueber`): the windows of a storey start only when the
// slab two storeys above has been cast in the same section; where there are not two storeys above, when the top
// slab of the section stands. Small hand-made analyses, with and without the catalogue.
//   node --test "tests/*.test.mjs"
import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { planen, regelnVon, faecher, NACH } from "../app/engine.js";
import { erzeugeKern } from "../app/kern.js";
import { STUFEN } from "../app/gewerke.js";
import { zweiGebaeude } from "./fixtures/zwei_gebaeude.mjs";

const FENSTER = "Fassade und Fenster", DECKEN = "Rohbau Decken";
const LUEFTUNG = "Lüftung";
const GEWERKE = [["Gründung", "Rohbau"], ["Rohbau Wände und Stützen", "Rohbau"], [DECKEN, "Rohbau"], [FENSTER, "Hülle"], [LUEFTUNG, "TGA"]];
const NAMEN = ["Erdgeschoss", "1. Obergeschoss", "2. Obergeschoss", "3. Obergeschoss"];
// catalogue rows of the hand-made models (bauablauf-analyse/1, katalog): one per trade
const KATALOG = [
  { id: "t.gruendung", stufe: "Gründung", ve: "Betonarbeiten", einheit: "m³", leistung: 40, kg: "322" },
  { id: "t.wand", stufe: "Rohbau Wände und Stützen", ve: "Betonarbeiten", einheit: "m³", leistung: 4, kg: "331" },
  { id: "t.decke", stufe: DECKEN, ve: "Betonarbeiten", einheit: "m³", leistung: 25, kg: "351" },
  { id: "t.fenster", stufe: FENSTER, ve: "Fensterarbeiten", einheit: "St", leistung: 8, kg: "334" },
  { id: "t.lueftung", stufe: LUEFTUNG, ve: "Raumlufttechnische Anlagen", einheit: "m", leistung: 35, kg: "431" },
];
const ART = Object.fromEntries(KATALOG.map((r) => [r.stufe, r]));

/**
 * One building "Haus", `geschosse` storeys 3,3 m apart, `laenge` m along x in 5 m strips; per strip and storey a wall,
 * a slab on top (the ceiling of the storey) and a window; a base slab under the ground floor. Options: one section,
 * and two with a cut at `schnitt`. katalog: with catalogue rows and work steps (stufen: true = as app/gewerke.js,
 * "alt" = without the field darueber, as an analysis written before it). keller: a basement „Untergeschoss“ below,
 * without windows. lueftung: a duct per strip and storey (Lüftung follows the windows). boden: each slab but the top
 * one is filed on the storey above, as its floor (its top lies at that storey's level), as the demo models do.
 */
function haus({ geschosse = 3, laenge = 20, schnitt = 10, katalog = false, empfohlen = "1", geschossVon = null,
                keller = false, lueftung = false, boden = false } = {}) {
  const elemente = [];
  const namen = [...(keller ? ["Untergeschoss"] : []), ...NAMEN.slice(0, geschosse)];
  const hoehe = (i) => (i - (keller ? 1 : 0)) * 3.3;
  const el = (id, klasse, gewerk, geschoss, h, min, max, menge, einheit) => elemente.push({
    id, klasse, typ: "", name: `${gewerk} ${id}`, gebaeude: "Haus", geschoss: geschossVon ? geschossVon(geschoss, id) : geschoss, hoehe: h,
    min, max, menge, einheit, gewerk, kg: ART[gewerk].kg, ...(katalog ? { art: ART[gewerk].id, ve: ART[gewerk].ve } : {}) });
  for (let i = 0; i < namen.length; i++) {
    const g = namen[i], h = hoehe(i), oben = boden && i + 1 < namen.length;
    for (let x = 0; x < laenge; x += 5) {
      const s = `${i}-${x}`;
      if (i === 0) el(`BP-${s}`, "IfcSlab", "Gründung", g, h, [x, 0, h - 0.3], [x + 5, 12, h], 18, "m³");
      el(`W-${s}`, "IfcWall", "Rohbau Wände und Stützen", g, h, [x, 0, h], [x + 5, 0.25, h + 3], 3.75, "m³");
      el(`D-${s}`, "IfcSlab", DECKEN, oben ? namen[i + 1] : g, oben ? hoehe(i + 1) : h, [x, 0, h + 3], [x + 5, 12, h + 3.3], 18, "m³");
      if (g !== "Untergeschoss") el(`F-${s}`, "IfcWindow", FENSTER, g, h, [x + 1, 0, h + 1], [x + 4, 0.2, h + 2.5], 2, "St");
      if (lueftung) el(`L-${s}`, "IfcDuctSegment", LUEFTUNG, g, h, [x, 1, h + 2.8], [x + 5, 1.4, h + 3], 20, "m");
    }
  }
  const linear = (k, schnitte) => ({ id: String(k), art: "linear", k, achse: "x", schnitte, geschnitten: 0, geschnitten_je_geschoss: 0 });
  const stufen = STUFEN.map((s) => ({ name: s.name, nach: [...s.nach], ...(katalog === true && s.darueber ? { darueber: { ...s.darueber } } : {}) }));
  return {
    format: "bauablauf-analyse/1", projekt: "Haus (Testdaten)",
    gewerke: GEWERKE.map(([name, gruppe]) => ({ name, gruppe })),
    gebaeude: [{ gebaeude: "Haus", flaeche: laenge * 12, min: [0, 0, hoehe(0) - 0.3], max: [laenge, 12, hoehe(namen.length)], empfohlen,
                 optionen: [linear(1, []), linear(2, [schnitt])] }],
    geschosse: namen.map((name, i) => ({ gebaeude: "Haus", name, hoehe: hoehe(i) })),
    elemente,
    ...(katalog ? { katalog: KATALOG, stufen } : {}),
  };
}

const START = "2027-03-01";
const plan = (analyse, mehr = {}) => planen(analyse, { start: START, kolonnen: {}, ...mehr });
const hat = (v, s) => v.gewerk === s || (v.stufen || []).includes(s);
const aufgaben = (p, stufe, geschoss, abschnitt = null) =>
  p.vorgaenge.filter((v) => hat(v, stufe) && v.geschoss === geschoss && (!abschnitt || v.abschnitt === abschnitt));
const ende = (liste) => Math.max(...liste.map((v) => v.tagEnde));
const anfang = (liste) => Math.min(...liste.map((v) => v.tagAnfang));

/** windows of every storey start after the slab of the storey two above, at most the top storey's */
function pruefeDreiGeschosse(p, abschnitt = null) {
  const decke = (g) => ende(aufgaben(p, DECKEN, g, abschnitt));
  const fenster = (g) => aufgaben(p, FENSTER, g, abschnitt);
  assert.ok(anfang(fenster(NAMEN[0])) > decke(NAMEN[2]), "Fenster EG nach der Decke über dem 2. OG");
  assert.ok(anfang(fenster(NAMEN[1])) > decke(NAMEN[2]), "Fenster 1. OG nach der obersten Decke");
  assert.ok(anfang(fenster(NAMEN[2])) > decke(NAMEN[2]), "Fenster 2. OG nach der obersten Decke");
  // the link is there, to the slab of the 2. OG of the same section
  const schl = new Set(aufgaben(p, DECKEN, NAMEN[2], abschnitt).map((v) => v.schluessel));
  for (const v of fenster(NAMEN[0])) assert.ok(v.links.some((l) => schl.has(l.von)), `${v.name}: Verbindung zur Decke 2. OG`);
}

test("Geschosse darüber: die Regel steht in den Daten, nicht in der Engine (app/gewerke.js, NACH bleibt die Liste je Ort)", () => {
  const f = STUFEN.find((s) => s.name === FENSTER);
  assert.deepEqual(f.darueber, { [DECKEN]: 2 });
  assert.ok(STUFEN.filter((s) => s.name !== FENSTER).every((s) => !s.darueber), "nur die Fenster");
  assert.deepEqual(NACH[FENSTER], [DECKEN]);
  // the default rules: the same-spot predecessors and the rule over storeys
  assert.deepEqual(regelnVon({})[FENSTER], [{ vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT" },
    { vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT", darueber: 2 }]);
  // an own rule keeps its field; nonsense becomes the same spot
  assert.deepEqual(regelnVon({ [FENSTER]: [{ vor: DECKEN, darueber: "3" }, { vor: DECKEN, darueber: -1 }] })[FENSTER],
    [{ vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT", darueber: 3 }, { vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT" }]);
});

test("Geschosse darüber: drei Geschosse – Fenster EG warten auf die Decke über dem 2. OG, 1. und 2. OG auf die oberste", () => {
  pruefeDreiGeschosse(plan(haus()));                                        // by trade (no catalogue)
  pruefeDreiGeschosse(plan(haus({ katalog: true })));                       // by Vergabeeinheit
  pruefeDreiGeschosse(plan(haus({ katalog: "alt" })));                      // an analysis written before the field
  pruefeDreiGeschosse(plan(haus({ katalog: true }), { gliederung: "kg" }));  // by cost group
});

test("Geschosse darüber: vier Geschosse – das EG wartet auf die Decke über dem 2. OG, nicht auf die oberste", () => {
  const p = plan(haus({ geschosse: 4 }));
  const decke = (g) => ende(aufgaben(p, DECKEN, g)), fenster = (g) => anfang(aufgaben(p, FENSTER, g));
  assert.ok(fenster(NAMEN[0]) > decke(NAMEN[2]), "EG nach der Decke über dem 2. OG");
  assert.ok(fenster(NAMEN[0]) <= decke(NAMEN[3]), "EG vor dem Ende der Decke über dem 3. OG");
  assert.ok(fenster(NAMEN[1]) > decke(NAMEN[3]), "1. OG nach der Decke über dem 3. OG (der obersten)");
});

test("Geschosse darüber: ein Geschoss – die Fenster warten auf die Decke ihres Geschosses, die Regel ist zu sehen", () => {
  const a = haus({ geschosse: 1 });
  const k = erzeugeKern(a, { speichern: false, sprache: "de" });
  assert.ok(k.regeln().regeln[FENSTER].some((r) => r.vor === DECKEN && r.darueber === 2), "die Regel steht in der Tabelle");
  const p = plan(a), ohne = plan(a, { regeln: { [FENSTER]: [{ vor: DECKEN }] } });
  assert.ok(anfang(aufgaben(p, FENSTER, NAMEN[0])) > ende(aufgaben(p, DECKEN, NAMEN[0])));
  assert.equal(p.ende, ohne.ende, "ohne Geschoss darüber ändert die Regel nichts");
});

test("Geschosse darüber: zwei Abschnitte verschieden schnell – jeder wartet auf seine eigene oberste Decke", () => {
  // BA1 5 m, BA2 35 m: the slabs of BA2 take much longer
  const p = plan(haus({ laenge: 40, schnitt: 5, empfohlen: "2" }));
  const [ba1, ba2] = p.abschnitte;
  pruefeDreiGeschosse(p, ba1);
  pruefeDreiGeschosse(p, ba2);
  assert.ok(ende(aufgaben(p, DECKEN, NAMEN[2], ba2)) > ende(aufgaben(p, DECKEN, NAMEN[2], ba1)), "BA2 ist langsamer");
  // BA1's windows do not wait for BA2's slabs
  const fremd = new Set(aufgaben(p, DECKEN, NAMEN[2], ba2).map((v) => v.schluessel));
  for (const v of aufgaben(p, FENSTER, NAMEN[0], ba1)) assert.ok(!v.links.some((l) => fremd.has(l.von)), v.name);
  assert.ok(anfang(aufgaben(p, FENSTER, NAMEN[0], ba1)) <= ende(aufgaben(p, DECKEN, NAMEN[2], ba2)), "BA1 fängt früher an");
});

test("Geschosse darüber: zwei Gebäude – die Fenster warten nur auf die Decken ihres Gebäudes", () => {
  const a = zweiGebaeude();
  a.gewerke.push({ name: FENSTER, gruppe: "Hülle" });
  for (const el of a.elemente.filter((e) => e.gewerk === DECKEN)) {
    a.elemente.push({ ...el, id: el.id.replace("-D-", "-F-"), klasse: "IfcWindow", typ: "WINDOW", gewerk: FENSTER, kg: "334",
      name: `Fenster ${el.id}`, min: [el.min[0] + 1, el.min[1], el.hoehe + 1], max: [el.max[0] - 1, el.min[1] + 0.2, el.hoehe + 2.5], menge: 2, einheit: "St" });
  }
  const p = plan(a);
  for (const ba of p.abschnitte) {
    const fe = aufgaben(p, FENSTER, "Erdgeschoss", ba), og = aufgaben(p, DECKEN, "Obergeschoss", ba);
    assert.ok(fe.length && og.length, ba);
    assert.ok(anfang(fe) > ende(og), `${ba}: Fenster EG nach der Decke über dem OG (der obersten)`);
    const eigene = new Set(og.map((v) => v.schluessel));
    const decken = p.vorgaenge.filter((v) => v.gewerk === DECKEN), nach = new Map(p.vorgaenge.map((v) => [v.schluessel, v]));
    for (const v of fe) {
      const zu = v.links.map((l) => nach.get(l.von)).filter((q) => decken.includes(q));
      assert.ok(zu.every((q) => q.gebaeude === v.gebaeude && q.abschnitt === ba), `${v.name}: nur Decken des eigenen Abschnitts`);
      assert.ok(zu.some((q) => eigene.has(q.schluessel)), `${v.name}: Verbindung zur Decke über dem OG`);
    }
  }
});

test("Geschosse darüber: Bauteile ohne bekanntes Geschoss – die Regel gilt am selben Ort, nichts bricht", () => {
  // every element on a storey the storey list does not know (index −1): no storey above to look at
  const a = haus({ geschossVon: () => "ohne Geschoss" });
  const p = plan(a);
  const fe = aufgaben(p, FENSTER, "ohne Geschoss"), de = aufgaben(p, DECKEN, "ohne Geschoss");
  assert.ok(fe.length && de.length);
  assert.ok(anfang(fe) > ende(de), "die Fenster nach der Decke am selben Ort");
  assert.ok(erzeugeKern(a, { speichern: false }).regeln().regeln[FENSTER].some((r) => r.darueber === 2), "die Regel ist zu sehen");
});

test("Geschosse darüber: in der Tabelle ändern und entfernen; eine Projektdatei mit eigenen Regeln behält sie", () => {
  const a = haus();
  const k = erzeugeKern(a, { speichern: false, sprache: "de" });
  const ende0 = k.plan.ende, regeln = k.regeln().regeln[FENSTER];
  const fe = () => anfang(aufgaben(k.plan, FENSTER, NAMEN[0])), decke = (g) => ende(aufgaben(k.plan, DECKEN, g));
  assert.ok(fe() > decke(NAMEN[2]));
  // one storey above instead of two
  k.setzeRegel(FENSTER, regeln.map((r) => (r.darueber ? { ...r, darueber: 1 } : r)));
  assert.ok(fe() > decke(NAMEN[1]) && fe() <= decke(NAMEN[2]), "nach der Decke über dem 1. OG, vor der über dem 2. OG");
  // removed: the windows follow the slab of their own storey, as in 0.2.0
  k.setzeRegel(FENSTER, regeln.filter((r) => !r.darueber));
  assert.ok(fe() <= decke(NAMEN[1]), "ohne die Regel früher");
  assert.deepEqual(k.regeln().geaendert, [FENSTER]);
  // a project file of 0.2.0 with its own rules for the windows (no field darueber) opens and plans as it did
  const alt = erzeugeKern(a, { speichern: false, sprache: "de" });
  const r = alt.projektOeffnen(k.exportProjekt());
  assert.ok(r.geoeffnet);
  assert.deepEqual(alt.zustand.regeln, { [FENSTER]: [{ vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT" }] });
  assert.equal(alt.plan.ende, k.plan.ende);
  assert.ok(anfang(aufgaben(alt.plan, FENSTER, NAMEN[0])) <= decke(NAMEN[1]));
  // a project without own rules gets the default, the rule over storeys included
  k.regelnZuruecksetzen();
  assert.equal(k.plan.ende, ende0);
  assert.ok(fe() > decke(NAMEN[2]));
});

// --- further cases: fallback, two rules on one task, cost groups, the add form, guards ---------------------------

const GLIEDERUNGEN = [["gewerk", false], ["vergabe", true], ["kg", true]];
const vorgaengerVon = (p, v) => { const m = new Map(p.vorgaenge.map((x) => [x.schluessel, x])); return v.links.map((l) => ({ l, q: m.get(l.von) })); };
/** the rules of the windows without the rule over storeys, as the model's own (the plan as before the rule) */
const ohneDarueber = (a, gliederung) => {
  const F = faecher(a, { gliederung });
  return { [FENSTER]: regelnVon({}, F.nach, F.darueber)[FENSTER].filter((r) => !r.darueber) };
};

test("Geschosse darüber: ein Geschoss ohne Fenster (Keller) plant seine Rohinstallation wie ohne die Regel", () => {
  for (const [gliederung, katalog] of GLIEDERUNGEN) {
    const a = haus({ keller: true, lueftung: true, katalog });
    const p = plan(a, { gliederung }), ohne = plan(a, { gliederung, regeln: ohneDarueber(a, gliederung) });
    const o = new Map(ohne.vorgaenge.map((v) => [v.schluessel, v]));
    const ug = p.vorgaenge.filter((v) => v.geschoss === "Untergeschoss");
    assert.ok(ug.some((v) => hat(v, LUEFTUNG)), `${gliederung}: Lüftung im Keller`);
    for (const v of ug) {
      assert.equal(v.tagAnfang, o.get(v.schluessel).tagAnfang, `${gliederung}: ${v.name} beginnt wie ohne die Regel`);
      assert.deepEqual(v.links.map((l) => l.von).sort(), o.get(v.schluessel).links.map((l) => l.von).sort(), `${gliederung}: ${v.name} dieselben Vorgänger`);
    }
    // where there are windows, the services still follow them, and the windows the slab two storeys above
    const lEG = aufgaben(p, LUEFTUNG, NAMEN[0]), fEG = aufgaben(p, FENSTER, NAMEN[0]);
    assert.ok(anfang(fEG) > ende(aufgaben(p, DECKEN, NAMEN[2])), `${gliederung}: Fenster EG nach der Decke über dem 2. OG`);
    assert.ok(anfang(lEG) > ende(fEG), `${gliederung}: Lüftung EG nach den Fenstern`);
  }
});

test("Geschosse darüber: auf der Ziegelhof-Demo plant das Untergeschoss wie ohne die Regel", () => {
  const a = JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8"));
  for (const gliederung of ["vergabe", "gewerk", "kg"]) {
    const p = plan(a, { gliederung }), ohne = plan(a, { gliederung, regeln: ohneDarueber(a, gliederung) });
    const o = new Map(ohne.vorgaenge.map((v) => [v.schluessel, v]));
    const ug = p.vorgaenge.filter((v) => v.geschoss === "Untergeschoss");
    assert.ok(ug.length > 5);
    for (const v of ug) assert.equal(v.tagAnfang, o.get(v.schluessel).tagAnfang, `${gliederung}: ${v.name}`);
  }
});

const KOL = { [FENSTER]: 9, "KG 334": 9 };
const deckenLinks = (p, v) => vorgaengerVon(p, v).filter(({ q }) => hat(q, DECKEN));
const EA = (abstand = 0, mehr = {}) => ({ vor: DECKEN, typ: "EA", abstand, einheit: "AT", ...mehr });
const fingerabdruck = (p) => p.vorgaenge.map((v) => `${v.schluessel} ${v.tagAnfang} ${v.tagEnde} ${v.links.map((l) => `${l.von}${l.typ}${l.abstand}${l.einheit || ""}`).sort()}`).sort().join("\n");

test("Geschosse darüber: die Reihenfolge zweier Regeln ändert den Plan nicht, in jeder Gliederung", () => {
  for (const [gliederung, katalog] of GLIEDERUNGEN) {
    const a = haus({ keller: true, lueftung: true, katalog });
    for (const [x, y] of [[EA(0), EA(5, { darueber: 2 })], [EA(3), { ...EA(0), typ: "AA", darueber: 2 }], [EA(0, { darueber: 2 }), EA(4, { darueber: 1 })]]) {
      const p = plan(a, { gliederung, kolonnen: KOL, regeln: { [FENSTER]: [x, y] } }), q = plan(a, { gliederung, kolonnen: KOL, regeln: { [FENSTER]: [y, x] } });
      assert.equal(fingerabdruck(p), fingerabdruck(q), `${gliederung}: ${JSON.stringify([x, y])}`);
    }
  }
});

test("Geschosse darüber: oben gilt die Regel am selben Ort allein, mit ihrer Art und ihrem Abstand, in jeder Gliederung", () => {
  for (const [gliederung, katalog] of GLIEDERUNGEN) {
    const a = haus({ katalog });
    for (const darueber of [EA(0, { darueber: 2 }), { ...EA(4), typ: "EE", darueber: 2 }, { ...EA(0), typ: "AA", darueber: 2 }]) {
      const p = plan(a, { gliederung, kolonnen: KOL, regeln: { [FENSTER]: [EA(10), darueber] } });
      for (const v of aufgaben(p, FENSTER, NAMEN[2])) {
        const zu = deckenLinks(p, v);
        assert.ok(zu.length && zu.every(({ l }) => l.typ === "EA" && l.abstand === 10), `${gliederung} ${darueber.typ}: ${v.name} EA + 10`);
        assert.ok(v.tagAnfang - ende(zu.map(({ q }) => q)) - 1 >= 10, `${gliederung}: ${v.name} 10 AT nach der Dachdecke`);
      }
      // where the slab two storeys above is found, it is another task: both links stay
      for (const v of aufgaben(p, FENSTER, NAMEN[0])) {
        const zu = deckenLinks(p, v);
        assert.deepEqual([...new Set(zu.map(({ q }) => q.geschoss))].sort(), [NAMEN[0], NAMEN[2]].sort(), `${gliederung}: ${v.name} beide Decken`);
        assert.ok(zu.some(({ q, l }) => q.geschoss === NAMEN[2] && l.typ === darueber.typ), `${gliederung}: ${v.name} mit der Art der Regel über Geschosse`);
      }
    }
  }
});

test("Geschosse darüber: ohne Regel am selben Ort wirkt die Regel über Geschosse oben am selben Ort, mit ihrer Art und ihrem Abstand", () => {
  for (const [gliederung, katalog] of GLIEDERUNGEN) {
    const p = plan(haus({ katalog }), { gliederung, kolonnen: KOL, regeln: { [FENSTER]: [{ ...EA(3), typ: "AA", darueber: 2 }] } });
    for (const v of aufgaben(p, FENSTER, NAMEN[2])) {
      const zu = deckenLinks(p, v);
      assert.ok(zu.length && zu.every(({ q, l }) => q.geschoss === NAMEN[2] && l.typ === "AA" && l.abstand === 3), `${gliederung}: ${v.name} AA + 3 zur Dachdecke`);
    }
  }
});

test("Geschosse darüber: keine Verbindung geht verloren (Betriebsruhe, eigene Dauer)", () => {
  const a = haus();
  const p0 = plan(a);
  const dach = aufgaben(p0, DECKEN, NAMEN[2]).map((v) => v.ende).sort().at(-1);
  const plus = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const kalender = { bundesland: "BE", schliesszeiten: [{ von: plus(dach, 1), bis: plus(dach, 14), name: "Ferien" }] };
  const start = (sz) => anfang(aufgaben(plan(a, { kolonnen: KOL, ...sz }), FENSTER, NAMEN[2]));
  // a closure of two weeks after the roof slab: + 9 AT on the spot binds, + 14 KT over storeys must not replace it
  assert.ok(start({ kalender, regeln: { [FENSTER]: [EA(9), { ...EA(14), einheit: "KT", darueber: 2 }] } })
    >= start({ kalender, regeln: { [FENSTER]: [EA(9)] } }), "Betriebsruhe: nicht früher als mit + 9 AT allein");
  // EA 0 on the spot and EE + 6 over storeys, then the windows take 20 days: they still start after the roof slab
  const v20 = Object.fromEntries(aufgaben(p0, FENSTER, NAMEN[2]).map((v) => [v.schluessel, { dauer: 20 }]));
  assert.ok(start({ aenderungen: v20, regeln: { [FENSTER]: [EA(0), { ...EA(6), typ: "EE", darueber: 2 }] } })
    >= start({ aenderungen: v20, regeln: { [FENSTER]: [EA(0)] } }), "eigene Dauer: nicht vor dem Ende der Dachdecke");
});

test("Geschosse darüber: nach Kostengruppe plant das Ziegelhof-Untergeschoss wie 0.2.0 (Innentüren am Tag 78 und 84)", () => {
  const a = JSON.parse(readFileSync(new URL("../demo/analyse/ziegelhof.json", import.meta.url), "utf8"));
  const p = plan(a, { gliederung: "kg" });
  const t = (ba) => p.vorgaenge.find((v) => v.kg === "344" && v.geschoss === "Untergeschoss" && v.abschnitt.endsWith(ba)).tagAnfang;
  assert.deepEqual([t("BA1"), t("BA2")], [78, 84]);
});

test("Geschosse darüber: nach Kostengruppe wartet das Fensterpaket auf das Paket mit der Decke, das ganze Paket", () => {
  // the demo models file a slab as the floor of the storey above: the slab over the 2. OG lies on the 3. OG, with the
  // roof slab in one cost-group package; a package is one task, so by cost group the windows wait for the roof slab too
  const a = haus({ geschosse: 4, boden: true, katalog: true });
  const decken = (p) => {
    const out = new Set();
    for (const v of aufgaben(p, FENSTER, NAMEN[0])) for (const { q } of deckenLinks(p, v)) q.elemente.forEach((e) => out.add(e.slice(0, 3)));
    return [...out].sort();
  };
  assert.deepEqual(decken(plan(a, { gliederung: "vergabe" })), ["D-0", "D-2"], "nach Vergabeeinheit: die eigene Decke und die über dem 2. OG");
  assert.deepEqual(decken(plan(a, { gliederung: "kg" })), ["D-2", "D-3"], "nach Kostengruppe: das Paket des 3. OG (Decke über dem 2. OG und Dachdecke)");
});

test("Geschosse darüber: höchstens im obersten Geschoss, auch wenn das Fensterpaket nicht auf die Kolonne wartet", () => {
  for (const [gliederung, katalog] of GLIEDERUNGEN) {
    const p = plan(haus({ katalog }), { gliederung, kolonnen: { [FENSTER]: 9, "KG 334": 9 } });
    const oben = new Set(aufgaben(p, DECKEN, NAMEN[2]).map((v) => v.schluessel));
    for (const v of aufgaben(p, FENSTER, NAMEN[1])) assert.ok(v.links.some((l) => oben.has(l.von)), `${gliederung}: ${v.name} → oberste Decke`);
  }
});

test("Geschosse darüber: ein Fenster auf einem unbekannten Geschoss sucht keine Decke in den bekannten", () => {
  const a = haus({ geschossVon: (g, id) => (id === "F-1-0" ? "unbekannt" : g) });
  const p = plan(a);
  const v = aufgaben(p, FENSTER, "unbekannt");
  assert.equal(v.length, 1);
  assert.ok(vorgaengerVon(p, v[0]).every(({ q }) => !hat(q, DECKEN)), "keine Decke eines anderen Geschosses");
});

test("Geschosse darüber: eine gelöschte Regel über Geschosse lässt sich wieder anlegen, ein Doppel nicht", () => {
  const k = erzeugeKern(haus(), { speichern: false, sprache: "de" });
  const regeln = k.regeln().regeln[FENSTER];
  k.setzeRegel(FENSTER, regeln.filter((r) => !r.darueber));
  k.setzeRegel(FENSTER, [...k.regeln().regeln[FENSTER], { vor: DECKEN, typ: "EA", abstand: 0, einheit: "AT", darueber: 2 }]);
  assert.deepEqual(k.regeln().regeln[FENSTER], regeln, "wieder wie die Vorgabe");
  // two rules with the same predecessor and the same storeys above: refused with a reason
  assert.throws(() => k.setzeRegel(FENSTER, [...regeln, { vor: DECKEN, darueber: 2 }]), /gibt es schon/);
  assert.throws(() => k.setzeRegel(FENSTER, [...regeln, { vor: DECKEN }]), /gibt es schon/);
  // two storey rules with different storeys above may stand side by side
  k.setzeRegel(FENSTER, [...regeln, { vor: DECKEN, darueber: 1 }]);
  assert.equal(k.regeln().regeln[FENSTER].filter((r) => r.vor === DECKEN).length, 3);
});

test("Geschosse darüber: eine von 0.2.0 wieder gespeicherte Datei lässt sich bearbeiten", () => {
  const k = erzeugeKern(haus(), { speichern: false, sprache: "de" });
  // 0.2.0 drops darueber on saving: [Decken, Decken + 2, Decken + 3 EA 3] becomes three same-spot rules, two equal
  const datei = JSON.parse(k.exportProjekt());
  datei.zustand.regeln = { [FENSTER]: [EA(0), EA(0), EA(3)] };
  const k2 = erzeugeKern(haus(), { speichern: false, sprache: "de" });
  assert.ok(k2.projektOeffnen(JSON.stringify(datei), { trotzdem: true }).geoeffnet);
  assert.deepEqual(k2.regeln().regeln[FENSTER], [EA(0), EA(3)], "gleiche Regeln werden beim Lesen eine");
  // two rules with the same predecessor that differ in their lag: edit and delete work, a further double does not
  const l = k2.regeln().regeln[FENSTER];
  k2.setzeRegel(FENSTER, [EA(1), l[1]]);
  assert.deepEqual(k2.regeln().regeln[FENSTER], [EA(1), EA(3)]);
  assert.throws(() => k2.setzeRegel(FENSTER, [EA(1), EA(3), EA(5)]), /gibt es schon/, "ein weiteres Doppel nicht");
  k2.setzeRegel(FENSTER, [EA(1)]);
  assert.deepEqual(k2.regeln().regeln[FENSTER], [EA(1)]);
});
