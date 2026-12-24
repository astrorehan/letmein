import { Refused } from "letmein-client";
import { network } from "./chain.ts";

/** What the contracts' error numbers mean, in words. */
const LOGIN: Record<number, string> = {
  1: "That is not a Google login.",
  2: "Google never signs a login that way.",
  3: "Google has no key with that name.",
  4: "Google did not sign that.",
  5: "That login can be read in more than one way.",
  6: "That login is not from Google.",
  7: "That login was made for another app.",
  8: "That login has expired.",
  9: "That login approves something else.",
  10: "That is a different Google account.",
};
const REASONS: Record<string, Record<number, string>> = {
  [network.google.verifier]: LOGIN,
  [network.practice.verifier]: LOGIN,
  [network.google.directory]: { 1: "Someone has that name already." },
  [network.practice.directory]: { 1: "Someone has that name already." },
  [network.token]: {
    10: "There is not enough money in the account.",
    14: "That address is new. It needs at least 1 XLM to start.",
  },
  [network.limitPolicy]: { 3221: "That is more than the daily limit." },
  [network.recoveryPolicy]: {
    3236: "This phone has already asked.",
    3238: "The wait is not over, or the owner said no.",
  },
};
const ACCOUNT: Record<number, string> = {
  3000: "This phone was locked out.",
  3002: "That key does not belong to this account.",
  3003: "That passkey did not sign this.",
  3006: "That key does not belong to this account.",
  3016: "That key does not belong to this account.",
};

export function reason(error: unknown): { text: string; code?: number } {
  if (error instanceof Refused) {
    for (const { contract, code } of error.failures) {
      const text = (REASONS[contract] ?? ACCOUNT)[code];
      if (text) return { text, code };
    }
    return { text: "The network refused this." };
  }
  if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError")) {
    return { text: "Cancelled." };
  }
  return { text: error instanceof Error ? error.message : "Something went wrong." };
}
