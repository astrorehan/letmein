import {
  Account,
  BASE_FEE,
  Contract,
  type Keypair,
  Operation,
  type Transaction,
  TransactionBuilder,
  authorizeEntry,
  rpc,
  scValToNative,
  type xdr,
} from "@stellar/stellar-sdk";

/** How many ledgers an approval stays usable, about five minutes. Signing in with Google takes a while. */
const APPROVAL_LEDGERS = 60;

/** Turns the hash of an action into the signature an address needs for it. */
export type Approve = (payload: Uint8Array) => Promise<xdr.ScVal>;

/** The network refused, or would have refused. */
export class Refused extends Error {
  /** Which contract failed, and its error number, in the order it happened. The same number means other things elsewhere. */
  failures: { contract: string; code: number }[];

  constructor(message: string, events: xdr.DiagnosticEvent[] = []) {
    super(message);
    this.failures = events.flatMap(({ event }) => {
      const { contract_id, body } = JSON.parse(JSON.stringify(event));
      const code = body.v0.topics.find((topic: { error?: { contract?: number } }) => topic.error)?.error.contract;
      return code === undefined ? [] : [{ contract: contract_id, code }];
    });
  }

  has(contract: string, code: number) {
    return this.failures.some((f) => f.contract === contract && f.code === code);
  }
}

/** Sends contract calls. `payer` pays the fees. What an account agrees to is up to its own signers. */
export class Stellar {
  server: rpc.Server;
  passphrase: string;
  payer: Keypair;

  constructor(rpcUrl: string, passphrase: string, payer: Keypair) {
    this.server = new rpc.Server(rpcUrl);
    this.passphrase = passphrase;
    this.payer = payer;
  }

  /** Sends a call. `approve` signs for the one address that has to agree, if that isn't the payer. */
  async send(contract: string, name: string, args: xdr.ScVal[], approve?: Approve) {
    const source = await this.server.getAccount(this.payer.publicKey());
    const { tx, simulated } = await this.#prepare(source.sequenceNumber(), contract, name, args, approve);
    const ready = rpc.assembleTransaction(tx, simulated).build();
    ready.sign(this.payer);
    const sent = await this.server.sendTransaction(ready);
    if (sent.status !== "PENDING") throw new Refused(`The network did not take the transaction: ${sent.status}`);
    const done = await this.server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
    if (done.status !== "SUCCESS") throw new Refused(`Transaction ${sent.hash} failed`);
    return { hash: sent.hash, value: done.returnValue && scValToNative(done.returnValue) };
  }

  /** Runs a call against the live contracts without sending it. The payer doesn't even have to exist. */
  async read(contract: string, name: string, args: xdr.ScVal[] = [], approve?: Approve): Promise<any> {
    const { simulated } = await this.#prepare("0", contract, name, args, approve);
    return simulated.result && scValToNative(simulated.result.retval);
  }

  async #prepare(sequence: string, contract: string, name: string, args: xdr.ScVal[], approve?: Approve) {
    const call = new Contract(contract).call(name, ...args);
    let tx = this.#build(sequence, call);
    let simulated = await this.#simulate(tx);
    const entries = simulated.result?.auth ?? [];
    if (approve && entries.length > 0) {
      const until = simulated.latestLedger + APPROVAL_LEDGERS;
      const sign = async (_: unknown, payload: Uint8Array) => ({ signatureScVal: await approve(payload) });
      const auth = [];
      for (const entry of entries) auth.push(await authorizeEntry(entry, sign, until, this.passphrase));
      const func = (call.body as xdr.OperationBodyInvokeHostFunction).invokeHostFunctionOp.hostFunction;
      tx = this.#build(sequence, Operation.invokeHostFunction({ func, auth }));
      // This time the signatures are checked, and the cost of checking them is measured.
      simulated = await this.#simulate(tx);
    }
    return { tx, simulated };
  }

  #build(sequence: string, operation: xdr.Operation) {
    return new TransactionBuilder(new Account(this.payer.publicKey(), sequence), {
      fee: String(Number(BASE_FEE) * 10),
      networkPassphrase: this.passphrase,
    })
      .addOperation(operation)
      .setTimeout(120)
      .build();
  }

  async #simulate(tx: Transaction) {
    const simulated = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(simulated)) throw new Refused(simulated.error, simulated.events);
    return simulated;
  }
}
