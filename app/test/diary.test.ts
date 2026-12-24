import assert from "node:assert/strict";
import { test } from "node:test";
import type { Happening } from "letmein-stellar";
import { type Diary, merge, read, write } from "../src/lib/diary.ts";

const got = (ledger: number): Happening => ({
  kind: "got",
  id: String(ledger).padStart(10, "0"),
  ledger,
  at: "2026-12-24T12:00:00Z",
  tx: `tx${ledger}`,
  from: "someone",
  amount: BigInt(ledger) * 10n,
});
const ledgers = (items: Happening[]) => items.map((item) => item.ledger);

test("puts both lists in order, with nothing twice", () => {
  assert.deepEqual(ledgers(merge([got(9), got(5)], [got(5), got(12), got(7)])), [12, 9, 7, 5]);
});

test("reads back what it wrote", () => {
  const diary: Diary = { items: [got(9), got(5)], from: 1, to: 10, complete: true };
  assert.deepEqual(read(write(diary)), diary);
});

test("knows that it has to look again for what it didn't write down", () => {
  const items = Array.from({ length: 100 }, (_, i) => got(1000 - i));
  const kept = read(write({ items, from: 1, to: 1001, complete: true }))!;
  assert.equal(kept.items.length, 80);
  assert.deepEqual([kept.from, kept.to, kept.complete], [921, 1001, false]);
  assert.ok(ledgers(kept.items).every((ledger) => ledger >= kept.from));
});

test("starts again when it can't be read", () => {
  assert.equal(read(null), undefined);
  assert.equal(read("{ not a diary"), undefined);
});
