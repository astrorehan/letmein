import type { Moment } from "./story.ts";

export type Which = "old" | "new";

interface Step {
  phone: Which;
  text: string;
  hint: string;
  /** The moment on that phone that shows it is done. */
  until: Moment;
}

/** What the visitor does on the page with two phones: loses one, comes back on the other, and then plays the thief. */
export const STEPS: Step[] = [
  { phone: "old", text: "Open an account", hint: "The practice login is the quickest way.", until: "opened" },
  { phone: "old", text: "Pay the café", hint: "Your phone signs with the passkey.", until: "paid" },
  {
    phone: "new",
    text: "Now the old phone is gone. Pay from a new one",
    hint: "Your spare key can spend 10\u00a0XLM a day, right away.",
    until: "paid-with-google",
  },
  { phone: "new", text: "Ask for the whole account", hint: "The wait starts, and the old phone shows an alarm.", until: "asked" },
  { phone: "new", text: "Wait a minute, and come in", hint: "The old phone is gone, so nobody says no.", until: "came-in" },
  { phone: "new", text: "Lock the old phone out", hint: "Whoever finds it has nothing.", until: "locked-out" },
  {
    phone: "old",
    text: "Be the thief, and ask from the old phone",
    hint: "You found it, and you have the owner's Google login. You can ask two minutes after the last request.",
    until: "asked",
  },
  { phone: "new", text: "Keep the thief out", hint: "This time the alarm is on the new phone.", until: "said-no" },
];

/** How far the story is after a phone told what happened on it. */
export function after(at: number, phone: string, moment: Moment): number {
  // Someone tapped No on the old phone while the new one was waiting. So the new one has to ask again.
  if (moment === "refused" && phone === "new" && STEPS[at]?.until === "came-in") return at - 1;
  // People do things in their own order. Any later step that is done already counts, and so do those before it.
  const done = STEPS.findIndex((step, i) => i >= at && step.until === moment && step.phone === phone);
  return done < 0 ? at : done + 1;
}
