import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";

/** One lumen, in the units the token contract uses. */
export const XLM = 10_000_000n;

/** The contracts for one Google: the real one, or the practice one whose key everybody has. */
export interface Realm {
  clientId: string;
  directory: string;
  verifier: string;
  keys: string;
}

/** What `deployments/testnet.json` holds. */
export interface Network {
  rpc: string;
  passphrase: string;
  explorer: string;
  token: string;
  passkeyVerifier: string;
  recoveryPolicy: string;
  limitPolicy: string;
  google: Realm;
  practice: Realm;
}

export const bytes = (b: Uint8Array | string) => xdr.ScVal.scvBytes(typeof b === "string" ? utf8(b) : b);
export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const symbol = (s: string) => xdr.ScVal.scvSymbol(s);
export const list = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
export const address = (a: string) => new Address(a).toScVal();
export const amount = (n: bigint) => nativeToScVal(n, { type: "i128" });

/** A contract struct: a map whose names are in alphabetical order. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: symbol(name), val: fields[name] })),
  );

export const utf8 = (s: string) => new TextEncoder().encode(s);

export const concat = (...parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};

export const base64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

export const fromBase64url = (s: string) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
