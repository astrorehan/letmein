import type { Requests } from "letmein-client";
import { useRef, useState } from "react";
import type { Phone } from "../App.tsx";
import { Door } from "../Door.tsx";
import { PayForm } from "../PayForm.tsx";
import { app, contractUrl, inXlm } from "../lib/chain.ts";
import { type Key, nextPhone } from "../lib/device.ts";
import { inWords } from "../lib/time.ts";
import { phoneWith } from "../lib/webauthn.ts";
import { Action, Problem, Receipt, usePoll, useTask } from "../ui.tsx";

export function Home({ phone, open: { home, passkey, rule } }: { phone: Phone; open: Key }) {
  const [changes, setChanges] = useState(0);
  const refresh = () => setChanges((n) => n + 1);
  const guard = useTask();
  const requests = useRef<Requests>(undefined);
  const [receipt, setReceipt] = useState<{ text: string; hash: string }>();

  const seen = usePoll(
    async () => {
      const [balance, phones, asked] = await Promise.all([
        app.balance(home.account),
        app.phones(home),
        app.requests(home, requests.current),
      ]);
      requests.current = asked;
      return { balance, phones, soonest: Math.min(...asked.waiting.map((r) => r.readyAt - asked.ledger)) };
    },
    5000,
    changes,
  );
  const approve = app.withPhone(home, rule, phoneWith(passkey));
  const lockedOut = seen && !seen.phones.some((p) => p.id === rule);
  const others = seen?.phones.filter((p) => p.id !== rule) ?? [];
  const soonest = seen?.soonest ?? Number.POSITIVE_INFINITY;

  function done(text: string, hash: string) {
    setReceipt({ text, hash });
    refresh();
  }

  const sayNo = () =>
    guard.run("Waiting for your passkey", async () => {
      const { hash } = await app.cancel(home, approve);
      done("You said no. The door stays shut.", hash);
    });
  const lockOut = (id: number) =>
    guard.run("Waiting for your passkey", async () => {
      const { hash } = await app.removePhone(home, id, approve);
      done("The other phone is locked out.", hash);
    });

  if (lockedOut) {
    return (
      <section className="stage">
        <div className="words">
          <h1>This phone was locked out</h1>
          <p className="lead">Another phone has the account now and removed this one.</p>
          <div className="actions">
            <button
              type="button"
              className="button"
              onClick={() => {
                phone.save({});
                location.hash = "#/";
              }}
            >
              Forget this account
            </button>
          </div>
        </div>
        <Door state="shut" plate={home.name} />
      </section>
    );
  }

  return (
    <section className="stage">
      <div className="words">
        {soonest < Number.POSITIVE_INFINITY && (
          <div className="alarm" role="alert">
            <h2>Someone is asking for this account</h2>
            <p>
              They used your Google login.{" "}
              {soonest > 0 ? `They get in after ${inWords(soonest)}, unless you say no.` : "They can get in now."}
            </p>
            <Action type="button" onClick={sayNo} step={guard.step}>
              No, keep them out
            </Action>
          </div>
        )}
        {others.map((other) => (
          <div className="notice" key={other.id}>
            <p>Your other phone can still open this account.</p>
            <Action type="button" quiet onClick={() => lockOut(other.id)} step={guard.step}>
              Lock it out
            </Action>
          </div>
        ))}
        {guard.error && <Problem>{guard.error}</Problem>}

        {seen && (
          <p className="lead on-small">
            {inXlm(seen.balance)} XLM in {home.name}
          </p>
        )}
        <h1>Pay someone</h1>
        <PayForm home={home} asking="Waiting for your passkey" approve={() => approve} onPaid={refresh}>
          Pay
        </PayForm>
        {receipt && <Receipt {...receipt} />}

        <div className="aside">
          <a className="link" href={nextPhone(home.name)} target="_blank" rel="noreferrer">
            Pretend this phone is lost
          </a>
          <a className="link" href={contractUrl(home.account)} target="_blank" rel="noreferrer">
            See the account on Stellar
          </a>
        </div>
      </div>
      <Door state="open" plate={home.name}>
        <strong>{seen ? inXlm(seen.balance) : "…"}</strong>
        <span>XLM</span>
      </Door>
    </section>
  );
}
