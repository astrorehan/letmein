import { EMBEDDED, PHONE } from "./device.ts";

/**
 * What a phone tells the page that shows two phones side by side, so that page can follow the story. Outside that
 * page nothing is sent.
 */
export type Moment =
  | "opened"
  | "paid"
  | "paid-with-google"
  | "lost"
  | "asked"
  | "alarm"
  | "said-no"
  | "refused"
  | "came-in"
  | "locked-out"
  | "was-locked-out";

export interface Told {
  letmein: { phone: string; moment: Moment; name?: string };
}

export function tell(moment: Moment, name?: string) {
  if (!EMBEDDED) return;
  parent.postMessage({ letmein: { phone: PHONE, moment, name } } satisfies Told, location.origin);
}

export const isTold = (data: unknown): data is Told =>
  typeof data === "object" && data !== null && typeof (data as Told).letmein?.moment === "string";
