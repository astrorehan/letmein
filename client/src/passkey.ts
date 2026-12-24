import { bytes, concat, struct } from "./network.ts";

const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

/** What a browser gives back when a passkey signs. */
export interface Assertion {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** DER, as WebAuthn returns it. */
  signature: Uint8Array;
}

/** Turns what a passkey returns into what the contract reads. */
export const passkeySignature = ({ authenticatorData, clientDataJSON, signature }: Assertion) =>
  struct({
    authenticator_data: bytes(authenticatorData),
    client_data: bytes(clientDataJSON),
    signature: bytes(rawSignature(signature)),
  }).toXdr();

/** DER to 64 bytes, r then s. Stellar accepts only the smaller of the two valid values for s. */
function rawSignature(der: Uint8Array) {
  const number = (at: number) => {
    const end = at + 2 + der[at + 1];
    return { value: BigInt("0x" + hex(der.subarray(at + 2, end))), end };
  };
  const r = number(2);
  const s = number(r.end);
  return concat(to32(r.value), to32(s.value > P256_ORDER / 2n ? P256_ORDER - s.value : s.value));
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const to32 = (n: bigint) =>
  Uint8Array.from(n.toString(16).padStart(64, "0").match(/../g)!, (byte) => Number.parseInt(byte, 16));
