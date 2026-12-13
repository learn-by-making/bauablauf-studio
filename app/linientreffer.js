// Bauablauf-Studio — whether the pointer hits a drawn stroke of a cut line in the drawing view
// (Linientreffer), measured in the picture, without a DOM.
//
//   strichAbstand(a, b, kamera, breite, hoehe, mx, my) → { d, z } or null
//
// a, b are the stroke's ends in the world (THREE.Vector3), kamera the view's camera (its matrices up to
// date), breite × hoehe the canvas in px, mx, my the pointer in canvas px. d is the distance in px from
// the pointer to the stroke as drawn, z the height of the stroke's point nearest to the pointer (a drag
// moves the line at that height). A stroke with one end behind the eye is cut at the near plane, the
// part in front can be hit; null: the whole stroke lies behind the eye.
//
// GPL-3.0-or-later, part of bauablauf-4d.

export function strichAbstand(a, b, kamera, breite, hoehe, mx, my) {
  const imBild = (v) => { const q = v.clone().project(kamera); return [(q.x + 1) / 2 * breite, (1 - q.y) / 2 * hoehe]; };
  // how far a point lies in front of the near plane (a little more, so a cut end projects safely)
  const vorn = (v) => -v.clone().applyMatrix4(kamera.matrixWorldInverse).z - kamera.near * 1.01;
  const da = vorn(a), db = vorn(b);
  if (da < 0 && db < 0) return null;
  if (da < 0) a = a.clone().lerp(b, da / (da - db));
  else if (db < 0) b = b.clone().lerp(a, db / (db - da));
  const pa = imBild(a), pb = imBild(b);
  const dx = pb[0] - pa[0], dy = pb[1] - pa[1], l2 = dx * dx + dy * dy;
  const s = l2 ? Math.max(0, Math.min(1, ((mx - pa[0]) * dx + (my - pa[1]) * dy) / l2)) : 0;
  return { d: Math.hypot(pa[0] + s * dx - mx, pa[1] + s * dy - my), z: a.z + s * (b.z - a.z) };
}
