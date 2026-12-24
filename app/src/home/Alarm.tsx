import { useEffect } from "react";
import { PhoneIcon } from "../icons.tsx";
import { countdown } from "../lib/time.ts";
import { Action, Tray, useCountdown } from "../ui.tsx";

interface Props {
  /** The ledger in which they get in. */
  readyAt: number;
  ledger?: number;
  step?: string;
  onNo(): void;
}

/** Somebody signed in with the owner's Google account and wants in. Nothing on the page matters more. */
export function Alarm({ readyAt, ledger, step, onNo }: Props) {
  const left = useCountdown(readyAt, ledger);
  // The page may be in a tab that nobody is looking at.
  useEffect(() => {
    const before = document.title;
    document.title = "Someone is asking · LetMeIn";
    return () => {
      document.title = before;
    };
  }, []);
  return (
    <Tray icon={<PhoneIcon size={28} />} title="Someone is asking for this account" tone="alarm" role="alert">
      <div className="alarm">
        <p>
          They signed in with your Google account.{" "}
          {left === 0 ? "They can come in any moment." : "They get in when the time is up, unless you say no."}
        </p>
        {left !== undefined && (
          <strong className="alarm-clock money" aria-hidden="true">
            {countdown(left)}
          </strong>
        )}
        <Action type="button" kind="light" signs="passkey" step={step} onClick={onNo}>
          No, keep them out
        </Action>
      </div>
    </Tray>
  );
}
