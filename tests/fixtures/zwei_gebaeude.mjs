// A small hand-made analysis (bauablauf-analyse/1) with two buildings, for tests of what holds per building:
// section options, planning and sections. Not taken from a model; the numbers are only plausible.
//
//   "Haus Nord": 30 × 12 m, options 1, 2 and 3 sections (cuts along x), recommended 2
//   "Haus Süd":  20 × 12 m, 40 m east and 30 m south of it (x 40–60, y −30 to −18), options 2 and 3 sections only
//                (no option with one section, so a variation with at most one section has none for it), recommended 2
//
// The buildings lie apart in x and in y, so a cut or line measured against the other building lands elsewhere.
//
// Both have an Erdgeschoss (0 m) and an Obergeschoss (3,3 m). Every 5 m strip of a storey has a slab, a wall,
// a screed and a coat of paint; the Erdgeschoss a base slab instead of a slab below. Each call returns a new object.

const GEWERKE = [
  ["Gründung", "Rohbau"], ["Rohbau Wände und Stützen", "Rohbau"], ["Rohbau Decken", "Rohbau"],
  ["Estrich", "Innenausbau"], ["Maler", "Innenausbau"],
];
const GESCHOSSE = [["Erdgeschoss", 0], ["Obergeschoss", 3.3]];
const linear = (k, schnitte) => ({ id: String(k), art: "linear", k, achse: "x", schnitte, geschnitten: 0, geschnitten_je_geschoss: 0 });

function haus(name, kurz, x0, y0, laenge, optionen) {
  const breite = 12, elemente = [];
  const el = (id, klasse, typ, gewerk, kg, geschoss, hoehe, min, max, menge, einheit) =>
    elemente.push({ id: `${kurz}-${id}`, klasse, typ, name: `${gewerk} ${id}`, gebaeude: name, geschoss, hoehe, min, max, menge, einheit, gewerk, kg });
  for (const [geschoss, h] of GESCHOSSE) for (let x = x0; x < x0 + laenge; x += 5) {
    const s = `${geschoss.slice(0, 2)}-${x - x0}`, x1 = x + 5;
    if (h === 0) el(`BP-${s}`, "IfcSlab", "BASESLAB", "Gründung", "322", geschoss, h, [x, y0, -0.3], [x1, y0 + breite, 0], 18, "m³");
    el(`W-${s}`, "IfcWall", "STANDARD", "Rohbau Wände und Stützen", "331", geschoss, h, [x, y0, h], [x1, y0 + 0.25, h + 3], 3.75, "m³");
    el(`D-${s}`, "IfcSlab", "FLOOR", "Rohbau Decken", "351", geschoss, h, [x, y0, h + 3], [x1, y0 + breite, h + 3.3], 18, "m³");
    el(`E-${s}`, "IfcCovering", "FLOORING", "Estrich", "352", geschoss, h, [x, y0, h], [x1, y0 + breite, h + 0.065], 60, "m²");
    el(`M-${s}`, "IfcCovering", "CLADDING", "Maler", "345", geschoss, h, [x, y0 + 0.25, h], [x1, y0 + 0.26, h + 3], 15, "m²");
  }
  return {
    gebaeude: { gebaeude: name, flaeche: laenge * breite, min: [x0, y0, -0.3], max: [x0 + laenge, y0 + breite, 6.6], optionen, empfohlen: "2" },
    geschosse: GESCHOSSE.map(([g, hoehe]) => ({ gebaeude: name, name: g, hoehe })),
    elemente,
  };
}

export function zweiGebaeude() {
  const nord = haus("Haus Nord", "N", 0, 0, 30, [linear(1, []), linear(2, [15]), linear(3, [10, 20])]);
  const sued = haus("Haus Süd", "S", 40, -30, 20, [linear(2, [50]), linear(3, [47, 54])]);
  return {
    format: "bauablauf-analyse/1", projekt: "Zwei Häuser (Testdaten)",
    gewerke: GEWERKE.map(([name, gruppe]) => ({ name, gruppe })),
    gebaeude: [nord.gebaeude, sued.gebaeude],
    geschosse: [...nord.geschosse, ...sued.geschosse],
    elemente: [...nord.elemente, ...sued.elemente],
  };
}
