/**
 * Checks LetMeIn's live state on Stellar testnet: `npm ci && npm run stats`.
 *
 * Read-only, no key or wallet needed. Reports Google's active keys on chain, remaining contract rent (TTL), accounts
 * opened in the node's retention window, and measured refusal latency across all six attacks on the live vault.
 */
import { Address, Keypair, scValToNative, xdr } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { VAULT, attacksOn } from "../client/src/attacks.ts";
import { FAKES } from "../client/src/fakes.ts";
import { LetMeIn, PRACTICE_KID, Refused, Stellar, XLM, bytes, explain } from "../client/src/index.ts";
import { falseKeys, googleKeys } from "./google-keys.ts";

const DAY_LEDGERS = 17_280;

const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
const { server } = stellar;
const app = new LetMeIn(stellar, network);

const { latestLedger, oldestLedger } = await server.getHealth();
const now = Math.floor(Date.now() / 1000);
console.log(`Stellar testnet · ledger ${latestLedger} (node remembers ${((latestLedger - oldestLedger) / DAY_LEDGERS).toFixed(1)} days)\n`);

// 1. Live Google keys on chain vs Google's own JWKS
const res = await fetch("https://www.googleapis.com/oauth2/v3/certs");
if (!res.ok) throw new Error(`Google answered ${res.status}`);
const { keys } = googleKeys(await res.json());
const posters: string[] = await stellar.read(network.google.keys, "posters");
const delay: bigint = await stellar.read(network.google.keys, "delay");
console.log(`Google key registry (${network.google.keys}): ${posters.length} posters, ${Number(delay) / 3600}h delay`);
for (const { kid } of keys) {
  const entry = await stellar.read(network.google.keys, "entry", [bytes(kid)]);
  const active = entry && !entry.revoked && Number(entry.active_from) <= now && now < Number(entry.active_until);
  const daysLeft = entry ? ((Number(entry.active_until) - now) / 86400).toFixed(1) : "0";
  console.log(`  ${active ? "active " : "pending"}  ${kid}  (${daysLeft} days left)`);
}
const practiceKey = await stellar.read(network.practice.keys, "entry", [bytes(PRACTICE_KID)]);
if (practiceKey) {
  console.log(`  practice ${PRACTICE_KID}  (${((Number(practiceKey.active_until) - now) / 86400).toFixed(1)} days left)`);
}

// Verify no rogue keys were proposed or posted in the last 36 hours
const posted = await recentKeyEvents(network.google.keys, Math.max(oldestLedger + 20, latestLedger - Math.round(1.5 * DAY_LEDGERS)));
const rogue = falseKeys(posted, keys);
console.log(`  false keys in last 36h: ${rogue.length}\n`);

// 2. Contract instance TTLs
const contracts: [string, string][] = [
  ["google-keys", network.google.keys],
  ["google-verifier", network.google.verifier],
  ["google-directory", network.google.directory],
  ["practice-directory", network.practice.directory],
  ["passkey-verifier", network.passkeyVerifier],
  ["recovery-policy", network.recoveryPolicy],
  ["limit-policy", network.limitPolicy],
];
const instanceKeys = contracts.map(([, id]) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(id).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  ),
);
const { entries } = await server.getLedgerEntries(...instanceKeys);
console.log("Contract instance TTLs:");
for (let i = 0; i < contracts.length; i++) {
  const [label, id] = contracts[i];
  const liveUntil = entries[i]?.liveUntilLedgerSeq;
  const days = liveUntil ? ((liveUntil - latestLedger) / DAY_LEDGERS).toFixed(1) : "archived";
  console.log(`  ${label.padEnd(20)} ${days.padStart(6)} days  (${id.slice(0, 8)}…)`);
}

// 3. Accounts opened in node retention window
const [googleOpened, practiceOpened] = await Promise.all([
  countOpened(network.google.directory),
  countOpened(network.practice.directory),
]);
console.log(`\nAccounts opened in the last ${((latestLedger - oldestLedger) / DAY_LEDGERS).toFixed(1)} days: ${googleOpened} Google, ${practiceOpened} practice`);

// 4. Vault & measured break-in refusal latencies
const vault = await app.find("google", VAULT.name);
if (!vault) throw new Error("There is no vault on this network.");
const money = await app.balance(vault.account);
console.log(`\nVault (${vault.account}): ${(Number(money) / Number(XLM)).toLocaleString("en-US")} XLM`);
const attacks = attacksOn(app, { home: vault, money, owner: VAULT.owner });
const times: number[] = [];
let refusedCount = 0;
for (const [fake, { go, stoppedBy, because }] of Object.entries(attacks)) {
  const t0 = performance.now();
  try {
    await go();
    console.log(`  GOT IN   ${FAKES[fake as keyof typeof FAKES].name}`);
  } catch (error) {
    const ms = Math.round(performance.now() - t0);
    times.push(ms);
    if (!(error instanceof Refused)) throw error;
    const refusal = explain(error, network);
    if (error.has(stoppedBy.contract, stoppedBy.code)) refusedCount++;
    console.log(`  refused  ${String(ms).padStart(4)} ms  ${FAKES[fake as keyof typeof FAKES].name} (${because ?? refusal?.text ?? error.message})`);
  }
}
const sorted = [...times].sort((a, b) => a - b);
const mid = Math.floor(sorted.length / 2);
const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
const worst = sorted.at(-1) ?? 0;
console.log(`\nBreak-in: ${refusedCount}/${Object.keys(attacks).length} refused · median ${median} ms · worst ${worst} ms`);
if (refusedCount < Object.keys(attacks).length || rogue.length > 0) process.exitCode = 1;

async function recentKeyEvents(registry: string, start: number) {
  const found: { kid: string; modulus: string; ledger: number }[] = [];
  const filters = [{ type: "contract" as const, contractIds: [registry] }];
  for (let from = start; from <= latestLedger; from += 9_000) {
    const endLedger = Math.min(from + 9_000, latestLedger + 1);
    let page = await server.getEvents({ startLedger: from, endLedger, filters, limit: 200 });
    for (;;) {
      for (const { topic, value, ledger } of page.events) {
        const [name, kid] = topic.map((t) => scValToNative(t));
        if (ledger >= endLedger || (name !== "key_posted" && name !== "key_proposed")) continue;
        const { modulus } = scValToNative(value);
        found.push({ kid: Buffer.from(kid).toString(), modulus: Buffer.from(modulus).toString("hex"), ledger });
      }
      if (page.events.length < 200) break;
      page = await server.getEvents({ cursor: page.cursor, filters, limit: 200 });
    }
  }
  return found;
}

async function countOpened(directory: string) {
  let count = 0;
  const start = oldestLedger + 20;
  const filters = [{ type: "contract" as const, contractIds: [directory] }];
  for (let from = start; from <= latestLedger; from += 9_000) {
    const endLedger = Math.min(from + 9_000, latestLedger + 1);
    let page = await server.getEvents({ startLedger: from, endLedger, filters, limit: 200 });
    for (;;) {
      for (const { topic, ledger } of page.events) {
        if (ledger < endLedger && scValToNative(topic[0]) === "opened") count++;
      }
      if (page.events.length < 200) break;
      page = await server.getEvents({ cursor: page.cursor, filters, limit: 200 });
    }
  }
  return count;
}
