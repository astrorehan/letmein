/**
 * Plays the whole story on Stellar testnet with real transactions. Needs only Node and `npm install` in client/.
 *
 * The phones and "Google" are keys made up on the spot, so this can run anywhere and shows nobody's Google account.
 * This Google has its own key registry and verifier, made from the same code as the ones that hold Google's real keys.
 */
import { createSign, generateKeyPairSync, sign as signRaw, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as lmi from "../client/src/letmein.js";

const { Asset, Keypair, LetMeIn, Refused, PASSKEY_RULE, DAILY_LIMIT_RULE } = lmi;
const shared = JSON.parse(readFileSync(new URL("../deployments/testnet.json", import.meta.url)));
const EXPLORER = "https://stellar.expert/explorer/testnet";
const XLM = 10_000_000n;
const WAIT = 12; // ledgers, about a minute; a real account would use days
const KID = "made-up-google-key";
const CLIENT_ID = "letmein-story";
const ADA = "100000000000000000001";

/** A phone with a passkey, signing the way a browser does. */
function phone() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const key = Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
  const sign = (digest) => {
    const clientDataJSON = Buffer.from(
      JSON.stringify({ type: "webauthn.get", challenge: lmi.base64url(digest), origin: "http://localhost" }),
    );
    const authenticatorData = Buffer.alloc(37);
    authenticatorData[32] = 0x05; // the person is there, and the phone checked it is them
    const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
    const signature = signRaw("sha256", signed, { key: privateKey, dsaEncoding: "ieee-p1363" });
    return lmi.passkeySignature({ authenticatorData, clientDataJSON, signature });
  };
  return { key, sign, signer: lmi.signer(shared.webauthn_verifier, key) };
}

/** A made-up Google. */
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
function login(action, person = ADA) {
  const part = (o) => lmi.base64url(JSON.stringify(o));
  const now = Math.floor(Date.now() / 1000);
  const content = { iss: "https://accounts.google.com", azp: CLIENT_ID, aud: CLIENT_ID, sub: person };
  Object.assign(content, { nonce: lmi.base64url(action), iat: now, exp: now + 3600 });
  const signed = `${part({ alg: "RS256", kid: KID, typ: "JWT" })}.${part(content)}`;
  return `${signed}.${createSign("sha256").update(signed).sign(google.privateKey, "base64url")}`;
}

const payer = Keypair.random();
const app = new LetMeIn({ rpcUrl: shared.rpc, networkPassphrase: shared.passphrase, payer });
const xlm = Asset.native().contractId(shared.passphrase);

async function works(what, promise) {
  const result = await promise;
  console.log(`  ok       ${what}\n           ${EXPLORER}/tx/${result.hash}`);
  return result;
}
/** The step must fail, and for the reason we expect. */
async function refused(what, code, promise) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Refused && error.codes.includes(code)) {
      return console.log(`  refused  ${what} (error ${code})`);
    }
    throw error;
  }
  throw new Error(`should have been refused: ${what}`);
}
async function wait(ledgers) {
  const until = (await app.server.getLatestLedger()).sequence + ledgers;
  while ((await app.server.getLatestLedger()).sequence < until) await new Promise((r) => setTimeout(r, 2000));
}

console.log("Setting up. The keys below are made up for this run.");
await app.server.requestAirdrop(payer.publicKey());
const modulus = Buffer.from(google.publicKey.export({ format: "jwk" }).n, "base64url");
const registry = await app.deploy(shared.wasm.google_keys, [
  lmi.address(payer.publicKey()),
  lmi.xdr.ScVal.scvU64(0n),
]);
await app.invoke(registry.id, "post", [lmi.bytes(KID), lmi.bytes(modulus)]);
const verifier = await app.deploy(shared.wasm.google_verifier, [lmi.address(registry.id), lmi.bytes(CLIENT_ID)]);
const network = { ...shared, google_verifier: verifier.id };

const [oldPhone, newPhone, thiefPhone] = [phone(), phone(), phone()];
const shop = payer.publicKey();
const identity = await app.read(verifier.id, "identity", [lmi.bytes(ADA)]);
const ada = await works(
  "Ada opens an account: a passkey, her Google account as the spare key, 5 XLM a day with Google",
  app.open(network, {
    passkey: oldPhone.key,
    identity,
    token: xlm,
    dailyLimit: 5n * XLM,
    limitLedgers: 17280,
    delayLedgers: WAIT,
    expiryLedgers: 17280,
  }),
);
console.log(`           ${EXPLORER}/contract/${ada.account}`);
await works("she puts 50 XLM in", app.pay(xlm, payer.publicKey(), ada.account, 50n * XLM));

const withPhone = (p, rule = PASSKEY_RULE) => LetMeIn.as(ada.account, rule, p.signer, p.sign);
const googleSigner = lmi.signer(verifier.id, identity);
const withGoogle = (sign = login) => LetMeIn.as(ada.account, DAILY_LIMIT_RULE, googleSigner, sign);
const pay = (value, approve) => app.pay(xlm, ada.account, shop, value, approve);

console.log("\nAn ordinary day");
await works("pays 10 XLM with the phone", pay(10n * XLM, withPhone(oldPhone)));

console.log("\nThe phone is gone");
let used;
await works("signs in with Google and pays 4 XLM", pay(4n * XLM, withGoogle((a) => (used = login(a)))));
await refused("the same login for a second payment", 9, pay(1n * XLM, withGoogle(() => used)));
await refused("someone else's Google login", 10, pay(1n * XLM, withGoogle((a) => login(a, "2"))));
await refused("2 XLM more, over the daily limit", 3221, pay(2n * XLM, withGoogle()));
await works("asks for the account on a new phone, with a Google login", app.askForAccount(network, ada, newPhone.signer, login));
await refused("taking the account before the wait is over", 3238, app.finish(ada, newPhone.signer));
console.log(`  ...      ${WAIT} ledgers, about a minute`);
await wait(WAIT);
const rule = (await works("the new phone gets the account", app.finish(ada, newPhone.signer))).value.id;
await works("pays 20 XLM with the new phone", pay(20n * XLM, withPhone(newPhone, rule)));
await works("removes the old phone", app.removeRule(ada, PASSKEY_RULE, withPhone(newPhone, rule)));
await refused("the old phone", 3000, pay(1n * XLM, withPhone(oldPhone)));

console.log("\nA thief gets into Ada's Google account");
await works("the thief asks for the account", app.askForAccount(network, ada, thiefPhone.signer, login));
await works("Ada's phone cancels it", app.cancel(network, ada, withPhone(newPhone, rule)));
await wait(WAIT);
await refused("the thief, after the wait", 3238, app.finish(ada, thiefPhone.signer));

const left = await app.read(xlm, "balance", [lmi.address(ada.account)]);
console.log(`\nLeft in the account: ${Number(left) / Number(XLM)} XLM`);
if (left !== 16n * XLM) throw new Error("expected 16 XLM");
