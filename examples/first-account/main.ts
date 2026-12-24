/**
 * The whole life of an account on one page: open it, pay, lose the phone, come back, and keep a thief out.
 *
 * The spare key here is a practice login: anyone can sign in as anyone, so you can try all of it without a Google
 * account. The guide says what to change for real ones.
 */
import { Keypair } from "@stellar/stellar-sdk";
import {
  type Claim, type Home, LetMeIn, type Login, PRACTICE_CLIENT_ID, Refused, Stellar, XLM,
  address, amount, explain, identityOf, practiceLogin, testnet,
} from "letmein-stellar";
import { type Passkey, type SignedIn, createPasskey, phoneWith, signIn } from "letmein-stellar/browser";

// Pays the fees, and has no power over any account. A real app would keep one on its server, or ask a service.
const payer = Keypair.random();
const stellar = new Stellar(testnet.rpc, testnet.passphrase, payer);
const letmein = new LetMeIn(stellar, testnet);
const funded = stellar.fundPayer();

/** This phone is in an account, or it asked for one and waits. A real app would remember this. */
let me: SignedIn | undefined;
let asked: { home: Home; passkey: Passkey; claim: Claim } | undefined;

// In the practice Google, whoever says a name is that person.
const googleId = (name: string) => `example/${name}`;
const loginAs = (name: string): Login => (action) => practiceLogin(googleId(name), action);

on("open", async () => {
  const name = typed();
  const identity = identityOf(PRACTICE_CLIENT_ID, googleId(name));
  const passkey = await createPasskey(name, identity, { app: "First account" });
  await funded;
  // The passkey signs once more here, so nobody can take the name with another spare key.
  const { hash, home } = await letmein.open(name, phoneWith(passkey), {
    realm: "practice",
    identity,
    dailyLimit: 5n * XLM,
    wait: testnet.practice.shortestWait, // about a minute. With real money, use days
  });
  say(`${name} is open`, hash);
  me = { home, passkey, rule: 0 };
});

on("sign-in", async () => {
  me = await signIn(letmein);
  say(`Welcome back, ${me.home.name}`);
});

on("fill", async () => {
  const gift = [address(payer.publicKey()), address(me!.home.account), amount(100n * XLM)];
  say("Got 100 XLM of play money", (await stellar.send(testnet.token, "transfer", gift)).hash);
});

on("pay", async () => {
  const cafe = await letmein.find("practice", "cafe");
  say("Paid 1 XLM with the passkey", (await letmein.pay(me!.home, cafe!.account, XLM, withMyPhone())).hash);
});

on("no", async () => {
  say("Kept them out", (await letmein.cancel(me!.home, withMyPhone())).hash);
});

on("leave", async () => {
  me = undefined;
  say("The phone is gone. This page is a new one now, and only knows the name");
});

on("lost", async () => {
  const name = typed();
  const home = await letmein.find("practice", name);
  if (!home) throw new Error(`There is no account called ${name}`);
  const passkey = await createPasskey(name, home.identity, { app: "First account" });
  await funded;
  const claim = await letmein.askForAccount(home, passkey.key, loginAs(name));
  say(`Asked for ${name}. Its old phone can say no until the wait is over`, claim.hash);
  asked = { home, passkey, claim };
});

on("finish", async () => {
  const { home, passkey } = asked!;
  const { hash, rule } = await letmein.finish(home, passkey.key);
  say("The new phone is in", hash);
  me = { home, passkey, rule };
  asked = undefined;
});

const withMyPhone = () => letmein.withPhone(me!.home, me!.rule, phoneWith(me!.passkey));

/** Looks at the network every few seconds: the balance, requests for my account, and what became of my own. */
async function look() {
  if (me) {
    const { home } = me;
    const [balance, { waiting }] = await Promise.all([letmein.balance(home.account), letmein.requests(home)]);
    get("balance").textContent = `${Number(balance) / Number(XLM)} XLM`;
    get("alarm").hidden = waiting.length === 0;
  }
  if (asked) {
    const now = await letmein.progress(asked.home, asked.passkey.key, asked.claim);
    get<HTMLButtonElement>("finish").disabled = now.state !== "ready";
    get("state").textContent =
      now.state === "waiting" ? `${now.readyAt - now.ledger} ledgers to go, five seconds each.` : `${now.state}.`;
    if (now.state !== "waiting" && now.state !== "ready") {
      say(`${asked.home.name}: ${now.state}`);
      asked = undefined;
    }
  }
}

// ---- The page itself ----

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

function typed() {
  const name = get<HTMLInputElement>("name").value.trim().toLowerCase();
  if (!name) throw new Error("Type a name first");
  return name;
}

function on(id: string, work: () => Promise<void>) {
  const button = get<HTMLButtonElement>(id);
  button.onclick = async () => {
    button.disabled = true;
    try {
      await work();
    } catch (error) {
      // What the contracts said, in words.
      const refusal = error instanceof Refused && explain(error, testnet);
      say(refusal ? refusal.text : String(error), undefined, "no");
    }
    button.disabled = false;
    draw();
  };
}

function say(text: string, hash?: string, kind = "ok") {
  const line = document.createElement("li");
  line.className = kind;
  line.textContent = `${text}. `;
  if (hash) {
    const link = Object.assign(document.createElement("a"), { textContent: "On Stellar", target: "_blank" });
    link.href = `${testnet.explorer}/tx/${hash}`;
    line.append(link);
  }
  get("log").append(line);
}

function draw() {
  get("outside").hidden = !!me || !!asked;
  get("waiting").hidden = !asked;
  get("inside").hidden = !me;
  get("who").textContent = me?.home.name ?? "";
  get("wanted").textContent = asked?.home.name ?? "";
  look().catch(console.warn);
}

get<HTMLInputElement>("name").value = `ada-${Math.random().toString(36).slice(2, 8)}`;
setInterval(() => look().catch(console.warn), 4000);
draw();
