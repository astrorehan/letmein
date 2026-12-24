import { type Phone, base64url, concat, passkeySignature, utf8 } from "letmein-client";
import { PHONE, type Passkey } from "./device.ts";

const ES256 = -7;

const bytesOf = (b: ArrayBuffer) => new Uint8Array(b);
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Makes a passkey on this phone. It remembers the account's name, so the phone can find the account by itself. */
export async function createPasskey(name: string): Promise<Passkey> {
  const label = PHONE === 1 ? name : `${name}, phone ${PHONE}`;
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "LetMeIn" },
      // A second passkey with the same ID would replace the first, so every one gets its own.
      user: { id: utf8(`${name}/${random(4).join("")}`), name: label, displayName: label },
      pubKeyCredParams: [{ type: "public-key", alg: ES256 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    },
  })) as PublicKeyCredential;
  const spki = (made.response as AuthenticatorAttestationResponse).getPublicKey();
  if (!spki) throw new Error("This browser can't make the kind of passkey Stellar needs.");
  // The last 65 bytes are the key itself: 4, then x and y.
  return { id: made.id, key: bytesOf(spki).slice(-65) };
}

async function assert(challenge: Uint8Array, id?: string) {
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      userVerification: "required",
      allowCredentials: id ? [{ type: "public-key", id: decode(id) }] : [],
    },
  })) as PublicKeyCredential;
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    user: response.userHandle ? new TextDecoder().decode(response.userHandle) : "",
    authenticatorData: bytesOf(response.authenticatorData),
    clientDataJSON: bytesOf(response.clientDataJSON),
    signature: bytesOf(response.signature),
  };
}

const decode = (id: string) =>
  Uint8Array.from(atob(id.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export const phoneWith = (passkey: Passkey): Phone => ({
  key: passkey.key,
  sign: async (digest) => passkeySignature(await assert(digest, passkey.id)),
});

/** Lets someone pick a passkey they already have. Returns the account's name and a way to recognise the key. */
export async function usePasskey() {
  const proof = await assert(random(32));
  const signed = concat(
    proof.authenticatorData,
    bytesOf(await crypto.subtle.digest("SHA-256", proof.clientDataJSON as BufferSource)),
  );
  const raw = rawFromDer(proof.signature);
  const madeBy = async (key: Uint8Array) => {
    const curve = { name: "ECDSA", namedCurve: "P-256" };
    const imported = await crypto.subtle.importKey("raw", key as BufferSource, curve, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, imported, raw, signed as BufferSource);
  };
  return { id: proof.id, name: proof.user.split("/")[0], madeBy };
}

/** WebAuthn gives signatures in DER. The browser's own verifier wants r and s side by side. */
function rawFromDer(der: Uint8Array) {
  const raw = new Uint8Array(64);
  for (let part = 0, at = 2; part < 2; part++) {
    const number = der.subarray(at + 2, at + 2 + der[at + 1]);
    const short = number.subarray(Math.max(0, number.length - 32));
    raw.set(short, 32 * part + 32 - short.length);
    at += 2 + der[at + 1];
  }
  return raw;
}

/** A key pair in memory that signs the way a passkey does, for people who try to break in with one. */
export async function softwarePasskey(): Promise<Phone> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return {
    key: bytesOf(await crypto.subtle.exportKey("raw", pair.publicKey)),
    async sign(digest) {
      const challenge = base64url(digest);
      const clientDataJSON = utf8(JSON.stringify({ type: "webauthn.get", challenge, origin: location.origin }));
      const authenticatorData = new Uint8Array(37);
      authenticatorData[32] = 0x05;
      const hashed = bytesOf(await crypto.subtle.digest("SHA-256", clientDataJSON as BufferSource));
      const signed = concat(authenticatorData, hashed) as BufferSource;
      const raw = bytesOf(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, signed));
      return passkeySignature({ authenticatorData, clientDataJSON, signature: derFromRaw(raw) });
    },
  };
}

function derFromRaw(raw: Uint8Array) {
  const number = (part: Uint8Array) => concat(new Uint8Array([2, 33, 0]), part);
  const both = concat(number(raw.subarray(0, 32)), number(raw.subarray(32)));
  return concat(new Uint8Array([0x30, both.length]), both);
}
