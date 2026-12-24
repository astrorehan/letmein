import assert from "node:assert/strict";
import { test } from "node:test";
import { BLADE, CHAMBERS, SHEAR, TRAVEL, bladePath, cutEdge, cutsOf, pinLength, tipAt } from "../src/lock/geometry.ts";

const names = Array.from({ length: 500 }, (_, i) => `ada-${i.toString(36)}`);

test("a name always gives the same key, and other names give others", () => {
  assert.deepEqual(cutsOf("ada"), cutsOf("ada"));
  for (const name of names) {
    const cuts = cutsOf(name);
    assert.equal(cuts.length, CHAMBERS.length);
    cuts.forEach((cut, i) => {
      assert.ok(cut >= 0 && cut <= 4);
      assert.notEqual(cut, cuts[i - 1], `${name} has two equal cuts side by side`);
    });
  }
  const shapes = new Set(names.map((name) => cutsOf(name).join("")));
  assert.ok(shapes.size > 300, `only ${shapes.size} shapes for ${names.length} names`);
});

test("a key brings every pin that is made for it to the line, and no other", () => {
  for (const name of names.slice(0, 100)) {
    const cuts = cutsOf(name);
    CHAMBERS.forEach((chamber, i) => {
      for (let pin = 0; pin < 5; pin++) {
        const top = tipAt(cuts, chamber) - pinLength(pin);
        assert.equal(Math.abs(top - SHEAR) < 0.01, pin === cuts[i]);
      }
    });
  }
});

test("no pin ever hangs below the key, or falls out of a lock without one", () => {
  for (let at = -TRAVEL; at <= 0; at += 7) {
    for (const chamber of CHAMBERS) {
      const tip = tipAt([4, 0, 4, 0, 4], chamber - at);
      assert.ok(tip >= BLADE.top - 0.01 && tip <= BLADE.bottom);
    }
  }
  assert.equal(tipAt([], -999), tipAt([0, 1, 2, 3, 4], -999));
});

test("draws paths without holes in them", () => {
  for (const name of names.slice(0, 50)) {
    const { outline, edge } = bladePath(cutsOf(name));
    for (const path of [outline, edge, cutEdge(cutsOf(name), 600, 40)]) assert.doesNotMatch(path, /NaN|undefined|Infinity/);
  }
});

test("a card's cut edge stays between its corners", () => {
  for (const name of names.slice(0, 50)) {
    const path = cutEdge(cutsOf(name), 600, 40);
    assert.match(path, /^M0 0L.*V0z$/);
    const points = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
    for (const [x, y] of points) assert.ok(x >= 0 && x <= 600 && y >= 0 && y <= 40, `${x} ${y}`);
  }
});

test("a card's cut edge has no sharp corner", () => {
  for (const cuts of [...names.slice(0, 50).map(cutsOf), [4, 4, 4, 4, 4], [0, 0, 0, 0, 0]]) {
    const corners = [...cutEdge(cuts, 600, 40).matchAll(/L([\d.]+) ([\d.]+)Q([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/g)];
    assert.equal(corners.length, 20);
    for (const corner of corners) {
      const [fromX, fromY, x, y, toX, toY] = corner.slice(1).map(Number);
      assert.ok(Math.hypot(fromX - x, fromY - y) > 3 && Math.hypot(toX - x, toY - y) > 3, `${cuts} at ${x} ${y}`);
    }
  }
});
