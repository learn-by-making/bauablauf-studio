// Eigene Linien-Symbole: 16 px, Strich 1,4 px, currentColor, als inline-SVG (wie im LV-Studio-
// Designsystem; keine fremden Symbolsätze). symbol(name) → SVG-Text.

const PFADE = {
  menue: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
  rueckgaengig: '<path d="M5 4L2.5 6.5 5 9"/><path d="M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7"/>',
  wiederholen: '<path d="M11 4l2.5 2.5L11 9"/><path d="M13.5 6.5h-7a3.5 3.5 0 0 0 0 7H9"/>',
  speichern: '<path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v3.5h5V2.5M5 13.5V9.5h6v4"/>',
  thema: '<path d="M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z"/>',
  vollbild: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
  verkleinern: '<path d="M6 2.5V6H2.5M10 2.5V6h3.5M13.5 10H10v3.5M2.5 10H6v3.5"/>',
  praesentation: '<rect x="2" y="2.5" width="12" height="8"/><path d="M8 10.5v3M5.5 13.5h5M6.8 4.8l2.6 1.7-2.6 1.7z"/>',
  einstellungen: '<path d="M6.87 3.44L6.97 1.79L9.03 1.79L9.13 3.44L10.42 3.97L11.66 2.87L13.13 4.34L12.03 5.58L12.56 6.87L14.21 6.97L14.21 9.03L12.56 9.13L12.03 10.42L13.13 11.66L11.66 13.13L10.42 12.03L9.13 12.56L9.03 14.21L6.97 14.21L6.87 12.56L5.58 12.03L4.34 13.13L2.87 11.66L3.97 10.42L3.44 9.13L1.79 9.03L1.79 6.97L3.44 6.87L3.97 5.58L2.87 4.34L4.34 2.87L5.58 3.97z"/><circle cx="8" cy="8" r="2.1"/>',
  anleitung: '<circle cx="8" cy="8" r="5.8"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.5 1.6c-.5.3-.8.7-.8 1.2v.4M8 11.4v.2"/>',
  eigenschaften: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="5.5" cy="4" r="1.3" fill="currentColor"/><circle cx="10.5" cy="8" r="1.3" fill="currentColor"/><circle cx="7" cy="12" r="1.3" fill="currentColor"/>',
  hinweise: '<path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3M8 11.5v.2"/>',
  gliederung: '<path d="M3 2.5v10M3 5h4M3 9.5h4M9 3.5h4.5v3H9zM9 8h4.5v3H9z"/>',
  szenarien: '<path d="M2.5 5.5h8v8h-8z"/><path d="M5.5 5.5v-3h8v8h-3"/>',
  ablage: '<path d="M1.5 4.5h4.5l1.5 1.5h7v7h-13z"/>',
  ausklappen: '<path d="M4 4l4 4-4 4M9 4l4 4-4 4"/>',
  einklappen: '<path d="M12 4L8 8l4 4M7 4L3 8l4 4"/>',
  sperre: '<rect x="3.5" y="7" width="9" height="7"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  andockenLinks: '<rect x="2" y="3" width="12" height="10"/><rect x="2" y="3" width="4" height="10" fill="currentColor" stroke="none"/>',
  andockenRechts: '<rect x="2" y="3" width="12" height="10"/><rect x="10" y="3" width="4" height="10" fill="currentColor" stroke="none"/>',
  andockenUnten: '<rect x="2" y="3" width="12" height="10"/><rect x="2" y="9" width="12" height="4" fill="currentColor" stroke="none"/>',
  schwebend: '<rect x="2" y="5.5" width="8.5" height="7.5"/><path d="M5.5 5.5V3h8.5v7.5h-3.5"/>',
  schliessen: '<path d="M4 4l8 8M12 4l-8 8"/>',
  mehr: '<path d="M3.5 8h.1M8 8h.1M12.5 8h.1" stroke-width="2.2"/>',
  alleAuf: '<rect x="2.5" y="2.5" width="11" height="11"/><path d="M5.5 8h5M8 5.5v5"/>',
  alleZu: '<rect x="2.5" y="2.5" width="11" height="11"/><path d="M5.5 8h5"/>',
  zugeklappt: '<path d="M6.5 4.5L10 8l-3.5 3.5"/>',
  aufgeklappt: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
  abspielen: '<path d="M5 3.5v9l7.5-4.5z"/>',
  anhalten: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
  empfohlen: '<path d="M8 2.4L9.53 6.3L13.71 6.55L10.47 9.2L11.53 13.25L8 11L4.47 13.25L5.53 9.2L2.29 6.55L6.47 6.3z"/>',
  vonHand: '<path d="M10.5 2.5l3 3-8 8h-3v-3z"/><path d="M9 4l3 3"/>',
};

/** das Symbol `name` als SVG-Text (16 px, oder `groesse`) */
export function symbol(name, groesse = 16) {
  if (!PFADE[name]) throw new Error(`Symbol ${name} fehlt`);
  return `<svg class="sym" data-symbol="${name}" width="${groesse}" height="${groesse}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PFADE[name]}</svg>`;
}
export const SYMBOLE = Object.keys(PFADE);

/** Das Logo (learnbymaking-Kreis), unten in der linken Leiste. */
export const LOGO = "data:image/png;base64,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";
