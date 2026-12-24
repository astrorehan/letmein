/**
 * Pays the rent of the contracts and of the two accounts the site needs, for the next 90 days: `npm run keep`.
 *
 * Stellar puts away what nobody pays for. The next transaction that needs it brings it back, and pays for that, so
 * nothing gets lost without this. Anyone may pay the rent of anything, so it needs no special key.
 */
import { BASE_FEE, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import network from "../deployments/testnet.json" with { type: "json" };
import { LetMeIn, PRACTICE_KID, RECOVERY_RULE, Stellar, VAULT, address } from "../client/src/index.ts";
import { u32 } from "../client/src/network.ts";

const DAY = 17_280;
const DAYS = 90;
/** One transaction may name only so many entries. */
const AT_ONCE = 25;

const payer = Keypair.random();
const stellar = new Stellar(network.rpc, network.passphrase, payer);
const { server } = stellar;
const app = new LetMeIn(stellar, network);

/** What the contracts keep on Stellar: the entries they read while they answer our questions. */
const entries = new Map<string, xdr.LedgerKey>();
const note = (key: xdr.LedgerKey) => entries.set(key.toXdr("base64"), key);
const simulate = server.simulateTransaction.bind(server);
server.simulateTransaction = async (tx) => {
  const answer = await simulate(tx);
  if (rpc.Api.isSimulationSuccess(answer)) answer.transactionData.getReadOnly().forEach(note);
  return answer;
};

const homes = await Promise.all(["cafe", VAULT.name].map(async (name) => (await app.find(name))!));
for (const home of homes) {
  const config = stellar.read(network.recoveryPolicy, "get_config", [u32(RECOVERY_RULE), address(home.account)]);
  await Promise.all([app.rules(home), app.allowance(home), app.epoch(home), config]);
}
await app.knowsKey("practice", PRACTICE_KID);

// And the contracts themselves, with their code.
const realms = [network.google, network.practice].flatMap((r) => [r.directory, r.verifier, r.keys]);
const shared = [network.passkeyVerifier, network.recoveryPolicy, network.limitPolicy];
for (const contract of [...shared, ...realms, ...homes.flatMap((h) => [h.account, h.guardian])]) {
  const { key, val } = await server.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance());
  note(key);
  const data = val.type === "contractData" && val.contractData.val;
  const code = data && data.type === "scvContractInstance" && data.instance.executable;
  if (!code || code.type !== "contractExecutableWasm") throw new Error(`${contract} has no code`);
  note(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: code.wasmHash })));
}

await stellar.fundPayer();
const isTemporary = (key: xdr.LedgerKey) =>
  key.type === "contractData" && key.contractData.durability.name === "temporary";
const keys = [...entries.values()].filter((key) => !isTemporary(key));
for (let at = 0; at < keys.length; at += AT_ONCE) {
  const some = keys.slice(at, at + AT_ONCE);
  const account = await server.getAccount(payer.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: network.passphrase })
    .addOperation(Operation.extendFootprintTtl({ extendTo: DAYS * DAY }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(some).build())
    .setTimeout(60)
    .build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(payer);
  const { hash } = await server.sendTransaction(ready);
  const { status } = await server.pollTransaction(hash, { attempts: 60, sleepStrategy: () => 1000 });
  console.log(`${status}  ${some.length} entries, ${Number(ready.fee) / 1e7} XLM  ${network.explorer}/tx/${hash}`);
  if (status !== "SUCCESS") process.exitCode = 1;
}
