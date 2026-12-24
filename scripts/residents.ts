/**
 * Opens the two accounts the site needs: "vault", which people try to break into, and "cafe", which people can pay.
 * Run once after a deploy: `node scripts/residents.ts <file for the vault's passkey>`
 */
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { LetMeIn, Stellar, XLM, address, amount, identityOf } from "../client/src/index.ts";

const [file] = process.argv.slice(2);
if (!file) throw new Error("usage: node scripts/residents.ts <file for the passkeys>");
const DAYS = 17280;
const payer = Keypair.random();
const stellar = new Stellar(network.rpc, network.passphrase, payer);
const app = new LetMeIn(stellar, network);
await stellar.server.requestAirdrop(payer.publicKey());

const keys: Record<string, JsonWebKey> = {};
for (const [name, money] of [
  ["vault", 5000n],
  ["cafe", 1n],
] as const) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  keys[name] = privateKey.export({ format: "jwk" });
  writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  // No Google account has an ID like this one, so the passkey is the only way in.
  const identity = identityOf(network.google.clientId, `letmein-${name}`);
  const passkey = new Uint8Array(publicKey.export({ format: "der", type: "spki" }).subarray(-65));
  const { home } = await app.open("google", name, passkey, identity, 10n * XLM, 7 * DAYS);
  const gift = [address(payer.publicKey()), address(home.account), amount(money * XLM)];
  await stellar.send(network.token, "transfer", gift);
  console.log(name, home.account, `${money} XLM`);
}
