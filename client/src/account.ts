import { hash, scValToNative, xdr } from "@stellar/stellar-sdk";
import { type Network, type Realm, address, amount, bytes, list, struct, symbol, u32 } from "./network.ts";
import { Refused, type Approve, type Stellar } from "./stellar.ts";

/** Rule numbers of a new account. */
export const PASSKEY_RULE = 0;
export const RECOVERY_RULE = 1;
export const DAILY_LIMIT_RULE = 2;

/** The name OpenZeppelin's recovery policy requires for the rule a recovery adds. */
const RECOVERED_RULE_NAME = "recovered";

/** An account, as the directory knows it. */
export interface Home {
  name: string;
  realm: "google" | "practice";
  account: string;
  guardian: string;
  /** The hashed Google account that is the spare key. */
  identity: Uint8Array;
  /** Ledgers between asking for the account and getting it. */
  wait: number;
}

/** A phone's passkey: its public key, and a way to sign with it. */
export interface Phone {
  key: Uint8Array;
  sign(digest: Uint8Array): Promise<Uint8Array>;
}

/** Turns the hash of one action into a Google login token for it. */
export type Login = (action: Uint8Array) => Promise<string>;

/** A rule that lets a phone do everything. */
export interface PhoneRule {
  id: number;
  key: Uint8Array;
}

/** A phone's request for an account. It can finish from ledger `readyAt` until ledger `expiresAt`. */
export interface Asked {
  epoch: number;
  readyAt: number;
  expiresAt: number;
}

export interface Requests {
  waiting: Asked[];
  /** The ledger to look from next time. */
  next: number;
  /** The ledger this answer is about. */
  ledger: number;
}

export class LetMeIn {
  stellar: Stellar;
  network: Network;

  constructor(stellar: Stellar, network: Network) {
    this.stellar = stellar;
    this.network = network;
  }

  /** Opens an account. `dailyLimit` is what a Google login may spend in a day, `wait` is in ledgers. */
  async open(
    realm: Home["realm"],
    name: string,
    passkey: Uint8Array,
    identity: Uint8Array,
    dailyLimit: bigint,
    wait: number,
  ) {
    const args = [bytes(name), bytes(passkey), bytes(identity), amount(dailyLimit), u32(wait)];
    const { hash, value } = await this.stellar.send(this.network[realm].directory, "open", args);
    return { hash, home: { ...value, name, realm } as Home };
  }

  async find(name: string): Promise<Home | undefined> {
    const look = async (realm: Home["realm"]) => {
      const entry = await this.stellar.read(this.network[realm].directory, "find", [bytes(name)]);
      return entry && ({ ...entry, name, realm } as Home);
    };
    const [google, practice] = await Promise.all([look("google"), look("practice")]);
    return google ?? practice ?? undefined;
  }

  realm(home: Home): Realm {
    return this.network[home.realm];
  }

  /** Whether the registry has Google's key with this name, and it is in use. */
  async knowsKey(realm: Home["realm"], kid: string) {
    return !!(await this.stellar.read(this.network[realm].keys, "active_key", [bytes(kid)]));
  }

  async balance(of: string): Promise<bigint> {
    return this.stellar.read(this.network.token, "balance", [address(of)]);
  }

  /** Pays `value` of the token to another address. */
  pay(home: Home, to: string, value: bigint, approve: Approve) {
    const args = [address(home.account), address(to), amount(value)];
    return this.stellar.send(this.network.token, "transfer", args, approve);
  }

  /** The same as `pay`, but only asks the contracts what they would say. Resolves if they would allow it. */
  tryToPay(home: Home, to: string, value: bigint, approve: Approve) {
    const args = [address(home.account), address(to), amount(value)];
    return this.stellar.read(this.network.token, "transfer", args, approve);
  }

  /** What a Google login may still spend, and the limit itself. The day is a rolling one. */
  async allowance(home: Home): Promise<{ left: bigint; limit: bigint }> {
    const args = [u32(DAILY_LIMIT_RULE), address(home.account)];
    const [data, spent] = await Promise.all([
      this.stellar.read(this.network.limitPolicy, "get_spending_limit_data", args),
      this.stellar.read(this.network.limitPolicy, "get_spent_in_period", args),
    ]);
    const limit: bigint = data.spending_limit;
    return { left: limit - spent, limit };
  }

  /** Approves as the account, with a phone. */
  withPhone(home: Home, rule: number, phone: Phone): Approve {
    return this.#as(home, rule, external(this.network.passkeyVerifier, phone.key), phone.sign);
  }

  /** Approves as the account, with a Google login. */
  withGoogle(home: Home, login: Login): Approve {
    const signer = external(this.realm(home).verifier, home.identity);
    const sign = async (digest: Uint8Array) => new TextEncoder().encode(await login(digest));
    return this.#as(home, DAILY_LIMIT_RULE, signer, sign);
  }

  /**
   * An account's signature names the rule it uses and carries the proof of that rule's signer. The signer signs a
   * digest that covers the action, the account and the rule. Without a signer, the rule's policy decides alone.
   */
  #as(home: Home, rule: number, signer?: xdr.ScVal, sign?: (digest: Uint8Array) => Promise<Uint8Array>): Approve {
    return async (payload) => {
      const rules = list([u32(rule)]);
      const message = struct({
        account: address(home.account),
        signature_payload: bytes(payload),
        context_rule_ids: rules,
      });
      const signers =
        signer && sign ? [new xdr.ScMapEntry({ key: signer, val: bytes(await sign(hash(message.toXdr()))) })] : [];
      return struct({ signers: xdr.ScVal.scvMap(signers), context_rule_ids: rules });
    };
  }

  /** Asks for the account on a new phone. The wait starts now, and the owner can stop it. */
  async askForAccount(home: Home, phone: Uint8Array, login: Login) {
    const epoch = await this.epoch(home);
    const args = [
      address(home.guardian),
      u32(epoch),
      list([external(this.network.passkeyVerifier, phone)]),
      u32(RECOVERY_RULE),
      address(home.account),
    ];
    const { hash } = await this.stellar.send(this.network.recoveryPolicy, "approve", args, async (payload) =>
      bytes(await login(payload)),
    );
    return { hash, epoch };
  }

  /** Goes up by one when a recovery is cancelled or finished. Every request made before that is void. */
  epoch(home: Home): Promise<number> {
    return this.stellar.read(this.network.recoveryPolicy, "get_epoch", [u32(RECOVERY_RULE), address(home.account)]);
  }

  /** The first ledger in which `phone` can finish. Undefined if its request is void or was never made. */
  async readyAt(home: Home, phone: Uint8Array, epoch: number): Promise<number | undefined> {
    if ((await this.epoch(home)) !== epoch) return undefined;
    const signers = list([external(this.network.passkeyVerifier, phone)]);
    const id = await this.stellar.read(this.network.recoveryPolicy, "hash_signers", [signers]);
    const args = [u32(epoch), bytes(id), u32(RECOVERY_RULE), address(home.account)];
    const attempt = await this.stellar.read(this.network.recoveryPolicy, "get_attempt", args);
    return attempt?.executable_after ?? undefined;
  }

  /**
   * Requests by any phone that the owner can still stop. Pass the last answer to look only at what is new since then.
   * The network remembers events for about a week, so an account's owner should look more often than that.
   */
  async requests(home: Home, before?: Requests): Promise<Requests> {
    const { latestLedger, oldestLedger } = await this.stellar.server.getHealth();
    const epoch = await this.epoch(home);
    const topics = [symbol("recovery_quorum_reached"), address(home.account), u32(RECOVERY_RULE)];
    const contractIds = [this.network.recoveryPolicy];
    const filters = [{ type: "contract" as const, contractIds, topics: [topics.map((t) => t.toXdr("base64"))] }];
    const found: Asked[] = [...(before?.waiting ?? [])];
    let from = before?.next ?? oldestLedger + EVENT_MARGIN;
    for (; from <= latestLedger; from += EVENT_SPAN) {
      const endLedger = Math.min(from + EVENT_SPAN, latestLedger + 1);
      const page = await this.stellar.server.getEvents({ startLedger: from, endLedger, filters });
      for (const event of page.events) {
        const { epoch, executable_after: readyAt, expires_at: expiresAt } = scValToNative(event.value);
        found.push({ epoch, readyAt, expiresAt });
      }
    }
    const waiting = found.filter((r) => r.epoch === epoch && r.expiresAt >= latestLedger);
    return { waiting, next: latestLedger + 1, ledger: latestLedger };
  }

  /** After the wait: lets the new phone in. Nobody signs, because the policy already holds the approval. */
  async finish(home: Home, phone: Uint8Array): Promise<{ hash: string; rule: number }> {
    const call = this.#completion(phone);
    const { hash, value } = await this.stellar.send(home.account, ...call, this.#as(home, RECOVERY_RULE));
    return { hash, rule: value.id };
  }

  /** The same as `finish`, but only asks the contracts what they would say. */
  tryToFinish(home: Home, phone: Uint8Array) {
    return this.stellar.read(home.account, ...this.#completion(phone), this.#as(home, RECOVERY_RULE));
  }

  #completion(phone: Uint8Array): [string, xdr.ScVal[]] {
    const args = [
      list([symbol("Default")]),
      xdr.ScVal.scvString(RECOVERED_RULE_NAME),
      xdr.ScVal.scvVoid(),
      list([external(this.network.passkeyVerifier, phone)]),
      xdr.ScVal.scvMap([]),
    ];
    return ["add_context_rule", args];
  }

  /** The owner's phone stops every request that is waiting. */
  cancel(home: Home, approve: Approve) {
    const args = [u32(RECOVERY_RULE), address(home.account)];
    return this.stellar.send(this.network.recoveryPolicy, "cancel", args, approve);
  }

  /** Every phone that can use the account. */
  async phones(home: Home): Promise<PhoneRule[]> {
    const count = await this.stellar.read(home.account, "get_context_rules_count");
    const phones: PhoneRule[] = [];
    // Numbers of removed rules are never used again, so there can be gaps.
    for (let id = 0, seen = 0; seen < count && id < MOST_RULES; id++) {
      const rule = await this.stellar.read(home.account, "get_context_rule", [u32(id)]).catch((error) => {
        if (error instanceof Refused) return undefined;
        throw error;
      });
      if (!rule) continue;
      seen++;
      if (rule.context_type[0] === "Default") phones.push({ id, key: rule.signers[0][2] });
    }
    return phones;
  }

  removePhone(home: Home, rule: number, approve: Approve) {
    return this.stellar.send(home.account, "remove_context_rule", [u32(rule)], approve);
  }
}

/** One question about events may cover 10,000 ledgers. */
const EVENT_SPAN = 9_000;
/** The oldest ledgers are being forgotten while we ask. */
const EVENT_MARGIN = 100;
const MOST_RULES = 200;

/** A signer that a contract checks: the contract, and what it knows the signer by. */
const external = (verifier: string, key: Uint8Array) => list([symbol("External"), address(verifier), bytes(key)]);
