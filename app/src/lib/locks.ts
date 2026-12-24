import { network } from "./network.ts";

/** What stands between a stranger and an account: a Google login, a passkey, and the wait before a new phone gets in. */
export type LockName = "google" | "passkey" | "wait";

/**
 * The lock a refusal comes from, and the pin it stops at. `google-verifier` checks in a fixed order, so its error
 * number says how far a login got: up to 6 it isn't from Google, and after that it is one check per number.
 */
export function pinOf({ contract, code }: { contract: string; code: number }): { lock: LockName; at: number } {
  if (contract === network.google.verifier) return { lock: "google", at: Math.max(0, code - 6) };
  // Whoever breaks in never asked with Google, and that is the policy's second question.
  if (contract === network.recoveryPolicy) return { lock: "wait", at: 1 };
  return { lock: "passkey", at: 0 };
}
