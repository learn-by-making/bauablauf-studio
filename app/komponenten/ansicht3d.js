// 3D view of the construction sequence: views (whole building, cutaway, storey plans,
// collage), colours (status, section, trade group, Soll/Ist at the cut-off date), growing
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

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
const b64 = (s, Typ) => { const bin = atob(s); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); return new Typ(buf.buffer); };
const TRANSPARENT = { "IfcCovering.CEILING": 0.25, "IfcPlate.CURTAIN_PANEL": 0.28 };
const ABSCHNITT_FARBEN = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
const GRUPPEN = ["Rohbau", "Hülle", "TGA", "Innenausbau"];
export const abschnittIndex = (a) => (parseInt(String(a).split(" BA").pop(), 10) - 1) % 6;

export function montiere3D(wurzel, kern, { ansicht = "gesamt", leisten = true, zeitleiste = true } = {}) {
  const A = kern.analyse, t = kern.t;
  wurzel.classList.add("b3d");
  wurzel.innerHTML = `
    <canvas class="b3d-beschriftung"></canvas>
    <div class="b3d-oben"${leisten ? "" : " hidden"}>
      <div class="b3d-legende b3d-gruppe" data-gruppe="3d-legende"></div>
      <div class="b3d-werkzeug">
        <label class="b3d-gruppe" data-gruppe="3d-ansichtwahl">${t("3d.ansicht")} <select class="b3d-ansicht"></select></label>
        <label class="b3d-gruppe" data-gruppe="3d-farbe">${t("3d.farbe")} <select class="b3d-farbe"><option value="status">${t("3d.f.status")}</option><option value="abschnitt">${t("3d.f.abschnitt")}</option><option value="gruppe">${t("3d.f.gruppe")}</option><option value="sollist">${t("3d.f.sollist")}</option></select></label>
        <span class="b3d-gruppe" data-gruppe="3d-schalter"><label><input type="checkbox" class="b3d-wachsen" checked> ${t("3d.wachsen")}</label>
        <label><input type="checkbox" class="b3d-linien" checked> ${t("3d.linien")}</label></span>
      </div></div>
    <div class="b3d-zeichnen" hidden>
      <b>${t("ab.zeichnen")}</b>
      <span class="b3d-richtung"><button data-r="x" class="an" title="${t("3d.senkrechtTitel")}">│ ${t("3d.senkrecht")}</button><button data-r="y" title="${t("3d.waagrechtTitel")}">─ ${t("3d.waagrecht")}</button></span>
      <span>${t("3d.zeichenHilfe")}</span>
      <span class="b3d-zeichen-info"></span>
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
    <div class="b3d-unten"${zeitleiste ? "" : " hidden"}><div class="b3d-zeit b3d-gruppe" data-gruppe="3d-zeitregler"><button class="b3d-play" title="${t("3d.abspielen")}">▶</button>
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
  szene.add(linien);
  function linienZeichnen() {
    linien.clear();
    if (!kern.plan) return;
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(css("--accent")) });
    for (const gb of A.gebaeude) {
      const r = kern.rasterVon(gb.gebaeude);
      const zu = gb.min[2] + 0.05, zo = gb.max[2] + 0.3;
      const strich = (achse, c) => {
        const pts = [];
        for (const zz of [zu, zo]) {
          if (achse === "x") pts.push(new THREE.Vector3(c, gb.min[1] - 1, zz), new THREE.Vector3(c, gb.max[1] + 1, zz));
          else pts.push(new THREE.Vector3(gb.min[0] - 1, c, zz), new THREE.Vector3(gb.max[0] + 1, c, zz));
        }
        pts.push(pts[0], pts[2], pts[1], pts[3]);
        linien.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat));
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
    AKTIV.set(css("--aktiv")); MARK.set(css("--accent"));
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
      if (o.geteilt || !zeigt(o, id)) { mesh.visible = false; continue; }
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
        if (farbModus === "abschnitt") mesh.material.color.set(css(ABSCHNITT_FARBEN[abschnittIndex(v.abschnitt)]));
        else if (farbModus === "gruppe") mesh.material.color.set(css(ABSCHNITT_FARBEN[Math.max(0, GRUPPEN.indexOf(v.gruppe))]));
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
      ctx.fillStyle = "rgba(20,20,20,.85)";
      ctx.font = `600 ${Math.round(26 * s)}px system-ui, sans-serif`;
      ctx.fillText(kern.plan ? kern.datumBei(zeitJetzt()) : "", k.x + 18 * s, y + 14 * s);
      ctx.font = `${Math.round(17 * s)}px system-ui, sans-serif`;
      ctx.fillText(ansichtVon(k.ansicht).label, k.x + 18 * s, y + 48 * s);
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

  function legende() {
    const l = $(".b3d-legende");
    if (!l || !kern.plan) return;
    let e = [];
    if (farbModus === "status") e = [["--aktiv", t("3d.inArbeit")], [null, t("3d.fertigLegende")]];
    if (farbModus === "abschnitt") e = [...new Set(kern.plan.abschnitte.map((a) => "BA" + a.split(" BA").pop()))]
      .sort((a, b) => parseInt(a.slice(2)) - parseInt(b.slice(2))).map((b) => [ABSCHNITT_FARBEN[(parseInt(b.slice(2)) - 1) % 6], b]);
    if (farbModus === "gruppe") e = GRUPPEN.map((g, i) => [ABSCHNITT_FARBEN[i], g]);
    if (farbModus === "sollist") e = [...Object.entries(SOLLIST).map(([k, v]) => [v, t("ampel." + k)]),
      [null, kern.basisplan ? t("3d.sollistSoll", kern.basisplan.name) : t("3d.sollistOhne")]];
    l.innerHTML = e.map(([v, t]) => `<span>${v ? `<i style="background:var(${v})"></i>` : ""}${t}</span>`).join("");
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
    kern.on("abspielen", (an) => { $(".b3d-play").textContent = an ? "❚❚" : "▶"; });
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
  let zeichenModus = false, richtung = "x", ziehen = null, farbeVorher = "status", ansichtVorher = "gesamt";
  const tragend = objekte.filter((o) => (o.el.klasse === "IfcWall" && o.el.gewerk.startsWith("Rohbau")) || o.el.klasse === "IfcColumn");
  const raster = {};
  function bodenpunkt(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    maus.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    strahl.setFromCamera(maus, kamera);
    const p = new THREE.Vector3();
    return strahl.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -lo.z), p) ? p : null;
  }
  const gebaeudeBei = (p) => A.gebaeude.find((g) => p.x >= g.min[0] - 1 && p.x <= g.max[0] + 1 && p.y >= g.min[1] - 1 && p.y <= g.max[1] + 1);
  function linieBei(p, gb) {
    const r = raster[gb.gebaeude], tol = Math.max(1, 0.02 * Math.max(gb.max[0] - gb.min[0], gb.max[1] - gb.min[1]));
    let best = null;
    for (const achse of ["x", "y"]) r[achse].forEach((c, i) => {
      const d = Math.abs((achse === "x" ? p.x : p.y) - c);
      if (d < tol && (!best || d < best.d)) best = { achse, i, d };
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
  function zeichnenStarten() {
    if (zeichenModus) return;
    zeichenModus = true;
    for (const g of A.gebaeude) raster[g.gebaeude] = JSON.parse(JSON.stringify(kern.rasterVon(g.gebaeude)));
    for (const g of A.gebaeude) uebernehmen(g);
    farbeVorher = farbModus; farbModus = "abschnitt"; linienZeigen = true; ansichtVorher = aktuelleAnsicht;
    $(".b3d-farbe").value = "abschnitt"; $(".b3d-linien").checked = true;
    aktuelleAnsicht = geschossAnsichten.length ? geschossAnsichten[0].id : "gesamt";
    $(".b3d-ansicht").value = aktuelleAnsicht;
    const hoch = radius / Math.tan(VFOV / 2);
    kamera.position.set(mitte.x, mitte.y - hoch * 0.06, mitte.z + hoch);
    steuer.target.copy(mitte); steuer.enableRotate = false; steuer.mouseButtons.RIGHT = null; steuer.update();
    kern.setzeZeit(kern.plan.arbeitstage);
    wurzel.classList.add("b3d-zeichenmodus"); $(".b3d-zeichnen").hidden = false;
    legende(); zeichenInfo(); neuZeichnen();
  }
  function zeichnenBeenden() {
    zeichenModus = false; ziehen = null;
    wurzel.classList.remove("b3d-zeichenmodus"); $(".b3d-zeichnen").hidden = true;
    steuer.enableRotate = true; steuer.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    farbModus = farbeVorher; $(".b3d-farbe").value = farbModus;
    setzeAnsicht(ansichtVorher === "collage" ? "gesamt" : ansichtVorher); legende();
  }
  const richtungSetzen = (r) => { richtung = r; wurzel.querySelectorAll(".b3d-richtung button").forEach((b) => b.classList.toggle("an", b.dataset.r === r)); };
  wurzel.querySelectorAll(".b3d-richtung button").forEach((b) => { b.onclick = () => richtungSetzen(b.dataset.r); });
  $(".b3d-fertig").onclick = zeichnenBeenden;
  addEventListener("keydown", (ev) => {
    if (!zeichenModus) return;
    if (ev.key === "Escape") zeichnenBeenden();
    if (ev.key === "r" || ev.key === "R") richtungSetzen(richtung === "x" ? "y" : "x");
  });
  const raster05 = (v) => Math.round(v * 2) / 2;
  renderer.domElement.addEventListener("pointerdown", (ev) => {
    if (!zeichenModus) return;
    const p = bodenpunkt(ev), gb = p && gebaeudeBei(p);
    if (!gb) return;
    const t = linieBei(p, gb);
    if (ev.button === 2) { if (t) { raster[gb.gebaeude][t.achse].splice(t.i, 1); uebernehmen(gb); zeichenInfo(); } return; }
    if (ev.button !== 0) return;
    ev.stopImmediatePropagation();
    if (t) { ziehen = { gb, ...t }; return; }
    const c = raster05(richtung === "x" ? p.x : p.y);
    const [a, b] = richtung === "x" ? [gb.min[0], gb.max[0]] : [gb.min[1], gb.max[1]];
    if (c <= a + 0.5 || c >= b - 0.5) return;
    raster[gb.gebaeude][richtung].push(c); uebernehmen(gb); zeichenInfo();
  }, true);
  renderer.domElement.addEventListener("pointermove", (ev) => {
    if (!zeichenModus || !ziehen) return;
    const p = bodenpunkt(ev);
    if (!p) return;
    raster[ziehen.gb.gebaeude][ziehen.achse][ziehen.i] = raster05(ziehen.achse === "x" ? p.x : p.y);
    kern.zustand.raster[ziehen.gb.gebaeude] = raster[ziehen.gb.gebaeude];  // live preview of the line
    linienZeichnen(); neuZeichnen();
  });
  addEventListener("pointerup", () => { if (zeichenModus && ziehen) { const gb = ziehen.gb; ziehen = null; uebernehmen(gb); zeichenInfo(); } });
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
    linienZeichnen(); legende(); if (zeichenModus) zeichenInfo(); neuZeichnen();
  }
  kern.on("plan", neuerPlan);
  kern.on("zeit", neuZeichnen);
  kern.on("auswahl", (a) => {
    neuZeichnen();
    if (a.quelle !== "3d" && a.elemente.size && !zeichenModus) {  // a task picked elsewhere: frame its elements
      const box = new THREE.Box3();
      for (const id of a.elemente) { const o = nachId.get(id); if (o) box.expandByPoint(new THREE.Vector3(...o.el.min)).expandByPoint(new THREE.Vector3(...o.el.max)); }
      if (!box.isEmpty()) { steuer.target.copy(box.getCenter(new THREE.Vector3())); steuer.update(); }
    }
  });
  kameraAuf(aktuelleAnsicht);
  // deep link #farbe=sollist (also abschnitt, gruppe)
  const farbeLink = new URLSearchParams(location.hash.slice(1)).get("farbe");
  if (["status", "abschnitt", "gruppe", "sollist"].includes(farbeLink)) { farbModus = farbeLink; $(".b3d-farbe").value = farbeLink; }
  if (kern.plan) neuerPlan(kern.plan);
  /** colour mode "status" | "abschnitt" | "gruppe" | "sollist" */
  function setzeFarbe(f) { farbModus = f; $(".b3d-farbe").value = f; legende(); neuZeichnen(); kern.melde("farbe", f); }
  /** show or hide the built-in toolbars (groups moved elsewhere stay where they are) */
  function zeigeLeisten(oben = true, unten = true) { wurzel.querySelector(".b3d-oben").hidden = !oben; wurzel.querySelector(".b3d-unten").hidden = !unten; }
  const api = { setzeAnsicht, setzeFarbe, zeigeLeisten, gruppen, ansichten: ANSICHTEN, zeichnenStarten, get ansicht() { return aktuelleAnsicht; }, get farbe() { return farbModus; } };
  kern.dienste.ansicht3d = api;  // views and colours from any layout's buttons (bausteine.js)
  return api;
}
