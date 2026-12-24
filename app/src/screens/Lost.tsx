import type { Home } from "letmein-client";
import { type FormEvent, useEffect, useState } from "react";
import type { Phone } from "../App.tsx";
import { Door } from "../Door.tsx";
import { useGoogle } from "../GoogleSheet.tsx";
import { PasskeyLink } from "../PasskeyLink.tsx";
import { PayForm } from "../PayForm.tsx";
import { app, inXlm, stellar } from "../lib/chain.ts";
import type { Request } from "../lib/device.ts";
import { inWords } from "../lib/time.ts";
import { Action, Problem, usePoll, useTask } from "../ui.tsx";

export function Lost({ phone, name: known }: { phone: Phone; name?: string }) {
  const search = useTask();
  const [name, setName] = useState(known ?? "");
  const [home, setHome] = useState<Home>();
  const { request } = phone.memory;

  const find = (wanted: string) =>
    search.run("Looking", async () => {
      const found = await app.find(wanted);
      if (!found) throw new Error(`There is no account called ${wanted}.`);
      setHome(found);
    });
  // Coming from "Pretend this phone is lost", the name is in the address already.
  // biome-ignore lint: only when the page opens
  useEffect(() => {
    if (known && !request) find(known);
  }, [known]);

  if (request) return <Waiting phone={phone} request={request} />;
  if (home) return <Found phone={phone} home={home} />;

  function submit(event: FormEvent) {
    event.preventDefault();
    find(name);
  }
  return (
    <section className="stage">
      <form className="words" onSubmit={submit}>
        <h1>What is your account called?</h1>
        <label className="field">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().trim())}
            placeholder="ada"
            autoComplete="off"
            autoCapitalize="none"
            autoFocus
            required
          />
        </label>
        <Action step={search.step}>Find it</Action>
        {search.error && <Problem>{search.error}</Problem>}
      </form>
      <Door state="shut" plate={name || undefined} />
    </section>
  );
}

/** What the button says while the password manager asks where to save the passkey. */
const SAVING = "Making a passkey";

function Found({ phone, home }: { phone: Phone; home: Home }) {
  const askGoogle = useGoogle();
  const { step, error, run } = useTask();
  const [refusals, setRefusals] = useState(0);
  const refuse = () => setRefusals((n) => n + 1);

  const getBack = () =>
    run(SAVING, async (say) => {
      const passkey = await phone.passkeyFor(home.name);
      say("Waiting for Google");
      const what = `Give ${home.name} to this phone after ${inWords(home.wait)}`;
      try {
        const { epoch } = await app.askForAccount(home, passkey.key, askGoogle({ ...home, what }));
        phone.save({ request: { home, passkey, epoch } });
      } catch (error) {
        refuse();
        throw error;
      }
    });

  return (
    <section className="stage">
      <div className="words">
        <h1>Get {home.name} back</h1>
        <p className="lead">
          Sign in with Google. After {inWords(home.wait)}, this phone gets the whole account. Until then, your old phone
          can say no.
        </p>
        <Action type="button" onClick={getBack} step={step}>
          Ask for the account
        </Action>
        {step === SAVING && <p className="hint">Save it as a new one. Don't replace the old one.</p>}
        {error && <Problem>{error}</Problem>}
        {!step && <PasskeyLink phone={phone} />}
        <Meanwhile home={home} onRefused={refuse} />
      </div>
      <Door state="chain" plate={home.name} refusals={refusals} />
    </section>
  );
}

/** The chain on the door: a Google login pays up to the daily limit, with no wait. */
function Meanwhile({ home, onRefused }: { home: Home; onRefused?(): void }) {
  const askGoogle = useGoogle();
  const [paid, setPaid] = useState(0);
  const allowance = usePoll(() => app.allowance(home), 15000, paid);
  return (
    <div className="meanwhile">
      <h2>Need to pay for something now?</h2>
      <p>
        {allowance ? `With Google, you can spend ${inXlm(allowance.left)} XLM today.` : "Checking the daily limit."}
      </p>
      <PayForm
        home={home}
        quiet
        asking="Waiting for Google"
        approve={(what) => app.withGoogle(home, askGoogle({ ...home, what }))}
        onPaid={() => setPaid((n) => n + 1)}
        onRefused={onRefused}
      >
        Pay with Google
      </PayForm>
    </div>
  );
}

function Waiting({ phone, request }: { phone: Phone; request: Request }) {
  const { home, passkey, epoch } = request;
  const enter = useTask();
  const seen = usePoll(
    async () => {
      const [readyAt, latest] = await Promise.all([
        app.readyAt(home, passkey.key, epoch),
        stellar.server.getLatestLedger(),
      ]);
      return { left: readyAt === undefined ? undefined : readyAt - latest.sequence };
    },
    3000,
    epoch,
  );
  const forget = () => {
    phone.save({ unused: { name: home.name, passkey } });
    location.hash = `#/lost/${home.name}`;
  };

  const finish = () =>
    enter.run("Opening the door", async () => {
      const { rule } = await app.finish(home, passkey.key);
      phone.save({ key: { home, passkey, rule } });
      location.hash = "#/home";
    });

  if (seen && seen.left === undefined) {
    return (
      <section className="stage">
        <div className="words">
          <h1 className="no">No.</h1>
          <p className="lead">The owner's phone turned this down.</p>
          <div className="actions">
            <button type="button" className="button quiet" onClick={forget}>
              Start over
            </button>
          </div>
        </div>
        <Door state="shut" plate={home.name} refusals={1} />
      </section>
    );
  }

  const left = seen?.left;
  const ready = left !== undefined && left <= 0;
  return (
    <section className="stage">
      <div className="words">
        <h1>{ready ? "You can come in" : "Waiting at the door"}</h1>
        <p className="lead">
          {ready
            ? `${home.name} opens for this phone now.`
            : left === undefined
              ? "Looking at the clock."
              : `${home.name} opens for this phone in ${inWords(left)}. The old phone can still say no.`}
        </p>
        {left !== undefined && <progress max={home.wait} value={home.wait - Math.max(0, left)} />}
        <Action type="button" onClick={finish} step={enter.step} disabled={!ready}>
          Come in
        </Action>
        {enter.error && <Problem>{enter.error}</Problem>}
        {!ready && <Meanwhile home={home} />}
      </div>
      <Door state="chain" plate={home.name} />
    </section>
  );
}
