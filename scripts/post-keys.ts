/**
 * Asks Google for its public signing keys and posts the ones the registry needs: `LETMEIN_POSTER=S… npm run post-keys`.
 * Safe to run as often as you like. Without LETMEIN_POSTER it only looks.
 *
 * Every poster runs this on a machine of its own, with a key of its own, and a key counts only once all of them posted
 * it. Each run also checks what the others did: if somebody posted a key that Google doesn't have, it says ALARM and
 * fails, so the warden can revoke it before the delay is over.
 */
import { Keypair, scValToNative } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { address, bytes } from "../client/src/network.ts";
import { Stellar } from "../client/src/stellar.ts";
import { type GoogleKey, type Posted, falseKeys, googleKeys, whatToDo } from "./google-keys.ts";

const secret = process.env.LETMEIN_POSTER;
const me = secret ? Keypair.fromSecret(secret) : Keypair.random();
const stellar = new Stellar(network.rpc, network.passphrase, me);
const registry = network.google.keys;

if (secret) {
  // Otherwise nobody would notice a wrong key until Google changes its own, and by then every login would stop.
  const posters: string[] = await stellar.read(registry, "posters");
  if (!posters.includes(me.publicKey())) throw new Error(`${me.publicKey()} is not a poster of ${registry}`);
  console.log("poster  ", me.publicKey());
}

const answer = await fetch("https://www.googleapis.com/oauth2/v3/certs");
if (!answer.ok) throw new Error(`Google answered ${answer.status}`);
const { keys, skipped } = googleKeys(await answer.json());
if (keys.length === 0) throw new Error("Google sent no key that we can use");
for (const kid of skipped) console.log("skipped", kid);

const now = Math.floor(Date.now() / 1000);
let failed = false;
for (const key of keys) {
  try {
    console.log(await handle(key), key.kid);
  } catch (error) {
    failed = true;
    console.error("failed ", key.kid, error instanceof Error ? error.message : error);
  }
}
for (const { kid, modulus, ledger } of falseKeys(await recentlyPosted(), keys)) {
  failed = true;
  console.error(`ALARM   ${kid}: posted in ledger ${ledger}, and Google does not have it: ${modulus.slice(0, 32)}…`);
}
process.exitCode = failed ? 1 : 0;

async function handle({ kid, modulus }: GoogleKey) {
  const entry = await stellar.read(registry, "entry", [bytes(kid)]);
  const word = secret && (await stellar.read(registry, "word", [address(me.publicKey()), bytes(kid)]));
  const todo = whatToDo({ kid, modulus }, entry, word || undefined, now);
  if (todo !== "post") return todo;
  if (!secret) return "missing";
  const args = [address(me.publicKey()), bytes(kid), bytes(Buffer.from(modulus, "hex"))];
  const { value, hash } = await stellar.send(registry, "post", args);
  return `${value ? "posted " : "said   "} ${hash}`;
}

/** Everything posters said in the last day and a half, which is longer than the registry's delay. */
async function recentlyPosted(): Promise<Posted[]> {
  const { latestLedger, oldestLedger } = await stellar.server.getHealth();
  const startLedger = Math.max(oldestLedger + 20, latestLedger - 1.5 * 17_280);
  const filters = [{ type: "contract" as const, contractIds: [registry] }];
  const found: Posted[] = [];
  // One question covers 10,000 ledgers at most, and one answer holds 200 events.
  for (let from = startLedger; from <= latestLedger; from += 9_000) {
    const endLedger = Math.min(from + 9_000, latestLedger + 1);
    let page = await stellar.server.getEvents({ startLedger: from, endLedger, filters, limit: 200 });
    for (;;) {
      for (const { topic, value, ledger } of page.events) {
        const [name, kid] = topic.map((t) => scValToNative(t));
        if (ledger >= endLedger || (name !== "key_posted" && name !== "key_proposed")) continue;
        const { modulus } = scValToNative(value);
        found.push({ kid: Buffer.from(kid).toString(), modulus: Buffer.from(modulus).toString("hex"), ledger });
      }
      if (page.events.length < 200) break;
      page = await stellar.server.getEvents({ cursor: page.cursor, filters, limit: 200 });
    }
  }
  return found;
}
