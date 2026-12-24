import { Refused, explain } from "letmein-stellar";
import { NoPasskeys } from "letmein-stellar/browser";
import { useTask } from "../ui.tsx";
import { network } from "./network.ts";

/** No answer came. Every browser says it in its own words, and the SDK gives up after a while. */
const isSilence = (error: Error) =>
  (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) ||
  /^timeout of|timed out/i.test(error.message);

/** What went wrong, for the person who tried. */
export function reason(error: unknown): string {
  if (error instanceof Refused) return explain(error, network)?.text ?? "The network refused this.";
  if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError")) {
    return "Cancelled.";
  }
  if (error instanceof DOMException && error.name === "NotSupportedError") return new NoPasskeys().message;
  if (error instanceof Error && isSilence(error)) return "The network didn't answer. Check the connection and try again.";
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** `useTask`, with the contracts' refusals said in words. */
export const useWork = () => useTask(reason);
