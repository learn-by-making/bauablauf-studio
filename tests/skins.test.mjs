// Skins (Standard, System OS, System MS, Architekt): only CSS in app/studio.html. A skin sets tokens and
// changes how things look, never what is there, where it is or its size. This test reads the skin rules
// from the page's style and holds them to that:
// - every rule of a skin stands under :root[data-skin="…"] (or :root[data-skin] for all three);
// - no rule of a skin uses a property that shows, hides, moves or sizes something;
// - colours and fonts only in a skin's token blocks; the other rules of a skin read tokens;
// - Bauablauf-Studio's own tokens (stages, bars, Soll-Ist, trade colours) stay as in Standard.
// The browser check (scripts/browser_pruefen.mjs) adds: the DOM without style attributes is the same in
// all four skins, every station loads in every skin.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lesen = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
const seite = lesen("studio.html");
const STIL = seite.slice(seite.indexOf("<style>") + 7, seite.indexOf("</style>")).replace("__SCHRIFT__", "");
const BAUSTEINE = lesen("bausteine.js");
const SKINS = JSON.parse(BAUSTEINE.match(/export const SKINS = (\[[^\]]*\]);/)[1]);
const SKIN_NAMEN = Function(`return ${BAUSTEINE.match(/export const SKIN_NAMEN = (\{[^}]*\});/)[1]}`)();
const GEBAUT = SKINS.filter((s) => s !== "standard");

/** the rules of a style sheet: { selektor, at, deklarationen: [[eigenschaft, wert]] }; every @-block that holds rules
 *  (@media, @supports, @container, @layer …) is entered, its rules carry the block in `at` */
export function regeln(css, at = null) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const aus = [];
  let i = 0;
  while (i < css.length) {
    const auf = css.indexOf("{", i);
    if (auf < 0) break;
    const kopf = css.slice(i, auf).trim();
    let tiefe = 1, j = auf + 1;
    while (tiefe && j < css.length) { if (css[j] === "{") tiefe++; else if (css[j] === "}") tiefe--; j++; }
    const koerper = css.slice(auf + 1, j - 1);
    if (kopf.startsWith("@") && koerper.includes("{")) aus.push(...regeln(koerper, kopf));
    else if (!kopf.startsWith("@")) {
      const deklarationen = koerper.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
        const k = d.indexOf(":");
        return [d.slice(0, k).trim().toLowerCase(), d.slice(k + 1).trim()];
      });
      aus.push({ selektor: kopf, at, deklarationen });
    }
    i = j;
  }
  return aus;
}

/** a selector list split at its top-level commas (not those inside :is(…), :not(…)) */
export function selektoren(liste) {
  const teile = [];
  let tiefe = 0, start = 0;
  for (let i = 0; i < liste.length; i++) {
    if (liste[i] === "(") tiefe++;
    else if (liste[i] === ")") tiefe--;
    else if (liste[i] === "," && tiefe === 0) { teile.push(liste.slice(start, i).trim()); start = i + 1; }
  }
  teile.push(liste.slice(start).trim());
  return teile;
}

// What a shape rule of a skin may set: an allow-list, each with why. Everything else (display, position, sizes,
// margins, paddings, gaps, border widths and styles, overflow, opacity, pointer-events, clip-path, font-size,
// letter-spacing, line-height, transforms, floats, text-overflow …) shows, hides, moves or sizes something.
const ERLAUBT = {
  "color": "Textfarbe", "background-color": "Grund", "background-clip": "Grund innerhalb des Rands",
  "border-color": "Linienfarbe", "border-top-color": "Linienfarbe", "border-right-color": "Linienfarbe", "border-bottom-color": "Linienfarbe", "border-left-color": "Linienfarbe",
  "border-radius": "Ecken", "border-top-left-radius": "Ecken", "border-top-right-radius": "Ecken", "border-bottom-left-radius": "Ecken", "border-bottom-right-radius": "Ecken",
  "box-shadow": "Schatten und Balken (ohne Platz)", "outline-style": "Feldlinien ohne Platz", "outline-width": "Feldlinien ohne Platz",
  "outline-color": "Feldlinien ohne Platz", "outline-offset": "Feldlinien ohne Platz", "fill": "Ordner gefüllt", "stroke": "Ordnerlinie",
  "font-family": "Schrift des Skins", "text-transform": "Versalien (Architekt)",
};

// Exceptions: a property outside the allow-list that a skin cannot do without. Each with a reason.
// Empty: no skin needs one.
const AUSNAHMEN = [
  // { skin: "architekt", selektor: "…", eigenschaft: "…", grund: "…" },
];
const ausnahme = (selektor, eigenschaft) => AUSNAHMEN.some((a) => selektor.includes(a.selektor) && a.eigenschaft === eigenschaft);

// Bauablauf-Studio's own tokens: the 3D stage, the bars, calendar, trade/status and data colours, Soll-Ist, paper.
// They stay the same in every skin; --viewer only when it clashes visibly with a skin (then in EIGENE_AUSNAHMEN).
// The browser check compares their computed values in all four skins.
const EIGENE = /^--(viewer|status|akzent-daten|aktiv|linie-gewaehlt|schnittlinie|warn-auf-auswahl|warn|balken|basis|wochenende|feiertag|balken-fortschritt|papier|s[1-6]|ohne-abschnitt|ist-.+)$/;
const EIGENE_AUSNAHMEN = [
  // { skin: "…", token: "--viewer", grund: "…" },
];

const KOPF = /^:root\[data-skin(?:="([a-z-]+)")?\](\[data-theme="dunkel"\])?(?=\s|$)/;
const istTokenBlock = (r) => selektoren(r.selektor).every((s) => KOPF.test(s) && s.replace(KOPF, "") === "");

// fixed colours: hex, every colour function, every named colour (transparent and currentColor are no colour of their own)
const NAMEN = ("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral "
  + "cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred "
  + "darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite "
  + "forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen "
  + "lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray "
  + "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue "
  + "mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid "
  + "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon "
  + "sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white "
  + "whitesmoke yellow yellowgreen canvas canvastext linktext visitedtext activetext buttonface buttontext buttonborder field fieldtext highlight highlighttext graytext").split(" ");
const farbe = new RegExp(`#[0-9a-f]{3,8}\\b|\\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\\(|(^|[\\s,(])(${NAMEN.join("|")})(?=$|[\\s,)])`, "i");

/** the type of a token value: farbe, schatten, schrift, laenge or anderes */
function typ(wert) {
  const teile = selektoren(wert);  // split at top-level commas
  if (/^(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([\d.,\s%]+\))$/i.test(wert)) return "farbe";
  if (teile.every((t) => /^(-?[\d.]+(px)?\s+){2,4}rgba?\([\d.,\s%]+\)$/.test(t))) return "schatten";
  if (/^-?[\d.]+(px|rem|em|%)?$/.test(wert) || /^calc\(/.test(wert)) return "laenge";
  if (teile.length > 1 && teile.every((t) => /^("[^"]+"|-?[a-z][a-z-]*)$/i.test(t))) return "schrift";
  return "anderes";
}

/** everything a style sheet does wrong for skins: a list of findings (empty = fine) */
export function pruefeStil(stil) {
  const alle = regeln(stil), skinRegeln = alle.filter((r) => r.selektor.includes("data-skin")), funde = [];
  const standard = new Map(alle.filter((r) => r.selektor === ":root").flatMap((r) => r.deklarationen));
  for (const r of skinRegeln) {
    for (const s of selektoren(r.selektor)) {
      const m = s.match(KOPF);
      if (!m) funde.push(`not under :root[data-skin…]: ${s}`);
      else if (m[1] && !GEBAUT.includes(m[1])) funde.push(`unknown skin: ${s}`);
    }
    if (r.at) funde.push(`a skin rule inside ${r.at}: ${r.selektor}`);
    if (istTokenBlock(r)) {
      for (const [k, w] of r.deklarationen) {
        if (!k.startsWith("--")) { funde.push(`token block sets ${k}: ${r.selektor}`); continue; }
        if (EIGENE.test(k) && !EIGENE_AUSNAHMEN.some((a) => r.selektor.includes(`"${a.skin}"`) && a.token === k)) funde.push(`own token ${k} in ${r.selektor}`);
        const t = typ(w);
        // a skin sets colours, shadows and fonts; lengths only for corners (--radius…, read only by border-radius)
        if (!(["farbe", "schatten", "schrift"].includes(t) || (t === "laenge" && /^--radius/.test(k)))) funde.push(`token ${k}: ${w} (${t}) in ${r.selektor}`);
        if (standard.has(k) && typ(standard.get(k)) !== t) funde.push(`token ${k} changes its kind (${typ(standard.get(k))} → ${t})`);
      }
      continue;
    }
    for (const [k, w] of r.deklarationen) {
      if (!(k in ERLAUBT) && !ausnahme(r.selektor, k)) funde.push(`${r.selektor} { ${k} }`);
      if (farbe.test(w)) funde.push(`fixed colour: ${r.selektor} { ${k}: ${w} }`);
      if (k === "font-family" && !/^var\(--[a-z-]+\)$/.test(w)) funde.push(`font not from a token: ${r.selektor}`);
      if (/["']/.test(w)) funde.push(`a name in a value: ${r.selektor} { ${k} }`);
    }
  }
  // corner tokens are read only by border-radius (so a length a skin sets can only round corners)
  for (const r of alle) for (const [k, w] of r.deklarationen)
    if (/var\(--radius/.test(w) && !/^(border(-[a-z]+)*-radius|--radius.*)$/.test(k)) funde.push(`a corner token outside border-radius: ${r.selektor} { ${k} }`);
  return funde;
}

// (the platform named alone, "on Win"+"dows" in the README, is no skin name; the system version is)
const MARKE = new RegExp(`\\b(${["mac" + "OS", "Mac ?" + "OS", "App" + "le", "Micro" + "soft", "Win" + "dows ?11"].join("|")})\\b`);
/** brand names in a text; system font names are allowed only inside font tokens (--font-…) */
export const marken = (text) => (text.replace(/--font-[a-z]+:[^;]*;/g, "").match(MARKE) || []).filter(Boolean);

// Each of these changes, added to the page's style (or a text), must be found: the test tests itself.
const MUTATIONEN = [
  ["a size token: row height", ':root[data-skin="architekt"]{--row-h:24px}'],
  ["a size token: text size", ':root[data-skin="system-os"]{--text-ui:13px}'],
  ["a size token: window head", ':root[data-skin="system-ms"]{--head-h:28px}'],
  ["a size token: rail knob", ':root[data-skin="system-ms"]{--rail-knob:28px}'],
  ["a size token: logo", ':root[data-skin="system-ms"]{--logo:20px}'],
  ["a new length token", ':root[data-skin="architekt"]{--abstand:4px}'],
  ["a token through var()", ':root[data-skin="architekt"]{--frame:var(--row-h)}'],
  ["an own token", ':root[data-skin="architekt"]{--status:#000000}'],
  ["an own token: trade colour", ':root[data-skin="architekt"][data-theme="dunkel"]{--s3:#000000}'],
  ...["display:none", "overflow:clip", "overflow:hidden", "overflow:auto", "opacity:0", "pointer-events:none", "clip-path:inset(0)", "text-indent:-999px",
    "font-size:20px", "letter-spacing:.1em", "word-spacing:4px", "scrollbar-width:none", "-webkit-line-clamp:1", "text-overflow:ellipsis", "float:left",
    "inset:0", "translate:2px", "rotate:1deg", "aspect-ratio:1", "columns:2", "table-layout:fixed", "vertical-align:top", "padding:2px", "margin:1px",
    "width:10px", "gap:3px", "border-width:2px", "border:1px solid var(--line)", "line-height:2", "font:12px var(--font-ui)", "font-weight:700", "visibility:hidden"]
    .map((d) => [`shape rule: ${d}`, `:root[data-skin="system-os"] .fenster{${d}}`]),
  ["@supports block", '@supports (display:grid){:root[data-skin="system-os"] .fenster{display:none}}'],
  ["@container block", '@container (min-width:1px){:root[data-skin="system-os"] .fenster{color:var(--ink)}}'],
  ["@layer block", '@layer haut{:root[data-skin="architekt"] .fenster{color:var(--ink)}}'],
  ...["oklch(50% .1 200)", "lab(50 0 0)", "lch(50 0 0)", "hwb(0 0% 0%)", "color-mix(in srgb,var(--ink) 50%,transparent)", "color(srgb 1 0 0)", "red", "rebeccapurple", "white"]
    .map((w) => [`fixed colour ${w}`, `:root[data-skin="architekt"] .fenster{color:${w}}`]),
  ["a corner token for a width", ".x{width:var(--radius-panel)}"],
  ["a selector outside the skins", ':root .x[data-skin]{color:var(--ink)}'],
  ["an unknown skin", ':root[data-skin="raster"] .x{color:var(--ink)}'],
];
const MARKEN_MUTATIONEN = ["System " + "Mac" + "OS", "like " + "Win" + "dows 11", "App" + "le look", "Micro" + "soft"];

test("the checks themselves: every mutation of the skins is found", () => {
  const sauber = pruefeStil(STIL);
  assert.deepEqual(sauber, [], "the page as it is");
  const nicht = MUTATIONEN.filter(([, css]) => pruefeStil(STIL + "\n" + css).length === 0).map(([name]) => name);
  assert.deepEqual(nicht, [], "mutations not found");
  assert.deepEqual(MARKEN_MUTATIONEN.filter((t) => marken(t).length === 0), []);
  assert.deepEqual(marken('--font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI";'), [], "system font names inside a font token are allowed");
  assert.ok(MUTATIONEN.length >= 50);
});

test("the switch offers the four skins, named the same in every language, Standard first and without an attribute", () => {
  assert.deepEqual(SKINS, ["standard", "system-os", "system-ms", "architekt"]);
  assert.deepEqual(Object.values(SKIN_NAMEN), ["Standard", "System OS", "System MS", "Architekt"]);
  assert.ok(/skin === "standard"[^\n]*delete document\.documentElement\.dataset\.skin/.test(BAUSTEINE), "Standard removes the attribute");
  assert.ok(!STIL.includes('data-skin="standard"'));
});

test("the skin rules: under :root[data-skin…], only allowed properties, colours and fonts only in token blocks, tokens only colours, shadows, fonts and corners, own tokens untouched", () => {
  assert.deepEqual(pruefeStil(STIL), []);
  for (const a of [...AUSNAHMEN, ...EIGENE_AUSNAHMEN]) assert.ok(a.grund && a.grund.length > 20, "an exception without a reason");
  for (const g of Object.values(ERLAUBT)) assert.ok(g.length > 2);
});

test("no brand names: skins are named System OS and System MS; system fonts only inside font tokens", () => {
  const texte = [["studio.html", seite], ["bausteine.js", BAUSTEINE], ["texte.js", lesen("texte.js")], ["tipps.js", lesen("tipps.js")],
    ["app/README.md", lesen("README.md")], ...["README.md", "GLOSSARY.md", "NOTICE", "tests/skins.test.mjs"].map((f) => [f, readFileSync(new URL(`../${f}`, import.meta.url), "utf8")])];
  for (const [datei, text] of texte) assert.deepEqual(marken(text), [], `brand name in ${datei}`);
});

const alle = regeln(STIL);
const skinRegeln = alle.filter((r) => r.selektor.includes("data-skin"));
/** the token block of a skin (day or night) as a Map */
const block = (skin, nacht = false) => {
  const sel = `:root[data-skin="${skin}"]${nacht ? '[data-theme="dunkel"]' : ""}`;
  const r = skinRegeln.filter((x) => selektoren(x.selektor).includes(sel) && istTokenBlock(x));
  return new Map(r.flatMap((x) => x.deklarationen));
};
const STANDARD = { tag: new Map(alle.filter((r) => r.selektor === ":root").flatMap((r) => r.deklarationen)),
  nacht: new Map(alle.filter((r) => r.selektor === ':root[data-theme="dunkel"]').flatMap((r) => r.deklarationen)) };

/** relative luminance of #rrggbb (for "darker than", "readable on") */
const leuchte = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const kontrast = (a, b) => { const [x, y] = [leuchte(a), leuchte(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/** what every skin has: a day and a night block; the night sets every colour the day sets (else the day's colour
 *  would show at night), its frame is darker than the day's, text stays readable on window, head and selection */
function tagUndNacht(skin) {
  const tag = block(skin), nacht = block(skin, true);
  assert.ok(tag.size && nacht.size, `${skin}: day and night block`);
  const farbig = [...tag].filter(([, w]) => farbe.test(w)).map(([k]) => k);
  assert.deepEqual(farbig.filter((k) => !nacht.has(k)), [], `${skin}: colours of the day without a night value`);
  assert.ok(leuchte(nacht.get("--frame")) < leuchte(tag.get("--frame")), `${skin}: the night frame is darker`);
  // the value that holds by day and at night (skin night > skin day > Standard night > Standard day)
  const wert = { day: (k) => tag.get(k) ?? STANDARD.tag.get(k), night: (k) => nacht.get(k) ?? tag.get(k) ?? STANDARD.nacht.get(k) ?? STANDARD.tag.get(k) };
  for (const [name, w] of Object.entries(wert)) {
    for (const grund of ["--panel", "--panel-head", "--sel", "--field"])
      assert.ok(kontrast(w("--ink"), w(grund)) >= 7, `${skin} ${name}: text on ${grund} ${kontrast(w("--ink"), w(grund)).toFixed(2)}`);
    // the accent as text on window and field (and window-coloured text on the accent), the frame's texts and symbols
    for (const [vorne, hinten] of [["--accent", "--panel"], ["--accent", "--field"], ["--frame-muted", "--frame"], ["--frame-text", "--frame"]])
      assert.ok(kontrast(w(vorne), w(hinten)) >= 4.5, `${skin} ${name}: ${vorne} on ${hinten} ${kontrast(w(vorne), w(hinten)).toFixed(2)}`);
    // a box in the frame colour on a window (the logo preview in the settings) stands out at least as in Standard at night
    const kasten = kontrast(w("--frame"), w("--panel")), standardKasten = kontrast(STANDARD.nacht.get("--frame"), STANDARD.nacht.get("--panel"));
    assert.ok(kasten >= standardKasten, `${skin} ${name}: --frame box on --panel ${kasten.toFixed(3)} (Standard at night ${standardKasten.toFixed(3)})`);
  }
  // font, corners and shapes as by day
  for (const k of ["--font-ui", "--font-mono", "--radius", "--radius-panel"]) assert.ok(!nacht.has(k), `${skin}: ${k} only by day`);
  return { tag, nacht };
}

test("System OS: frame #2c2c2e, corners 6 / 6 / 10, the system font with Standard's behind, selection #d6e6ff; day and night", () => {
  const { tag } = tagUndNacht("system-os");
  assert.equal(tag.get("--frame"), "#2c2c2e");
  assert.deepEqual([tag.get("--radius"), tag.get("--radius-panel")], ["6px", "10px"]);
  assert.match(tag.get("--font-ui"), /^-apple-system, BlinkMacSystemFont, "Helvetica Neue", Inter\b/);
  assert.equal(tag.get("--sel"), "#d6e6ff");
  assert.ok(tag.get("--panel-head") !== tag.get("--panel") && leuchte(tag.get("--panel-head")) > 0.85, "a light window head");
  assert.ok(tag.has("--ordner") && tag.has("--leiste-an"), "folder filled, the active rail symbol a pill");
});

test("System MS: frame #202020, corners 4 / 4 / 6, its system font, selection #cce8ff, the window head white; day and night", () => {
  const { tag } = tagUndNacht("system-ms");
  assert.equal(tag.get("--frame"), "#202020");
  assert.deepEqual([tag.get("--radius"), tag.get("--radius-panel")], ["4px", "6px"]);
  assert.match(tag.get("--font-ui"), /^"Segoe UI Variable Text", "Segoe UI", Inter\b/);
  assert.equal(tag.get("--sel"), "#cce8ff");
  assert.equal(tag.get("--panel-head"), "#ffffff");
  assert.ok(tag.has("--leiste-balken") && tag.get("--ordner"), "an accent bar on the active rail symbol, the folder filled");
});

/** a token as it holds in a skin by day or at night (skin night > skin day > Standard night > Standard day) */
const wertIn = (skin, nacht) => {
  const tag = skin === "standard" ? new Map() : block(skin), n = skin === "standard" ? new Map() : block(skin, true);
  return (k) => (nacht ? n.get(k) ?? tag.get(k) ?? STANDARD.nacht.get(k) ?? STANDARD.tag.get(k) : tag.get(k) ?? STANDARD.tag.get(k));
};
// how much the selection stood out from window, head and title row before a night value was changed (0.2.1, measured
// on the skins as they were): a skin may make the selection more distinct, never less
const AUSWAHL_MINDESTENS = {
  standard: { tag: [1.289, 1.126, 1.19], nacht: [1.651, 1.431, 1.514] },
  "system-os": { tag: [1.263, 1.17, 1.21], nacht: [1.644, 1.501, 1.501] },
  "system-ms": { tag: [1.269, 1.269, 1.215], nacht: [1.565, 1.483, 1.443] },
  architekt: { tag: [1.23, 1.076, 1.156], nacht: [1.432, 1.262, 1.33] },
};

test("the selection: red (critical) text on a selected row readable in every skin, by day and at night; the selection as distinct from window, head and title row as before", () => {
  assert.ok(EIGENE.test("--warn-auf-auswahl"), "an own token: the same in every skin");
  assert.match(STIL, /\.tp-sel\.tp-krit \.tp-name[^{]*\{color:var\(--warn-auf-auswahl\)/, "critical names on a selected row read the token");
  for (const skin of SKINS) for (const nacht of [false, true]) {
    const w = wertIn(skin, nacht), name = `${skin} ${nacht ? "night" : "day"}`;
    const rot = kontrast(w("--warn-auf-auswahl"), w("--sel"));
    assert.ok(rot >= 4.5, `${name}: --warn-auf-auswahl on --sel ${rot.toFixed(2)}`);
    ["--panel", "--panel-head", "--title-row"].forEach((grund, i) => {
      const k = kontrast(w("--sel"), w(grund)), mindestens = AUSWAHL_MINDESTENS[skin][nacht ? "nacht" : "tag"][i];
      assert.ok(k >= mindestens - 0.001, `${name}: --sel on ${grund} ${k.toFixed(3)} (before ${mindestens})`);
    });
  }
});

test("Architekt: frame #141414, all square, IBM Plex Sans Condensed and Mono, windows with a grey #878787 line, head #ececea, selection #e4e4e2 with a black bar; day and night", () => {
  const { tag, nacht } = tagUndNacht("architekt");
  assert.equal(tag.get("--frame"), "#141414");
  assert.deepEqual([tag.get("--radius"), tag.get("--radius-panel")], ["0px", "0px"]);
  assert.match(tag.get("--font-ui"), /^"IBM Plex Sans Condensed"/);
  assert.match(tag.get("--font-mono"), /^"IBM Plex Mono"/);
  assert.deepEqual([tag.get("--line"), tag.get("--panel-head"), tag.get("--sel"), tag.get("--auswahl-balken")], ["#878787", "#ececea", "#e4e4e2", "#111111"]);
  // the window line by day: light (a 1 px line, where the template draws 0.5 px #222) but still a visible edge,
  // at least 3:1 on the ground, the window and its head (WCAG 1.4.11, non-text contrast)
  for (const grund of ["--app-bg", "--panel", "--panel-head"])
    assert.ok(kontrast(tag.get("--line"), tag.get(grund)) >= 3, `day: --line on ${grund} ${kontrast(tag.get("--line"), tag.get(grund)).toFixed(2)}`);
  assert.equal(tag.get("--shadow-float"), "6px 6px 0 rgba(0,0,0,.12), 0 10px 30px rgba(0,0,0,.14)", "the hard offset shadow");
  assert.ok(leuchte(nacht.get("--panel")) < 0.02 && leuchte(nacht.get("--line")) > 0.2, "night: almost black with light hairlines");
  assert.ok(leuchte(nacht.get("--auswahl-balken")) > 0.5 && leuchte(nacht.get("--sel")) < 0.1, "night: a dark grey selection with a light bar");
  const regel = (teil) => skinRegeln.find((r) => r.selektor.startsWith(':root[data-skin="architekt"]') && r.selektor.includes(teil));
  assert.ok(regel(".fenster-kopf > b").deklarationen.some(([k, w]) => k === "text-transform" && w === "uppercase"), "window title in mono capitals");
  assert.ok(regel(".sd-status").deklarationen.some(([k, w]) => k === "font-family" && w === "var(--font-mono)"), "status bar in mono");
  assert.ok(regel("td.n").deklarationen.some(([k, w]) => k === "font-family" && w === "var(--font-mono)"), "numbers in mono");
});

/** CIELAB (D65) of #rrggbb, for the colour distance ΔE (CIE 1976) */
const lab = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const deltaE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

test("the dashed outline of an editable cell on a selected row is visible: at least 3:1 on --sel in every skin, by day and at night", () => {
  const stil = regeln(STIL).find((r) => r.selektor === ".tp-sel .tp-edit:hover");
  const linie = stil.deklarationen.find(([k]) => k === "outline")[1].match(/var\((--[\w-]+)\)/)[1];
  for (const skin of ["", "system-os", "system-ms", "architekt"]) {
    const tag = skin ? block(skin) : new Map(), nacht = skin ? block(skin, true) : new Map();
    const wert = { day: (k) => tag.get(k) ?? STANDARD.tag.get(k), night: (k) => nacht.get(k) ?? tag.get(k) ?? STANDARD.nacht.get(k) ?? STANDARD.tag.get(k) };
    for (const [name, w] of Object.entries(wert))
      assert.ok(kontrast(w(linie), w("--sel")) >= 3, `${skin || "standard"} ${name}: ${linie} on --sel ${kontrast(w(linie), w("--sel")).toFixed(2)}`);
  }
});

test("the cut line of the drawing view has its own colour: one value by day and at night, in every skin, far from the six section colours and the picked line's red", () => {
  const linie = STANDARD.tag.get("--schnittlinie");
  assert.match(linie || "", /^#[0-9a-f]{6}$/i, "--schnittlinie set in :root");
  assert.ok(!STANDARD.nacht.has("--schnittlinie"), "the same at night");
  assert.ok(EIGENE.test("--schnittlinie"), "an own token: no skin sets it");
  const gegen = [...["--s1", "--s2", "--s3", "--s4", "--s5", "--s6", "--warn"].flatMap((k) => [STANDARD.tag.get(k), STANDARD.nacht.get(k) ?? STANDARD.tag.get(k)])];
  const naechste = Math.min(...gegen.map((f) => deltaE(linie, f)));
  assert.ok(naechste >= 60, `ΔE to the nearest section colour or the red ${naechste.toFixed(1)}`);
  for (const buehne of [STANDARD.tag.get("--viewer"), STANDARD.nacht.get("--viewer")])
    assert.ok(kontrast(linie, buehne) >= 2.5, `on the stage ${buehne}: ${kontrast(linie, buehne).toFixed(2)}`);
});

test("system fonts are only named, never shipped: the app's vendor folder holds three.js, Inter and IBM Plex", async () => {
  const { readdirSync } = await import("node:fs");
  assert.deepEqual(readdirSync(new URL("../app/vendor/", import.meta.url)).filter((n) => !n.startsWith(".")).sort(), ["inter", "plex", "three"]);
});
