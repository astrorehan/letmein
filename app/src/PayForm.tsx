import type { Approve, Home } from "letmein-client";
import { type FormEvent, useState } from "react";
import { app, fromXlm, inXlm, payee } from "./lib/chain.ts";
import { Action, Problem, Receipt, useTask } from "./ui.tsx";

interface Props {
  home: Home;
  children: string;
  quiet?: boolean;
  /** What to say while the person is approving. */
  asking: string;
  /** Gives the approval. `what` is the payment in words. */
  approve(what: string): Approve;
  onPaid(): void;
  onRefused?(): void;
}

export function PayForm({ home, children, quiet, asking, approve, onPaid, onRefused }: Props) {
  const { step, error, run } = useTask();
  const [to, setTo] = useState("");
  const [value, setValue] = useState("");
  const [receipt, setReceipt] = useState<{ text: string; hash: string }>();

  function submit(event: FormEvent) {
    event.preventDefault();
    setReceipt(undefined);
    run("Finding them", async (say) => {
      const amount = fromXlm(value);
      if (!amount) throw new Error("Type an amount, such as 2.5.");
      const address = await payee(to);
      if (!address) throw new Error(`Nobody here is called ${to}.`);
      say(asking);
      try {
        const { hash } = await app.pay(home, address, amount, approve(`Pay ${inXlm(amount)} XLM to ${to.trim()}`));
        setReceipt({ text: `Paid ${inXlm(amount)} XLM.`, hash });
        setTo("");
        setValue("");
        onPaid();
      } catch (error) {
        onRefused?.();
        throw error;
      }
    });
  }

  return (
    <form onSubmit={submit}>
      <div className="pair">
        <label className="field">
          To
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="cafe"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <label className="field short">
          XLM
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="4"
            inputMode="decimal"
            autoComplete="off"
            required
          />
        </label>
      </div>
      <Action quiet={quiet} step={step}>
        {children}
      </Action>
      {error && <Problem>{error}</Problem>}
      {receipt && <Receipt {...receipt} />}
    </form>
  );
}
