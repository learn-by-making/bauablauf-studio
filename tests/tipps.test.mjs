// Tipps: jede Station und jeder Baustein hat einen Tipp in beiden Sprachen; der Tipp hängt an
// Station und Baustein, nicht am Ort im Layout. Dazu die Regeln für das Fenster beim ersten Besuch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXTE } from "../app/texte.js";
import { BAUSTEINE, STANDARD, PRAESENTATION, zusammensetzen, festeBausteine, seiteIn, eintrag } from "../app/layout-beschreibungen.js";
import { STATIONEN, OHNE_TIPP, KURZ_MAX, MEHR, tippKatalog, tippAm, tippAbdeckung, verwaisteTipps, erstbesuchTipp } from "../app/tipps.js";

test("Abdeckung: jede Station und jeder Baustein hat einen Tipp, in DE und EN", () => {
  for (const sprache of ["de", "en"]) assert.deepEqual(tippAbdeckung(TEXTE[sprache]), [], sprache);
  for (const id of STATIONEN) assert.ok(tippAm(`station:${id}`), id);
  for (const id of Object.keys(BAUSTEINE)) assert.ok(tippAm(`baustein:${id}`) || OHNE_TIPP[id], id);
  for (const id of Object.keys(OHNE_TIPP)) assert.ok(BAUSTEINE[id], `OHNE_TIPP nennt ${id}, den es nicht gibt`);
});

test("Längen: kurz ≤ 80 Zeichen, lang 2–4 Sätze", () => {
  for (const sprache of ["de", "en"]) for (const x of tippKatalog()) {
    assert.ok(TEXTE[sprache][x.kurz].length <= KURZ_MAX, `${sprache} ${x.ziel}`);
    if (!x.lang) continue;
    const saetze = TEXTE[sprache][x.lang].split(/[.!?](?:\s|$)/).filter((z) => z.trim()).length;
    assert.ok(saetze >= 2 && saetze <= 4, `${sprache} ${x.ziel}: ${saetze} Sätze`);
  }
});

test("Keine verwaisten Tipps; „mehr“ zeigt auf einen Abschnitt der Anleitung", () => {
  for (const sprache of ["de", "en"]) assert.deepEqual(verwaisteTipps(TEXTE[sprache]), [], sprache);
  for (const [station, ziel] of Object.entries(MEHR)) {
    assert.ok(STATIONEN.includes(station), station);
    const nr = ziel.replace("hilfe-", "");
    for (const sprache of ["de", "en"]) assert.ok(TEXTE[sprache].hilfe.includes(`<h4>${nr} ·`), `${sprache} ${ziel}`);
  }
});

test("Standard und Präsentationsmodus: alles, was sie zeigen, hat einen Tipp", () => {
  for (const belegung of [STANDARD, PRAESENTATION]) {
    const b = zusammensetzen(belegung).beschreibung;
    const da = [...festeBausteine(b), ...b.stationen.liste.flatMap((s) => { const x = seiteIn(b, s); return [...x.haupt, ...(x.seite || [])].map((e) => eintrag(e).b); })];
    for (const id of da) if (BAUSTEINE[id]) assert.ok(tippAm(`baustein:${id}`) || OHNE_TIPP[id], `${belegung.rahmen}: ${id}`);
    for (const s of b.stationen.liste) assert.ok(tippAm(`station:${s}`), s);
  }
});

test("Erster Besuch: einmal, nicht bei „Tipps aus“, nicht zwei auf einmal", () => {
  assert.equal(erstbesuchTipp("terminplan").ziel, "station:terminplan");
  assert.equal(erstbesuchTipp("terminplan", { gesehen: ["terminplan"] }), null);
  assert.equal(erstbesuchTipp("terminplan", { aus: true }), null);
  assert.equal(erstbesuchTipp("terminplan", { offen: "mengen" }), null);
  assert.equal(erstbesuchTipp("gibtsnicht"), null);
});
