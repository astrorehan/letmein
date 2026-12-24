/** Stellar counts time in ledgers. One takes about five seconds. */
export const LEDGER_SECONDS = 5;
const DAY = 17280;

export const WAITS: [number, string][] = [
  [12, "1 minute"],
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

/** A clock for what is left: "0:42", "12:05", "3 h 12 min", "2 days 4 h". */
export function countdown(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const hours = Math.floor(s / 3600);
  if (hours < 24) return `${hours} h ${Math.floor((s % 3600) / 60)} min`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ${hours % 24} h`;
}

/** "just now", "4 min ago", "3 h ago", "yesterday", "5 days ago" */
export function ago(iso: string, now = Date.now()) {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  if (seconds < 2 * 86400) return "yesterday";
  return `${Math.round(seconds / 86400)} days ago`;
}
