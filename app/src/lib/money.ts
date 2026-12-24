import { XLM } from "letmein-stellar";

/** "1,234.5". Exact, because people approve what they read. With fewer `digits` the rest is cut off, never rounded up. */
export function inXlm(value: bigint, digits = 7): string {
  const whole = (value / XLM).toLocaleString("en-US");
  const rest = (value % XLM).toString().padStart(7, "0").slice(0, digits).replace(/0+$/, "");
  return rest ? `${whole}.${rest}` : whole;
}

/** The same with its unit, which never ends up on the next line. */
export const xlm = (value: bigint) => `${inXlm(value)}\u00a0XLM`;

/** Reads an amount someone typed. Undefined if it isn't one, or is nothing. */
export function fromXlm(text: string): bigint | undefined {
  const match = /^(\d{0,9})(?:\.(\d{0,7}))?$/.exec(text.trim());
  if (!match) return undefined;
  const value = BigInt(match[1]) * XLM + BigInt((match[2] ?? "").padEnd(7, "0"));
  return value > 0n ? value : undefined;
}
