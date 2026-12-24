import { type Home, base64url, fromBase64url } from "letmein-client";

/**
 * What this phone remembers. To try the lost phone story on one computer, `?phone=2` opens the site as if on another
 * phone: it has its own memory and its own passkey.
 */
export const PHONE = Number(new URLSearchParams(location.search).get("phone")) || 1;
const MEMORY = `letmein/phone/${PHONE}`;

export interface Passkey {
  id: string;
  key: Uint8Array;
}

/** This phone is in. */
export interface Key {
  home: Home;
  passkey: Passkey;
  /** The account's rule for this phone. */
  rule: number;
}

/** This phone asked for an account and is waiting. */
export interface Request {
  home: Home;
  passkey: Passkey;
  epoch: number;
}

export interface Memory {
  key?: Key;
  request?: Request;
  /** A passkey made for an account that this phone isn't in yet. */
  unused?: { name: string; passkey: Passkey };
}

export function remember(memory: Memory) {
  localStorage.setItem(
    MEMORY,
    JSON.stringify(memory, (_, v) => (v instanceof Uint8Array ? { bytes: base64url(v) } : v)),
  );
}

export function recall(): Memory {
  const saved = localStorage.getItem(MEMORY);
  if (!saved) return {};
  return JSON.parse(saved, (_, v) => (typeof v?.bytes === "string" ? fromBase64url(v.bytes) : v));
}

export const nextPhone = (name: string) => `${location.pathname}?phone=${PHONE + 1}#/lost/${name}`;
