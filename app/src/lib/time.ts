/** Stellar counts time in ledgers. One takes about five seconds. */
const LEDGER_SECONDS = 5;
const DAY = 17280;

export const WAITS: [number, string][] = [
  [12, "1 minute, to try it"],
  [DAY, "1 day"],
  [3 * DAY, "3 days"],
  [7 * DAY, "7 days"],
];

/** "about 40 seconds", "about a minute", "about 3 hours" */
export function inWords(ledgers: number) {
  const seconds = Math.max(0, ledgers) * LEDGER_SECONDS;
  if (seconds < 55) return `about ${Math.max(5, seconds)} seconds`;
  if (seconds < 100) return "about a minute";
  if (seconds < 100 * 60) return `about ${Math.round(seconds / 60)} minutes`;
  if (seconds < 20 * 3600) return `about ${Math.round(seconds / 3600)} hours`;
  if (seconds < 36 * 3600) return "about a day";
  return `about ${Math.round(seconds / 86400)} days`;
}
