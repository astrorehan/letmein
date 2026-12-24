/**
 * Opens the accounts the site needs: "vault", which people try to break into, and "cafe", which people can pay. There
 * is a café in each realm, because an account pays only names of its own realm.
 * Run once after a deploy: `node scripts/residents.ts <file for the passkeys>`
 */
import { writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { LetMeIn, Stellar, XLM, address, amount, identityOf, softwarePhone } from "../client/src/index.ts";

const [file] = process.argv.slice(2);
if (!file) throw new Error("usage: node scripts/residents.ts <file for the passkeys>");
const DAYS = 17280;
const payer = Keypair.random();
const stellar = new Stellar(network.rpc, network.passphrase, payer);
const app = new LetMeIn(stellar, network);
await stellar.server.requestAirdrop(payer.publicKey());

const keys: Record<string, JsonWebKey> = {};
for (const [realm, name, money] of [
  ["google", "vault", 5000n],
  ["google", "cafe", 1n],
  ["practice", "cafe", 1n],
] as const) {
  const phone = await softwarePhone();
  keys[`${realm}/${name}`] = phone.secret;
  writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  // No Google account has an ID like this one, so the passkey is the only way in.
  const identity = identityOf(network[realm].clientId, `letmein-${name}`);
  const { home } = await app.open(name, phone, { realm, identity, dailyLimit: 10n * XLM, wait: 7 * DAYS });
  const gift = [address(payer.publicKey()), address(home.account), amount(money * XLM)];
  await stellar.send(network.token, "transfer", gift);
  console.log(realm, name, home.account, `${money} XLM`);
}
