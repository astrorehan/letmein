import { useState } from "react";
import type { Phone } from "../App.tsx";
import { Door, type DoorState } from "../Door.tsx";
import { app } from "../lib/chain.ts";
import { usePasskey } from "../lib/webauthn.ts";
import { Problem, useTask } from "../ui.tsx";

const WAYS_IN: [DoorState, string, string][] = [
  ["open", "Your phone", "A passkey opens the door. You use it every day."],
  ["chain", "Your Google login", "The door opens on its chain: you can spend up to a daily limit."],
  ["shut", "A new phone", "It has to wait first. Your old phone sees that and can say no."],
];

export function Welcome({ phone }: { phone: Phone }) {
  const { step, error, run } = useTask();
  const [state, setState] = useState<DoorState>("shut");
  const { key, request } = phone.memory;

  const signIn = () =>
    run("Looking for your account", async () => {
      const proof = await usePasskey();
      const home = await app.find(proof.name);
      for (const rule of home ? await app.phones(home) : []) {
        if (!(await proof.madeBy(rule.key))) continue;
        phone.save({ key: { home: home!, passkey: { id: proof.id, key: rule.key }, rule: rule.id } });
        location.hash = "#/home";
        return;
      }
      throw new Error("That passkey does not open an account here.");
    });

  return (
    <>
      <section className="stage">
        <div className="words">
          <h1>Lose your phone, not your money.</h1>
          <p className="lead">A Stellar account that opens with a passkey. Your Google login is the spare key.</p>
          <div className="actions" onPointerEnter={() => setState("chain")} onPointerLeave={() => setState("shut")}>
            {key ? (
              <a className="button" href="#/home">
                Go to {key.home.name}
              </a>
            ) : request ? (
              <a className="button" href={`#/lost/${request.home.name}`}>
                Back to {request.home.name}
              </a>
            ) : (
              <a className="button" href="#/open">
                Open an account
              </a>
            )}
            <a className="button quiet" href="#/lost">
              I lost my phone
            </a>
          </div>
          {!key && (
            <button type="button" className="link" onClick={signIn} disabled={!!step}>
              {step ?? "I have a passkey here"}
            </button>
          )}
          {error && <Problem>{error}</Problem>}
          <p className="hint">Stellar testnet. The money is play money.</p>
        </div>
        <Door state={state} />
      </section>

      <section className="ways">
        {WAYS_IN.map(([door, title, text]) => (
          <article key={title}>
            <Door state={door} small />
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
      </section>

      <section className="limits">
        <h2>Know before you use it</h2>
        <ul>
          <li>Someone who has your phone and your Google account can take everything.</li>
          <li>
            Paying or asking with Google makes your Google account's ID number public. Your email address stays private.
          </li>
          <li>
            A contract can't fetch Google's signing keys, so we post them. If we posted a fake one, the daily limit and
            the wait would still hold.
          </li>
          <li>Nobody has audited the contracts.</li>
        </ul>
      </section>
      <footer className="foot">
        <a href="/privacy">Privacy</a>
      </footer>
    </>
  );
}
