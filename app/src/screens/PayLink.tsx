import { phoneWith } from "letmein-stellar/browser";
import { useState } from "react";
import { Send } from "../icons.tsx";
import { app, isName } from "../lib/chain.ts";
import { fromXlm, xlm } from "../lib/money.ts";
import { tell } from "../lib/story.ts";
import { PasskeyLink } from "../PasskeyLink.tsx";
import { PayForm } from "../PayForm.tsx";
import { CopyButton, Problem, Tray, useLookup, usePoll } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

interface Props {
  phone: Phone;
  name?: string;
  amount?: string;
}

/** Where a payment link leads: the payment, filled in. */
export function PayLink({ phone, name = "", amount = "" }: Props) {
  const { key } = phone.memory;
  const [paid, setPaid] = useState(0);
  const balance = usePoll(async () => (key ? app.balance(key.home.account) : undefined), 60_000, paid);
  // Anyone can write a link, so nothing in it is shown before it makes sense.
  const known = isName(name);
  const value = fromXlm(amount);
  const { answer: homes } = useLookup(known ? name : undefined, (n) => app.findAll(n), 0);
  const here = key && homes?.find((h) => h.realm === key.home.realm);
  const elsewhere = key && !here ? homes?.find((h) => h.realm !== key.home.realm) : undefined;
  const selfHash = known ? `#/pay/${name}${value ? `/${amount}` : ""}` : "#/home";

  return (
    <main className="room single">
      <Tray icon={<Send size={28} />} title={key ? `From ${key.home.name}` : "Payment link"}>
        <h1>Pay {known ? <span className="whole-name">{name}</span> : "someone"}</h1>
        {key ? (
          <>
            {elsewhere && (
              <div className="stack">
                <Problem>
                  {name} is {elsewhere.realm === "google" ? "a Google-backed account" : "a practice account"}, and you
                  are signed into {key.home.realm === "google" ? "a Google-backed account" : "a practice account"}.
                  Names stay inside their own realm — paste their Stellar address below to pay them directly.
                </Problem>
                <div className="actions">
                  <CopyButton text={elsewhere.account} label="Copy their address" />
                </div>
              </div>
            )}
            <PayForm
              home={key.home}
              signs="passkey"
              approve={() => app.withPhone(key.home, key.rule, phoneWith(key.passkey))}
              most={balance === undefined ? undefined : { value: balance, text: `You have ${xlm(balance)}.` }}
              to={elsewhere ? elsewhere.account : name}
              key={elsewhere ? elsewhere.account : name}
              amount={value ? amount : ""}
              onPaid={() => {
                setPaid((n) => n + 1);
                tell("paid");
              }}
            />
          </>
        ) : (
          <>
            <p className="lead">
              {value && `This link asks for ${xlm(value)}. `}You need an account to pay. Opening one takes a minute,
              and it comes with 100&nbsp;XLM of play money.
            </p>
            <div className="stack">
              <a className="button wide" href={known ? `#/open/pay/${name}${value ? `/${amount}` : ""}` : "#/open"}>
                Open an account
              </a>
              <a className="button quiet wide" href="#/lost">
                I have one, but lost my phone
              </a>
              <PasskeyLink phone={phone} next={selfHash} />
            </div>
          </>
        )}
      </Tray>
    </main>
  );
}
