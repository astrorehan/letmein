import assert from "node:assert/strict";
import { test } from "node:test";
import decodeQR from "qr/decode.js";
import { CORNER, dotsOf, pinsOf } from "../src/home/qr.ts";

const LINK = "https://useletmein.xyz/#/pay/ada-lovelace/12.5";

/** The dots as a picture, the way a camera would see them. */
function picture(dots: boolean[][], scale = 6, border = 4) {
  const size = (dots.length + 2 * border) * scale;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (dots[Math.floor(y / scale) - border]?.[Math.floor(x / scale) - border]) data.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
  }
  return { width: size, height: size, data };
}

test("holds the link", () => {
  assert.equal(decodeQR(picture(dotsOf(LINK))), LINK);
});

test("has a pin over every dark dot, and over no other", () => {
  const dots = dotsOf(LINK);
  const { size, pins } = pinsOf(dots);
  assert.equal(size, dots.length);
  const covered = dots.map((row) => row.map(() => false));
  for (const [, x, y, length] of pins.matchAll(/M([\d.]+) ([\d.]+)a[^v]*v([\d.]+)/g)) {
    const [column, top, dotsLong] = [Math.floor(Number(x)), Math.floor(Number(y)), Math.round(Number(length) + 0.84)];
    for (let row = top; row < top + dotsLong; row++) {
      assert.equal(covered[row][column], false);
      covered[row][column] = true;
    }
  }
  const corner = (x: number, y: number) => {
    const [left, top] = [x < CORNER, y < CORNER];
    return (left && top) || (left && y >= size - CORNER) || (top && x >= size - CORNER);
  };
  dots.forEach((row, y) => row.forEach((dark, x) => assert.equal(covered[y][x], dark && !corner(x, y), `${x} ${y}`)));
});
