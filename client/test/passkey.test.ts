import assert from "node:assert/strict";
import { type KeyObject, createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { test } from "node:test";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { base64url, fromBase64url, utf8 } from "../src/bytes.ts";
import type { Phone } from "../src/index.ts";
import { fromDer, passkeySignature, softwarePhone } from "../src/passkey.ts";

const HALF_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n / 2n;
const data = Buffer.from("anything at all");
const isGood = (key: KeyObject, signed: Uint8Array, raw: Uint8Array) =>
  verify("sha256", signed, { key, dsaEncoding: "ieee-p1363" }, raw);
const s = (raw: Uint8Array) => BigInt(`0x${Buffer.from(raw.subarray(32)).toString("hex")}`);

/** What the contract gets to see. */
const read = (signature: Uint8Array): { authenticator_data: Uint8Array; client_data: Uint8Array; signature: Uint8Array } =>
  scValToNative(xdr.ScVal.fromXdr(signature));

test("reads signatures of every length", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const lengths = new Set<number>();
  // About one number in 256 is a byte shorter than usual, so a thousand signatures have some of those.
  for (let i = 0; i < 1000; i++) {
    const der = sign("sha256", data, privateKey);
    lengths.add(der.length);
    assert.ok(isGood(publicKey, data, fromDer(der)), `${der.toString("hex")} was read wrong`);
  }
  assert.ok(lengths.size > 2);
  const tiny = fromDer(Uint8Array.from([0x30, 6, 2, 1, 1, 2, 1, 2]));
  assert.deepEqual([tiny[31], tiny[63], tiny.length], [1, 2, 64]);
});

test("gives Stellar the smaller of the two valid signatures", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  let large = 0;
  for (let i = 0; i < 50; i++) {
    const der = sign("sha256", data, privateKey);
    if (s(fromDer(der)) > HALF_ORDER) large++;
    const { signature } = read(
      passkeySignature({ authenticatorData: new Uint8Array(37), clientDataJSON: utf8("{}"), signature: der }),
    );
    assert.ok(s(signature) <= HALF_ORDER);
    assert.ok(isGood(publicKey, data, signature));
  }
  assert.ok(large > 0, "none of the fifty needed it, which should happen once in 2^50 runs");
});

/** Has a phone sign, and checks everything the contract would. */
async function signs(phone: Phone, by: Uint8Array) {
  const digest = createHash("sha256").update("an action").digest();
  const { authenticator_data, client_data, signature } = read(await phone.sign(digest));
  const { type, challenge } = JSON.parse(new TextDecoder().decode(client_data));
  assert.equal(type, "webauthn.get");
  assert.deepEqual(Buffer.from(fromBase64url(challenge)), digest);
  assert.equal(authenticator_data[32], 5, "somebody is there, and the phone knows who");

  const point = Buffer.from(by);
  assert.deepEqual([point.length, point[0]], [65, 4]);
  const jwk = { kty: "EC", crv: "P-256", x: base64url(point.subarray(1, 33)), y: base64url(point.subarray(33)) };
  const signed = Buffer.concat([authenticator_data, createHash("sha256").update(client_data).digest()]);
  return isGood(createPublicKey({ key: jwk, format: "jwk" }), signed, signature);
}

test("a phone in memory signs like a browser", async () => {
  const [phone, other] = [await softwarePhone(), await softwarePhone()];
  assert.ok(await signs(phone, phone.key));
  assert.ok(!(await signs(phone, other.key)));
});

test("a phone in memory is the same one after it was put away", async () => {
  const phone = await softwarePhone();
  const again = await softwarePhone(JSON.parse(JSON.stringify(phone.secret)));
  assert.deepEqual(again.key, phone.key);
  assert.ok(await signs(again, phone.key));
});
