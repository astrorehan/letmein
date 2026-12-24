/**
 * Gives a spare key to a wallet we didn't make: `npm ci && npm run any-wallet`.
 *
 * The wallet is made with Stellar's Smart Account Kit, the way an app would do it. LetMeIn adds a Google login as the
 * spare key, and brings the owner back on a new phone. The kit's own contracts stay as they are, and the kit goes on
 * paying, on the old phone and on the new one. Real transactions on Stellar testnet, with practice logins.
 */
import { generateKeyPairSync, randomBytes, randomInt, sign } from "node:crypto";
import { Keypair, hash } from "@stellar/stellar-sdk";
import { MemoryStorage, SmartAccountKit, type StorageAdapter, type TransactionResult } from "smart-account-kit";
import network from "../deployments/testnet.json" with { type: "json" };
import {
  LetMeIn,
  type Login,
  PASSKEY_RULE,
  type Phone,
  Stellar,
  XLM,
  base64url,
  fromBase64url,
  identityOf,
  passkeySignature,
  practiceLogin,
} from "../client/src/index.ts";
import { concat, utf8 } from "../client/src/bytes.ts";

/** The account code and passkey check that the kit's documentation says to use on testnet. */
const KIT = {
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
};
const SITE = "wallet.example";
const ORIGIN = `https://${SITE}`;

/** A phone with one passkey. It answers the way a browser does. */
function newPhone() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = new Uint8Array(publicKey.export({ format: "der", type: "spki" }));
  const key = spki.slice(-65);
  const id = base64url(randomBytes(16));
  const credential = { id, rawId: id, type: "public-key" as const, clientExtensionResults: {} };
  const answer = (type: string, challenge: string) => ({
    clientDataJSON: utf8(JSON.stringify({ type, challenge, origin: ORIGIN })),
    authenticatorData: concat(hash(utf8(SITE)), Uint8Array.of(0x05, 0, 0, 0, 0)),
  });
  const assertion = (challenge: string) => {
    const said = answer("webauthn.get", challenge);
    const signed = concat(said.authenticatorData, hash(said.clientDataJSON));
    return { ...said, signature: new Uint8Array(sign("sha256", signed, privateKey)) };
  };
  return {
    id,
    key,
    /** What the kit calls instead of the browser. */
    webAuthn: {
      startRegistration: async ({ optionsJSON }: { optionsJSON: { challenge: string } }) => {
        const said = inBase64(answer("webauthn.create", optionsJSON.challenge));
        return { ...credential, response: { ...said, attestationObject: "", publicKey: base64url(spki) } };
      },
      startAuthentication: async ({ optionsJSON }: { optionsJSON: { challenge: string } }) => {
        return { ...credential, response: inBase64(assertion(optionsJSON.challenge)) };
      },
    },
    /** The same passkey for LetMeIn. The kit puts a passkey's ID behind its public key. */
    passkey: {
      key: concat(key, fromBase64url(id)),
      sign: async (digest) => passkeySignature(assertion(base64url(digest))),
    } satisfies Phone,
  };
}
const inBase64 = <T extends Record<string, Uint8Array>>(parts: T) =>
  Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, base64url(part)])) as Record<keyof T, string>;

const payer = Keypair.random();
/** The app that has the wallet, on one phone. */
const walletOn = (phone: ReturnType<typeof newPhone>, storage: StorageAdapter) =>
  new SmartAccountKit({
    ...KIT,
    rpcUrl: network.rpc,
    networkPassphrase: network.passphrase,
    deployerSecret: payer.secret(),
    indexerUrl: false,
    rpId: SITE,
    allowedOrigins: [ORIGIN],
    webAuthn: phone.webAuthn,
    storage,
  });

const say = (what: string, tx?: string) =>
  console.log(`  ok       ${what}${tx ? `\n           ${network.explorer}/tx/${tx}` : ""}`);
/** The kit doesn't throw when a transaction fails. */
async function byKit(what: string, sent: Promise<TransactionResult>) {
  const result = await sent;
  if (!result.success) throw result.error;
  say(what, result.hash);
}

const stellar = new Stellar(network.rpc, network.passphrase, payer);
await stellar.fundPayer();
const shop = payer.publicKey();

console.log("Ada has a wallet made with Stellar's Smart Account Kit");
const [oldPhone, newer] = [newPhone(), newPhone()];
const memory = new MemoryStorage();
const wallet = walletOn(oldPhone, memory);
const { contractId, submitResult } = await wallet.createWallet("Any Wallet", "ada", { autoSubmit: true });
await byKit("opened by the kit", Promise.resolve(submitResult!));
console.log(`           ${network.explorer}/contract/${contractId}`);
await byKit("the faucet fills it", wallet.fundWallet(network.token));
await byKit("the kit pays 10 XLM", wallet.transfer(network.token, shop, 10));

console.log("\nThe wallet adds LetMeIn");
// The wallet's own passkey check goes in here. Everything else is LetMeIn's.
const letmein = new LetMeIn(stellar, { ...network, passkeyVerifier: KIT.webauthnVerifierAddress });
const ada = letmein.withPhone({ account: contractId }, PASSKEY_RULE, oldPhone.passkey);
const sub = String(randomInt(1e12));
const google: Login = (action) => practiceLogin(sub, action);
await letmein.addSpareKey(contractId, ada, {
  realm: "practice",
  identity: identityOf(network.practice.clientId, sub),
  dailyLimit: 5n * XLM,
  wait: 12, // ledgers, about a minute; a real wallet would use days
});
say("Ada's Google login is the spare key: 5 XLM a day, and everything after a wait");
await byKit("the kit pays 10 XLM, as before", wallet.transfer(network.token, shop, 10));

console.log("\nThe phone is gone. The new one knows only the wallet's address");
const account = (await letmein.spareKeyOf(contractId))!;
const { hash: paid } = await letmein.pay(account, shop, 4n * XLM, letmein.withGoogle(account, google));
say("signs in with Google and pays 4 XLM", paid);
const claim = await letmein.askForAccount(account, newer.passkey.key, google);
say("asks for the wallet", claim.hash);
console.log("  ...      the wait, about a minute");
while ((await letmein.progress(account, newer.passkey.key, claim)).state === "waiting") {
  await new Promise((r) => setTimeout(r, 2000));
}
const { rule, hash: entered } = await letmein.finish(account, newer.passkey.key);
say("the new phone is in", entered);

// The kit checks where a wallet comes from before it opens it. The app knows, because it made the wallet.
const { birthWasmHash, birthConstructorArgsHash, creationTransactionHash, creationLedger } = (await memory.get(
  oldPhone.id,
))!;
const fresh = new MemoryStorage();
await fresh.save({
  credentialId: newer.id,
  publicKey: newer.key,
  contractId,
  createdAt: Date.now(),
  contextRuleId: rule,
  isPrimary: false,
  associationVerified: true,
  ...{ birthWasmHash, birthConstructorArgsHash, creationTransactionHash, creationLedger },
});
const again = walletOn(newer, fresh);
await again.connectWallet({ contractId, credentialId: newer.id });
await byKit("the kit pays 20 XLM on the new phone", again.transfer(network.token, shop, 20));

console.log("\nA thief gets into Ada's Google account");
console.log("  ...      until the spare key may ask again, about a minute");
for (let pause = await letmein.asksFrom(account); pause.ledger < pause.readyAt; pause = await letmein.asksFrom(account)) {
  await new Promise((r) => setTimeout(r, 2000));
}
const { hash: asked } = await letmein.askForAccount(account, newPhone().passkey.key, google);
say("asks for the wallet", asked);
const { waiting } = await letmein.requests(account);
const { hash: refused } = await letmein.cancel(account, letmein.withPhone(account, rule, newer.passkey));
say(`Ada's phone sees ${waiting.length} request, and says no`, refused);

const { phones, strange } = await letmein.rules(account);
console.log(`\n${phones.length} phones can use the wallet: the new one, and the old one until Ada removes it.`);
if (phones.length !== 2 || strange.length || waiting.length !== 1) throw new Error("not what the story expects");
