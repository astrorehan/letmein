import type { Happening } from "letmein-stellar";

/** What this phone has seen of an account's past. The network forgets after a week, so the phone writes it down. */
export interface Diary {
  /** Newest first. */
  items: Happening[];
  /** Every ledger from this one up to, but not including, `to` has been looked at. */
  from: number;
  to: number;
  /** There is nothing to find before `from`. */
  complete: boolean;
}

/** How many things are written down. */
const KEPT = 80;

/** Both lists in one, newest first, with nothing twice. */
export function merge(items: Happening[], more: Happening[]): Happening[] {
  const all = new Map([...items, ...more].map((item) => [item.id, item]));
  return [...all.values()].sort((a, b) => (a.id < b.id ? 1 : -1));
}

export function write(diary: Diary): string {
  const left = diary.items[KEPT];
  // What doesn't fit has to be looked up again later, so the diary starts after it.
  const kept = left ? { ...diary, items: diary.items.slice(0, KEPT), from: left.ledger + 1, complete: false } : diary;
  return JSON.stringify(kept, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
}

export function read(text: string | null): Diary | undefined {
  if (!text) return undefined;
  try {
    return JSON.parse(text, (_, v) => (typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v));
  } catch {
    return undefined;
  }
}
