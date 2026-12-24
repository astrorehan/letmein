import {
  type Phone,
  base64url,
  concat,
  fromBase64url,
  fromDer,
  passkeySignature,
  softwarePhone,
  utf8,
} from "letmein-client";
import { type Passkey, phoneName } from "./device.ts";

const ES256 = -7;
export const NO_PASSKEYS = "This browser has no passkeys.";

const bytesOf = (b: ArrayBuffer) => new Uint8Array(b);
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Half of a spare key's hash. A passkey's user ID holds 64 bytes, and this is plenty to tell two people apart. */
const mark = (identity: Uint8Array) => base64url(identity.subarray(0, 16));

/**
 * Whether the browser can make a passkey by itself, or with a phone nearby. If not, a password manager may still do it,
 * so nobody should be kept from trying.
 */
export async function hasPasskeys(): Promise<boolean> {
  if (!globalThis.PublicKeyCredential) return false;
  const can = await PublicKeyCredential.getClientCapabilities?.();
  if (!can) return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  return !!(can.passkeyPlatformAuthenticator || can.hybridTransport);
}

/** A key for trying LetMeIn in a browser without passkeys. It stays in this browser and signs without asking anyone. */
export async function practiceKey(): Promise<Passkey> {
  const { key, secret } = await softwarePhone();
  return { id: base64url(random(16)), key, secret };
}

/**
 * Makes a passkey on this phone. It remembers the account's name, so the phone can find the account by itself, and its
 * spare key: somebody else could open an account with that name and with this passkey, but with their own Google login.
 */
export async function createPasskey(name: string, identity: Uint8Array): Promise<Passkey> {
  if (!globalThis.PublicKeyCredential) throw new Error(NO_PASSKEYS);
  const phone = phoneName();
  const label = phone ? `${name}, ${phone}` : name;
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "LetMeIn" },
      // A second passkey with the same ID would replace the first, so every one gets its own.
      user: { id: utf8(`${name}/${random(4).join("")}/${mark(identity)}`), name: label, displayName: label },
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
      allowCredentials: id ? [{ type: "public-key", id: fromBase64url(id) as BufferSource }] : [],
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

export const phoneWith = ({ id, key, secret }: Passkey): Phone => ({
  key,
  sign: async (digest) =>
    secret ? (await softwarePhone(secret)).sign(digest) : passkeySignature(await assert(digest, id)),
});

/** Lets someone pick a passkey they already have. Returns the account's name, and ways to recognise the account. */
export async function usePasskey() {
  const proof = await assert(random(32));
  const signed = concat(
    proof.authenticatorData,
    bytesOf(await crypto.subtle.digest("SHA-256", proof.clientDataJSON as BufferSource)),
  );
  const signature = fromDer(proof.signature) as BufferSource;
  const madeBy = async (key: Uint8Array) => {
    const curve = { name: "ECDSA", namedCurve: "P-256" };
    const imported = await crypto.subtle.importKey("raw", key as BufferSource, curve, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, imported, signature, signed as BufferSource);
  };
  const [name, , spare] = proof.user.split("/");
  /** Whether this is the spare key the passkey was made with. Passkeys from before 25 December 2026 don't say. */
  const knows = (identity: Uint8Array) => !spare || spare === mark(identity);
  return { id: proof.id, name, madeBy, knows };
}
