import type { Approve, Home } from "letmein-stellar";
import { type FormEvent, type ReactNode, useState } from "react";
import { Check, Person } from "./icons.tsx";
import { app, familiarNames, isAddress, isName, nameOf, payee, short } from "./lib/chain.ts";
import { EMBEDDED } from "./lib/device.ts";
import { useWork } from "./lib/errors.ts";
import { fromXlm, xlm } from "./lib/money.ts";
import { txUrl } from "./lib/network.ts";
import { Action, type ActionProps, Field, Out, Problem, useLookup } from "./ui.tsx";

/** What signs the payment: the passkey on this phone, or the account's spare key. */
type Signer = "passkey" | Home["realm"];

const LOOKS: Record<Signer, Pick<ActionProps, "kind" | "signs" | "icon">> = {
  passkey: { signs: "passkey" },
  google: { kind: "google", signs: "google" },
  practice: { kind: "quiet", icon: <Person size={22} /> },
};

interface Props {
  home: Home;
  signs: Signer;
  /** Gives the approval. `what` is the payment in words. */
  approve(what: string): Approve;
  /** What may be spent, and what to say about it. */
  most?: { value: bigint; text: string };
  /** Filled in already, from a payment link. */
  to?: string;
  amount?: string;
  onPaid(): void;
}

interface Payee {
  address?: string;
  name?: string;
  /** Who that is, or why there is no address. */
  status?: string;
  wrong?: boolean;
}

/**
 * Who the text in the field stands for, found while it is typed. Only names of the payer's own realm count: anyone can
 * sign in as the owner of a practice account, so real money must never find one by its name.
 */
function usePayee(text: string, realm: Home["realm"]): Payee {
  const to = text.trim();
  const name = to.toLowerCase();
  const { answer, looking, failed } = useLookup(isName(name) ? name : undefined, async (n) => (await payee(realm, n)) ?? null);
  if (isAddress(to)) return { address: to, name: nameOf(to), status: "A Stellar address" };
  if (looking) return { status: "Looking" };
  if (failed) return { status: "Stellar didn't answer. Type it again.", wrong: true };
  if (answer) {
    const { account } = answer;
    // Names look alike, addresses don't.
    const which = realm === "practice" ? "a practice account" : short(account);
    return { address: account, name, status: `${name} is here, ${which}` };
  }
  if (answer === null || (to.length > 2 && !isName(name))) return { status: "Nobody here has that name.", wrong: true };
  return {};
}

export function PayForm({ home, signs, approve, most, onPaid, ...given }: Props) {
  const { step, error, run, clear } = useWork();
  const [to, setTo] = useState(given.to ?? "");
  const [value, setValue] = useState(given.amount ?? "");
  const [paid, setPaid] = useState<{ text: string; hash: string }>();
  const person = usePayee(to, home.realm);
  const amount = fromXlm(value);
  const tooMuch = !!most && amount !== undefined && amount > most.value;

  function submit(event: FormEvent) {
    event.preventDefault();
    const { address, name } = person;
    if (!address || !amount) return;
    run(signs === "passkey" ? "Waiting for your passkey" : "Waiting for your login", async () => {
      const what = `${xlm(amount)} to ${name}`;
      const { hash } = await app.pay(home, address, amount, approve(`Pay ${what}`));
      setPaid({ text: `Paid ${what}.`, hash });
      onPaid();
    });
  }
  function again() {
    setPaid(undefined);
    setTo("");
    setValue("");
  }

  if (paid) {
    return (
      <div className="paid" role="status">
        <span className="paid-mark">
          <Check size={34} />
        </span>
        <strong>{paid.text}</strong>
        <div className="actions">
          <Out href={txUrl(paid.hash)} className="button quiet small">
            On Stellar
          </Out>
          <button type="button" className="button quiet small" onClick={again}>
            Pay again
          </button>
        </div>
      </div>
    );
  }

  const status: ReactNode = person.address ? (
    <>
      <Check size={17} /> {person.status}
    </>
  ) : (
    person.status
  );
  return (
    <form className="pay" onSubmit={submit}>
      <Field
        label="To"
        value={to}
        onChange={(e) => {
          setTo(e.target.value);
          clear();
        }}
        placeholder="Name or address"
        icon={<Person size={20} />}
        unit={!to && <Suggestions except={home.name} includeCafe={EMBEDDED || home.realm === "practice"} onPick={setTo} />}
        status={status ?? ""}
        tone={person.address ? "ok" : person.wrong ? "no" : undefined}
        required
        disabled={!!step}
      />
      <Field
        label="Amount"
        className="amount"
        value={value}
        onChange={(e) => {
          setValue(e.target.value.replace(",", "."));
          clear();
        }}
        placeholder="0"
        inputMode="decimal"
        unit="XLM"
        status={most?.text}
        tone={tooMuch ? "no" : undefined}
        required
        disabled={!!step}
      />
      <Action
        className="wide"
        {...LOOKS[signs]}
        step={step}
        disabled={!person.address || !amount || (tooMuch && signs !== "practice")}
      >
        {amount && person.address ? `Pay ${xlm(amount)}` : "Pay"}
      </Action>
      {error && <Problem>{error}</Problem>}
    </form>
  );
}

function Suggestions({
  except,
  includeCafe,
  onPick,
}: {
  except: string;
  includeCafe: boolean;
  onPick(name: string): void;
}) {
  const names = familiarNames(except, includeCafe);
  if (!names.length) return null;
  return (
    <span className="suggestions">
      {names.map((name) => (
        <button type="button" className="chip" key={name} onClick={() => onPick(name)}>
          {name}
        </button>
      ))}
    </span>
  );
}
