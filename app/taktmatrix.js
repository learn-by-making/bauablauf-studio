// Bauablauf-Studio — the takt plan as a box matrix (Taktplan), computed without a DOM.
//
//   taktOrte(plan)                  → the takt areas (Taktbereiche), in the order of the line-of-balance chart
//   taktmatrix(plan, wochen, tagBei) → { orte, wochen, zellen }: per takt area and week the tasks at work there
//
// A takt area (Taktbereich) is one building · storey · construction section, where the trades follow
// each other. Rows are takt areas (the first is drawn at the bottom), columns the weeks of the crew load
// (kern.auslastung.wochen: { von } = the Monday), a cell holds the tasks working there in that week with
// their share of the week's working days; a task that ends (or starts) in the middle of a week counts in
// it. Tasks without elements (site set-up, scaffold, cleaning) have no takt area, as in the line-of-balance
// chart. tagBei(iso) = the working day of a date (kern.tagBei).
//
// GPL-3.0-or-later, part of bauablauf-4d.

const ortSchluessel = (v) => `${v.gebaeude}|${v.geschossIndex}|${v.abschnitt}`;
const baNummer = (a) => parseInt(String(a).split(" BA").pop(), 10);

/** the takt areas of a plan: [{ schluessel, gebaeude, geschoss, geschossIndex, abschnitt }]; buildings in reverse
 *  alphabetical order, then storeys upwards, then sections; the first is the bottom row */
export function taktOrte(plan) {
  const orte = [...new Map(plan.vorgaenge.filter((v) => !v.zusatz).map((v) => [ortSchluessel(v), v])).values()]
    .sort((a, b) => b.gebaeude.localeCompare(a.gebaeude) || a.geschossIndex - b.geschossIndex || baNummer(a.abschnitt) - baNummer(b.abschnitt));
  return orte.map((v) => ({ schluessel: ortSchluessel(v), gebaeude: v.gebaeude, geschoss: v.geschoss, geschossIndex: v.geschossIndex, abschnitt: v.abschnitt }));
}

const plusTage = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/**
 * The box matrix. wochen = [{ von: "YYYY-MM-DD" (Monday) }]. → { orte, wochen: [{ von, a, b }] (working days
 * a…b of the week, b < a for a week without one), zellen: zellen[ort][woche] = [{ vorgang, anteil }] (share of the
 * week's working days, 0…1), the tasks by start, then name }
 */
export function taktmatrix(plan, wochen, tagBei) {
  const orte = taktOrte(plan), index = new Map(orte.map((o, i) => [o.schluessel, i]));
  const W = wochen.map((w) => ({ von: w.von, a: tagBei(w.von), b: tagBei(plusTage(w.von, 7)) - 1 }));
  const zellen = orte.map(() => W.map(() => []));
  const liste = plan.vorgaenge.filter((v) => !v.zusatz).sort((x, y) => x.tagAnfang - y.tagAnfang || x.name.localeCompare(y.name));
  for (const v of liste) {
    const i = index.get(ortSchluessel(v));
    W.forEach((w, j) => {
      const tage = Math.min(v.tagEnde, w.b) - Math.max(v.tagAnfang, w.a) + 1;
      if (tage > 0) zellen[i][j].push({ vorgang: v, anteil: Math.min(1, tage / (w.b - w.a + 1)) });
    });
  }
  return { orte, wochen: W, zellen };
}
