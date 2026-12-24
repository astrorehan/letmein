import { XLM, base64url, identityOf, readLogin } from "letmein-stellar";
import { phoneWith } from "letmein-stellar/browser";
import { type ReactNode, useEffect, useState } from "react";
import { practiceOwner, useGoogleWindow } from "../GoogleSheet.tsx";
import { Check, Fingerprint, GoogleMark, Person } from "../icons.tsx";
import { app, isName, playMoney, warmUp } from "../lib/chain.ts";
import { useWork } from "../lib/errors.ts";
import { network } from "../lib/network.ts";
import { tell } from "../lib/story.ts";
import { WAITS, inWords } from "../lib/time.ts";
import { Bench } from "../lock/Key.tsx";
import { cutsOf } from "../lock/geometry.ts";
import { useGlide } from "../lock/slide.ts";
import { PracticeKeyLink } from "../PasskeyLink.tsx";
import { Action, Field, GoogleButton, Problem, Segments, reducedMotion, useLookup } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

const LIMITS: [number, string][] = [
  [5, "5 XLM"],
  [10, "10 XLM"],
  [50, "50 XLM"],
];

/** The Google account that is the spare key. The practice one belongs to whoever has the account's name. */
type Spare = { realm: "google"; sub: string } | { realm: "practice" };

/** The shortest wait: long enough to see how it works, too short to stop a thief. Only practice accounts may have it. */
const [[TRIAL]] = WAITS;
/** What an account waits when nobody chooses: with a real login, as long as it takes to notice a thief. */
const USUAL = { google: 7 * 17280, practice: TRIAL };

/** What the button says while the password manager asks where to save the passkey. */
const SAVING = "Waiting for your passkey";
const SIGNING = "Waiting for your passkey again";
const CUTTING = "Cutting your key";

/** `next` is where to go with the new account: home, or back to the payment someone came for. */
export function Open({ phone, next }: { phone: Phone; next: string }) {
  const [name, setName] = useState("");
  const [spare, setSpare] = useState<Spare>();
  const [limit, setLimit] = useState(10);
  const [chosenWait, setWait] = useState<number>();
  const opening = useWork();
  const [opened, setOpened] = useState(false);

  const { answer: homes, looking } = useLookup(isName(name) ? name : undefined, (n) => app.findAll(n));
  // Each realm has names of its own.
  const realm = spare?.realm ?? "google";
  const taken = homes?.some((home) => home.realm === realm);
  const waits = WAITS.filter(([ledgers]) => ledgers >= network[realm].shortestWait);
  const wait = chosenWait && chosenWait >= network[realm].shortestWait ? chosenWait : USUAL[realm];
  const named = isName(name) && taken !== true;
  const busy = opening.busy || opened;

  function open(practice = false) {
    if (!spare || !named) return;
    const sub = spare.realm === "google" ? spare.sub : practiceOwner(name);
    const identity = identityOf(network[realm].clientId, sub);
    opening.run(practice ? CUTTING : SAVING, async (say) => {
      const passkey = await phone.passkeyFor(name, identity, practice);
      const { key, sign } = phoneWith(passkey);
      const signsOnce = async (opening: Uint8Array) => {
        if (!practice) say(SIGNING);
        const proof = await sign(opening);
        say(CUTTING);
        await warmUp();
        return proof;
      };
      const { home } = await app.open(name, { key, sign: signsOnce }, { realm, identity, dailyLimit: BigInt(limit) * XLM, wait });
      phone.save({ key: { home, passkey, rule: 0 } });
      setOpened(true);
      // The account is open. Without its play money it is only empty, and there is a button for more.
      await Promise.allSettled([playMoney(home), new Promise((resolve) => setTimeout(resolve, 900))]);
      tell("opened", name);
      location.hash = next;
    });
  }

  return (
    <main className="room bench-room">
      <h1>Open an account</h1>
      <KeysToBe name={name} spare={spare} cutting={opening.step === CUTTING} opened={opened} />
      <form
        className="caps"
        onSubmit={(event) => {
          event.preventDefault();
          open();
        }}
      >
        <Cap at={1} done={named && taken === false}>
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            placeholder="ada"
            maxLength={20}
            icon={<Person size={20} />}
            autoFocus
            required
            disabled={busy}
            tone={taken ? "no" : taken === false ? "ok" : undefined}
            status={
              taken ? (
                "Someone has that name already."
              ) : taken === false ? (
                <>
                  <Check size={17} /> {name} is free
                </>
              ) : looking ? (
                "Checking"
              ) : name ? (
                "3 to 20 letters, numbers or single hyphens."
              ) : (
                "People pay you at this name. Everyone can see it."
              )
            }
          />
        </Cap>
        <Cap at={2} done={!!spare} label="Spare key">
          <SpareKey spare={spare} onChange={setSpare} busy={busy} />
          <Powers {...{ limit, setLimit, wait, setWait, waits, busy }} />
        </Cap>
        <Cap at={3} done={opened} label="Everyday key">
          <Action className="wide" signs="passkey" step={opened ? "Going in" : opening.step} disabled={!spare || !named}>
            Create a passkey
          </Action>
          <p className="hint">
            {opening.step === SAVING
              ? "Your phone or password manager is asking."
              : opening.step === SIGNING
                ? "Once more, to sign the name, the limit and the wait. Then nobody can change them on the way."
              : opening.step === CUTTING
                ? "Stellar is opening the account."
                : "Your face, finger or PIN. It opens the account on this phone."}
          </p>
          {opening.error && <Problem>{opening.error}</Problem>}
          {!busy && (
            <PracticeKeyLink {...{ phone, name }} error={opening.error} disabled={!spare || !named} onUse={() => open(true)} />
          )}
        </Cap>
      </form>
    </main>
  );
}

/** One thing to settle. Its cap lights up when it is, like the caps on the lock. */
function Cap({ at, done, label, children }: { at: number; done: boolean; label?: string; children: ReactNode }) {
  return (
    <section className="cap-step" data-done={done || undefined}>
      <span className="cap-step-mark" aria-hidden="true">
        {done ? <Check size={22} /> : at}
      </span>
      <div className="cap-step-body">
        {label && <h2 className="field-label">{label}</h2>}
        {children}
      </div>
    </section>
  );
}

interface SpareProps {
  spare?: Spare;
  onChange(spare?: Spare): void;
  busy: boolean;
}

function SpareKey({ spare, onChange, busy }: SpareProps) {
  const google = useGoogleWindow();
  const checking = useWork();

  /** This login only tells the page who you are. It approves nothing, and it is not sent anywhere. */
  function signIn() {
    const nonce = base64url(crypto.getRandomValues(new Uint8Array(32)));
    google.signIn(nonce, (token) =>
      checking.run("Checking", async () => {
        const { kid, sub } = readLogin(token);
        if (!(await app.knowsKey("google", kid))) {
          throw new Error("Google changed its keys and we haven't posted the new one yet. Try again in an hour.");
        }
        onChange({ realm: "google", sub });
      }),
    );
  }

  if (spare) {
    return (
      <div className="chosen">
        {spare.realm === "google" ? <GoogleMark size={22} /> : <Person size={22} />}
        <strong>{spare.realm === "google" ? "Your Google account" : "A practice login"}</strong>
        <button type="button" className="link" onClick={() => onChange(undefined)} disabled={busy}>
          Change
        </button>
      </div>
    );
  }
  const problem = google.problem ?? checking.error;
  return (
    <>
      <GoogleButton className="wide" onClick={signIn} step={checking.step}>
        {google.waiting ? "Open Google again" : "Continue with Google"}
      </GoogleButton>
      <button type="button" className="link subtle" onClick={() => onChange({ realm: "practice" })}>
        Or try it with a practice login
      </button>
      {problem && <Problem>{problem}</Problem>}
    </>
  );
}

interface PowersProps {
  limit: number;
  setLimit(limit: number): void;
  wait: number;
  setWait(wait: number): void;
  waits: typeof WAITS;
  busy: boolean;
}

/** What the spare key can do. The defaults are good, so changing them is one step further away. */
function Powers({ limit, setLimit, wait, setWait, waits, busy }: PowersProps) {
  const [changing, setChanging] = useState(false);
  if (!changing) {
    return (
      <p className="hint powers">
        It can spend <b>{limit}&nbsp;XLM a day</b>, and let a new phone in after <b>{inWords(wait).replace("about ", "")}</b>
        {wait === TRIAL && ", which is only for trying it out"}.{" "}
        <button type="button" className="link" onClick={() => setChanging(true)} disabled={busy}>
          Change
        </button>
      </p>
    );
  }
  return (
    <div className="stack">
      <Segments name="limit" label="It can spend, per day" value={limit} onChange={setLimit} options={LIMITS} />
      <Segments name="wait" label="A new phone waits" value={wait} onChange={setWait} options={waits} />
      <p className="hint">
        {wait === TRIAL
          ? "A minute is only for trying it out. With real money, take days."
          : "Look at your account more often than that, so you can say no to a thief."}
      </p>
    </div>
  );
}

interface KeysToBeProps {
  name: string;
  spare?: Spare;
  cutting: boolean;
  opened: boolean;
}

/** Both keys on the workbench. The name decides their shape, and the machine cuts them while Stellar works. */
function KeysToBe({ name, spare, cutting, opened }: KeysToBeProps) {
  const cuts = useGlide(cutsOf(name || "letmein"));
  const done = useCutting(cutting, opened, cuts.length);
  const practice = spare?.realm === "practice";
  return (
    <Bench
      name={name}
      opened={opened}
      keys={[
        {
          id: "passkey",
          icon: <Fingerprint size={28} />,
          name: "Passkey",
          tone: cutting || opened ? "rose" : "blank",
          cuts,
          marked: !cutting && !opened,
          done,
        },
        {
          id: "spare",
          icon: practice ? <Person size={28} /> : <GoogleMark size={28} />,
          name: practice ? "Practice" : "Google",
          tone: spare ? "white" : "blank",
          cuts,
          marked: !opened,
        },
      ]}
    />
  );
}

/** Opening an account takes about this long. */
const USUAL_SECONDS = 9;

/** How many of `all` cuts are made: a guess while the network works, and all of them once it is done. */
function useCutting(cutting: boolean, opened: boolean, all: number) {
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (!cutting) return setDone(0);
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      // It slows down towards the end, so it never claims to be finished before it is.
      setDone((all - 0.05) * (1 - Math.exp((-2.2 * (now - start)) / 1000 / USUAL_SECONDS)));
      if (!reducedMotion()) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cutting, all]);
  return opened ? all : done;
}
