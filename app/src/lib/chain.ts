import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { type Home, LetMeIn, Stellar, XLM, address, amount, isName } from "letmein-stellar";
import { HERE, PHONE, stored } from "./device.ts";
import { network } from "./network.ts";

const WELCOME_GIFT = 100n * XLM;

/**
 * On testnet every phone pays its own fees with play money, so there is no server at all. The payer's key can't move
 * anyone's money. On the main network this would be a service that pays fees.
 */
function payer() {
  const name = PHONE === "1" ? "letmein/payer" : `letmein/payer/${PHONE}`;
  const saved = stored(name);
  if (saved) return Keypair.fromSecret(saved);
  const fresh = Keypair.random();
  stored(name, fresh.secret());
  return fresh;
}

export const stellar = new Stellar(network.rpc, network.passphrase, payer());
export const app = new LetMeIn(stellar, network);

let ready: Promise<void> | undefined;

/** Makes sure this phone can pay fees. Every call to the network that writes needs it. */
export function warmUp() {
  ready ??= fund().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

async function fund() {
  await stellar.fundPayer();
  learnName(stellar.payer.publicKey(), "The faucet");
}

/** Play money for an account, from the same faucet. */
export async function playMoney(home: Home, value = WELCOME_GIFT) {
  await warmUp();
  return stellar.send(network.token, "transfer", [
    address(stellar.payer.publicKey()),
    address(home.account),
    amount(value),
  ]);
}

export { isName };
export const isContract = (text: string) => StrKey.isValidContract(text);
export const isAddress = (text: string) => StrKey.isValidContract(text) || StrKey.isValidEd25519PublicKey(text);

/** The account with this name in one realm. Its address is remembered, so the history can say the name later. */
export async function payee(realm: Home["realm"], name: string): Promise<Home | undefined> {
  const found = await app.find(realm, name);
  if (found) learnName(found.account, name);
  return found;
}

/** Names this phone has seen, by address, so the history can say "cafe" rather than a long address. */
const NAMES = `${HERE}/names`;
const known: Record<string, string> = (() => {
  try {
    return JSON.parse(stored(NAMES) ?? "{}");
  } catch {
    return {};
  }
})();

function learnName(account: string, name: string) {
  if (known[account] === name) return;
  known[account] = name;
  stored(NAMES, JSON.stringify(known));
}

/** Someone this phone paid before, plus the café for practice and walkthrough accounts. */
export const familiarNames = (except: string, includeCafe = true) => {
  const names = Object.values(known).filter((name) => isName(name) && name !== except && name !== "cafe");
  return includeCafe ? [...names.slice(-1), "cafe"] : names.slice(-2);
};

export const short = (account: string) => `${account.slice(0, 4)}…${account.slice(-4)}`;
/** "cafe", "The faucet" or "CABG…UEHS". */
export const nameOf = (account: string) => known[account] ?? short(account);
