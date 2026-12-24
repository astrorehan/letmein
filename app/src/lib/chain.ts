import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { type Home, LetMeIn, Stellar, XLM, address, amount } from "letmein-client";
import network from "../../../deployments/testnet.json";

const PAYER = "letmein/payer";
const WELCOME_GIFT = 100n * XLM;

/**
 * On testnet every browser pays its own fees with play money, so there is no server at all. The payer's key can't move
 * anyone's money. On the main network this would be a service that pays fees.
 */
function payer() {
  const saved = localStorage.getItem(PAYER);
  if (saved) return Keypair.fromSecret(saved);
  const fresh = Keypair.random();
  localStorage.setItem(PAYER, fresh.secret());
  return fresh;
}

export const stellar = new Stellar(network.rpc, network.passphrase, payer());
export const app = new LetMeIn(stellar, network);
export { network };

let ready: Promise<void> | undefined;

/** Makes sure this browser can pay fees. Every call to the network needs it. */
export function warmUp() {
  ready ??= fund().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

async function fund() {
  const key = stellar.payer.publicKey();
  const exists = await stellar.server.getAccount(key).then(
    () => true,
    () => false,
  );
  if (!exists) await stellar.server.requestAirdrop(key);
}

/** Play money for a new account, from the same faucet. */
export const welcomeGift = (home: Home) =>
  stellar.send(network.token, "transfer", [
    address(stellar.payer.publicKey()),
    address(home.account),
    amount(WELCOME_GIFT),
  ]);

export const isName = (text: string) => /^[a-z0-9-]{3,20}$/.test(text);

/** Finds where to send money: another account's name, or a Stellar address. */
export async function payee(text: string): Promise<string | undefined> {
  const to = text.trim();
  if (StrKey.isValidContract(to) || StrKey.isValidEd25519PublicKey(to)) return to;
  const name = to.toLowerCase();
  return isName(name) ? (await app.find(name))?.account : undefined;
}

export const inXlm = (value: bigint) =>
  (Number(value) / Number(XLM)).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Reads an amount someone typed. Undefined if it isn't one. */
export function fromXlm(text: string): bigint | undefined {
  const match = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) return undefined;
  const value = BigInt(match[1]) * XLM + BigInt((match[2] ?? "").padEnd(7, "0"));
  return value > 0n ? value : undefined;
}

export const txUrl = (hash: string) => `${network.explorer}/tx/${hash}`;
export const contractUrl = (id: string) => `${network.explorer}/contract/${id}`;
