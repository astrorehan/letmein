import assert from "node:assert/strict";
import { test } from "node:test";
import { fromXlm, inXlm } from "../src/lib/money.ts";
import { ago, countdown, inWords } from "../src/lib/time.ts";

test("writes amounts exactly, and never rounds them up", () => {
  assert.equal(inXlm(50_000_000_000n), "5,000");
  assert.equal(inXlm(875_000_000n), "87.5");
  assert.equal(inXlm(1n), "0.0000001");
  assert.equal(inXlm(99_999_999n, 2), "9.99");
  assert.equal(inXlm(12_345_678_901_234_567n), "1,234,567,890.1234567");
});

test("reads the amounts people type, and nothing else", () => {
  assert.equal(fromXlm("10"), 100_000_000n);
  assert.equal(fromXlm(" 2.5 "), 25_000_000n);
  assert.equal(fromXlm("2."), 20_000_000n);
  assert.equal(fromXlm(".5"), 5_000_000n);
  assert.equal(fromXlm("0.0000001"), 1n);
  for (const text of ["", ".", "0", "0.0", "-1", "1e3", "1,000", "ten", "1.23456789", "1 0", "9999999999"]) {
    assert.equal(fromXlm(text), undefined, `"${text}"`);
  }
});

test("an amount survives being written and read again", () => {
  for (const value of [1n, 10n, 12_345n, 99_999_999n, 100_000_001n, 9_999_999_990_000_000n]) {
    assert.equal(fromXlm(inXlm(value).replaceAll(",", "")), value);
  }
});

test("says how long a wait is", () => {
  const DAY = 17280;
  assert.deepEqual([1, 8, 12, 60, 720, DAY, 3 * DAY, 7 * DAY].map(inWords), [
    "about 5 seconds",
    "about 40 seconds",
    "about a minute",
    "about 5 minutes",
    "about 60 minutes",
    "about a day",
    "about 3 days",
    "about 7 days",
  ]);
});

test("counts down", () => {
  assert.deepEqual([-3, 0, 41.2, 65, 3599, 3600, 90_000, 200_000].map(countdown), [
    "0:00",
    "0:00",
    "0:42",
    "1:05",
    "59:59",
    "1 h 0 min",
    "1 day 1 h",
    "2 days 7 h",
  ]);
});

test("says how long ago something was", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const before = (seconds: number) => ago(new Date(now - seconds * 1000).toISOString(), now);
  assert.deepEqual([-20, 10, 50, 600, 7200, 100_000, 400_000].map(before), [
    "just now",
    "just now",
    "1 min ago",
    "10 min ago",
    "2 h ago",
    "yesterday",
    "5 days ago",
  ]);
});
