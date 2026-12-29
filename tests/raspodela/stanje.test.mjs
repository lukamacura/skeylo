// Dodeljeno, isplaćeno i preostalo iz pay stavki (public/os-app/raspodela.js).
// Pokretanje: node --test tests/raspodela/stanje.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const window = {};
vm.runInNewContext(
  readFileSync(
    new URL("../../public/os-app/raspodela.js", import.meta.url),
    "utf8",
  ),
  { window, addEventListener() {}, matchMedia: () => ({ matches: false }) },
);
const st = (a, pays) => {
  const r = window.SKRaspodelaCalc.state(
    a,
    pays.map((p) => (typeof p === "number" ? { amount: p, cur: "RSD" } : p)),
    117,
  );
  return [r.assigned, r.paid, r.left].map((v) => v / 100);
};

test("dodeljeno nije isplata", () =>
  assert.deepEqual(st(318308, []), [318308, 0, 318308]));
test("četiri dela, pa brisanje jednog", () => {
  assert.deepEqual(
    st(318308, [70000, 39000, 40000, 8000]),
    [318308, 157000, 161308],
  );
  assert.deepEqual(st(318308, [70000, 39000, 40000]), [318308, 149000, 169308]);
});
test("stara cela isplata: ništa ne preostaje", () =>
  assert.deepEqual(st(159904, [159904]), [159904, 159904, 0]));
test("više od dodeljenog i osoba bez dodele", () => {
  assert.deepEqual(st(1000, [1500]), [1000, 1500, -500]);
  assert.deepEqual(st(undefined, [500]), [0, 500, -500]);
});
test("pare se ne gube, evri po kursu", () => {
  assert.deepEqual(st(0.3, [0.1, 0.2]), [0.3, 0.3, 0]);
  assert.deepEqual(
    st(11700, [{ amount: 50, cur: "EUR" }]),
    [11700, 5850, 5850],
  );
});
