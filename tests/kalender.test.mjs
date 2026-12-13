// Engine: working calendar (public holidays per state, Easter, closures) and output rates.
//   node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ostersonntag, feiertage, erzeugeKalender, planen, msProjectXml, datumZuArbeitstag, arbeitstagZuDatum,
         leistungswert, leistungen, LEISTUNG } from "../app/engine.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const daten = (land, jahr = 2027) => feiertage(jahr, land).map((f) => f.datum);

test("Ostersonntag", () => {
  assert.equal(ostersonntag(2024), "2024-03-31");
  assert.equal(ostersonntag(2025), "2025-04-20");
  assert.equal(ostersonntag(2026), "2026-04-05");
  assert.equal(ostersonntag(2027), "2027-03-28");
  assert.equal(ostersonntag(2028), "2028-04-16");
  assert.equal(ostersonntag(2038), "2038-04-25");
});

test("Feiertage 2027: bundesweit in jedem Land", () => {
  const bund = ["2027-01-01", "2027-03-26", "2027-03-29", "2027-05-01", "2027-05-06", "2027-05-17", "2027-10-03", "2027-12-25", "2027-12-26"];
  for (const land of ["BW", "BY", "BE", "BB", "HB", "HH", "HE", "MV", "NI", "NW", "RP", "SL", "SN", "ST", "SH", "TH"]) {
    for (const d of bund) assert.ok(daten(land).includes(d), `${land} ${d}`);
  }
});

test("Feiertage 2027: Landesfeiertage", () => {
  assert.deepEqual(daten("BE"), ["2027-01-01", "2027-03-08", "2027-03-26", "2027-03-29", "2027-05-01", "2027-05-06", "2027-05-17",
    "2027-10-03", "2027-12-25", "2027-12-26"]);
  const hat = (land, d) => daten(land).includes(d);
  // Heilige Drei Könige
  for (const l of ["BW", "BY", "ST"]) assert.ok(hat(l, "2027-01-06"), l);
  assert.ok(!hat("BE", "2027-01-06"));
  // Frauentag: Berlin and (since 2023) Mecklenburg-Vorpommern
  assert.ok(hat("MV", "2027-03-08")); assert.ok(!hat("BB", "2027-03-08"));
  // Fronleichnam = Easter + 60 = 27 May 2027
  for (const l of ["BW", "BY", "HE", "NW", "RP", "SL"]) assert.ok(hat(l, "2027-05-27"), l);
  for (const l of ["BE", "SN", "TH", "NI"]) assert.ok(!hat(l, "2027-05-27"), l);
  // Mariä Himmelfahrt
  assert.ok(hat("BY", "2027-08-15") && hat("SL", "2027-08-15") && !hat("BW", "2027-08-15"));
  // Weltkindertag in Thüringen
  assert.ok(hat("TH", "2027-09-20") && !hat("SN", "2027-09-20"));
  // Reformationstag
  for (const l of ["BB", "MV", "SN", "ST", "TH", "HB", "HH", "NI", "SH"]) assert.ok(hat(l, "2027-10-31"), l);
  for (const l of ["BE", "BY", "NW"]) assert.ok(!hat(l, "2027-10-31"), l);
  // Allerheiligen
  for (const l of ["BW", "BY", "NW", "RP", "SL"]) assert.ok(hat(l, "2027-11-01"), l);
  // Buß- und Bettag: Wednesday before 23 November
  assert.ok(hat("SN", "2027-11-17") && !hat("BE", "2027-11-17"));
  assert.ok(feiertage(2026, "SN").some((f) => f.datum === "2026-11-18"));
  // no state: no holidays
  assert.deepEqual(feiertage(2027, ""), []);
});

test("Kalender: Arbeitstage, Schließzeiten, Umrechnung", () => {
  const k = erzeugeKalender({ bundesland: "BE", schliesszeiten: [{ von: "2027-12-24", bis: "2028-01-01", name: "Weihnachten" }] });
  assert.equal(k.istArbeitstag("2027-03-26"), false);   // Karfreitag
  assert.equal(k.istArbeitstag("2027-03-25"), true);
  assert.equal(k.istArbeitstag("2027-03-27"), false);   // Saturday
  assert.equal(k.frei("2027-12-27"), "Weihnachten");
  assert.equal(k.frei("2027-03-29"), "Ostermontag");
  assert.equal(k.istArbeitstag("2028-01-03"), true);
  // working day 0 is the first working day on or after the start; days off are skipped
  assert.equal(k.zuDatum("2027-03-25", 0), "2027-03-25");
  assert.equal(k.zuDatum("2027-03-25", 1), "2027-03-30");  // Fri holiday, weekend, Mon holiday
  assert.equal(k.zuTag("2027-03-25", "2027-03-30"), 1);
  assert.equal(k.zuTag("2027-03-25", "2027-03-27"), 1);    // a day off counts as the next working day
  assert.equal(k.zuDatum("2027-12-23", 1), "2028-01-03");
  // the exported helpers take settings as well
  assert.equal(arbeitstagZuDatum("2027-03-01", 5, { bundesland: "" }), "2027-03-08");
  assert.equal(arbeitstagZuDatum("2027-03-01", 5, { bundesland: "BE" }), "2027-03-09");  // Frauentag
  assert.equal(datumZuArbeitstag("2027-03-01", "2027-03-09", { bundesland: "BE" }), 5);
});

test("Eichenhain: nur Mo–Fr wie bisher, Berlin verschiebt das Ende", () => {
  const moFr = planen(analyse, { start: "2027-03-01", kalender: { bundesland: "" }, zusatz: [] });   // without Zusatzvorgänge
  assert.equal(moFr.ende, "2028-01-26");   // with the fit-out rates as termine.py and the drying gaps; before them 2027-09-06
  assert.equal(moFr.wochen, 48);
  const be = planen(analyse, { start: "2027-03-01", zusatz: [] });   // default: Berlin
  assert.equal(be.kalender.bundesland, "BE");
  assert.equal(be.arbeitstage, moFr.arbeitstage);        // same work, more calendar days
  assert.equal(be.ende, "2028-02-02");
  assert.equal(be.wochen, 49);
  // a closure over the summer moves the end by its working days
  const ferien = planen(analyse, { start: "2027-03-01", kalender: { bundesland: "BE", schliesszeiten: [{ von: "2027-08-02", bis: "2027-08-13" }] }, zusatz: [] });
  assert.equal(ferien.ende, "2028-02-16");
});

test("Ein Vorgang über Ostern wird im Kalender länger", () => {
  const k = erzeugeKalender({ bundesland: "BE" }), k0 = erzeugeKalender({ bundesland: "" });
  const kalendertage = (start, ende) => (new Date(ende) - new Date(start)) / 864e5 + 1;
  // 5 working days from Wednesday 24 March 2027: Good Friday and Easter Monday are not worked
  assert.equal(k0.zuDatum("2027-03-24", 4), "2027-03-30");
  assert.equal(k.zuDatum("2027-03-24", 4), "2027-04-01");
  assert.equal(kalendertage("2027-03-24", k.zuDatum("2027-03-24", 4)) - kalendertage("2027-03-24", k0.zuDatum("2027-03-24", 4)), 2);
  // in the Eichenhain plan: Rohbau Decken EG (8 working days from 23 March) ends on Monday 5 April
  // instead of Thursday 1 April — two days off cost four calendar days, a weekend comes between
  const be = planen(analyse, { start: "2027-03-01", zusatz: [] });
  const v = be.vorgaenge.find((x) => x.start < "2027-03-26" && x.ende > "2027-03-29");
  assert.ok(v, "a task spans Easter");
  assert.equal(`${v.gewerk} ${v.start} ${v.ende} ${v.dauer}`, "Rohbau Decken 2027-03-23 2027-04-05 8");
  assert.equal(k0.zuDatum(v.start, v.dauer - 1), "2027-04-01");
});

test("MS Project XML: Kalender mit Feiertagen als Ausnahmen", () => {
  const xml = msProjectXml(planen(analyse, { start: "2027-03-01" }));
  assert.match(xml, /<CalendarUID>1<\/CalendarUID>/);
  assert.match(xml, /<Calendars><Calendar><UID>1<\/UID>/);
  assert.match(xml, /<FromDate>2027-03-26T00:00:00<\/FromDate>/);   // Karfreitag
  assert.match(xml, /<FromDate>2027-03-08T00:00:00<\/FromDate>/);   // Frauentag (Berlin)
  assert.ok(xml.indexOf("<Calendars>") < xml.indexOf("<Tasks>"));
  const moFr = msProjectXml(planen(analyse, { start: "2027-03-01", kalender: { bundesland: "" } }));
  assert.doesNotMatch(moFr, /<DayType>0<\/DayType>/);
});

test("Leistungswerte: höhere Leistung, kürzere Dauer", () => {
  assert.equal(leistungswert(leistungen(), "Trockenbau", "m²"), LEISTUNG.Trockenbau["m²"]);
  assert.equal(leistungswert(leistungen({ Trockenbau: { "m²": 90 } }), "Trockenbau", "m²"), 90);
  assert.equal(leistungswert(leistungen({ Trockenbau: { "m²": 90 } }), "Estrich", "m²"), LEISTUNG.Estrich["m²"]);
  const vorher = planen(analyse, { start: "2027-03-01" });
  const nachher = planen(analyse, { start: "2027-03-01", leistung: { Trockenbau: { "m²": 90 } } });
  const tb = (p) => p.vorgaenge.filter((v) => v.gewerk === "Trockenbau").reduce((s, v) => s + v.dauer, 0);
  assert.ok(tb(nachher) < tb(vorher), `${tb(nachher)} < ${tb(vorher)}`);
  // a unit without its own rate falls back to the trade's St rate, then to 10
  assert.equal(leistungswert(leistungen(), "Innentüren", "m²"), LEISTUNG.Innentüren.St);
  assert.equal(leistungswert(leistungen(), "unbekannt", "m"), 10);
});
