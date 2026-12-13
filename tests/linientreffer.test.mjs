// Linientreffer: how near the pointer is to a drawn stroke of a cut line (app/linientreffer.js),
// with a real three.js camera.   node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../app/vendor/three/three.module.min.js";
import { strichAbstand } from "../app/linientreffer.js";

const BREITE = 1600, HOEHE = 900;
/** a camera as in the 3D view (z up), low beside a building, looking along +y */
function kamera() {
  const k = new THREE.PerspectiveCamera(45, BREITE / HOEHE, 0.1, 5000);
  k.up.set(0, 0, 1);
  k.position.set(0, 0, 3);
  k.lookAt(0, 20, 0);
  k.updateMatrixWorld();
  return k;
}
const imBild = (v, k) => { const q = v.clone().project(k); return [(q.x + 1) / 2 * BREITE, (1 - q.y) / 2 * HOEHE]; };

test("Linientreffer: a stroke with one end behind the eye is hit where its front part is drawn", () => {
  const k = kamera();
  // the bottom stroke of a cut line along y: it starts 10 m behind the eye and ends 30 m in front
  const a = new THREE.Vector3(2, -10, 0.05), b = new THREE.Vector3(2, 30, 0.05);
  const vorne = new THREE.Vector3(2, 10, 0.05);
  const [mx, my] = imBild(vorne, k);
  const t = strichAbstand(a, b, k, BREITE, HOEHE, mx, my);
  assert.ok(t, "the stroke is not skipped");
  assert.ok(t.d < 0.5, `pointer on the drawn part: ${t.d} px`);
  assert.ok(Math.abs(t.z - 0.05) < 1e-6, "the height of the hit point is the stroke's");
  // 100 px beside it is no hit
  assert.ok(strichAbstand(a, b, k, BREITE, HOEHE, mx + 100, my).d > 8);
});

test("Linientreffer: a stroke that lies wholly behind the eye cannot be hit", () => {
  const k = kamera();
  const a = new THREE.Vector3(2, -10, 0.05), b = new THREE.Vector3(-2, -5, 0.05);
  assert.equal(strichAbstand(a, b, k, BREITE, HOEHE, BREITE / 2, HOEHE / 2), null);
});

test("Linientreffer: a stroke wholly in front is measured as drawn", () => {
  const k = kamera();
  const a = new THREE.Vector3(-5, 15, 0.05), b = new THREE.Vector3(-5, 15, 12);  // an upright
  const [mx, my] = imBild(new THREE.Vector3(-5, 15, 6), k);
  const t = strichAbstand(a, b, k, BREITE, HOEHE, mx + 3, my);
  assert.ok(Math.abs(t.d - 3) < 0.01, `3 px beside the upright: ${t.d}`);
});
