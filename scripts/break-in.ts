/**
 * Tries to empty the vault, an account on Stellar testnet that is open to anyone: `npm ci && npm run break-in`.
 *
 * Every try is checked by the live contracts, with everything a thief could have: a forged login, a passkey of their
 * own, the owner's Google ID. It takes a few seconds and sends nothing. The site has the same tries under "Break in".
 */
import { Keypair } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { VAULT, attacksOn } from "../client/src/attacks.ts";
import { FAKES } from "../client/src/fakes.ts";
import { LetMeIn, Refused, Stellar, XLM, explain } from "../client/src/index.ts";

const app = new LetMeIn(new Stellar(network.rpc, network.passphrase, Keypair.random()), network);
const home = await app.find("google", VAULT.name);
if (!home) throw new Error("There is no vault on this network.");
const money = await app.balance(home.account);
console.log(`The vault holds ${(Number(money) / Number(XLM)).toLocaleString("en-US")} XLM on Stellar testnet.`);
console.log(`${network.explorer}/contract/${home.account}\n`);

const attacks = attacksOn(app, { home, money, owner: VAULT.owner });
const fakes = Object.keys(attacks) as (keyof typeof attacks)[];
let stopped = 0;
for (const fake of fakes) {
  const { go, stoppedBy, because } = attacks[fake];
  const say = (result: string, why: string) => console.log(`  ${result}  ${FAKES[fake].name}\n           ${why}`);
  try {
    await go();
    say("GOT IN ", "The contracts would have allowed it.");
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    const refusal = explain(error, network);
    const why = refusal ? `${because ?? refusal.text} Error ${refusal.code} from ${refusal.by}.` : error.message;
    if (error.has(stoppedBy.contract, stoppedBy.code)) stopped++;
    else say("STRANGE", "It was refused, but not for the reason we expect.");
    say("refused", why);
  }
}
console.log(`\n${stopped} of ${fakes.length} refused by the live contracts. Nothing was sent.`);
if (stopped < fakes.length) process.exitCode = 1;
