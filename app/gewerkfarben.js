// Bauablauf-Studio — the trade colour (Gewerkfarbe): the one place that answers "colour of this step".
//
//   farbenVon(namen, eigene)  → { name: "#rrggbb" } for the trades of a plan (planweg puts it in plan.farben)
//   farbeIn(farben, name)     → the colour of a name in such a map, also with the suffix „(…)“ of a Vergabeeinheit
//   standardFarbe(name)       → the fixed colour of a work step (app/gewerke.js), or null
//   eigeneFarbenBereinigen(x) → the own colours of a project file: only "#rrggbb", lower case
//
// The colour is a datum, not a token: fixed per work step, the same in every skin and chart. A project may
// set its own colour per step (eigene, saved with the project); it wins. A name without a colour (a cost
// group in the plan by cost group, a task without elements such as "Baustelle") gets the next colour of a
// fallback list that no other name of the plan has, in the order of `namen`.
//
// GPL-3.0-or-later, part of bauablauf-4d.

import { STUFEN } from "./gewerke.js";

const STANDARD = new Map(STUFEN.map((s) => [s.name, s.farbe]));
// for names without a trade colour: the six section colours, then darker and lighter variants
const ERSATZ = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#7b4fc9", "#8a5a2b", "#0a8ea0", "#c0392b",
  "#5b6f84", "#b5a000", "#d4529b", "#3d9970", "#ff851b", "#39cccc", "#85144b", "#605ca8"];
const HEX = /^#[0-9a-f]{6}$/i;
/** the colour of a name that is no trade of the plan and no work step: a neutral grey no trade has */
export const OHNE_FARBE = "#9a9a9a";
/** the name without the suffix „(…)“ of a step split by Vergabeeinheit */
export const ohneZusatz = (name) => String(name).replace(/ \([^)]*\)$/, "");

/** the standard trade colour of a work step or trade (app/gewerke.js), or null */
export const standardFarbe = (name) => STANDARD.get(name) ?? STANDARD.get(ohneZusatz(name)) ?? null;

/** the own colours of a project, cleaned: { name: "#rrggbb" } */
export function eigeneFarbenBereinigen(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  return Object.fromEntries(Object.entries(x).filter(([n, f]) => n && typeof f === "string" && HEX.test(f)).map(([n, f]) => [n, f.toLowerCase()]));
}

/** a colour as "#rrggbb", or null */
export const farbeLesen = (f) => (typeof f === "string" && HEX.test(f.trim()) ? f.trim().toLowerCase() : null);

// the n-th colour after the fallback list: hues by the golden angle, two lightnesses
function erzeugt(n) {
  const h = (n * 137.508) % 360, l = n % 2 ? 0.38 : 0.55, s = 0.6;
  const k = (m) => (m + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const c = (m) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(m) - 3, 9 - k(m), 1)))).toString(16).padStart(2, "0");
  return `#${c(0)}${c(8)}${c(4)}`;
}

/** the colour of every name of a plan: own, else standard, else the next fallback colour no other name has */
export function farbenVon(namen, eigene = {}) {
  const out = {}, offen = [];
  for (const n of new Set(namen)) {
    const f = eigene[n] ?? eigene[ohneZusatz(n)] ?? standardFarbe(n);
    if (f) out[n] = f; else offen.push(n);
  }
  const belegt = new Set(Object.values(out));
  let i = 0;
  for (const n of offen) {
    let f;
    do { f = i < ERSATZ.length ? ERSATZ[i] : erzeugt(i - ERSATZ.length + 1); i++; } while (belegt.has(f) || f === OHNE_FARBE);
    out[n] = f; belegt.add(f);
  }
  return out;
}

/** the colour of a name in a map from farbenVon (also with the suffix „(…)“), else its standard colour, else null */
export const farbeIn = (farben, name) => farben?.[name] ?? farben?.[ohneZusatz(name)] ?? standardFarbe(name);
