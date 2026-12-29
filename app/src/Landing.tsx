import { FAKES } from "letmein-stellar/fakes";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Arrow, Down, Fingerprint, GoogleMark, Mask, PhoneIcon, WalletIcon } from "./icons.tsx";
import { type Memory, wayIn } from "./lib/device.ts";
import { contractUrl, network } from "./lib/network.ts";
import { KeyRing, WholeKey } from "./lock/Key.tsx";
import { FORGED, GOOGLE, GOOGLE_CHECKS, GOOGLE_PINS, PASSKEY, PASSKEY_CHECKS, PASSKEY_PINS } from "./lock/keys.tsx";
import { type Check, Lock, type TriedKey } from "./lock/Lock.tsx";
import { CODE, Footer } from "./Top.tsx";
import { Out, Tray, reducedMotion } from "./ui.tsx";

interface Way {
  tried: TriedKey;
  checks: Check[];
  pins: number[];
  answer: { ok: true } | { ok: false; at: number };
  title: string;
  text: string;
}

const WAYS: Way[] = [
  {
    tried: PASSKEY,
    checks: PASSKEY_CHECKS,
    pins: PASSKEY_PINS,
    answer: { ok: true },
    title: "Opens everything",
    text: "Your face, finger or PIN. This is the key for every day.",
  },
  {
    tried: GOOGLE,
    checks: GOOGLE_CHECKS,
    pins: GOOGLE_PINS,
    answer: { ok: true },
    title: "Opens 10\u00a0XLM a day",
    text: "On any phone, right away. You choose the limit.",
  },
  {
    tried: FORGED,
    checks: GOOGLE_CHECKS,
    pins: GOOGLE_PINS,
    answer: { ok: false, at: 0 },
    title: "Stays shut",
    text: "Google never signed it, and the contract checks that itself.",
  },
];

const ENDINGS: { icon: ReactNode; title: string; broken?: boolean; steps: [string, string][] }[] = [
  {
    icon: <PhoneIcon size={26} />,
    title: "You lost your phone",
    steps: [
      ["Now", "Sign in with Google on any phone and spend up to the daily limit."],
      ["The wait", "A new key is being cut. You chose how long that takes."],
      ["After it", "The new phone opens everything."],
    ],
  },
  {
    icon: <Mask size={28} />,
    title: "Someone has your Google login",
    broken: true,
    steps: [
      ["Now", "They can spend up to the daily limit, and no more."],
      ["The wait", "Your phone shows that someone is asking. You tap No."],
      ["After it", "Their key is scrap. Yours still opens everything."],
    ],
  },
];

/** What a wallet calls, and when. The wallet that `npm run any-wallet` makes calls all of them. */
const CALLS: [string, string[]][] = [
  ["Today", ["addSpareKey"]],
  ["Phone lost", ["pay", "askForAccount", "finish"]],
  ["Thief", ["requests", "cancel"]],
];
/** A wallet from that script, on Stellar. */
const KIT_WALLET = "CDNJ3YYA5MRD4LSPD5JOTE5X7SM7H2Y4T3LK2NTYK6PRCWJA2XA7K4FX";

const PROOFS: [string, string, string][] = [
  ["Google's signature is checked on chain, in 6.3% of one transaction's budget.", "Contract", "/tree/main/contracts/google-verifier"],
  ["257 of 257 public test signatures get the right answer.", "Test", "/tree/main/experiments/rsa-verify"],
  ["We removed 88 safeguards, one at a time. A test caught every one.", "Tests", "#tests"],
  ["No server of ours is in between. Your browser talks to Stellar and to Google.", "Code", "/tree/main/app"],
];

const QUESTIONS: [string, string][] = [
  [
    "Who can take everything?",
    "Only someone with your phone and your Google account. Also, if nobody looks at the old phone during the wait, the new phone gets in.",
  ],
  [
    "What becomes public?",
    "Your account's name, balance and payments, as on any public ledger. Paying or asking with Google also writes your Google account's ID number to Stellar for good. Your name and email stay private.",
  ],
  [
    "Passkeys already sync. Why do I need this?",
    "They sync inside one password manager, and only if sync is on. This is for a move from iPhone to Android, for a passkey in Windows Hello or on a security key, and for a lost password manager. If your passkey did come along, it lets you straight in.",
  ],
  [
    "Can you let someone in?",
    "We post Google's public keys, because a contract can't fetch them. A fake one would only work after a public delay, and would still meet the daily limit and the wait.",
  ],
  [
    "Is this real money?",
    "No. This is Stellar's test network, and every account starts with 100\u00a0XLM of play money.",
  ],
];

/** The vault's balance, once the rest of the site has loaded in the background. */
function useVault() {
  const [balance, setBalance] = useState<string>();
  useEffect(() => {
    let gone = false;
    const later = setTimeout(async () => {
      try {
        const [{ app }, { inXlm }] = await Promise.all([import("./lib/chain.ts"), import("./lib/money.ts")]);
        const vault = await app.find("google", "vault");
        if (vault && !gone) setBalance(inXlm(await app.balance(vault.account), 0));
      } catch (error) {
        console.warn(error);
      }
    }, 1200);
    return () => {
      gone = true;
      clearTimeout(later);
    };
  }, []);
  return balance;
}

export function Landing({ memory }: { memory: Memory }) {
  const into = wayIn(memory);
  return (
    <>
      <main>
        <div className="hero lacquer">
          <div className="wrap hero-grid">
            <div className="hero-words">
              <h1>
                Lose your phone, <span>not your money.</span>
              </h1>
              <p className="lead">A Stellar account that opens with a passkey. Your Google login is the spare key.</p>
              <div className="actions">
                <a className="button light" href={into.href}>
                  {into.text}
                </a>
                <a className="button clear" href="#/lost">
                  I lost my phone
                </a>
              </div>
              <a className="hero-demo link" href="#/demo">
                Or try losing a phone on one screen <Arrow size={18} />
              </a>
            </div>
            <Rack />
          </div>
        </div>

        <section className="endings wrap" aria-labelledby="endings-title">
          <h2 id="endings-title">
            Google can bring you back. <span>It can't rob you.</span>
          </h2>
          <div className="endings-grid">
            {ENDINGS.map(({ icon, title, broken, steps }) => (
              <Tray key={title} icon={icon} title={title}>
                <WholeKey {...GOOGLE} broken={broken} />
                <ol className="when">
                  {steps.map(([when, what]) => (
                    <li key={when}>
                      <strong>{when}</strong>
                      <span>{what}</span>
                    </li>
                  ))}
                </ol>
              </Tray>
            ))}
          </div>
        </section>

        <VaultBand />
        <Makers />

        <section className="facts wrap">
          <div>
            <h2>Check it yourself</h2>
            <ul className="proofs">
              {PROOFS.map(([what, label, path]) => (
                <li key={what}>
                  <span>{what}</span>
                  <Out href={CODE + path} className="button quiet small">
                    {label}
                  </Out>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Before you use it</h2>
            <div className="questions">
              {QUESTIONS.map(([question, answer]) => (
                <details key={question} name="questions">
                  <summary>
                    {question}
                    <Down size={20} />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer into={into} />
    </>
  );
}

/** Three keys to try in the lock. They take turns until someone picks one. */
function Rack() {
  const [at, setAt] = useState(1);
  const [picked, setPicked] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const way = WAYS[at];

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.35 });
    watcher.observe(place.current!);
    return () => watcher.disconnect();
  }, []);

  function shown() {
    if (picked || reducedMotion()) return;
    clearTimeout(turn.current);
    turn.current = setTimeout(() => setAt((i) => (i + 1) % WAYS.length), 4200);
  }
  const turn = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(turn.current), []);

  return (
    <div
      className="rack"
      ref={place}
      onPointerDown={() => {
        setPicked(true);
        clearTimeout(turn.current);
      }}
    >
      <Lock
        tried={seen ? way.tried : undefined}
        checks={way.checks}
        pins={way.pins}
        answer={way.answer}
        onShown={shown}
      />
      <div className="rack-bar">
        <div className="rack-keys" role="radiogroup" aria-label="Try a key">
          {WAYS.map(({ tried }, i) => (
            <button
              type="button"
              role="radio"
              key={tried.id}
              aria-checked={i === at}
              onClick={() => {
                setPicked(true);
                setAt(i);
              }}
              onKeyDown={(event) => {
                const step =
                  event.key === "ArrowRight" || event.key === "ArrowDown"
                    ? 1
                    : event.key === "ArrowLeft" || event.key === "ArrowUp"
                      ? -1
                      : 0;
                if (!step) return;
                event.preventDefault();
                const next = (i + step + WAYS.length) % WAYS.length;
                setPicked(true);
                setAt(next);
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
              }}
            >
              {tried.id === "passkey" ? (
                <Fingerprint size={20} />
              ) : tried.id === "google" ? (
                <GoogleMark size={18} />
              ) : (
                <Mask size={20} />
              )}
              {tried.name}
            </button>
          ))}
        </div>
        <p className="rack-says" key={way.tried.id}>
          <strong>{way.title}</strong>
          <span>{way.text}</span>
        </p>
      </div>
    </div>
  );
}

function VaultBand() {
  const vault = useVault();
  return (
    <section className="wrap" aria-labelledby="vault-title">
      <div className="vault lacquer">
        <div className="vault-words">
          <h2 id="vault-title">
            <span className="money">{vault ?? "Thousands of"}&nbsp;XLM.</span> Take them.
          </h2>
          <p className="lead">
            They are in an account called <strong>vault</strong>, and its owner's Google ID is public. You have
            everything a thief has, except Google's signature.
          </p>
          <div className="actions">
            <a className="button light" href="#/break-in">
              Try to break in <Arrow size={20} />
            </a>
            <Out href={contractUrl(network.google.verifier)} className="link">
              The lock on Stellar
            </Out>
          </div>
        </div>
        <ul className="vault-ways">
          {Object.entries(FAKES).map(([fake, { name }]) => (
            <li key={fake}>
              <a href={`#/break-in/${fake}`}>
                <Mask size={20} />
                {name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** For people who make a wallet of their own. */
function Makers() {
  return (
    <section className="makers wrap" aria-labelledby="makers-title">
      <KeyRing
        keys={[
          { id: "wallet", name: "Wallet", icon: <WalletIcon size={28} />, tone: "rose", cuts: PASSKEY_PINS },
          GOOGLE,
        ]}
      />
      <div className="makers-words">
        <h2 id="makers-title">
          Making a wallet? <span>Give it a spare key.</span>
        </h2>
        <p className="lead">
          It fits OpenZeppelin accounts as they are. We tried it on a wallet from Stellar's Smart Account Kit, and use
          it in <Out href="https://useorrery.xyz/">Orrery</Out>, our other testnet project, for passkey treasury owners.
        </p>
        <ol className="when">
          {CALLS.map(([when, calls]) => (
            <li key={when}>
              <strong>{when}</strong>
              <span className="calls">
                {calls.map((call) => (
                  <code key={call}>{call}()</code>
                ))}
              </span>
            </li>
          ))}
        </ol>
        <div className="actions">
          <Out href={`${CODE}#for-wallet-makers`} className="button">
            How to add it
          </Out>
          <Out href={contractUrl(KIT_WALLET)} className="link">
            The kit's wallet on Stellar
          </Out>
        </div>
      </div>
    </section>
  );
}
