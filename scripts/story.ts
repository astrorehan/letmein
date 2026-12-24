/**
 * Plays the whole story on Stellar testnet with real transactions: `npm ci && npm run story`.
 *
 * The phones are keys made up on the spot, and the logins come from the practice Google, so this can run anywhere and
 * shows nobody's Google account ID. See client/src/google.ts.
 */
import { createHash, generateKeyPairSync, randomBytes, randomInt, sign } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import {
  LetMeIn,
  type Login,
  PASSKEY_RULE,
  type Phone,
  Refused,
  Stellar,
  XLM,
  address,
  amount,
  identityOf,
  nonceFor,
  passkeySignature,
  practiceLogin,
} from "../client/src/index.ts";

const WAIT = 12; // ledgers, about a minute; a real account would use days

/** A phone with a passkey, signing the way a browser does. */
function phone(): Phone {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    key: new Uint8Array(publicKey.export({ format: "der", type: "spki" }).subarray(-65)),
    async sign(digest) {
      const challenge = nonceFor(digest);
      const clientDataJSON = Buffer.from(
        JSON.stringify({ type: "webauthn.get", challenge, origin: "http://localhost" }),
      );
      const authenticatorData = Buffer.alloc(37);
      authenticatorData[32] = 0x05; // the person is there, and the phone checked it is them
      const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
      return passkeySignature({ authenticatorData, clientDataJSON, signature: sign("sha256", signed, privateKey) });
    },
  };
}

const payer = Keypair.random();
const stellar = new Stellar(network.rpc, network.passphrase, payer);
const app = new LetMeIn(stellar, network);

async function works<T extends { hash: string }>(what: string, step: Promise<T>) {
  const result = await step;
  console.log(`  ok       ${what}\n           ${network.explorer}/tx/${result.hash}`);
  return result;
}
/** The step must fail, and for the reason we expect. */
async function refused(what: string, contract: string, code: number, step: Promise<unknown>) {
  try {
    await step;
  } catch (error) {
    if (error instanceof Refused && error.has(contract, code)) {
      return console.log(`  refused  ${what} (error ${code})`);
    }
    throw error;
  }
  throw new Error(`should have been refused: ${what}`);
}
async function wait(ledgers: number) {
  const now = async () => (await stellar.server.getLatestLedger()).sequence;
  const until = (await now()) + ledgers;
  while ((await now()) < until) await new Promise((r) => setTimeout(r, 2000));
}

await stellar.server.requestAirdrop(payer.publicKey());
const [oldPhone, newPhone, thiefPhone] = [phone(), phone(), phone()];
const shop = payer.publicKey();
const sub = String(randomInt(1e12));
const asAda: Login = (action) => practiceLogin(sub, action);

const name = `ada-${randomBytes(4).toString("hex")}`;
console.log(`Ada opens "${name}": a passkey, a Google login as the spare key, 5 XLM a day with Google`);
const identity = identityOf(network.practice.clientId, sub);
await works("opened", app.open("practice", name, oldPhone.key, identity, 5n * XLM, WAIT));
const home = (await app.find(name))!;
console.log(`           ${network.explorer}/contract/${home.account}`);
const fund = [address(payer.publicKey()), address(home.account), amount(50n * XLM)];
await works("she puts 50 XLM in", stellar.send(network.token, "transfer", fund));

console.log("\nAn ordinary day");
await works("pays 10 XLM with the phone", app.pay(home, shop, 10n * XLM, app.withPhone(home, PASSKEY_RULE, oldPhone)));

console.log("\nThe phone is gone");
let used = "";
const remember: Login = async (action) => (used = await asAda(action));
await works("signs in with Google and pays 4 XLM", app.pay(home, shop, 4n * XLM, app.withGoogle(home, remember)));
const google = (value: bigint, login: Login) => app.pay(home, shop, value, app.withGoogle(home, login));
await refused(
  "the same login for a second payment",
  network.practice.verifier,
  9,
  google(XLM, async () => used),
);
await refused(
  "someone else's Google login",
  network.practice.verifier,
  10,
  google(XLM, (action) => practiceLogin("2", action)),
);
await refused("2 XLM more, over the daily limit", network.limitPolicy, 3221, google(2n * XLM, asAda));
const { epoch } = await works("asks for the account on a new phone", app.askForAccount(home, newPhone.key, asAda));
await refused(
  "taking the account before the wait is over",
  network.recoveryPolicy,
  3238,
  app.finish(home, newPhone.key),
);
console.log(`  ...      ${WAIT} ledgers, about a minute`);
while ((await stellar.server.getLatestLedger()).sequence < (await app.readyAt(home, newPhone.key, epoch))!)
  await wait(1);
const { rule } = await works("the new phone gets the account", app.finish(home, newPhone.key));
const ada = app.withPhone(home, rule, newPhone);
await works("pays 20 XLM with the new phone", app.pay(home, shop, 20n * XLM, ada));
await works("removes the old phone", app.removePhone(home, PASSKEY_RULE, ada));
await refused(
  "the old phone",
  home.account,
  3000,
  app.pay(home, shop, XLM, app.withPhone(home, PASSKEY_RULE, oldPhone)),
);

console.log("\nA thief gets into Ada's Google account");
await works("the thief asks for the account", app.askForAccount(home, thiefPhone.key, asAda));
console.log(`  seen     Ada's phone sees ${(await app.requests(home)).waiting.length} request`);
await works("Ada's phone cancels it", app.cancel(home, ada));
await wait(WAIT);
await refused("the thief, after the wait", network.recoveryPolicy, 3238, app.finish(home, thiefPhone.key));

const left = await app.balance(home.account);
const phones = await app.phones(home);
console.log(`\nLeft in the account: ${Number(left) / Number(XLM)} XLM, and ${phones.length} phone can use it`);
if (left !== 16n * XLM || phones.length !== 1 || phones[0].id !== rule) throw new Error("not what the story expects");
