/**
 * Talks to a LetMeIn account. Works in a browser and in Node.
 *
 * Whoever sends a transaction only pays the fee. What the account agrees to is decided by a phone or a Google login,
 * and both of them sign the hash of one exact action.
 */
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export { Asset, Keypair, xdr } from "@stellar/stellar-sdk";

export const PASSKEY_RULE = 0;
export const RECOVERY_RULE = 1;
export const DAILY_LIMIT_RULE = 2;

/** The name OpenZeppelin's recovery policy requires for the rule a recovery adds. */
const RECOVERED_RULE_NAME = "recovered";

/** How many ledgers a signature stays usable. A ledger takes about five seconds. */
const SIGNATURE_LEDGERS = 60;

export const bytes = (b) => xdr.ScVal.scvBytes(Buffer.from(b));
export const u32 = (n) => xdr.ScVal.scvU32(n);
export const symbol = (s) => xdr.ScVal.scvSymbol(s);
export const string = (s) => xdr.ScVal.scvString(s);
export const list = (items) => xdr.ScVal.scvVec(items);
export const address = (a) => new Address(a).toScVal();
export const amount = (n) => nativeToScVal(n, { type: "i128" });

/** A contract struct: a map whose names are in alphabetical order. */
export const struct = (fields) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: symbol(name), val: fields[name] })),
  );

/** Someone who can sign for an account: the contract that checks them, and what it knows them by. */
export const signer = (verifier, key) => list([symbol("External"), address(verifier), bytes(key)]);

export const base64url = (b) =>
  Buffer.from(b).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** Turns what a passkey returns into what the contract reads. */
export function passkeySignature({ authenticatorData, clientDataJSON, signature }) {
  const data = struct({
    authenticator_data: bytes(authenticatorData),
    client_data: bytes(clientDataJSON),
    signature: bytes(lowS(signature)),
  });
  return data.toXdr();
}

const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

/** Stellar accepts only the smaller of the two valid values for `s`. Takes and returns 64 bytes, r then s. */
function lowS(signature) {
  const raw = Buffer.from(signature);
  const s = BigInt("0x" + raw.subarray(32).toString("hex"));
  if (s <= P256_ORDER / 2n) return raw;
  return Buffer.concat([raw.subarray(0, 32), Buffer.from((P256_ORDER - s).toString(16).padStart(64, "0"), "hex")]);
}

/** The network refused, or would have refused. `codes` are the contracts' error numbers, in the order they happened. */
export class Refused extends Error {
  constructor(message, events = []) {
    super(message);
    const log = JSON.stringify(events, (_, v) => (typeof v === "bigint" ? String(v) : v));
    this.codes = [...log.matchAll(/"error":\{"contract":(\d+)\}/g)].map((m) => Number(m[1]));
  }
}

export class LetMeIn {
  /** `payer` is a Stellar keypair that pays the fees and decides nothing. */
  constructor({ rpcUrl, networkPassphrase, payer }) {
    this.server = new rpc.Server(rpcUrl);
    this.networkPassphrase = networkPassphrase;
    this.payer = payer;
  }

  /**
   * Runs one operation. `approve(entry)` is called for every address other than the payer that has to agree, and
   * returns that address's signature. Returns the transaction hash and the contract's answer.
   */
  async run(operation, approve, { send = true } = {}) {
    let tx = await this.#build(operation);
    let simulated = await this.#simulate(tx);
    const entries = simulated.result?.auth ?? [];
    if (approve && entries.length > 0) {
      const expires = simulated.latestLedger + SIGNATURE_LEDGERS;
      const sign = async (_, payload) => ({ signatureScVal: await approve(payload) });
      const auth = [];
      for (const entry of entries) auth.push(await authorizeEntry(entry, sign, expires, this.networkPassphrase));
      const func = operation.body.invokeHostFunctionOp.hostFunction;
      tx = await this.#build(Operation.invokeHostFunction({ func, auth }));
      // The second simulation checks the signatures and measures what checking them costs.
      simulated = await this.#simulate(tx);
    }
    if (!send) return { value: simulated.result && scValToNative(simulated.result.retval) };

    const ready = rpc.assembleTransaction(tx, simulated).build();
    ready.sign(this.payer);
    const sent = await this.server.sendTransaction(ready);
    if (sent.status !== "PENDING") throw new Refused(`not accepted: ${sent.status}`);
    const done = await this.server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
    if (done.status !== "SUCCESS") throw new Refused(`failed on chain: ${sent.hash}`);
    return { hash: sent.hash, value: done.returnValue && scValToNative(done.returnValue) };
  }

  async #build(operation) {
    const source = await this.server.getAccount(this.payer.publicKey());
    return new TransactionBuilder(new Account(source.accountId(), source.sequenceNumber()), {
      fee: String(BASE_FEE * 10),
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(120)
      .build();
  }

  async #simulate(tx) {
    const simulated = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(simulated)) throw new Refused(simulated.error, simulated.events);
    return simulated;
  }

  invoke(contract, name, args, approve, options) {
    return this.run(new Contract(contract).call(name, ...args), approve, options);
  }

  async read(contract, name, args = []) {
    return (await this.invoke(contract, name, args, null, { send: false })).value;
  }

  /** Creates a contract from code that is already on the network. */
  async deploy(wasmHash, constructorArgs) {
    const operation = Operation.createCustomContract({
      address: new Address(this.payer.publicKey()),
      wasmHash: Buffer.from(wasmHash, "hex"),
      salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
      constructorArgs,
    });
    const { hash, value } = await this.run(operation);
    return { hash, id: value.toString() };
  }

  /**
   * Opens an account: a phone, a Google login as the spare key, and a daily limit for paying with Google.
   * `identity` is what the Google verifier's `identity` returns for the person.
   */
  async open(network, { passkey, identity, token, dailyLimit, limitLedgers, delayLedgers, expiryLedgers }) {
    const guardian = await this.deploy(network.wasm.google_guardian, [
      struct({
        verifier: address(network.google_verifier),
        identity: bytes(identity),
        policy: address(network.recovery_policy),
      }),
    ]);
    const account = await this.deploy(network.wasm.letmein_account, [
      struct({
        passkey: signer(network.webauthn_verifier, passkey),
        recovery_policy: address(network.recovery_policy),
        recovery: struct({
          guardians: list([address(guardian.id)]),
          threshold: u32(1),
          delay_ledgers: u32(delayLedgers),
          expiry_ledgers: u32(expiryLedgers),
        }),
        google: signer(network.google_verifier, identity),
        token: address(token),
        limit_policy: address(network.limit_policy),
        limit: struct({ spending_limit: amount(dailyLimit), period_ledgers: u32(limitLedgers) }),
      }),
    ]);
    return { guardian: guardian.id, account: account.id, hash: account.hash };
  }

  /**
   * Signs as an account under one of its rules. `who` is the signer, and `sign(digest)` gives its proof: a passkey
   * signature or a Google login whose nonce is the digest. Without `who`, nobody signs and the rule's policy decides.
   */
  static as(account, rule, who, sign) {
    return async (payload) => {
      const rules = list([u32(rule)]);
      const message = struct({ account: address(account), signature_payload: bytes(payload), context_rule_ids: rules });
      const digest = hash(message.toXdr());
      const signers = who ? [new xdr.ScMapEntry({ key: who, val: bytes(await sign(digest)) })] : [];
      return struct({ signers: xdr.ScVal.scvMap(signers), context_rule_ids: rules });
    };
  }

  pay(token, account, to, value, approve) {
    return this.invoke(token, "transfer", [address(account), address(to), amount(value)], approve);
  }

  /** On a new phone: asks for the account. `login(payload)` returns a Google login whose nonce is the payload. */
  async askForAccount(network, { account, guardian }, newSigner, login) {
    const epoch = await this.read(network.recovery_policy, "get_epoch", [u32(RECOVERY_RULE), address(account)]);
    const args = [address(guardian), u32(epoch), list([newSigner]), u32(RECOVERY_RULE), address(account)];
    return this.invoke(network.recovery_policy, "approve", args, async (payload) => bytes(await login(payload)));
  }

  /** After the wait: puts the new phone in. Nobody signs, so anyone can do it. */
  finish({ account }, newSigner) {
    const args = [
      list([symbol("Default")]),
      string(RECOVERED_RULE_NAME),
      xdr.ScVal.scvVoid(),
      list([newSigner]),
      xdr.ScVal.scvMap([]),
    ];
    return this.invoke(account, "add_context_rule", args, LetMeIn.as(account, RECOVERY_RULE));
  }

  /** The owner's phone stops every recovery that is waiting. */
  cancel(network, { account }, approve) {
    return this.invoke(network.recovery_policy, "cancel", [u32(RECOVERY_RULE), address(account)], approve);
  }

  removeRule({ account }, rule, approve) {
    return this.invoke(account, "remove_context_rule", [u32(rule)], approve);
  }
}
