// Verschiebbare Fugen: wo zwei Fenster nebeneinander oder übereinander stehen, lässt sich die Fuge
// zwischen ihnen ziehen. Eine Fuge setzt eine CSS-Variable (die Breite oder Höhe des einen Fensters);
// der Browser merkt sie sich (bauablauf-studio:fugen). Doppelklick stellt das Standardmaß wieder her,
// die Pfeiltasten verschieben in Schritten.
//
//   fuge({ achse, variable, ziel, richtung, min, max, name }) → Element
//     achse      "x": senkrechte Fuge, verschiebt Breiten · "y": waagerechte Fuge, verschiebt Höhen
//     variable   Name der CSS-Variable oder () => Name
//     ziel       () => das Fenster, dessen Maß die Variable ist
//     richtung   +1: das Fenster wächst, wenn die Fuge nach rechts/unten wandert · -1: umgekehrt
//     min, max   Grenzen in px (max auch () => px)
//   fugenAnwenden()  einmal beim Start: die gemerkten Maße setzen

const SCHLUESSEL = "bauablauf-studio:fugen";
const wurzel = () => document.documentElement;
const lesen = () => { try { return JSON.parse(localStorage.getItem(SCHLUESSEL)) || {}; } catch { return {}; } };
const merken = (name, px) => {
  const alle = lesen();
  if (px == null) delete alle[name]; else alle[name] = px;
  try { localStorage.setItem(SCHLUESSEL, JSON.stringify(alle)); } catch { /* privates Fenster: gilt bis zum Schließen */ }
};

export function fugenAnwenden() {
  for (const [name, px] of Object.entries(lesen())) if (/^--[\w-]+$/.test(name) && px > 0) wurzel().style.setProperty(name, `${px}px`);
}

/** das Maß in die Grenzen bringen */
export const fugenMass = (px, min, max) => Math.round(Math.max(min, Math.min(Math.max(min, max), px)));

export function fuge({ achse, variable, ziel, richtung = 1, min = 120, max = () => Infinity, name }) {
  const x = achse === "x", el = document.createElement("div");
  el.className = `fuge fuge-${achse}`;
  el.setAttribute("role", "separator"); el.setAttribute("aria-orientation", x ? "vertical" : "horizontal");
  el.tabIndex = 0; if (name) { el.title = name; el.setAttribute("aria-label", name); }
  const v = () => (typeof variable === "function" ? variable() : variable);
  const grenze = () => (typeof max === "function" ? max() : max);
  const jetzt = () => { const r = ziel()?.getBoundingClientRect(); return r ? (x ? r.width : r.height) : 0; };
  const setze = (px) => { const w = fugenMass(px, min, grenze()); wurzel().style.setProperty(v(), `${w}px`); return w; };
  let start = null;
  el.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    start = { ort: x ? ev.clientX : ev.clientY, mass: jetzt(), letztes: null };
    el.setPointerCapture(ev.pointerId); el.classList.add("zieht"); ev.preventDefault();
  });
  el.addEventListener("pointermove", (ev) => {
    if (!start) return;
    start.letztes = setze(start.mass + richtung * ((x ? ev.clientX : ev.clientY) - start.ort));
  });
  const ende = () => { if (!start) return; if (start.letztes != null) merken(v(), start.letztes); start = null; el.classList.remove("zieht"); };
  el.addEventListener("pointerup", ende); el.addEventListener("pointercancel", ende);
  el.addEventListener("dblclick", () => { wurzel().style.removeProperty(v()); merken(v(), null); });
  el.addEventListener("keydown", (ev) => {
    const schritt = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[ev.key];
    if (!schritt || (x ? ev.key === "ArrowUp" || ev.key === "ArrowDown" : ev.key === "ArrowLeft" || ev.key === "ArrowRight")) return;
    ev.preventDefault(); merken(v(), setze(jetzt() + richtung * schritt));
  });
  return el;
}
