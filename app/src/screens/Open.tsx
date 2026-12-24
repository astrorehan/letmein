import { type Home, XLM, identityOf, readLogin } from "letmein-client";
import { type FormEvent, useState } from "react";
import type { Phone } from "../App.tsx";
import { Door } from "../Door.tsx";
import { practiceOwner, useGoogle } from "../GoogleSheet.tsx";
import { app, isName, network, warmUp, welcomeGift } from "../lib/chain.ts";
import { WAITS } from "../lib/time.ts";
import { Action, Choice, Problem, useTask } from "../ui.tsx";

export function Open({ phone }: { phone: Phone }) {
  const askGoogle = useGoogle();
  const { step, error, run } = useTask();
  const [name, setName] = useState("");
  const [realm, setRealm] = useState<Home["realm"]>("google");
  const [limit, setLimit] = useState(10);
  const [wait, setWait] = useState(WAITS[0][0]);

  /** The login only tells us who you are, on this page. It approves nothing and is not sent anywhere. */
  async function whoIsIt() {
    if (realm === "practice") return practiceOwner(name);
    const nonce = crypto.getRandomValues(new Uint8Array(32));
    const what = `Use this Google account as the spare key for ${name}`;
    const { kid, sub } = readLogin(await askGoogle({ realm, name, what })(nonce));
    if (!(await app.knowsKey("google", kid))) {
      throw new Error("Google changed its keys and we haven't posted the new one yet. Try again later.");
    }
    return sub;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    run("Checking the name", async (say) => {
      await warmUp();
      if (await app.find(name)) throw new Error("Someone has that name already.");
      say("Waiting for Google");
      const identity = identityOf(network[realm].clientId, await whoIsIt());
      say("Making a passkey");
      const passkey = await phone.passkeyFor(name);
      say("Opening the account");
      const { home } = await app.open(realm, name, passkey.key, identity, BigInt(limit) * XLM, wait);
      phone.save({ key: { home, passkey, rule: 0 } });
      say("Putting 100 XLM in");
      await welcomeGift(home);
      location.hash = "#/home";
    });
  }

  return (
    <section className="stage">
      <form className="words" onSubmit={submit}>
        <h1>Open an account</h1>
        <label className="field">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            placeholder="ada"
            maxLength={20}
            autoComplete="off"
            autoFocus
            required
          />
          <span className="hint">You will need it on a new phone. It is public.</span>
        </label>
        <Choice
          name="realm"
          label="Spare key"
          value={realm}
          onChange={setRealm}
          options={[
            ["google", "My Google login"],
            ["practice", "A practice login"],
          ]}
        />
        <p className="hint">
          {realm === "google"
            ? "Using the spare key makes your Google account's ID number public on Stellar. Opening the account does not."
            : "For trying things out. Anyone can sign in as anyone."}
        </p>
        <Choice
          name="limit"
          label="With Google, you can spend"
          value={limit}
          onChange={setLimit}
          options={[
            [5, "5 XLM a day"],
            [10, "10 XLM a day"],
            [25, "25 XLM a day"],
          ]}
        />
        <Choice name="wait" label="A new phone waits" value={wait} onChange={setWait} options={WAITS} />
        <Action step={step} disabled={!isName(name)}>
          Open the account
        </Action>
        {error && <Problem>{error}</Problem>}
      </form>
      <Door state="shut" plate={name || undefined} />
    </section>
  );
}
