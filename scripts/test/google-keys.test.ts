import assert from "node:assert/strict";
import { test } from "node:test";
import { falseKeys, googleKeys, whatToDo } from "../google-keys.ts";

const DAY = 24 * 3600;
const NOW = 1_800_000_000;
const n = Buffer.alloc(256, 255);
const key = { kid: "a", modulus: n.toString("hex") };
const other = { kid: "a", modulus: Buffer.alloc(256, 253).toString("hex") };

test("only keys that the verifier can use are posted", () => {
  const good = { kid: "a", kty: "RSA", alg: "RS256", e: "AQAB", n: n.toString("base64url") };
  const list = [
    good,
    { ...good, kid: "b", alg: "RS512" },
    { ...good, kid: "c", e: "Aw" },
    { ...good, kid: "d", kty: "EC" },
    { ...good, kid: "e", n: Buffer.alloc(512, 255).toString("base64url") },
  ];
  assert.deepEqual(googleKeys({ keys: list }), { keys: [key], skipped: ["b", "c", "d", "e"] });
});

test("a poster says each key once, and again when it is about to age out", () => {
  const entry = { modulus: n, active_until: BigInt(NOW + 40 * DAY), revoked: false };
  const old = { ...entry, active_until: BigInt(NOW + 13 * DAY) };
  assert.equal(whatToDo(key, undefined, undefined, NOW), "post");
  assert.equal(whatToDo(key, undefined, n, NOW), "waiting");
  assert.equal(whatToDo(key, entry, undefined, NOW), "known  ");
  assert.equal(whatToDo(key, old, undefined, NOW), "post");
  assert.equal(whatToDo(key, old, n, NOW), "waiting");
  assert.equal(whatToDo(key, { ...entry, revoked: true }, undefined, NOW), "revoked");
});

test("a false key under a real name is spoken against", () => {
  const wrong = { modulus: Buffer.from(other.modulus, "hex"), active_until: BigInt(NOW + 40 * DAY), revoked: true };
  assert.equal(whatToDo(key, wrong, undefined, NOW), "post");
  assert.equal(whatToDo(key, undefined, wrong.modulus, NOW), "post");
});

test("a key that Google doesn't have raises the alarm, whatever it is called", () => {
  const posted = [key, other, { kid: "b", modulus: key.modulus }].map((p, ledger) => ({ ...p, ledger }));
  assert.deepEqual(falseKeys(posted, [key]).map((p) => p.ledger), [1, 2]);
});
