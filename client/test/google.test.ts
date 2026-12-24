import assert from "node:assert/strict";
import { type JsonWebKeyInput, createPublicKey, verify } from "node:crypto";
import { test } from "node:test";
import { utf8 } from "../src/bytes.ts";
import { PRACTICE_CLIENT_ID, PRACTICE_KEY, base64url, identityOf, practiceLogin, readLogin } from "../src/index.ts";

const action = Uint8Array.from({ length: 32 }, (_, i) => i * 7);

test("knows people by the same hash as the contract", () => {
  // What `identity` answers on testnet, in the practice realm's google-verifier.
  const answer = "95ae85e4cb942a096bc9b83199b4d47b492da1f50c1b50be961b403b2a1f0e69";
  assert.equal(Buffer.from(identityOf(PRACTICE_CLIENT_ID, "100000000000000000001")).toString("hex"), answer);
});

test("a hash belongs to one person in one app", () => {
  const hashes = [
    ["app", "1"],
    ["app", "2"],
    ["app1", ""],
    ["ap", "p1"],
  ].map(([clientId, sub]) => Buffer.from(identityOf(clientId, sub)).toString("hex"));
  assert.equal(new Set(hashes).size, hashes.length);
});

test("a practice login is signed, and approves one action for one person", async () => {
  const token = await practiceLogin("ada", action);
  const [header, content, signature] = token.split(".");
  const key = createPublicKey({ key: PRACTICE_KEY, format: "jwk" } as JsonWebKeyInput);
  assert.ok(verify("sha256", utf8(`${header}.${content}`), key, Buffer.from(signature, "base64url")));

  const { sub, nonce, kid } = readLogin(token);
  assert.deepEqual([sub, nonce, kid], ["ada", base64url(action), "practice-everyone-has-this-key"]);
  const { aud, exp, iat } = JSON.parse(Buffer.from(content, "base64url").toString());
  assert.equal(aud, PRACTICE_CLIENT_ID);
  assert.equal(exp - iat, 3600);
});
