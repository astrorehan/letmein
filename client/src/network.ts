import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { utf8 } from "./bytes.ts";

/** One lumen, in the units the token contract uses. */
export const XLM = 10_000_000n;

/** The contracts for one Google: the real one, or the practice one whose key everybody has. */
export interface Realm {
  clientId: string;
  directory: string;
  verifier: string;
  keys: string;
  /** The shortest wait an account may have, in ledgers. */
  shortestWait: number;
  /** The most a Google login may ever spend in a day. */
  highestLimit: string;
}

/** The code our contracts are made from, by its hash. Known here, so that no node can slip in code of its own. */
export interface Code {
  account: string;
  guardian: string;
  verifier: string;
  directory: string;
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
  code: Code;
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
