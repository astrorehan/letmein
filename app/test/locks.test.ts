import assert from "node:assert/strict";
import { test } from "node:test";
import { pinOf } from "../src/lib/locks.ts";
import { network } from "../src/lib/network.ts";

test("a login stops at the check that google-verifier failed", () => {
  const at = (code: number) => pinOf({ contract: network.google.verifier, code });
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((code) => at(code).at), [0, 0, 0, 0, 0, 0], "it is not from Google");
  assert.deepEqual([7, 8, 9, 10].map((code) => at(code).at), [1, 2, 3, 4], "app, time, action, person");
  assert.equal(at(4).lock, "google");
});

test("other refusals belong to the other two locks", () => {
  assert.deepEqual(pinOf({ contract: network.recoveryPolicy, code: 3238 }), { lock: "wait", at: 1 });
  assert.deepEqual(pinOf({ contract: "the account", code: 3002 }), { lock: "passkey", at: 0 });
});
