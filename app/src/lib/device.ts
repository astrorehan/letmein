import type { Claim, Home } from "letmein-client";
import { base64url, fromBase64url } from "letmein-client/bytes";
import { network } from "./network.ts";

const params = new URLSearchParams(location.search);

/**
 * Which phone this is. To try the lost phone story on one computer, `?phone=2` opens the site as if on another phone:
 * it has its own memory, its own passkeys and its own key for paying fees.
 */
export const PHONE = (params.get("phone") ?? "").replace(/[^a-z0-9-]/gi, "").slice(0, 12) || "1";

/** Inside the page that shows two phones side by side. */
export const EMBEDDED = window.parent !== window && params.has("embed");

/** What a phone is called in its passkeys' names, and on screen. */
export function phoneName(phone = PHONE): string | undefined {
  if (phone === "1") return undefined;
  return /^\d+$/.test(phone) ? `phone ${phone}` : `${phone} phone`;
}

export interface Passkey {
  id: string;
  key: Uint8Array;
  /** Only a practice key has this: the key itself, kept here because the browser has no passkeys. */
  secret?: JsonWebKey;
}

/** This phone is in. */
export interface Key {
  home: Home;
  passkey: Passkey;
  /** The account's rule for this phone. */
  rule: number;
}

/** This phone asked for an account and is waiting. */
export interface Request extends Claim {
  home: Home;
  passkey: Passkey;
}

export interface Memory {
  key?: Key;
  request?: Request;
  /** A passkey made for an account that this phone isn't in yet. It was made with this spare key in mind. */
  unused?: { name: string; identity: Uint8Array; passkey: Passkey };
}

/** The first thing to offer: the account this phone is in, the one it is waiting for, or a new one. */
export const wayIn = ({ key, request }: Memory) =>
  key
    ? { href: "#/home", text: `Go to ${key.home.name}` }
    : request
      ? { href: `#/lost/${request.home.name}`, text: `Back to ${request.home.name}` }
      : { href: "#/open", text: "Open an account" };

/**
 * What a phone remembers is about these contracts, so it is kept under their name. When the site moves to new ones, a
 * phone starts again. Otherwise it would think that somebody locked it out.
 */
export const HERE = `letmein/${network.passkeyVerifier.slice(0, 8)}`;
const memoryOf = (phone: string) => `${HERE}/phone/${phone}`;
export const isMemory = (name: string | null) => name === memoryOf(PHONE);

/** Browsers may refuse storage, in a private window for example. Then this phone simply forgets. */
export function stored(name: string, value?: string | null): string | null {
  try {
    if (value === undefined) return localStorage.getItem(name);
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch {
    // Nothing to do: the page still works, it just won't remember.
  }
  return null;
}

export function remember(memory: Memory, phone = PHONE) {
  const text = JSON.stringify(memory, (_, v) => (v instanceof Uint8Array ? { bytes: base64url(v) } : v));
  stored(memoryOf(phone), text);
}

function read(saved: string | null): Memory {
  if (!saved) return {};
  try {
    return JSON.parse(saved, (_, v) => (typeof v?.bytes === "string" ? fromBase64url(v.bytes) : v));
  } catch {
    return {};
  }
}

export const recall = (phone = PHONE) => read(stored(memoryOf(phone)));

export const forget = (phone = PHONE) => stored(memoryOf(phone), null);

/** Where this phone remembers accounts on contracts that the site has left. */
function elsewhere(): string[] {
  const mine = `/phone/${PHONE}`;
  try {
    return Object.keys(localStorage).filter((name) => name.startsWith("letmein") && name.endsWith(mine) && !isMemory(name));
  } catch {
    return [];
  }
}

/** The account that this phone had there. */
export const leftBehind = () => elsewhere().map((name) => read(stored(name)).key?.home.name).find(Boolean);
export const letGo = () => elsewhere().forEach((name) => stored(name, null));

const following = (phone: string) => (/^\d+$/.test(phone) ? String(Number(phone) + 1) : `${phone}-2`);

/** The address of another phone, for trying the lost phone story. */
export const nextPhone = (name: string) => `${location.pathname}?phone=${following(PHONE)}#/lost/${name}`;
