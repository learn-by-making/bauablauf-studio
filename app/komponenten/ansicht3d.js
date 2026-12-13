// 3D view of the construction sequence: views (whole building, cutaway, storey plans,
// collage), colours (status, section, trade group, trade, Soll/Ist at the cut-off date), growing
// walls, drawing cut lines, picking elements (Ctrl+click for more) with feedback "fertig am" /
// "begonnen am" for the site manager, and recording films. Talks only to the core (kern.js).
//
//   const ansicht = montiere3D(element, kern, { ansicht: "gesamt", leisten: true });
//
// Registers kern.dienste.film, kern.dienste.zeichnen, kern.dienste.ansichten and
// kern.dienste.ansicht3d (setzeAnsicht, setzeFarbe; events "ansicht" and "farbe"), so panels
// in any layout can start recordings or the drawing mode without knowing this component.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GRUPPEN } from "../gewerke.js";
import { esc } from "../tabelle.js";
import { symbol } from "../symbole.js";
import { strichAbstand } from "../linientreffer.js";
import { erdbauVon } from "../engine.js";

// a token's value; a name without a value gets the faint ink (no fixed colour)
const css = (v) => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue(v).trim() || s.getPropertyValue("--ink-faint").trim(); };
const b64 = (s, Typ) => { const bin = atob(s); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); return new Typ(buf.buffer); };
const TRANSPARENT = { "IfcCovering.CEILING": 0.25, "IfcPlate.CURTAIN_PANEL": 0.28 };
const ABSCHNITT_FARBEN = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
const abschnittIndex = (a) => (parseInt(String(a).split(" BA").pop(), 10) - 1) % 6;
let hilfeNr = 0;  // ids of the hint behind „?“ of the draw toolbar, one per 3D view

export function montiere3D(wurzel, kern, { ansicht = "gesamt", leisten = true, zeitleiste = true } = {}) {
  const A = kern.analyse, t = kern.t;
  wurzel.classList.add("b3d");
  wurzel.innerHTML = `
    <canvas class="b3d-beschriftung"></canvas>
    <div class="b3d-oben" data-kopf${leisten ? "" : " hidden"}>
      <div class="b3d-legende b3d-gruppe" data-gruppe="3d-legende"></div>
      <div class="b3d-werkzeug">
        <label class="b3d-gruppe" data-gruppe="3d-ansichtwahl">${t("3d.ansicht")} <select class="b3d-ansicht"></select></label>
        <label class="b3d-gruppe" data-gruppe="3d-farbe">${t("3d.farbe")} <select class="b3d-farbe"><option value="status">${t("3d.f.status")}</option><option value="abschnitt">${t("3d.f.abschnitt")}</option><option value="gruppe">${t("3d.f.gruppe")}</option><option value="gewerk">${t("3d.f.gewerk")}</option><option value="sollist">${t("3d.f.sollist")}</option></select></label>
        <span class="b3d-gruppe" data-gruppe="3d-schalter"><label><input type="checkbox" class="b3d-wachsen" checked> ${t("3d.wachsen")}</label>
        <label><input type="checkbox" class="b3d-linien" checked> ${t("3d.linien")}</label></span>
      </div></div>
    <div class="b3d-zeichnen" hidden>
      <b>${t("ab.zeichnen")}</b>
      <span class="b3d-richtung"><button data-r="x" class="an" title="${t("3d.senkrechtTitel")}">│ ${t("3d.senkrecht")}</button><button data-r="y" title="${t("3d.waagrechtTitel")}">─ ${t("3d.waagrecht")}</button></span>
      <button class="b3d-draufsicht" title="${t("3d.draufsichtTitel")}">${t("3d.draufsicht")}</button>
      <button class="b3d-loeschen" title="${t("3d.linieLoeschenTitel")}" disabled>${t("3d.linieLoeschen")}</button>
      <span class="b3d-zeichen-info"></span>
      <span class="b3d-hilfe-ort"><button class="b3d-hilfe-knopf" aria-expanded="false" aria-controls="b3d-hilfe-${++hilfeNr}" title="${t("3d.zeichenHilfeTitel")}">?</button>
        <span class="b3d-hilfe" id="b3d-hilfe-${hilfeNr}" role="note"><span>${t("3d.zeichenHilfe")}</span><span>${t("3d.zeichenNavi")}</span></span></span>
      <button class="b3d-fertig primaer">${t("3d.fertig")}</button>
    </div>
    <div class="b3d-melden" hidden>
      <span class="b3d-melden-text"></span>
      <label>${t("3d.melden.fuer")} <select class="b3d-melden-fuer"><option value="bauteile">${t("3d.melden.bauteile")}</option><option value="vorgaenge">${t("3d.melden.vorgaenge")}</option></select></label>
      <input type="date" class="b3d-melden-datum">
      <button class="b3d-fertig-am" data-art="fertig">${t("3d.melden.fertig")}</button>
      <button data-art="begonnen">${t("3d.melden.begonnen")}</button>
      <button data-art="offen">${t("3d.melden.offen")}</button>
      <span class="pn-hinweis">${t("3d.melden.hinweis")}</span>
    </div>
    <div class="b3d-unten"${zeitleiste ? "" : " hidden"}><div class="b3d-zeit b3d-gruppe" data-gruppe="3d-zeitregler"><button class="b3d-play" title="${t("3d.abspielen")}">${symbol("abspielen")}</button>
      <input type="range" class="b3d-regler" min="0" max="100" step="0.1"><span class="b3d-datum">–</span></div></div>`;
  // the toolbars are groups a layout may move elsewhere (bausteine.js); look there too
  const gruppen = Object.fromEntries([...wurzel.querySelectorAll(".b3d-gruppe")].map((g) => [g.dataset.gruppe, g]));
  const $ = (sel) => wurzel.querySelector(sel) || Object.values(gruppen).map((g) => (g.matches(sel) ? g : g.querySelector(sel))).find(Boolean);

  // ---- views ----------------------------------------------------------------------------
  const geschossAnsichten = [...A.geschosse].sort((a, b) => a.gebaeude.localeCompare(b.gebaeude) || a.hoehe - b.hoehe)
    .map((g) => ({ id: `g:${g.gebaeude}|${g.name}`, name: A.gebaeude.length > 1 ? `${g.gebaeude} ${g.name}` : g.name,
                   label: t("3d.grundriss", g.name), geschoss: g }));
  const ANSICHTEN = [  // kurz: the name on a button (4D-Präsentation)
    { id: "gesamt", name: t("3d.gesamt"), kurz: t("3d.gesamt"), label: t("3d.gesamt") },
    { id: "schnitt", name: t("3d.schnitt"), kurz: t("3d.schnittKurz"), label: t("3d.schnittLabel") },
    ...geschossAnsichten.map((a) => ({ ...a, kurz: a.name })),
    { id: "collage", name: t("3d.collage"), kurz: t("3d.collageKurz"), label: t("3d.collageKurz") },
  ];
  const ansichtVon = (id) => ANSICHTEN.find((a) => a.id === id) || ANSICHTEN[0];
  kern.dienste.ansichten = ANSICHTEN;
  let aktuelleAnsicht = ansicht;
  let farbModus = "status", wachsen = true, linienZeigen = true;

  // ---- scene ------------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setScissorTest(true);
  renderer.localClippingEnabled = true;  // the pieces of a slab split by section (stueckeBauen)
  wurzel.prepend(renderer.domElement);
  const szene = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
  kamera.up.set(0, 0, 1);
  const steuer = new OrbitControls(kamera, renderer.domElement);
  szene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 2.2));
  const sonne = new THREE.DirectionalLight(0xffffff, 1.6);
  sonne.position.set(1, -1.4, 2);
  szene.add(sonne);

  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const objekte = [], nachId = new Map();
  const erdbau = erdbauVon(A);  // excavation and backfill: hidden while drawing, they lie over the floor of the drawing view
  const gebaeudeBox = Object.fromEntries(A.gebaeude.map((g) => [g.gebaeude, g]));
  for (const el of A.elemente) {
    if (!el.verts) continue;
    const pos = b64(el.verts, Float32Array), idx = b64(el.faces, Uint32Array);
    const zmin = el.min[2];
    for (let i = 2; i < pos.length; i += 3) pos[i] -= zmin;  // pivot at the bottom, so walls can grow
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const alpha = TRANSPARENT[`${el.klasse}.${el.typ}`];
    const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(...el.farbe), transparent: !!alpha,
                                                opacity: alpha || 1, depthWrite: !alpha });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = zmin;
    if (alpha) mesh.renderOrder = 1;
    mesh.userData.id = el.id;
    szene.add(mesh);
    const gb = gebaeudeBox[el.gebaeude];
    const huelle = ["IfcPlate", "IfcMember", "IfcWindow", "IfcWall", "IfcDoor", "IfcCurtainWall"].includes(el.klasse)
      || (el.klasse === "IfcCovering" && el.typ === "CLADDING");
    const o = { mesh, el, farbe: new THREE.Color(...el.farbe), waechst: el.klasse === "IfcWall" && !el.fensteroeffnung,
                fassade: huelle && gb && (el.max[1] < gb.min[1] + 0.9 || el.min[0] > gb.max[0] - 0.9) };
    objekte.push(o); nachId.set(el.id, o);
    lo.min(new THREE.Vector3(...el.min)); hi.max(new THREE.Vector3(...el.max));
  }
  const mitte = lo.clone().add(hi).multiplyScalar(0.5);
  const radius = Math.max(1, hi.clone().sub(lo).length() / 2);
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(radius * 8, radius * 8), new THREE.MeshLambertMaterial({ color: 0xc9c9c2 }));
  boden.position.set(mitte.x, mitte.y, lo.z - 0.02);
  szene.add(boden);

  const VFOV = THREE.MathUtils.degToRad(35);
  function preset(id) {
    const a = ansichtVon(id);
    if (a.geschoss) {
      const ziel = new THREE.Vector3(mitte.x, mitte.y, a.geschoss.hoehe + 1);
      const r = Math.hypot(hi.x - lo.x, hi.y - lo.y) / 2;
      return { ziel, pos: ziel.clone().add(new THREE.Vector3(0.55, -0.8, 1.25).normalize().multiplyScalar(r / Math.tan(VFOV / 2) * 0.95)) };
    }
    if (a.id === "schnitt") {
      const pos = mitte.clone().add(new THREE.Vector3(0.55, -0.8, 0.1).normalize().multiplyScalar(radius / Math.tan(VFOV / 2) * 0.7));
      pos.z = lo.z + 1.7;
      return { ziel: mitte.clone(), pos };
    }
    return { ziel: mitte.clone(), pos: mitte.clone().add(new THREE.Vector3(0.55, -0.8, 0.42).normalize().multiplyScalar(radius / Math.tan(VFOV / 2) * 0.78)) };
  }
  function kameraAuf(id) {
    if (id === "collage") return;
    const p = preset(id);
    kamera.position.copy(p.pos); steuer.target.copy(p.ziel); steuer.update();
  }
  const presetKameras = Object.fromEntries(ANSICHTEN.filter((a) => a.id !== "collage").map((a) => {
    const c = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 5000); c.up.set(0, 0, 1);
    const p = preset(a.id); c.position.copy(p.pos); c.lookAt(p.ziel); return [a.id, c];
  }));

  // ---- pieces: an in-situ slab split by section (engine.js abschnitteVon) is drawn once per share -------------------
  // Each piece shares the element's geometry; its own material cuts it to the share's area (clipping planes in plan,
  // none on the element's own edges) and is two-sided, so the open cut face does not let one look through the slab.
  let stueckObjekte = [];
  function stueckeBauen(plan) {
    for (const s of stueckObjekte) { szene.remove(s.mesh); s.mesh.material.dispose(); }
    stueckObjekte = [];
    for (const o of objekte) o.geteilt = false;
    const e = 1e-4;
    for (const v of plan.vorgaenge) for (const [id, { bereich }] of Object.entries(v.anteile || {})) {
      const o = nachId.get(id);
      if (!o) continue;
      o.geteilt = true;
      const [x0, y0, x1, y1] = bereich, el = o.el, ebenen = [];
      if (x0 > el.min[0] + e) ebenen.push(new THREE.Plane(new THREE.Vector3(1, 0, 0), -x0));
      if (x1 < el.max[0] - e) ebenen.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), x1));
      if (y0 > el.min[1] + e) ebenen.push(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y0));
      if (y1 < el.max[1] - e) ebenen.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), y1));
      const mat = o.mesh.material.clone();
      mat.clippingPlanes = ebenen; mat.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(o.mesh.geometry, mat);
      mesh.position.copy(o.mesh.position);
      mesh.renderOrder = o.mesh.renderOrder;
      const schluessel = kern.stueckId(id, v.abschnitt);
      mesh.userData = { id, stueck: schluessel };
      szene.add(mesh);
      stueckObjekte.push({ ...o, mesh, v, stueck: schluessel, geteilt: false });
    }
  }
  const alleObjekte = () => (stueckObjekte.length ? [...objekte, ...stueckObjekte] : objekte);

  // ---- cut lines --------------------------------------------------------------------------------
  const linien = new THREE.Group();
  let linienFarbe = null;  // the colour the cut lines were last drawn in, "#rrggbb"; for the browser check
  szene.add(linien);
  let gewaehlt = null;  // the cut line picked in drawing mode: { gebaeude, achse, c }
  // the floor of the drawing view: per building the lowest storey (its bottom stroke is drawn there)
  const BODEN = Object.fromEntries(A.gebaeude.map((g) => {
    const h = A.geschosse.filter((s) => s.gebaeude === g.gebaeude).map((s) => s.hoehe);
    return [g.gebaeude, h.length ? Math.min(...h) : g.min[2]];
  }));
  /** a cut line as drawn: a frame from just above the floor (BODEN) to above the roof, as pairs of points
   *  (bottom, top, the two uprights). Seen from above, the top stroke lies off the line's floor point. */
  function striche(gb, achse, c) {
    const zu = BODEN[gb.gebaeude] + 0.05, zo = gb.max[2] + 0.3, p = [];
    for (const zz of [zu, zo]) {
      if (achse === "x") p.push(new THREE.Vector3(c, gb.min[1] - 1, zz), new THREE.Vector3(c, gb.max[1] + 1, zz));
      else p.push(new THREE.Vector3(gb.min[0] - 1, c, zz), new THREE.Vector3(gb.max[0] + 1, c, zz));
    }
    return [[p[0], p[1]], [p[2], p[3]], [p[0], p[2]], [p[1], p[3]]];
  }
  function linienZeichnen(vorschau) {  // vorschau: lines being dragged, drawn without changing the kern
    linien.clear();
    if (!kern.plan) return;
    // in the drawing view over the section colours: its own colour, far from all six; elsewhere the data accent
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(css(zeichenModus ? "--schnittlinie" : "--akzent-daten")) });
    linienFarbe = `#${mat.color.getHexString()}`;
    // the picked line in its own colour, drawn over everything so the whole frame shows
    const matWahl = new THREE.LineBasicMaterial({ color: new THREE.Color(css("--linie-gewaehlt")), depthTest: false });
    for (const gb of A.gebaeude) {
      const r = vorschau?.[gb.gebaeude] || kern.rasterVon(gb.gebaeude);
      const strich = (achse, c) => {
        const wahl = zeichenModus && gewaehlt?.gebaeude === gb.gebaeude && gewaehlt.achse === achse && gewaehlt.c === c;
        const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(striche(gb, achse, c).flat()), wahl ? matWahl : mat);
        if (wahl) l.renderOrder = 2;
        linien.add(l);
      };
      r.x.forEach((c) => strich("x", c)); r.y.forEach((c) => strich("y", c));
    }
  }

  // ---- state per frame --------------------------------------------------------------------------
  let elementVorgang = new Map(), aufnahme = false, tFilm = null;
  const AKTIV = new THREE.Color(), TMP = new THREE.Color(), MARK = new THREE.Color();
  const zeitJetzt = () => (tFilm !== null ? tFilm : kern.zeit);
  // Soll/Ist per task at the cut-off date, computed once per date and plan
  let sollIst = null, sollIstVon = "";
  const SOLLIST = { plan: "--ist-plan", verspaetet: "--ist-spaet", voraus: "--ist-voraus", fertig: "--ist-fertig", offen: "--ist-offen" };
  function sollIstJetzt() {
    const k = `${zeitJetzt()}|${kern.plan?.ende}|${kern.verlauf.rueckgaengig}|${kern.verlauf.wiederholen}`;
    if (k !== sollIstVon) { sollIst = kern.sollIstBei(zeitJetzt()); sollIstVon = k; }
    return sollIst;
  }
  function zeigt(o, id) {
    const a = ansichtVon(id);
    if (a.id === "schnitt") return !o.fassade;
    if (a.geschoss) {
      if (o.el.gebaeude !== a.geschoss.gebaeude) return o.el.hoehe <= a.geschoss.hoehe;
      if (o.el.hoehe > a.geschoss.hoehe + 0.01) return false;
      const decke = (o.el.klasse === "IfcSlab" || o.el.klasse === "IfcCovering") && o.el.min[2] > a.geschoss.hoehe + 2
        && !(o.el.klasse === "IfcCovering" && o.el.typ === "CEILING");
      return !(o.el.hoehe === a.geschoss.hoehe && decke);
    }
    return true;
  }
  function setzen(id) {
    AKTIV.set(css("--aktiv")); MARK.set(css("--akzent-daten"));
    const t = zeitJetzt(), auswahl = aufnahme ? new Set() : farbModus === "sollist" && kern.auswahl.quelle === "3d" ? kern.auswahl.direkt : kern.auswahl.elemente;
    const si = farbModus === "sollist" ? sollIstJetzt() : null, iso = si ? kern.isoBei(Math.max(0, Math.ceil(t) - 1)) : "";
    // a split element's pieces: picked as pieces, or (picked by its task) the pieces of the selected tasks, else all
    const A_ = kern.auswahl, mitStueck = new Set([...(A_.stuecke || [])].map((s) => s.slice(0, s.indexOf("|"))));
    const markiert = (o) => {
      if (!auswahl.has(o.el.id)) return false;
      if (!o.stueck) return true;
      if (mitStueck.has(o.el.id)) return A_.stuecke.has(o.stueck);
      return A_.direkt.has(o.el.id) || !A_.vorgaenge.size || A_.vorgaenge.has(o.v.schluessel);
    };
    for (const o of alleObjekte()) {
      const { mesh, el, farbe } = o;
      if (o.geteilt || !zeigt(o, id) || (zeichenModus && erdbau.has(el.id))) { mesh.visible = false; continue; }
      const v = o.v || elementVorgang.get(el.id);
      mesh.material.emissive.setRGB(0, 0, 0);
      if (!v) { mesh.visible = true; mesh.scale.z = 1; mesh.material.color.copy(farbe); }
      else if (si) {  // Soll/Ist: every element shown, coloured by its task's state (or its own feedback, per piece)
        mesh.visible = true; mesh.scale.z = 1;
        const m = kern.istVonElement(el.id, o.stueck ? v.abschnitt : null);
        const stand = m?.ende && m.ende <= iso ? "fertig" : si.get(v.schluessel)?.stand || "offen";
        mesh.material.color.set(css(SOLLIST[stand]));
      } else {
        const a = v.tagAnfang, e = v.tagEnde + 1;
        mesh.visible = t >= a;
        if (!mesh.visible) continue;
        const anteil = Math.min(1, (t - a) / (e - a));
        mesh.scale.z = wachsen && o.waechst ? Math.max(0.02, anteil) : 1;
        if (farbModus === "abschnitt") mesh.material.color.set(css(ABSCHNITT_FARBEN[abschnittIndex(v.abschnitt)] ?? "--ohne-abschnitt"));
        else if (farbModus === "gruppe") mesh.material.color.set(css(ABSCHNITT_FARBEN[Math.max(0, GRUPPEN.indexOf(v.gruppe))]));
        else if (farbModus === "gewerk") mesh.material.color.set(gewerkFarbe(v.gewerk));
        else mesh.material.color.copy(anteil < 1 ? TMP.copy(AKTIV).lerp(farbe, anteil * 0.6) : farbe);
      }
      if (markiert(o)) mesh.material.emissive.copy(MARK).multiplyScalar(0.55);
    }
    linien.visible = linienZeigen && !aufnahme;
  }
  function kacheln(id, B, H) {
    if (id !== "collage") return [{ ansicht: id, x: 0, y: 0, w: B, h: H }];
    const ids = ["gesamt", ...geschossAnsichten.slice().reverse().slice(0, 4).map((a) => a.id), "schnitt"].slice(0, 6);
    const plaetze = [[0, 0, 2, 2], [2, 0, 1, 1], [2, 1, 1, 1], [0, 2, 1, 1], [1, 2, 1, 1], [2, 2, 1, 1]];
    return ids.map((a, i) => { const [cx, cy, cw, ch] = plaetze[i];
      return { ansicht: a, x: cx * B / 3, y: cy * H / 3, w: cw * B / 3 - 2, h: ch * H / 3 - 2 }; });
  }
  function bild(id, B, H, interaktiv) {
    szene.background = new THREE.Color(css("--viewer"));
    renderer.setScissor(0, 0, B, H); renderer.setViewport(0, 0, B, H);
    renderer.setClearColor(0x000000); renderer.clear();
    const liste = kacheln(id, B, H);
    for (const k of liste) {
      setzen(k.ansicht);
      const cam = interaktiv && liste.length === 1 ? kamera : presetKameras[k.ansicht];
      cam.aspect = k.w / Math.max(k.h, 1); cam.updateProjectionMatrix();
      const y = H - k.y - k.h;
      renderer.setScissor(k.x, y, k.w, k.h); renderer.setViewport(k.x, y, k.w, k.h);
      renderer.render(szene, cam);
    }
    return liste;
  }
  function beschriften(ctx, liste, skala, obenFrei = 0) {
    ctx.save(); ctx.textBaseline = "top";
    const breit = ctx.canvas.width / (aufnahme ? 1 : devicePixelRatio || 1);
    for (const k of liste) {
      const s = skala * (k.w > 0.5 * breit ? 1 : 0.62);
      const y = k.y + (k.y === 0 ? obenFrei : 0);
      // ink with a halo in the window colour: readable on the light ground and on the dark stage
      ctx.fillStyle = css("--ink"); ctx.strokeStyle = css("--panel"); ctx.lineJoin = "round";
      const schreibe = (text, x, yy, breite) => { ctx.lineWidth = breite; ctx.strokeText(text, x, yy); ctx.fillText(text, x, yy); };
      ctx.font = `600 ${Math.round(26 * s)}px ${css("--font-ui")}`;
      schreibe(kern.plan ? kern.datumBei(zeitJetzt()) : "", k.x + 18 * s, y + 14 * s, 4 * s);
      ctx.font = `${Math.round(17 * s)}px ${css("--font-ui")}`;
      schreibe(ansichtVon(k.ansicht).label, k.x + 18 * s, y + 48 * s, 3 * s);
    }
    ctx.restore();
  }
  const ov = $(".b3d-beschriftung");
  function zeichnen() {
    if (!kern.plan || aufnahme) return;
    const r = wurzel.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const liste = bild(aktuelleAnsicht, r.width, r.height, true);
    const dpr = devicePixelRatio || 1;
    if (ov.width !== Math.round(r.width * dpr) || ov.height !== Math.round(r.height * dpr)) {
      ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr);
    }
    const ctx = ov.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
    if (liste.length > 1) beschriften(ctx, liste, Math.min(1, r.height / 900), leisten ? 46 : 0);
    { $(".b3d-datum").textContent = kern.datumBei(kern.zeit); $(".b3d-regler").value = kern.zeit; }
  }
  let geplant = false;
  const neuZeichnen = () => { if (geplant) return; geplant = true; requestAnimationFrame(() => { geplant = false; zeichnen(); }); };
  function groesse() {
    const r = wurzel.getBoundingClientRect();
    if (!aufnahme && r.width && r.height) renderer.setSize(r.width, r.height);
    kamera.aspect = r.width / Math.max(r.height, 1); kamera.updateProjectionMatrix();
    neuZeichnen();
  }
  new ResizeObserver(groesse).observe(wurzel);
  steuer.addEventListener("change", neuZeichnen);

  // colour mode "gewerk": the task's trade (its work step; in the plan by cost group its cost group), as in the
  // line-of-balance chart; the legend lists the trades with elements in the model, in the order of work
  const gewerkFarbe = (g) => kern.farbeVon(g);  // the one place, own colours included
  const gewerkeImModell = () => {
    const da = new Set(kern.plan.vorgaenge.filter((v) => v.elemente.length).map((v) => v.gewerk));
    return kern.gewerkListe().map((x) => x.name).filter((g) => da.has(g));
  };
  function legende() {
    const l = $(".b3d-legende");
    if (!l || !kern.plan) return;
    let e = [];
    if (farbModus === "status") e = [["--aktiv", t("3d.inArbeit")], [null, t("3d.fertigLegende")]];
    if (farbModus === "abschnitt") e = [...new Set(kern.plan.abschnitte.map((a) => "BA" + a.split(" BA").pop()))]
      .sort((a, b) => parseInt(a.slice(2)) - parseInt(b.slice(2))).map((b) => [ABSCHNITT_FARBEN[(parseInt(b.slice(2)) - 1) % 6], b]);
    if (farbModus === "gruppe") e = GRUPPEN.map((g, i) => [ABSCHNITT_FARBEN[i], g]);
    if (farbModus === "gewerk") e = gewerkeImModell().map((g) => [gewerkFarbe(g), g]);
    if (farbModus === "sollist") e = [...Object.entries(SOLLIST).map(([k, v]) => [v, t("ampel." + k)]),
      [null, kern.basisplan ? t("3d.sollistSoll", kern.basisplan.name) : t("3d.sollistOhne")]];
    // a token (--aktiv) or a trade colour, which is a datum and not a token
    l.innerHTML = e.map(([v, t]) => `<span>${v ? `<i style="background:${v.startsWith("--") ? `var(${v})` : v}"></i>` : ""}${esc(t)}</span>`).join("");
  }

  // ---- controls ------------------------------------------------------------------------------------
  {
    const sel = $(".b3d-ansicht");
    sel.innerHTML = ANSICHTEN.map((a) => `<option value="${a.id}">${a.name}</option>`).join("");
    sel.value = aktuelleAnsicht;
    sel.onchange = () => setzeAnsicht(sel.value);
    $(".b3d-farbe").onchange = (e) => setzeFarbe(e.target.value);
    $(".b3d-wachsen").onchange = (e) => { wachsen = e.target.checked; neuZeichnen(); };
    $(".b3d-linien").onchange = (e) => { linienZeigen = e.target.checked; neuZeichnen(); };
  }
  {
    $(".b3d-play").onclick = () => kern.abspielen();
    $(".b3d-regler").oninput = (e) => kern.setzeZeit(+e.target.value);
    kern.on("abspielen", (an) => { $(".b3d-play").innerHTML = symbol(an ? "anhalten" : "abspielen"); });
  }
  function setzeAnsicht(id) {
    aktuelleAnsicht = id;
    $(".b3d-ansicht").value = id;
    kameraAuf(id); neuZeichnen(); kern.melde("ansicht", id);
  }

  // ---- picking ------------------------------------------------------------------------------------
  const strahl = new THREE.Raycaster(), maus = new THREE.Vector2();
  let unten = null;
  renderer.domElement.addEventListener("pointerdown", (ev) => { unten = { x: ev.clientX, y: ev.clientY }; });
  renderer.domElement.addEventListener("pointerup", (ev) => {
    if (zeichenModus || !unten || Math.hypot(ev.clientX - unten.x, ev.clientY - unten.y) > 4 || aktuelleAnsicht === "collage") return;
    const r = renderer.domElement.getBoundingClientRect();
    maus.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    strahl.setFromCamera(maus, kamera);
    const treffer = strahl.intersectObjects(alleObjekte().filter((o) => o.mesh.visible).map((o) => o.mesh), false)
      .find((h) => !h.object.material.transparent) || null;
    if (!treffer) { if (!ev.ctrlKey && !ev.metaKey) kern.waehle({ quelle: "3d" }); return; }
    // an element, or the piece of a split element ("<id>|<section>"): it selects that piece's task
    const id = treffer.object.userData.stueck || treffer.object.userData.id;
    // Ctrl/Shift+click adds to (or takes from) the elements and pieces picked in 3D
    let ids = [id];
    if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && kern.auswahl.quelle === "3d") {
      const a = kern.auswahl, alt = new Set(a.stuecke);
      const mitStueck = new Set([...a.stuecke].map((s) => s.slice(0, s.indexOf("|"))));
      for (const x of a.direkt) if (!mitStueck.has(x)) alt.add(x);
      if (alt.has(id)) alt.delete(id); else alt.add(id);
      ids = [...alt];
    }
    const stuecke = ids.filter((x) => x.includes("|")), elemente = ids.filter((x) => !x.includes("|"));
    const vorgaenge = [...new Set([
      ...elemente.map((x) => kern.vorgangVonElement(x)?.schluessel),
      ...stuecke.map((s) => { const i = s.indexOf("|"), el = s.slice(0, i), ab = s.slice(i + 1);
        return kern.vorgaengeVonElement(el).find((x) => x.v.abschnitt === ab)?.v.schluessel; }),
    ].filter(Boolean))];
    kern.waehle({ elemente, stuecke, vorgaenge, quelle: "3d" });
  });

  // ---- drawing cut lines -------------------------------------------------------------------------------
  let zeichenModus = false, richtung = "x", ziehen = null, rechts = null, farbeVorher = "status", ansichtVorher = "gesamt";
  const TREFFER_PX = 8, KLICK_PX = 4;  // a line is hit this close to where it is drawn; a press that moves less is a click
  const tragend = objekte.filter((o) => (o.el.klasse === "IfcWall" && o.el.gewerk.startsWith("Rohbau")) || o.el.klasse === "IfcColumn");
  const raster = {};
  /** the point under the pointer on the horizontal plane at height z */
  function punktAuf(ev, z) {
    const r = renderer.domElement.getBoundingClientRect();
    maus.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    strahl.setFromCamera(maus, kamera);
    const p = new THREE.Vector3();
    return strahl.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), p) ? p : null;
  }
  /** the floor point under the pointer and its building: where the view ray meets the floor of a building's
   *  lowest storey inside that building (the nearest to the eye), or null */
  function bodenBei(ev) {
    let best = null;
    for (const gb of A.gebaeude) {
      const p = punktAuf(ev, BODEN[gb.gebaeude]);
      if (!p || p.x < gb.min[0] - 1 || p.x > gb.max[0] + 1 || p.y < gb.min[1] - 1 || p.y > gb.max[1] + 1) continue;
      const d = p.distanceTo(kamera.position);
      if (!best || d < best.d) best = { p, gb, d };
    }
    return best;
  }
  /** the cut line under the pointer, measured in the picture: the nearest of its drawn strokes within
   *  TREFFER_PX, with the height of the nearest point (a drag moves the line at that height) */
  function linieBei(ev) {
    const r = renderer.domElement.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    let best = null;
    for (const gb of A.gebaeude) for (const achse of ["x", "y"]) raster[gb.gebaeude][achse].forEach((c, i) => {
      for (const [a, b] of striche(gb, achse, c)) {
        const t = strichAbstand(a, b, kamera, r.width, r.height, mx, my);  // a stroke half behind the eye counts with its front part
        if (t && t.d < TREFFER_PX && (!best || t.d < best.d)) best = { gb, achse, i, d: t.d, z: t.z };
      }
    });
    return best;
  }
  function geschnitten(gb) {
    const r = raster[gb.gebaeude];
    const n = new Set(A.geschosse.filter((g) => g.gebaeude === gb.gebaeude).map((g) => g.name)).size || 1;
    let k = 0;
    for (const o of tragend) {
      if (o.el.gebaeude !== gb.gebaeude) continue;
      if (r.x.some((c) => o.el.min[0] + 0.05 < c && c < o.el.max[0] - 0.05) || r.y.some((c) => o.el.min[1] + 0.05 < c && c < o.el.max[1] - 0.05)) k++;
    }
    return Math.round(k / n * 10) / 10;
  }
  function zeichenInfo() {
    $(".b3d-zeichen-info").innerHTML = A.gebaeude.map((g) => {
      const r = raster[g.gebaeude];
      return `${A.gebaeude.length > 1 ? g.gebaeude + ": " : ""}${t("3d.zeichenInfo", (r.x.length + 1) * (r.y.length + 1), geschnitten(g).toLocaleString(kern.locale()))}`;
    }).join(" · ") + (kern.plan ? ` · ${t("3d.bauzeit", kern.plan.wochen)}` : "");
  }
  const uebernehmen = (gb) => kern.setzeRaster(gb.gebaeude, raster[gb.gebaeude]);
  // the local copy follows the kern after every change, undo included
  const rasterHolen = () => { for (const g of A.gebaeude) raster[g.gebaeude] = JSON.parse(JSON.stringify(kern.rasterVon(g.gebaeude))); };
  /** pick a cut line (or none): highlighted, and the button „Linie löschen“ works on it */
  function waehleLinie(l) {
    gewaehlt = l ? { gebaeude: l.gb.gebaeude, achse: l.achse, c: raster[l.gb.gebaeude][l.achse][l.i] } : null;
    $(".b3d-loeschen").disabled = !gewaehlt;
    linienZeichnen(zeichenModus ? raster : undefined); neuZeichnen();
  }
  // the picked line still there (undo, another change)? else nothing is picked
  const gewaehltDa = () => gewaehlt && raster[gewaehlt.gebaeude]?.[gewaehlt.achse].includes(gewaehlt.c);
  function linieLoeschen(l) {
    raster[l.gb.gebaeude][l.achse].splice(l.i, 1);
    if (!gewaehltDa()) { gewaehlt = null; $(".b3d-loeschen").disabled = true; }  // another line deleted: the pick stays
    uebernehmen(l.gb); zeichenInfo();
  }
  function gewaehlteLoeschen() {
    if (!gewaehltDa()) return;
    const gb = A.gebaeude.find((g) => g.gebaeude === gewaehlt.gebaeude);
    linieLoeschen({ gb, achse: gewaehlt.achse, i: raster[gb.gebaeude][gewaehlt.achse].indexOf(gewaehlt.c) });
  }
  /** looking straight down on the middle, as when the drawing mode starts (button „Draufsicht“) */
  function draufsicht() {
    const hoch = radius / Math.tan(VFOV / 2);
    kamera.position.set(mitte.x, mitte.y - hoch * 0.06, mitte.z + hoch);
    steuer.target.copy(mitte); steuer.update();
  }
  function zeichnenStarten() {
    if (zeichenModus) return;
    zeichenModus = true; gewaehlt = null; $(".b3d-loeschen").disabled = true;
    rasterHolen();  // entering changes nothing in the kern (no undo step); the first line switches to "manuell"
    farbeVorher = farbModus; farbModus = "abschnitt"; linienZeigen = true; ansichtVorher = aktuelleAnsicht;
    $(".b3d-farbe").value = "abschnitt"; $(".b3d-linien").checked = true;
    aktuelleAnsicht = geschossAnsichten.length ? geschossAnsichten[0].id : "gesamt";
    $(".b3d-ansicht").value = aktuelleAnsicht;
    // the left button draws and drags; right turns (Shift + right pans), middle pans, the wheel zooms
    steuer.mouseButtons.LEFT = null; steuer.mouseButtons.MIDDLE = THREE.MOUSE.PAN; steuer.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    draufsicht();
    kern.setzeZeit(kern.plan.arbeitstage);
    wurzel.classList.add("b3d-zeichenmodus"); $(".b3d-zeichnen").hidden = false;
    linienZeichnen(); legende(); zeichenInfo(); neuZeichnen();
  }
  function zeichnenBeenden() {
    zeichenModus = false; ziehen = null; rechts = null; gewaehlt = null; linienZeichnen(); hilfeOeffnen(false);
    wurzel.classList.remove("b3d-zeichenmodus"); $(".b3d-zeichnen").hidden = true;
    steuer.mouseButtons.LEFT = THREE.MOUSE.ROTATE; steuer.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY; steuer.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    farbModus = farbeVorher; $(".b3d-farbe").value = farbModus;
    setzeAnsicht(ansichtVorher === "collage" ? "gesamt" : ansichtVorher); legende();
  }
  const richtungSetzen = (r) => { richtung = r; wurzel.querySelectorAll(".b3d-richtung button").forEach((b) => b.classList.toggle("an", b.dataset.r === r)); };
  wurzel.querySelectorAll(".b3d-richtung button").forEach((b) => { b.onclick = () => richtungSetzen(b.dataset.r); });
  $(".b3d-fertig").onclick = zeichnenBeenden;
  $(".b3d-loeschen").onclick = gewaehlteLoeschen;
  $(".b3d-draufsicht").onclick = draufsicht;
  // „?“: the hint text opens while a mouse points at it; a click (Enter, Space, a tap) keeps it open, the next click
  // closes it, and that wins until the mouse leaves. What shows is the state, aria-expanded says it.
  const hilfe = { fest: false, zeigt: false, zuBisWeg: false };
  const hilfeZeigen = () => {
    const an = hilfe.fest || (hilfe.zeigt && !hilfe.zuBisWeg);
    $(".b3d-hilfe-ort").classList.toggle("offen", an); $(".b3d-hilfe-knopf").setAttribute("aria-expanded", String(an));
  };
  const hilfeOeffnen = (an) => { hilfe.fest = an; hilfe.zuBisWeg = !an && hilfe.zeigt; hilfeZeigen(); };
  $(".b3d-hilfe-knopf").onclick = () => hilfeOeffnen(!hilfe.fest);
  // only a mouse points; a finger's tap would leave a pointing that never ends
  $(".b3d-hilfe-ort").addEventListener("pointerenter", (ev) => { if (ev.pointerType === "mouse") { hilfe.zeigt = true; hilfeZeigen(); } });
  $(".b3d-hilfe-ort").addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") { hilfe.zeigt = false; hilfe.zuBisWeg = false; hilfeZeigen(); } });
  addEventListener("keydown", (ev) => {
    if (!zeichenModus) return;
    if (ev.key === "Escape") { if (gewaehlt) waehleLinie(null); else zeichnenBeenden(); }  // with a pick, the first Esc only drops it
    if (ev.key === "r" || ev.key === "R") richtungSetzen(richtung === "x" ? "y" : "x");
    if ((ev.key === "Delete" || ev.key === "Backspace") && gewaehltDa() && !ev.target.closest?.("input,textarea,select")) {
      ev.preventDefault(); gewaehlteLoeschen();
    }
  });
  const raster05 = (v) => Math.round(v * 2) / 2;
  renderer.domElement.addEventListener("pointerdown", (ev) => {
    if (!zeichenModus) return;
    const t = linieBei(ev);
    // right: pressed and dragged turns the view; released within KLICK_PX it deletes the line it was pressed on (pointerup)
    if (ev.button === 2) { rechts = t && !ev.shiftKey ? { t, x: ev.clientX, y: ev.clientY, bewegt: false } : null; return; }
    if (ev.button !== 0) return;
    // a line: a press without moving picks it, with moving drags it (pointermove, pointerup)
    if (t) { ev.stopImmediatePropagation(); ziehen = { ...t, x: ev.clientX, y: ev.clientY, bewegt: false }; return; }
    const boden_ = bodenBei(ev);  // where the view ray meets the floor of the drawing view
    if (!boden_) { if (gewaehlt) waehleLinie(null); return; }  // beside the buildings: drops the pick
    const { p, gb } = boden_;
    ev.stopImmediatePropagation();
    if (gewaehlt) waehleLinie(null);
    const c = raster05(richtung === "x" ? p.x : p.y);
    const [a, b] = richtung === "x" ? [gb.min[0], gb.max[0]] : [gb.min[1], gb.max[1]];
    if (c <= a + 0.5 || c >= b - 0.5) return;
    // a line already on this 0.5 m step (beside the click by more pixels than TREFFER_PX on a small building): pick it
    const da = raster[gb.gebaeude][richtung].indexOf(c);
    if (da >= 0) { waehleLinie({ gb, achse: richtung, i: da }); return; }
    raster[gb.gebaeude][richtung].push(c); uebernehmen(gb); zeichenInfo();
  }, true);
  renderer.domElement.addEventListener("pointermove", (ev) => {
    if (zeichenModus && rechts && Math.hypot(ev.clientX - rechts.x, ev.clientY - rechts.y) >= KLICK_PX) rechts.bewegt = true;  // once moved, a turn
    if (!zeichenModus || !ziehen) return;
    if (!ziehen.bewegt && Math.hypot(ev.clientX - ziehen.x, ev.clientY - ziehen.y) < KLICK_PX) return;
    const p = punktAuf(ev, ziehen.z);  // at the height where the line was grabbed, so it stays under the pointer
    if (!p) return;
    const liste = raster[ziehen.gb.gebaeude][ziehen.achse], alt = liste[ziehen.i];
    liste[ziehen.i] = raster05(ziehen.achse === "x" ? p.x : p.y);
    ziehen.bewegt = true;
    if (gewaehlt?.gebaeude === ziehen.gb.gebaeude && gewaehlt.achse === ziehen.achse && gewaehlt.c === alt) gewaehlt.c = liste[ziehen.i];
    linienZeichnen(raster); neuZeichnen();  // live preview; the kern changes only on release (one undo step)
  });
  addEventListener("pointerup", (ev) => {
    if (zeichenModus && rechts && ev.button === 2) {
      const r = rechts; rechts = null;
      if (!r.bewegt && Math.hypot(ev.clientX - r.x, ev.clientY - r.y) < KLICK_PX) linieLoeschen(r.t);
      return;
    }
    if (!zeichenModus || !ziehen) return;
    const z = ziehen; ziehen = null;
    if (!z.bewegt) { waehleLinie(z); return; }
    uebernehmen(z.gb); zeichenInfo();
  });
  renderer.domElement.addEventListener("contextmenu", (ev) => { if (zeichenModus) ev.preventDefault(); });
  kern.dienste.zeichnen = { starten: zeichnenStarten, beenden: zeichnenBeenden, get aktiv() { return zeichenModus; } };

  // ---- films ------------------------------------------------------------------------------------------
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  function videoTyp() {
    for (const typ of ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"])
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(typ)) return typ;
    return null;
  }
  const filmName = (id) => (id.startsWith("g:") ? `Geschoss_${id.split("|").pop().replace(/\W+/g, "_")}`
    : id === "gesamt" ? "4D" : id === "schnitt" ? "4D_Schnitt" : "Collage");
  kern.dienste.film = {
    /** record views in the browser; fortschritt(text) reports progress */
    async aufnehmen({ ansichten, sekunden = 20, breite = 1920, hoehe = 1080, fortschritt = () => {} }) {
      const typ = videoTyp();
      if (!typ) throw new Error(t("3d.keinRecorder"));
      const fps = 30, bilder = Math.max(30, Math.round(sekunden * fps)), endung = typ.startsWith("video/mp4") ? "mp4" : "webm";
      aufnahme = true; kern.abspielen(false);
      renderer.setPixelRatio(1); renderer.setSize(breite, hoehe, false);
      const leinwand = document.createElement("canvas"); leinwand.width = breite; leinwand.height = hoehe;
      const ctx = leinwand.getContext("2d");
      try {
        for (const [n, id] of ansichten.entries()) {
          const rec = new MediaRecorder(leinwand.captureStream(fps), { mimeType: typ, videoBitsPerSecond: breite >= 1920 ? 12e6 : 6e6 });
          const teile = [];
          rec.ondataavailable = (e) => e.data.size && teile.push(e.data);
          const fertig = new Promise((r) => { rec.onstop = r; });
          rec.start();
          for (let i = 0; i < bilder; i++) {
            tFilm = i / (bilder - 1) * kern.plan.arbeitstage;
            const liste = bild(id, breite, hoehe, false);
            ctx.drawImage(renderer.domElement, 0, 0, breite, hoehe);
            beschriften(ctx, liste, hoehe / 720);
            if (i % 15 === 0) fortschritt(t("3d.aufnahme", n + 1, ansichten.length, ansichtVon(id).name, Math.round(i / bilder * 100)));
            await pause(1000 / fps);
          }
          rec.stop(); await fertig;
          kern.herunterladen(`${kern.dateiname}_${filmName(id)}.${endung}`, new Blob(teile, { type: typ.split(";")[0] }));
        }
        return { anzahl: ansichten.length, endung };
      } finally {
        aufnahme = false; tFilm = null;
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); groesse();
      }
    },
    /** download the plan and a .bat that renders the same views with Blender/Bonsai */
    renderAuftrag({ ansichten, sekunden = 20 }) {
      const P = kern.pfade, D = kern.dateiname, plan = kern.plan;
      const fpw = Math.max(6, Math.round(sekunden * 24 / Math.max(1, plan.wochen)));
      const ifcNeu = `%~dp0${D}_Szenario.ifc`, out = `%~dp0${D}_Filme`;
      // a bare file name (app built with --oeffentlich) means: the IFC lies next to the .bat
      const ifcAlt = /^([A-Za-z]:|[\\/])/.test(P.ifc || "") ? P.ifc : `%~dp0${P.ifc}`;
      const r = (args) => `"%BLENDER%" -b --python "${P.root}\\blender\\render_4d.py" -- "${ifcNeu}" "${out}" ${args} --fpw=${fpw}`;
      const z = ["@echo off", "chcp 65001 > nul", `set "BLENDER=${P.blender}"`, `echo Bauablauf-Studio: ${A.projekt} - Render-Auftrag`,
        `"%BLENDER%" -b --python "${P.root}\\scripts\\plan_ins_ifc.py" -- "${ifcAlt}" "%~dp0${D}_Plan.json" "${ifcNeu}"`];
      const clips = [];
      const braucht = new Set(ansichten.includes("collage")
        ? ["gesamt", "schnitt", ...geschossAnsichten.slice().reverse().slice(0, 4).map((a) => a.id), ...ansichten] : ansichten);
      for (const id of braucht) {
        if (id === "collage") continue;
        if (id === "gesamt") { z.push(r("")); clips.push([id, `${out}\\${D}_Szenario_4D.mp4`]); }
        else if (id === "schnitt") { z.push(r("--schnitt")); clips.push([id, `${out}\\${D}_Szenario_4D_Schnitt.mp4`]); }
        else { const g = ansichtVon(id).geschoss; z.push(r(`--geschoss="${g.name}" --video`)); clips.push([id, `${out}\\${D}_Szenario_Geschoss_${g.name}.mp4`]); }
      }
      if (ansichten.includes("collage")) {
        const reihe = kacheln("collage", 3, 3).map((k) => clips.find(([id]) => id === k.ansicht)?.[1]).filter(Boolean);
        z.push(`"%BLENDER%" -b --python "${P.root}\\blender\\collage.py" -- "${out}\\${D}_Szenario_Collage.mp4" ${reihe.map((c) => `"${c}"`).join(" ")}`);
      }
      z.push(`echo Fertig: ${out}`, "pause");
      kern.herunterladen(`${D}_Plan.json`, kern.exportPlanJson(), "application/json");
      setTimeout(() => kern.herunterladen(`${D}_Render.bat`, z.join("\r\n") + "\r\n"), 400);
    },
  };

  // ---- feedback from the site: "fertig am" / "begonnen am" for the picked elements ------------------------
  const melden = $(".b3d-melden");
  function meldenZeigen() {
    const a = kern.auswahl, an = farbModus === "sollist" && !zeichenModus && a.quelle === "3d" && a.direkt.size > 0;
    melden.hidden = !an;
    if (!an) return;
    $(".b3d-melden-text").textContent = t("3d.melden", a.direkt.size, a.vorgaenge.size);
    const d = $(".b3d-melden-datum");
    if (!d.value || d.dataset.auto) { d.value = kern.zustand.statusdatum || kern.isoBei(Math.max(0, Math.ceil(kern.zeit) - 1)); d.dataset.auto = "1"; }
    d.max = kern.zustand.statusdatum || "";
  }
  $(".b3d-melden-datum").oninput = (e) => { delete e.target.dataset.auto; };
  melden.querySelectorAll("button[data-art]").forEach((b) => {
    b.onclick = () => {
      const a = kern.auswahl, art = b.dataset.art, datum = $(".b3d-melden-datum").value;
      // a split element picked as a piece is reported for that piece (its section's task) only
      const ids = kern.meldeIds($(".b3d-melden-fuer").value === "vorgaenge" ? "vorgaenge" : "direkt");
      try {
        const n = kern.elementeMelden(ids, { art, datum });
        hinweis3d(t("3d.melden.ok", n));
      } catch (err) { hinweis3d(err.message, true); }
    };
  });
  function hinweis3d(text, fehler = false) {
    let el = document.querySelector(".pn-toast");
    if (!el) { el = document.createElement("div"); el.className = "pn-toast"; el.setAttribute("role", "status"); document.body.append(el); }
    el.textContent = text; el.classList.toggle("pn-fehler", fehler); el.hidden = false;
    clearTimeout(hinweis3d.z); hinweis3d.z = setTimeout(() => { el.hidden = true; }, fehler ? 9000 : 5000);
  }
  kern.on("auswahl", meldenZeigen);
  kern.on("farbe", meldenZeigen);

  // ---- wiring ------------------------------------------------------------------------------------------
  function neuerPlan(plan) {
    elementVorgang = new Map();
    for (const v of plan.vorgaenge) for (const id of v.elemente) if (!v.anteile?.[id]) elementVorgang.set(id, v);
    stueckeBauen(plan);  // the cuts can change with the plan
    $(".b3d-regler").max = plan.arbeitstage;
    if (zeichenModus) { rasterHolen(); if (!gewaehltDa()) { gewaehlt = null; $(".b3d-loeschen").disabled = true; } }
    linienZeichnen(); legende(); if (zeichenModus) zeichenInfo(); neuZeichnen();
  }
  kern.on("plan", neuerPlan);
  kern.on("zeit", neuZeichnen);
  kern.on("thema", () => { linienZeichnen(); neuZeichnen(); });  // Farben aus den Tokens neu lesen
  kern.on("auswahl", (a) => {
    neuZeichnen();
    if (a.quelle !== "3d" && a.elemente.size && !zeichenModus) {  // a task picked elsewhere: frame its elements
      const box = new THREE.Box3();
      for (const id of a.elemente) { const o = nachId.get(id); if (o) box.expandByPoint(new THREE.Vector3(...o.el.min)).expandByPoint(new THREE.Vector3(...o.el.max)); }
      if (!box.isEmpty()) { steuer.target.copy(box.getCenter(new THREE.Vector3())); steuer.update(); }
    }
  });
  kameraAuf(aktuelleAnsicht);
  // deep link #farbe=sollist (also abschnitt, gruppe, gewerk)
  const farbeLink = new URLSearchParams(location.hash.slice(1)).get("farbe");
  if (["status", "abschnitt", "gruppe", "gewerk", "sollist"].includes(farbeLink)) { farbModus = farbeLink; $(".b3d-farbe").value = farbeLink; }
  if (kern.plan) neuerPlan(kern.plan);
  /** colour mode "status" | "abschnitt" | "gruppe" | "gewerk" | "sollist" */
  function setzeFarbe(f) { farbModus = f; $(".b3d-farbe").value = f; legende(); neuZeichnen(); kern.melde("farbe", f); }
  /** show or hide the built-in toolbars (groups moved elsewhere stay where they are) */
  function zeigeLeisten(oben = true, unten = true) { wurzel.querySelector(".b3d-oben").hidden = !oben; wurzel.querySelector(".b3d-unten").hidden = !unten; }
  /** the visible surface under a point of the window (client px): {x, y, z, oben: faces up}, or null; for the browser check */
  function flaecheBei(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    maus.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    strahl.setFromCamera(maus, kamera);
    const h = strahl.intersectObjects(alleObjekte().filter((o) => o.mesh.visible).map((o) => o.mesh), false).find((x) => !x.object.material.transparent);
    if (!h) return null;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    return { x: h.point.x, y: h.point.y, z: h.point.z, oben: n.z > 0.9 };
  }
  /** the floor point of the drawing view under a point of the window: {x, y, z, gebaeude}, or null; for the browser check */
  function bodenpunktBei(clientX, clientY) {
    const b = bodenBei({ clientX, clientY });
    return b && { x: b.p.x, y: b.p.y, z: b.p.z, gebaeude: b.gb.gebaeude };
  }
  /** the ids of the elements (and pieces) the last picture showed; for the browser check */
  const sichtbar = () => alleObjekte().filter((o) => o.mesh.visible).map((o) => o.stueck || o.el.id);
  const api = { setzeAnsicht, setzeFarbe, zeigeLeisten, flaecheBei, bodenpunktBei, sichtbar, erdbau, get linienFarbe() { return linienFarbe; }, gruppen, ansichten: ANSICHTEN, zeichnenStarten, get ansicht() { return aktuelleAnsicht; }, get farbe() { return farbModus; } };
  kern.dienste.ansicht3d = api;  // views and colours from any layout's buttons (bausteine.js)
  return api;
}
