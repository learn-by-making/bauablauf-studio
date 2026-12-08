// The table like a spreadsheet: reading numbers, dates and tab-separated text from Excel,
// pasting into cells (one undo step), fill-down, bulk edit, own columns, CSV export.
//   node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zahlLesen, datumLesen, tabelleLesen, tabelleSchreiben, datumKurz, datumLang } from "../app/tabelle.js";
import { erzeugeKern } from "../app/kern.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = (opt = {}) => erzeugeKern(analyse, { speichern: false, ...opt });

test("Zahlen und Daten, wie man sie tippt", () => {
  assert.equal(zahlLesen("1.006,5"), 1006.5);
  assert.equal(zahlLesen("1,006.5", "en"), 1006.5);
  assert.equal(zahlLesen("640,5"), 640.5);
  assert.equal(zahlLesen("1.006"), 1006);
  assert.equal(zahlLesen("1.5", "en"), 1.5);
  assert.equal(zahlLesen("63 %"), 63);
  assert.equal(zahlLesen("640 m²"), 640);
  assert.ok(Number.isNaN(zahlLesen("abc")));
  assert.equal(datumLesen("2027-04-12"), "2027-04-12");
  assert.equal(datumLesen("12.04.2027"), "2027-04-12");
  assert.equal(datumLesen("1.4.27"), "2027-04-01");
  assert.equal(datumLesen("12/04/2027"), "2027-04-12");
  assert.equal(datumLesen("2027-04-12T08:00:00"), "2027-04-12");
  assert.equal(datumLesen("46489"), "2027-04-12");           // Excel day number
  assert.equal(datumLesen(""), null);
  assert.equal(datumLesen("31.02.2027"), undefined);
  assert.equal(datumLesen("morgen"), undefined);
});

test("Tabulator-Text aus Excel lesen und schreiben (mit Anführungszeichen)", () => {
  assert.deepEqual(tabelleLesen("a\tb\r\n1\t2\r\n"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(tabelleLesen('"x\ty"\t"zwei\nZeilen"\t"sagt ""ja"""\n3'), [["x\ty", "zwei\nZeilen", 'sagt "ja"'], ["3"]]);
  assert.deepEqual(tabelleLesen("﻿Nr;Name\n1;A"), [["Nr", "Name"], ["1", "A"]]);   // CSV, separator found
  assert.deepEqual(tabelleLesen("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
  const m = [["a\tb", 'c"d', "e"], ["1", "", "3"]];
  assert.deepEqual(tabelleLesen(tabelleSchreiben(m, "\t"), "\t"), m);
  assert.equal(tabelleSchreiben([["x;y", "z"]], ";"), '"x;y";z');
});

test("Einfügen: Block aus Excel in Dauer, Vorgänger, Ist-Daten und eigene Spalte, ein Schritt", () => {
  const k = neuerKern();
  const id = k.feldAnlegen({ name: "Bemerkung", typ: "text" });
  const zeilen = k.plan.vorgaenge.slice(4, 8).map((v) => v.schluessel);
  const [a, b] = zeilen;
  const nr = (s) => +k.plan.vorgaenge.find((v) => v.schluessel === s).id.slice(1);   // numbering without a table: ID
  const text = `7\t${nr(a)}EA+2\t\tAbnahme\n9\t\t25\tfertig?\n`;
  const r = k.zellenEinfuegen({ zeilen: zeilen.slice(1), spalten: ["dauer", "vor", "abg", `f:${id}`], text });
  assert.equal(r.fehler.length, 0, JSON.stringify(r.fehler));
  assert.equal(r.gesetzt, 8);
  const v1 = k.plan.vorgaenge.find((v) => v.schluessel === b), v2 = k.plan.vorgaenge.find((v) => v.schluessel === zeilen[2]);
  assert.equal(v1.dauer, 7);
  assert.deepEqual(k.zustand.aenderungen[b].vor, [{ von: a, typ: "EA", abstand: 2 }]);
  assert.equal(v2.dauer, 9);
  assert.equal(v2.fortschritt, 25);
  assert.equal(k.zustand.feldwerte[b][id], "Abnahme");
  assert.equal(k.verlauf.rueckgaengig, 2);              // the new column + one paste
  k.rueckgaengig();
  assert.deepEqual(k.zustand.aenderungen, {});
  assert.deepEqual(k.zustand.ist, {});
  assert.deepEqual(k.zustand.feldwerte, {});
});

test("Einfügen: Fehler je Zelle, berechnete Spalten übersprungen, ein Wert füllt die Auswahl", () => {
  const k = neuerKern();
  const zeilen = k.plan.vorgaenge.slice(0, 3).map((v) => v.schluessel);
  const r = k.zellenEinfuegen({ zeilen, spalten: ["dauer", "ende"], text: "abc\t01.01.2030\n4\t" });
  assert.equal(r.gesetzt, 1);
  assert.equal(r.uebersprungen, 2);
  assert.equal(r.fehler.length, 1);
  assert.match(r.fehler[0].meldung, /keine Zahl/);
  const s = k.zellenEinfuegen({ zeilen, spalten: ["dauer"], text: "6" });
  assert.equal(s.gesetzt, 3);
  assert.ok(k.plan.vorgaenge.slice(0, 3).every((v) => v.dauer === 6));
  // a cycle takes the whole paste back
  const [a, b] = zeilen;
  const nr = (x) => +k.plan.vorgaenge.find((v) => v.schluessel === x).id.slice(1);
  const c = k.zellenEinfuegen({ zeilen: [a], spalten: ["vor"], text: String(nr(b)) });
  assert.equal(c.zurueckgenommen, true);
});

test("Kopieren, nach unten ausfüllen, gemeinsam ändern, leeren", () => {
  const k = neuerKern({ sprache: "de" });
  k.gemeinsam(() => { for (const e of k.zusatz()) k.setzeZusatz(e.id, { aus: true }); });  // dates as before the Zusatzvorgänge
  const zeilen = k.plan.vorgaenge.slice(0, 4).map((v) => v.schluessel);
  k.aendereVorgang(zeilen[0], { dauer: 11 });
  const tsv = k.zellenText(zeilen.slice(0, 2), ["id", "dauer", "anfang"], undefined, { kopf: true });
  const zellen = tabelleLesen(tsv, "\t");
  assert.deepEqual(zellen[0], ["ID", "Dauer", "Anfang"]);
  assert.deepEqual(zellen[1], ["V001", "11", "01.03.2027"]);
  const r = k.ausfuellen(zeilen, ["dauer"]);
  assert.equal(r.gesetzt, 3);
  assert.ok(k.plan.vorgaenge.slice(0, 4).every((v) => v.dauer === 11));
  k.gemeinsamSetzen(zeilen, "abg", "30");
  assert.ok(zeilen.every((s) => k.zustand.ist[s].prozent === 30));
  k.zellenLeeren(zeilen, ["abg", "dauer"]);
  assert.ok(zeilen.every((s) => !k.zustand.ist[s].prozent && k.zustand.ist[s].anfang));   // still started
  k.zellenLeeren(zeilen, ["istAnfang"]);
  assert.deepEqual(k.zustand.ist, {});
  assert.ok(k.plan.vorgaenge.slice(0, 4).every((v) => v.dauer === v.dauerBerechnet));
});

test("Eigene Spalten: Zahl, Datum, Auswahl mit Prüfung", () => {
  const k = neuerKern();
  const s = k.plan.vorgaenge[0].schluessel;
  const zahl = k.feldAnlegen({ name: "Vergabeeinheit", typ: "zahl" });
  const datum = k.feldAnlegen({ name: "Abnahme", typ: "datum" });
  const wahl = k.feldAnlegen({ name: "NU", typ: "auswahl", optionen: ["Müller", "Schmidt"] });
  k.zelleSetzen(s, `f:${zahl}`, "1.234,5");
  k.zelleSetzen(s, `f:${datum}`, "3.5.27");
  k.zelleSetzen(s, `f:${wahl}`, "müller");
  assert.deepEqual(k.zustand.feldwerte[s], { [zahl]: 1234.5, [datum]: "2027-05-03", [wahl]: "Müller" });
  assert.throws(() => k.zelleSetzen(s, `f:${wahl}`, "Meier"), /keine Auswahl/);
  assert.throws(() => k.zelleSetzen(s, `f:${datum}`, "bald"), /kein Datum/);
  assert.throws(() => k.zelleSetzen(s, "puffer", "3"), /berechnet/);
  k.feldAendern(wahl, { optionen: "Schmidt" });            // a choice that is gone is removed
  assert.equal(k.zustand.feldwerte[s][wahl], undefined);
  k.feldLoeschen(zahl);
  assert.deepEqual(Object.keys(k.zustand.feldwerte[s]), [datum]);
  assert.ok(k.spalten().some((x) => x.id === `f:${datum}`));
  assert.ok(!k.spalten().some((x) => x.id === `f:${zahl}`));
});

test("Spaltensätze und CSV-Export für Excel", () => {
  const k = neuerKern({ sprache: "de" });
  assert.deepEqual(Object.keys(k.spaltensaetze()), ["standard", "sollist", "kosten"]);
  k.spaltensatzWaehlen("sollist");
  assert.equal(k.tabelle.spalten[1], "ampel");
  k.setzeSpalten(["nr", "id", "name", "dauer"]);
  k.spaltensatzMerken("Kurz");
  assert.throws(() => k.spaltensatzMerken("standard"));
  assert.deepEqual(k.spaltensaetze().Kurz, ["nr", "id", "name", "dauer"]);
  k.spaltensatzLoeschen("Kurz");
  assert.equal(k.tabelle.satz, "standard");
  const v = k.plan.vorgaenge[0];
  const csv = k.tabelleCsv({ zeilen: [{ art: "summe", name: "Projekt", nr: 0, tagAnfang: 0, tagEnde: 9 }, { art: "vorgang", schluessel: v.schluessel }],
    spalten: ["nr", "id", "name", "dauer"] });
  assert.ok(csv.startsWith("﻿Nr.;ID;Vorgangsname;Dauer\r\n"));
  assert.match(csv, /0;;Projekt;10 T\r\n/);
  assert.match(csv, new RegExp(`1;V001;${v.name};${v.dauer}\\r\\n`));
  // more columns from other modules (e.g. costs)
  k.spalteRegistrieren({ id: "kosten", titel: () => "Kosten", art: "zahl", wert: () => 1, text: () => "1 €" });
  assert.ok(k.spalte("kosten"));
});

test("the two date formats of the app, German and English (the one place for screen dates)", () => {
  const de = { kern: { locale: () => "de-DE" } }, en = { kern: { locale: () => "en-GB" } };
  assert.equal(datumKurz(de, "2027-04-09"), "09.04.27");
  assert.equal(datumKurz(en, "2027-04-09"), "09/04/27");
  assert.equal(datumLang(de, "2027-04-09"), "09.04.2027");
  assert.equal(datumLang(en, "2027-04-09"), "09/04/2027");
  // the day of the date, whatever the time zone of the machine; empty stays empty
  assert.equal(datumLang(de, "2027-01-01"), "01.01.2027");
  assert.equal(datumKurz(de, ""), "");
  assert.equal(datumLang(en, null), "");
  // the core uses the long format in its messages
  const k = neuerKern({ sprache: "de" });
  const v = k.plan.vorgaenge[0];
  assert.throws(() => k.setzeIst(v.schluessel, { anfang: "2020-01-02" }), { message: `02.01.2020 liegt vor dem Baubeginn ${datumLang({ kern: k }, k.zustand.start)}.` });
});
