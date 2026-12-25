import type { Dead, Home, Progress } from "letmein-stellar";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { GOOGLE_PASSWORD, useGoogle } from "../GoogleSheet.tsx";
import { Arrow, Fingerprint, GoogleMark, KeyL, Person } from "../icons.tsx";
import { app, isName, warmUp } from "../lib/chain.ts";
import type { Request } from "../lib/device.ts";
import { useWork } from "../lib/errors.ts";
import { xlm } from "../lib/money.ts";
import { tell } from "../lib/story.ts";
import { LEDGER_SECONDS, countdown, inWords } from "../lib/time.ts";
import { Bench, WholeKey } from "../lock/Key.tsx";
import { cutsOf } from "../lock/geometry.ts";
import { useGlide } from "../lock/slide.ts";
import { PasskeyLink, PracticeKeyLink } from "../PasskeyLink.tsx";
import { PayForm } from "../PayForm.tsx";
import { Action, Field, Out, Problem, Tray, useCountdown, usePoll } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

/** For a phone that isn't in the account: spend a little now, or get everything after a wait. */
export function Lost({ phone, name: known }: { phone: Phone; name?: string }) {
  const search = useWork();
  const [name, setName] = useState(known ?? "");
  const [home, setHome] = useState<Home>();
  /** A real and a practice account can have the same name. Then only their owner knows which one it is. */
  const [homes, setHomes] = useState<Home[]>([]);
  const { request } = phone.memory;

  const find = (wanted: string) =>
    search.run("Looking", async () => {
      const found = await app.findAll(wanted);
      if (!found.length) throw new Error(`There is no account called ${wanted}.`);
      setHomes(found);
      if (found.length === 1) choose(found[0]);
    });
  function choose(home: Home) {
    setHome(home);
    tell("lost", home.name);
  }
  // Coming from "Pretend this phone is lost", or from a request that is over, the name is in the address already.
  useEffect(() => {
    if (known && !request && !home) find(known);
  }, [known, !request]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isName(name)) find(name);
  }

  const found = request?.home ?? home;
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
        <KeyToBe name={name} />
        <form className="stack" onSubmit={submit}>
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().trim())}
            placeholder="ada"
            icon={<Person size={20} />}
            autoFocus
            required
            disabled={search.busy}
          />
          <Action className="wide" step={search.step} disabled={!isName(name)}>
            Find it
            <Arrow size={20} />
          </Action>
          {search.error && <Problem>{search.error}</Problem>}
          <PasskeyLink phone={phone} />
        </form>
      </main>
    );
  }

  return (
    <main className="room lost">
      <h1>
        Get <span className="whole-name">{found.name}</span> back
      </h1>
      <div className="lost-ways">
        {request ? <Waiting phone={phone} request={request} /> : <Asking phone={phone} home={found} />}
        <SpendNow home={found} />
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

function Asking({ phone, home }: { phone: Phone; home: Home }) {
  const askGoogle = useGoogle();
  const { step, error, run } = useWork();
  const wait = inWords(home.wait).replace("about ", "");
  const pause = usePoll(() => app.asksFrom(home), 15_000, home.account);
  const left = useCountdown(pause?.readyAt, pause?.ledger);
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

  return (
    <NewKey cuts={cutsOf(home.name)} marked>
      <p>
        This phone gets its own key. Cutting it takes <b>{wait}</b>, and until then the other phone can say no.
      </p>
      <Action type="button" className="wide" signs="passkey" onClick={() => ask()} step={step} disabled={tooSoon}>
        Ask for the account
      </Action>
      <p className="hint">
        {left
          ? `Someone asked not long ago. The next request can go in ${countdown(left)}, so a thief can't keep asking.`
          : step === SAVING
            ? "Save it as a new passkey. Don't replace the old one."
            : "First a passkey for this phone, then your Google login."}
      </p>
      {error && <Problem>{error}</Problem>}
      {!step && !tooSoon && <PracticeKeyLink phone={phone} name={home.name} error={error} onUse={() => ask(true)} />}
      {!step && <PasskeyLink phone={phone}>My passkey is on this phone already</PasskeyLink>}
    </NewKey>
  );
}

/** A Google login pays up to the daily limit, on any phone, with no wait. */
function SpendNow({ home }: { home: Home }) {
  const askGoogle = useGoogle();
  const [paid, setPaid] = useState(0);
  const allowance = usePoll(() => app.allowance(home), 30_000, paid);
  return (
    <Tray icon={home.realm === "google" ? <GoogleMark size={26} /> : <Person size={28} />} title="Spend now">
      <p>
        {allowance ? (
          <>
            Your {home.realm === "google" ? "Google" : "practice"} login can spend <b>{xlm(allowance.left)}</b> more
            today.
          </>
        ) : (
          <span className="skeleton" aria-hidden="true">Your Google login can spend 10&nbsp;XLM more today.</span>
        )}
      </p>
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

function Waiting({ phone, request }: { phone: Phone; request: Request }) {
  const { home, passkey } = request;
  const enter = useWork();
  const seen: Progress | undefined = usePoll(
    // What is over stays over.
    async () => (seen && ENDS[seen.state] ? seen : app.progress(home, passkey.key, request)),
    // With days to go, there is no hurry until the last five minutes.
    (last) => (last?.state === "waiting" && last.readyAt - last.ledger > 60 ? 30_000 : 3000),
    request.epoch,
  );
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
      {home.wait > 720 && <p className="hint">You can close this page and come back later.</p>}
    </NewKey>
  );
}
