// erzeugt aus bauablauf/gewerke.py von scripts/gewerke_js.py, nicht von Hand ändern
//
// The work steps (Arbeitsstufen) in the order of work on one storey: name, group (Rohbau, Hülle, TGA,
// Innenausbau), predecessors on the same section and storey, trade colour. The 17 trades of today
// (gewerk: true) also carry their output rate per unit (leistung) and, where it differs, their
// predecessors in the plan by trade (nachGewerk). darueber: predecessors on a storey above, {step: n storeys}
// in the same section, at most the highest storey of the section that has that step (both plans).

export const GRUPPEN = ["Rohbau", "Hülle", "TGA", "Innenausbau"];

export const STUFEN = [
  {"name": "Erdarbeiten", "gruppe": "Rohbau", "nach": [], "farbe": "#664444"},
  {"name": "Gründung", "gruppe": "Rohbau", "nach": ["Erdarbeiten"], "farbe": "#2a78d6", "gewerk": true, "leistung": {"m³": 40}, "nachGewerk": []},
  {"name": "Rohbau Wände und Stützen", "gruppe": "Rohbau", "nach": ["Gründung"], "farbe": "#eb6834", "gewerk": true, "leistung": {"m²": 30, "m³": 4, "St": 6}},
  {"name": "Rohbau Decken", "gruppe": "Rohbau", "nach": ["Rohbau Wände und Stützen"], "farbe": "#1baf7a", "gewerk": true, "leistung": {"m³": 25, "m²": 60, "St": 2}},
  {"name": "Abdichtung (Bauwerk)", "gruppe": "Rohbau", "nach": ["Rohbau Wände und Stützen"], "farbe": "#225544"},
  {"name": "Verfüllung", "gruppe": "Rohbau", "nach": ["Abdichtung (Bauwerk)"], "farbe": "#bbaa99"},
  {"name": "Mauerwerk (nichttragend)", "gruppe": "Rohbau", "nach": ["Rohbau Wände und Stützen", "Rohbau Decken"], "farbe": "#aa5555"},
  {"name": "Dach", "gruppe": "Hülle", "nach": ["Rohbau Decken"], "farbe": "#eda100", "gewerk": true, "leistung": {"m²": 150}},
  {"name": "Dachabdichtung", "gruppe": "Hülle", "nach": ["Rohbau Decken", "Dach"], "farbe": "#663377"},
  {"name": "Dachbegrünung", "gruppe": "Hülle", "nach": ["Dachabdichtung"], "farbe": "#99bb66"},
  {"name": "Fassade und Fenster", "gruppe": "Hülle", "nach": ["Rohbau Decken", "Mauerwerk (nichttragend)"], "farbe": "#e87ba4", "gewerk": true, "leistung": {"St": 8, "m²": 40}, "nachGewerk": ["Rohbau Decken"], "darueber": {"Rohbau Decken": 2}},
  {"name": "Klempner", "gruppe": "Hülle", "nach": ["Dachabdichtung", "Fassade und Fenster"], "farbe": "#33bbff"},
  {"name": "WDVS / Außenputz", "gruppe": "Hülle", "nach": ["Fassade und Fenster"], "farbe": "#ccaa66"},
  {"name": "Fassadenbekleidung", "gruppe": "Hülle", "nach": ["Fassade und Fenster"], "farbe": "#008300", "gewerk": true, "leistung": {"m²": 35, "St": 10}},
  {"name": "Sonnenschutz", "gruppe": "Hülle", "nach": ["WDVS / Außenputz", "Fassadenbekleidung"], "farbe": "#ee9977"},
  {"name": "Lüftung", "gruppe": "TGA", "nach": ["Fassade und Fenster"], "farbe": "#7b4fc9", "gewerk": true, "leistung": {"m": 35, "St": 20}},
  {"name": "Heizung/Sanitär Rohinstallation", "gruppe": "TGA", "nach": ["Fassade und Fenster"], "farbe": "#8a5a2b", "gewerk": true, "leistung": {"m": 60, "St": 15}},
  {"name": "Elektro Rohinstallation", "gruppe": "TGA", "nach": ["Fassade und Fenster"], "farbe": "#0a8ea0", "gewerk": true, "leistung": {"m": 80, "St": 30}},
  {"name": "Aufzug", "gruppe": "TGA", "nach": ["Fassade und Fenster", "Elektro Rohinstallation"], "farbe": "#445500"},
  {"name": "Innenputz", "gruppe": "Innenausbau", "nach": ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"], "farbe": "#bb99bb"},
  {"name": "Trockenbau", "gruppe": "Innenausbau", "nach": ["Lüftung", "Heizung/Sanitär Rohinstallation", "Elektro Rohinstallation"], "farbe": "#c0392b", "gewerk": true, "leistung": {"m²": 25}},
  {"name": "Estrich", "gruppe": "Innenausbau", "nach": ["Trockenbau", "Innenputz", "Abdichtung (Bauwerk)"], "farbe": "#5b6f84", "gewerk": true, "leistung": {"m²": 90}, "nachGewerk": ["Trockenbau"]},
  {"name": "Fliesen", "gruppe": "Innenausbau", "nach": ["Estrich"], "farbe": "#b5a000", "gewerk": true, "leistung": {"m²": 20}},
  {"name": "Unterdecken", "gruppe": "Innenausbau", "nach": ["Estrich"], "farbe": "#d4529b", "gewerk": true, "leistung": {"m²": 30}},
  {"name": "Betonwerkstein", "gruppe": "Innenausbau", "nach": ["Estrich"], "farbe": "#aa7711"},
  {"name": "Metallbau (Geländer)", "gruppe": "Innenausbau", "nach": ["Betonwerkstein"], "farbe": "#006622"},
  {"name": "Maler", "gruppe": "Innenausbau", "nach": ["Unterdecken", "Fliesen", "Trockenbau", "Innenputz"], "farbe": "#3d9970", "gewerk": true, "leistung": {"m²": 50}},
  {"name": "Glastrennwände", "gruppe": "Innenausbau", "nach": ["Maler"], "farbe": "#cc99ee"},
  {"name": "Bodenbelag", "gruppe": "Innenausbau", "nach": ["Maler", "Estrich"], "farbe": "#ff851b", "gewerk": true, "leistung": {"m²": 25}},
  {"name": "Innentüren", "gruppe": "Innenausbau", "nach": ["Bodenbelag"], "farbe": "#39cccc", "gewerk": true, "leistung": {"St": 5}},
  {"name": "Einbauten", "gruppe": "Innenausbau", "nach": ["Bodenbelag", "Maler"], "farbe": "#ff6677"},
  {"name": "Haustechnik Endmontage", "gruppe": "TGA", "nach": ["Maler"], "farbe": "#85144b", "gewerk": true, "leistung": {"St": 30}},
  {"name": "Außenanlagen", "gruppe": "Hülle", "nach": ["Sonnenschutz", "Klempner"], "farbe": "#668800"},
];
