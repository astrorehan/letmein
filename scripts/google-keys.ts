/** What to make of Google's list of keys. Without a network, so it can be tested. */

export interface GoogleKey {
  kid: string;
  /** In hex. */
  modulus: string;
}

export interface Posted extends GoogleKey {
  ledger: number;
}

/** The registry's entry for a key. */
export interface Entry {
  modulus: Uint8Array;
  active_until: bigint;
  revoked: boolean;
}

/** A key with less than this left, in seconds, is posted again. */
const RENEW = 14 * 24 * 3600;

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** The verifier only does RS256 with e = 65537 and 2048 bits, so a key of another kind is skipped, and said so. */
export function googleKeys(list: { keys: Record<string, string>[] }) {
  const keys: GoogleKey[] = [];
  const skipped: string[] = [];
  for (const { kid, kty, alg, e, n } of list.keys) {
    const modulus = Buffer.from(n ?? "", "base64url").toString("hex");
    const fits = kty === "RSA" && alg === "RS256" && e === "AQAB" && modulus.length === 512;
    if (fits) keys.push({ kid, modulus });
    else skipped.push(kid);
  }
  return { keys, skipped };
}

/** What a poster does about one of Google's keys, given what the registry has and what the poster said before. */
export function whatToDo({ modulus }: GoogleKey, entry: Entry | undefined, word: Uint8Array | undefined, now: number) {
  if (entry && hex(entry.modulus) === modulus) {
    if (entry.revoked) return "revoked";
    if (Number(entry.active_until) > now + RENEW) return "known  ";
  }
  return word && hex(word) === modulus ? "waiting" : "post";
}

/** Keys somebody posted that are not Google's. A poster's key may be stolen. */
export const falseKeys = (posted: Posted[], keys: GoogleKey[]) =>
  posted.filter((p) => !keys.some(({ kid, modulus }) => kid === p.kid && modulus === p.modulus));
