import { type Refusal, Refused, explain } from "letmein-stellar";
import { type Attack, VAULT, attacksOn, takeWith } from "letmein-stellar/attacks";
import { FAKES, type Fake } from "letmein-stellar/fakes";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useGoogle } from "../GoogleSheet.tsx";
import { Close, Mask } from "../icons.tsx";
import { app } from "../lib/chain.ts";
import { reason } from "../lib/errors.ts";
import { type LockName, pinOf } from "../lib/locks.ts";
import { xlm } from "../lib/money.ts";
import { contractUrl, network } from "../lib/network.ts";
import type { Cuts } from "../lock/geometry.ts";
import {
  GOOGLE_CHECKS,
  GOOGLE_PINS,
  PASSKEY_CHECKS,
  PASSKEY_PINS,
  WAIT_CHECKS,
  WAIT_PINS,
} from "../lock/keys.tsx";
import { type Check, Lock, type TriedKey } from "../lock/Lock.tsx";
import { Action, Field, Out, Problem, useLive } from "../ui.tsx";

const LOCKS: Record<LockName, { checks: Check[]; pins: Cuts }> = {
  google: { checks: GOOGLE_CHECKS, pins: GOOGLE_PINS },
  passkey: { checks: PASSKEY_CHECKS, pins: PASSKEY_PINS },
  wait: { checks: WAIT_CHECKS, pins: WAIT_PINS },
};

/** One try, with the key someone picked or a token they pasted. */
interface Try extends Attack {
  name: string;
  story: string;
  /** A new number for each try, so the same key can go in twice. */
  round: number;
}

/** What came of it. Without a refusal, the question never reached the contracts. */
type Answer = { in: true } | { in: false; text: string; refusal?: Refusal };

/** A key that fits every pin before `at`, and not that one. */
const cutsUpTo = (pins: Cuts, at?: number) => pins.map((cut, i) => (i === at ? (cut + 2) % 5 : cut));

export function Vault({ first }: { first?: string }) {
  const askGoogle = useGoogle();
  const vaultLive = useLive(
    async () => {
      const home = await app.find("google", VAULT.name);
      return home && { home, money: await app.balance(home.account), owner: VAULT.owner };
    },
    60_000,
    0,
  );
  const vault = vaultLive.data;
  const [trying, setTrying] = useState<Try>();
  const [answer, setAnswer] = useState<Answer>();
  const [shown, setShown] = useState(false);
  /** Keys that were refused, by name. */
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [token, setToken] = useState("");
  const latest = useRef(0);
  const place = useRef<HTMLDivElement>(null);

  async function attempt(name: string, story: string, attack: Attack) {
    const round = ++latest.current;
    place.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setTrying({ ...attack, name, story, round });
    setAnswer(undefined);
    setShown(false);
    const result = await attack.go().then(
      (): Answer => ({ in: true }),
      (error): Answer => {
        const refusal = error instanceof Refused ? explain(error, network) : undefined;
        return { in: false, text: attack.because && refusal ? attack.because : reason(error), refusal };
      },
    );
    // Someone may have picked another key while this one was being checked.
    if (round === latest.current) setAnswer(result);
  }

  function pick(fake: Fake) {
    if (!vault) return;
    const { name, story } = FAKES[fake];
    const what = "Take everything out of the vault";
    const attack =
      fake === "my-login"
        ? takeWith(app, vault, askGoogle({ realm: "google", name: VAULT.name, what }))
        : attacksOn(app, vault)[fake];
    attempt(name, story, attack);
  }
  function paste(event: FormEvent) {
    event.preventDefault();
    if (vault) attempt("My own token", "Whatever you pasted.", takeWith(app, vault, async () => token.trim()));
  }

  // A link from the front page picks a key right away.
  const start = useRef(first);
  useEffect(() => {
    if (!vault || !start.current) return;
    if (Object.hasOwn(FAKES, start.current)) pick(start.current as Fake);
    start.current = undefined;
  }, [vault]);

  const expected = trying && pinOf(trying.stoppedBy);
  const stopped = answer && !answer.in && answer.refusal ? pinOf(answer.refusal) : undefined;
  const { checks, pins } = LOCKS[expected?.lock ?? "google"];
  const tried: TriedKey | undefined = trying && {
    id: String(trying.round),
    name: "Fake",
    icon: <Mask size={28} />,
    tone: "ghost",
    cuts: cutsUpTo(pins, answer?.in ? undefined : (stopped ?? expected)?.at),
  };

  return (
    <div className="hero lacquer">
      <main className="wrap lab">
        <div className="lab-words">
          <h1>Break in</h1>
          <p className="lead">
            {vault ? (
              <>
                There are <b className="money">{xlm(vault.money)}</b> in the account{" "}
                <a href={contractUrl(vault.home.account)} target="_blank" rel="noreferrer">
                  {VAULT.name}
                </a>
                . Pick a fake key and take them.
              </>
            ) : vaultLive.error ? (
              "Could not reach the vault on Stellar."
            ) : (
              "Finding the vault."
            )}
          </p>
          {!vault && vaultLive.error !== undefined && (
            <div className="stack">
              <Problem>{reason(vaultLive.error)}</Problem>
              <button type="button" className="button light small" onClick={vaultLive.retry}>
                Try again
              </button>
            </div>
          )}
        </div>
        <div className="lab-lock" ref={place}>
          <Lock
            tried={tried}
            checks={checks}
            pins={pins}
            answer={answer?.in ? YES : stopped && { ok: false, at: stopped.at }}
            onShown={() => {
              setShown(true);
              if (stopped && trying) setFailed((names) => new Set(names).add(trying.name));
            }}
          />
          {/* An answer that isn't about a pin has nothing to wait for. */}
          <Verdict trying={trying} answer={shown || !stopped ? answer : undefined} />
        </div>
        <ul className="fakes">
          {(Object.keys(FAKES) as Fake[]).map((fake) => (
            <li key={fake}>
              <button
                type="button"
                className="fake"
                aria-pressed={FAKES[fake].name === trying?.name}
                onClick={() => pick(fake)}
                disabled={!vault}
              >
                {failed.has(FAKES[fake].name) ? <Close size={20} /> : <Mask size={20} />}
                {FAKES[fake].name}
              </button>
            </li>
          ))}
        </ul>
        <details className="paste">
          <summary className="link">Paste a login token of your own</summary>
          <form onSubmit={paste}>
            <Field
              label="Token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="eyJhbGciOi…"
              className="grow"
              required
            />
            <Action kind="light" disabled={!vault || !token}>
              Try it
            </Action>
          </form>
        </details>
        <p className="hint lab-note">
          The real contracts on testnet check every try. Nothing is sent, so your login stays off the public record.
        </p>
      </main>
    </div>
  );
}

const YES = { ok: true } as const;

/** What the lock says, in words. */
function Verdict({ trying, answer }: { trying?: Try; answer?: Answer }) {
  if (!trying) {
    return (
      <p className="rack-says" role="status">
        <strong>Well?</strong>
        <span>You have everything a thief has, except Google's signature.</span>
      </p>
    );
  }
  if (!answer) {
    return (
      <p className="rack-says" role="status">
        <strong>Asking the contract</strong>
        <span>{trying.story}</span>
      </p>
    );
  }
  const refusal = answer.in ? undefined : answer.refusal;
  return (
    <p className="rack-says" role="status" key={trying.round}>
      <strong>
        {answer.in ? "The contracts said yes. Please tell us how you did that." : `${refusal ? "No. " : ""}${answer.text}`}
      </strong>
      {refusal ? (
        <Out href={contractUrl(refusal.contract)}>
          Error {refusal.code} from {refusal.by}
        </Out>
      ) : (
        <span>{trying.story}</span>
      )}
    </p>
  );
}
