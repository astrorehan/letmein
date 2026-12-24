import {
  type Home,
  type Login,
  type Phone,
  PRACTICE_KEY,
  Refused,
  base64url,
  signToken,
  tokenContent,
} from "letmein-client";
import { useState } from "react";
import { Door } from "../Door.tsx";
import { useGoogle } from "../GoogleSheet.tsx";
import { app, contractUrl, inXlm, network, stellar } from "../lib/chain.ts";
import { reason } from "../lib/errors.ts";
import { softwarePasskey } from "../lib/webauthn.ts";
import { Action, usePoll } from "../ui.tsx";

const NAME = "vault";
/** The vault's owner according to Google. We say it out loud, so a forger has everything except Google's signature. */
const OWNER = "letmein-vault";

interface Answer {
  text: string;
  code?: number;
  /** The contracts answered. Otherwise the question never reached them. */
  refused: boolean;
}

/** Names Google's keys have today, for forgeries that look right. */
async function googleKid(): Promise<string> {
  const keys = await (await fetch("https://www.googleapis.com/oauth2/v3/certs")).json();
  return keys.keys[0].kid;
}

const claims = (action: Uint8Array) => tokenContent(network.google.clientId, OWNER, action);

const forged: Login = async (action) => {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048 };
  const pair = await crypto.subtle.generateKey({ ...algorithm, publicExponent: new Uint8Array([1, 0, 1]) }, true, [
    "sign",
    "verify",
  ]);
  const key = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return signToken(key, { alg: "RS256", kid: await googleKid(), typ: "JWT" }, claims(action));
};
const unsigned: Login = async (action) => {
  const part = (o: object) => base64url(new TextEncoder().encode(JSON.stringify(o)));
  return `${part({ alg: "none", kid: await googleKid(), typ: "JWT" })}.${part(claims(action))}.AAAA`;
};
const ownKey: Login = async (action) => {
  const { n, e, kty } = PRACTICE_KEY;
  return signToken(PRACTICE_KEY, { alg: "RS256", kid: await googleKid(), jwk: { n, e, kty } }, claims(action));
};
const strangeKey: Login = (action) =>
  signToken(PRACTICE_KEY, { alg: "RS256", kid: "definitely-google", typ: "JWT" }, claims(action));

export function Vault() {
  const askGoogle = useGoogle();
  const [answer, setAnswer] = useState<Answer>();
  const [refusals, setRefusals] = useState(0);
  const [trying, setTrying] = useState(false);
  const [pasted, setPasted] = useState("");
  const vault = usePoll(
    async () => {
      const home = await app.find(NAME);
      return home && { home, balance: await app.balance(home.account) };
    },
    30000,
    0,
  );

  async function attempt(work: (home: Home, all: bigint) => Promise<unknown>) {
    if (!vault) return;
    setTrying(true);
    try {
      await work(vault.home, vault.balance);
      setAnswer({ text: "The contracts said yes. Please tell us how you did that.", refused: false });
    } catch (error) {
      const refused = error instanceof Refused;
      setAnswer({ ...reason(error), refused });
      if (refused) setRefusals((n) => n + 1);
    }
    setTrying(false);
  }

  const me = stellar.payer.publicKey();
  const withLogin = (login: Login) => (home: Home, all: bigint) =>
    app.tryToPay(home, me, all, app.withGoogle(home, login));
  const withPhone = (phone: Phone) => (home: Home, all: bigint) =>
    app.tryToPay(home, me, all, app.withPhone(home, 0, phone));

  const attacks: [string, () => Promise<void> | undefined][] = [
    ["Forge the owner's Google login", () => attempt(withLogin(forged))],
    ["Send a login nobody signed", () => attempt(withLogin(unsigned))],
    ["Bring my own key along", () => attempt(withLogin(ownKey))],
    ["Invent a Google key", () => attempt(withLogin(strangeKey))],
    ["Use my own passkey", () => attempt(async (h, all) => withPhone(await softwarePasskey())(h, all))],
    ["Skip the wait", () => attempt(async (home) => app.tryToFinish(home, (await softwarePasskey()).key))],
    [
      "Use my real Google login",
      () => attempt(withLogin(askGoogle({ realm: "google", name: NAME, what: "Take everything out of the vault" }))),
    ],
  ];

  return (
    <section className="stage">
      <div className="words">
        <h1>Break in</h1>
        <p className="lead">
          {vault ? (
            <>
              There are {inXlm(vault.balance)} XLM in{" "}
              <a href={contractUrl(vault.home.account)} target="_blank" rel="noreferrer">
                this account
              </a>
              . Take them.
            </>
          ) : (
            "Finding the vault."
          )}
        </p>
        <div className="verdict" role="status">
          {trying ? (
            <strong className="knocking">Knocking</strong>
          ) : answer ? (
            <>
              {answer.refused && <strong>No.</strong>}
              <p>
                {answer.text}
                {answer.code !== undefined && <span> Error {answer.code}</span>}
              </p>
            </>
          ) : (
            <strong className="knocking">Well?</strong>
          )}
        </div>
        <div className="attacks">
          {attacks.map(([label, go]) => (
            <button type="button" key={label} onClick={go} disabled={!vault || !!trying}>
              {label}
            </button>
          ))}
        </div>
        <form
          className="pair"
          onSubmit={(event) => {
            event.preventDefault();
            attempt(withLogin(async () => pasted.trim()));
          }}
        >
          <label className="field">
            Or paste any login token
            <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="eyJhbGciOi…" required />
          </label>
          <Action quiet disabled={!vault || !!trying}>
            Try it
          </Action>
        </form>
        <p className="hint">
          Every try is checked by the live contracts on testnet. Nothing is sent, so your login stays off the public
          record.
        </p>
      </div>
      <Door state="shut" plate={NAME} refusals={refusals} />
    </section>
  );
}
