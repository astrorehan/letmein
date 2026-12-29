import type { Dead, Home, Progress } from "letmein-stellar";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { GOOGLE_PASSWORD, useGoogle } from "../GoogleSheet.tsx";
import { Arrow, Fingerprint, GoogleMark, KeyL, Person } from "../icons.tsx";
import { app, isContract, isName, short, warmUp } from "../lib/chain.ts";
import type { Request } from "../lib/device.ts";
import { reason, useWork } from "../lib/errors.ts";
import { xlm } from "../lib/money.ts";
import { tell } from "../lib/story.ts";
import { LEDGER_SECONDS, countdown, inWords } from "../lib/time.ts";
import { Bench, WholeKey } from "../lock/Key.tsx";
import { cutsOf } from "../lock/geometry.ts";
import { useGlide } from "../lock/slide.ts";
import { PasskeyLink, PracticeKeyLink } from "../PasskeyLink.tsx";
import { PayForm } from "../PayForm.tsx";
import { Action, Field, Out, Problem, Tray, useCountdown, useLive } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

/** For a phone that isn't in the account: spend a little now, or get everything after a wait. */
export function Lost({ phone, name: known }: { phone: Phone; name?: string }) {
  const search = useWork();
  const [query, setQuery] = useState(known ?? "");
  const [home, setHome] = useState<Home>();
  /** A real and a practice account can have the same name. Then only their owner knows which one it is. */
  const [homes, setHomes] = useState<Home[]>([]);
  const { request } = phone.memory;

  const find = (wanted: string) =>
    search.run("Looking", async () => {
      const trimmed = wanted.trim();
      if (isContract(trimmed.toUpperCase())) {
        const account = trimmed.toUpperCase();
        const found = await app.spareKeyOf(account);
        if (!found) throw new Error("That wallet address has no LetMeIn spare key.");
        setHomes([]);
        choose({ ...found, name: short(account) });
        return;
      }
      const lower = trimmed.toLowerCase();
      const found = await app.findAll(lower);
      if (!found.length) throw new Error(`There is no account called ${lower}.`);
      setHomes(found);
      if (found.length === 1) choose(found[0]);
    });
  function choose(picked: Home) {
    setHome(picked);
    tell("lost", picked.name);
  }
  // Coming from "Pretend this phone is lost", or from a request that is over, the name is in the address already.
  useEffect(() => {
    if (known && !request && !home) find(known);
  }, [known, !request]);

  const trimmed = query.trim();
  const validQuery = isName(trimmed.toLowerCase()) || isContract(trimmed.toUpperCase());

  function submit(event: FormEvent) {
    event.preventDefault();
    if (validQuery) find(trimmed);
  }

  const found = request?.home ?? home;
  const spareLive = useLive(
    async () => (found ? app.spareKeyRules(found) : undefined),
    30_000,
    found?.account ?? "",
  );
  const recoveryOff = !!spareLive.data && spareLive.data.recovery === undefined;
  const limitOff = !!spareLive.data && spareLive.data.dailyLimit === undefined;

  if (!found && homes.length > 1) {
    return (
      <main className="room bench-room">
        <h1>Which one is yours?</h1>
        <KeyToBe name={homes[0].name} />
        <div className="stack">
          <p className="hint">Two accounts are called {homes[0].name}. The spare key tells them apart.</p>
          {homes.map((one) => (
            <button type="button" className="button quiet wide" key={one.account} onClick={() => choose(one)}>
              {one.realm === "google" ? <GoogleMark size={22} /> : <Person size={22} />}
              {one.realm === "google" ? "The one with a Google account" : "The one with a practice login"}
            </button>
          ))}
        </div>
      </main>
    );
  }
  if (!found) {
    return (
      <main className="room bench-room">
        <h1>What is your account called?</h1>
        <KeyToBe name={trimmed.toLowerCase()} />
        <form className="stack" onSubmit={submit}>
          <Field
            label="Name or wallet address"
            value={query}
            onChange={(e) => setQuery(e.target.value.trim())}
            placeholder="ada or CDNJ…"
            icon={<Person size={20} />}
            status="Your LetMeIn name, or a Stellar smart account address (C…)."
            autoFocus
            required
            disabled={search.busy}
          />
          <Action className="wide" step={search.step} disabled={!validQuery}>
            Find it
            <Arrow size={20} />
          </Action>
          {search.error && <Problem>{search.error}</Problem>}
          <PasskeyLink phone={phone} />
        </form>
      </main>
    );
  }

  const differentTarget =
    request && known && known !== request.home.name && known.toUpperCase() !== request.home.account ? known : undefined;

  function forgetRequest(target?: string) {
    phone.save(
      request
        ? { unused: { name: request.home.name, identity: request.home.identity, passkey: request.passkey } }
        : {},
    );
    setHome(undefined);
    setHomes([]);
    setQuery(target ?? "");
    location.hash = target ? `#/lost/${target}` : "#/lost";
  }

  return (
    <main className="room lost">
      <h1>
        Get <span className="whole-name">{found.name}</span> back
      </h1>
      {request && differentTarget && (
        <div className="home-warn">
          <Problem>
            This device is still waiting on a request for <b>{request.home.name}</b>.
          </Problem>
          <button type="button" className="button quiet small" onClick={() => forgetRequest(differentTarget)}>
            Look up {differentTarget} instead
          </button>
        </div>
      )}
      <div className="lost-ways">
        {request ? (
          <Waiting phone={phone} request={request} onForget={() => forgetRequest()} />
        ) : (
          <Asking phone={phone} home={found} recoveryOff={recoveryOff} />
        )}
        <SpendNow home={found} limitOff={limitOff} />
      </div>
    </main>
  );
}

/** The key this phone would need, as far as the name says. */
function KeyToBe({ name }: { name: string }) {
  const cuts = useGlide(cutsOf(name || "letmein"));
  const blank = { id: "new", icon: <Fingerprint size={28} />, name: "Passkey", tone: "blank", cuts, marked: true } as const;
  return <Bench name={name} keys={[blank]} />;
}

/** The key this phone would get, and what is known about it. */
function NewKey({ children, ...key }: { children: ReactNode; cuts: number[]; done?: number; broken?: boolean; marked?: boolean }) {
  return (
    <Tray icon={<KeyL size={28} />} title="The whole account" className="new-key">
      <WholeKey icon={<Fingerprint size={28} />} name="Passkey" tone={key.marked ? "blank" : "rose"} {...key} />
      {children}
    </Tray>
  );
}

/** What the button says while the password manager asks where to save the passkey. */
const SAVING = "Waiting for your passkey";
const GOOGLE = "Waiting for Google";

function Asking({ phone, home, recoveryOff }: { phone: Phone; home: Home; recoveryOff: boolean }) {
  const askGoogle = useGoogle();
  const { step, error, run } = useWork();
  const wait = inWords(home.wait).replace("about ", "");
  const pauseLive = useLive(() => app.asksFrom(home), 15_000, home.account);
  const pause = pauseLive.data;
  const left = useCountdown(pause?.readyAt, pause?.ledger);
  const checking = !pause && pauseLive.loading;
  const tooSoon = !pause || !!left;

  const ask = (practice = false) =>
    run(practice ? GOOGLE : SAVING, async (say) => {
      const passkey = await phone.passkeyFor(home.name, home.identity, practice);
      say(GOOGLE);
      await warmUp();
      const login = askGoogle({ ...home, what: `Let this phone into ${home.name} after ${wait}`, public: true });
      const { epoch, newest } = await app.askForAccount(home, passkey.key, login);
      phone.save({ request: { home, passkey, epoch, newest } });
      tell("asked");
    });

  if (recoveryOff) {
    return (
      <NewKey cuts={cutsOf(home.name)} broken>
        <p>Spare-key recovery was turned off for this account. Only a passkey already on it can open it.</p>
        <PasskeyLink phone={phone}>My passkey is on this phone already</PasskeyLink>
      </NewKey>
    );
  }

  return (
    <NewKey cuts={cutsOf(home.name)} marked>
      <p>
        This phone gets its own key. Cutting it takes <b>{wait}</b>, and until then the other phone can say no.
      </p>
      <Action
        type="button"
        className="wide"
        signs="passkey"
        onClick={() => ask()}
        step={step ?? (checking ? "Checking" : undefined)}
        disabled={tooSoon}
      >
        Ask for the account
      </Action>
      <p className="hint">
        {left
          ? `Someone asked not long ago. The next request can go in ${countdown(left)}, so a thief can't keep asking.`
          : step === SAVING
            ? "Save it as a new passkey. Don't replace the old one."
            : "First a passkey for this phone, then your Google login."}
      </p>
      {!pause && pauseLive.error !== undefined && (
        <div className="home-warn">
          <Problem>Could not check when the next request can go. {reason(pauseLive.error)}</Problem>
          <button type="button" className="button quiet small" onClick={pauseLive.retry}>
            Try again
          </button>
        </div>
      )}
      {error && <Problem>{error}</Problem>}
      {!step && !tooSoon && <PracticeKeyLink phone={phone} name={home.name} error={error} onUse={() => ask(true)} />}
      {!step && <PasskeyLink phone={phone}>My passkey is on this phone already</PasskeyLink>}
    </NewKey>
  );
}

/** A Google login pays up to the daily limit, on any phone, with no wait. */
function SpendNow({ home, limitOff }: { home: Home; limitOff: boolean }) {
  const askGoogle = useGoogle();
  const [paid, setPaid] = useState(0);
  const allowanceLive = useLive(() => app.allowance(home), 30_000, `${home.account} ${paid}`);
  const allowance = allowanceLive.data;
  if (limitOff) {
    return (
      <Tray icon={home.realm === "google" ? <GoogleMark size={26} /> : <Person size={28} />} title="Spend now">
        <p>Daily spending with the spare key was turned off for this account.</p>
      </Tray>
    );
  }
  return (
    <Tray icon={home.realm === "google" ? <GoogleMark size={26} /> : <Person size={28} />} title="Spend now">
      <p>
        {allowance ? (
          <>
            Your {home.realm === "google" ? "Google" : "practice"} login can spend <b>{xlm(allowance.left)}</b> more
            today.
          </>
        ) : allowanceLive.error !== undefined ? (
          "Could not check today's limit on Stellar."
        ) : (
          <span className="skeleton" aria-hidden="true">Your Google login can spend 10&nbsp;XLM more today.</span>
        )}
      </p>
      {!allowance && allowanceLive.error !== undefined && (
        <div className="home-warn">
          <Problem>{reason(allowanceLive.error)}</Problem>
          <button type="button" className="button quiet small" onClick={allowanceLive.retry}>
            Try again
          </button>
        </div>
      )}
      <PayForm
        home={home}
        signs={home.realm}
        approve={(what) => app.withGoogle(home, askGoogle({ ...home, what, public: true }))}
        most={
          allowance && {
            value: allowance.left,
            text: `Today's limit has ${xlm(allowance.left)} left. The contract refuses more.`,
          }
        }
        onPaid={() => {
          setPaid((n) => n + 1);
          tell("paid-with-google");
        }}
      />
    </Tray>
  );
}

interface End {
  title: string;
  text: string;
  /** Somebody else may have the owner's Google login. */
  leaked?: boolean;
}

const ENDS: { [state in Progress["state"]]?: End } = {
  refused: { title: "The other phone said no", text: "This key is scrap. The account stays shut for this phone." },
  overtaken: {
    title: "Another phone came in first",
    text: "That ended your request. If it wasn't yours, ask again, and lock it out once you're in.",
    leaked: true,
  },
  withdrawn: {
    title: "Your request was taken back",
    text: "Only your login can do that. If it wasn't you, someone else has it.",
    leaked: true,
  },
  late: { title: "Your key got too old", text: "It was ready for 7 days, and nobody used it." },
} satisfies Record<Dead, End>;

function Waiting({ phone, request, onForget }: { phone: Phone; request: Request; onForget(): void }) {
  const { home, passkey } = request;
  const enter = useWork();
  const ended = useRef<Progress>(undefined);
  const seenLive = useLive<Progress>(
    // What is over stays over.
    async () => {
      if (ended.current) return ended.current;
      const next = await app.progress(home, passkey.key, request);
      if (ENDS[next.state]) ended.current = next;
      return next;
    },
    // With days to go, there is no hurry until the last five minutes.
    (last) => (last?.state === "waiting" && last.readyAt - last.ledger > 60 ? 30_000 : 3000),
    `${home.account} ${request.epoch}`,
  );
  const seen = seenLive.data;
  const readyAt = seen && "readyAt" in seen ? seen.readyAt : undefined;
  const left = useCountdown(readyAt, seen?.ledger);
  const end = seen && ENDS[seen.state];
  const cuts = cutsOf(home.name);

  function goIn(rule: number) {
    phone.save({ key: { home, passkey, rule } });
    tell("came-in", home.name);
    location.hash = "#/home/back";
  }
  useEffect(() => {
    if (seen?.state === "refused") tell("refused");
    // This page was closed right after the key was turned.
    if (seen?.state === "in" && !enter.busy) goIn(seen.rule);
  }, [seen?.state]);

  function startOver() {
    phone.save({ unused: { name: home.name, identity: home.identity, passkey } });
    location.hash = `#/lost/${home.name}`;
  }
  const comeIn = () =>
    enter.run("Turning the key", async () => {
      await warmUp();
      goIn((await app.finish(home, passkey.key)).rule);
    });

  if (end) {
    return (
      <NewKey cuts={cuts} broken>
        <h2>{end.title}</h2>
        <p>{end.text}</p>
        <div className="actions">
          <button type="button" className="button quiet" onClick={startOver}>
            Start over
          </button>
          {end.leaked && home.realm === "google" && <Out href={GOOGLE_PASSWORD}>Change your Google password</Out>}
        </div>
      </NewKey>
    );
  }
  if (seen?.state === "ready") {
    return (
      <NewKey cuts={cuts}>
        <h2>Your key is ready</h2>
        <p>Nobody said no. This phone can open everything now.</p>
        <Action type="button" className="wide" icon={<KeyL size={22} />} onClick={comeIn} step={enter.step}>
          Come in
        </Action>
        {enter.error && <Problem>{enter.error}</Problem>}
      </NewKey>
    );
  }
  const total = home.wait * LEDGER_SECONDS;
  const part = left === undefined ? 0 : 1 - Math.min(1, left / total);
  return (
    <NewKey cuts={cuts} done={Math.min(cuts.length - 0.02, part * cuts.length)}>
      <div className="waiting" role="timer">
        <strong className="money">{left === undefined ? <span className="skeleton" aria-hidden="true">0:00</span> : countdown(left)}</strong>
        <p>Your key is being cut. The other phone can still say no.</p>
      </div>
      {seenLive.error !== undefined && (
        <div className="home-warn">
          <Problem>Could not check the status on Stellar. {reason(seenLive.error)}</Problem>
          <button type="button" className="button quiet small" onClick={seenLive.retry}>
            Try again
          </button>
        </div>
      )}
      {home.wait > 720 && <p className="hint">You can close this page and come back later.</p>}
      <PasskeyLink phone={phone}>My passkey is on this phone already</PasskeyLink>
      <button type="button" className="link subtle" onClick={onForget}>
        Stop waiting on this device
      </button>
    </NewKey>
  );
}
