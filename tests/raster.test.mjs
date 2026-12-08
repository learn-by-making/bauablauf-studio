// Drawing cut lines in the 3D view and undo.   node --test "tests/*.test.mjs"
// The pointer handlers in app/komponenten/ansicht3d.js need the DOM and three.js, so they cannot
// run here. `zeichnen()` below repeats their exact data writes on the kern: the local copy
// `raster`, the line drag (pointerdown, pointermove = live preview, pointerup) and adding a line.
// Keep it in step with ansicht3d.js. That entering the drawing mode writes nothing to the kern is not
// tested here (it would only test this copy): the browser check (scripts/browser_pruefen.mjs, block
// "rückgängig") covers it in the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erzeugeKern } from "../app/kern.js";

const analyse = JSON.parse(readFileSync(new URL("../demo/analyse/eichenhain.json", import.meta.url), "utf8"));
const neuerKern = () => erzeugeKern(analyse, { speichern: false });
const GB = analyse.gebaeude[0].gebaeude;

function zeichnen(k) {
  const raster = {};
  const uebernehmen = (gb) => k.setzeRaster(gb, raster[gb]);
  const rasterHolen = () => { raster[GB] = JSON.parse(JSON.stringify(k.rasterVon(GB))); };
  k.on("plan", rasterHolen);            // neuerPlan(): the local copy follows the kern, undo included
  // zeichnenStarten(): only the local copy, no write to the kern
  rasterHolen();
  return {
    hinzufuegen(achse, c) {             // pointerdown on free ground
      raster[GB][achse].push(c); uebernehmen(GB);
    },
    fertig() {},                        // zeichnenBeenden(): writes nothing to the kern
    ziehen(achse, i, c) {               // pointerdown on a line, pointermove, pointerup
      raster[GB][achse][i] = c;         // live preview: drawn from the local copy, the kern is untouched
      assert.notEqual(k.rasterVon(GB)[achse][i], c);
      uebernehmen(GB);
    },
  };
}

test("Raster: rückgängig nach dem Ziehen einer Schnittlinie holt die alte Lage zurück", () => {
  const k = neuerKern();
  const z = zeichnen(k);
  z.hinzufuegen("x", 12);
  assert.deepEqual(k.rasterVon(GB).x, [12]);
  z.ziehen("x", 0, 20);
  assert.deepEqual(k.rasterVon(GB).x, [20]);
  k.rueckgaengig();
  assert.deepEqual(k.rasterVon(GB).x, [12]);
});

test("Raster: rückgängig nach dem Hinzufügen einer Schnittlinie nimmt sie weg", () => {
  const k = neuerKern();
  const z = zeichnen(k);
  z.hinzufuegen("x", 12);
  z.hinzufuegen("y", 9);
  assert.deepEqual(k.rasterVon(GB), { x: [12], y: [9] });
  k.rueckgaengig();
  assert.deepEqual(k.rasterVon(GB), { x: [12], y: [] });
});

test("Raster: eine rückgängig gemachte Linie kommt mit der nächsten Linie nicht wieder", () => {
  const k = neuerKern();
  const z = zeichnen(k);
  z.hinzufuegen("x", 12);
  z.ziehen("x", 0, 20);
  k.rueckgaengig();
  z.hinzufuegen("y", 9);
  assert.deepEqual(k.rasterVon(GB), { x: [12], y: [9] });
});

test("Raster: ein Rückgängig nimmt genau die gesetzte Linie zurück, im Zeichenmodus und nach „Fertig“; Wiederholen bringt sie wieder", () => {
  for (const fertig of [false, true]) {
    const k = neuerKern();
    const vorher = JSON.stringify(k.rasterVon(GB)), verlauf = k.verlauf;
    const z = zeichnen(k);
    z.hinzufuegen("x", 12);
    const mit = JSON.stringify(k.rasterVon(GB));
    if (fertig) z.fertig();
    k.rueckgaengig();
    assert.equal(JSON.stringify(k.rasterVon(GB)), vorher);
    assert.deepEqual(k.verlauf, { ...verlauf, wiederholen: 1 });
    k.wiederholen();
    assert.equal(JSON.stringify(k.rasterVon(GB)), mit);
  }
});

test("Raster: dieselben Linien noch einmal (ein neues, gleiches Objekt) legen keinen Schritt an", () => {
  const k = neuerKern();
  const z = zeichnen(k);
  z.hinzufuegen("x", 12);
  const verlauf = k.verlauf;
  k.setzeRaster(GB, { x: [12], y: [] });
  assert.deepEqual(k.verlauf, verlauf);
  k.setzeRaster(GB, { x: [13], y: [] });
  assert.deepEqual(k.verlauf, { ...verlauf, rueckgaengig: verlauf.rueckgaengig + 1 });
});
