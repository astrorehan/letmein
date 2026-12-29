import assert from "node:assert/strict";
import { test } from "node:test";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import network from "../../deployments/testnet.json" with { type: "json" };
import { type Approve, DAY, type Home, LetMeIn, Refused, type Stellar, XLM } from "../src/index.ts";

const ACCOUNT = network.google.directory; // any address will do
const home = { name: "ada", realm: "google", account: ACCOUNT, identity: new Uint8Array(32).fill(7) } as Home;
const key = (n: number) => new Uint8Array(65).fill(n);
const { passkeyVerifier, recoveryPolicy, limitPolicy, token } = network;
const { verifier } = network.google;

type Rule = { context_type: string[]; signers: [string, string, Uint8Array][]; policies: string[] };
const phone = (n: number): Rule => ({
  context_type: ["Default"],
  signers: [["External", passkeyVerifier, key(n)]],
  policies: [],
});
const recovery: Rule = { context_type: ["CallContract", ACCOUNT], signers: [], policies: [recoveryPolicy] };
const dailyLimit: Rule = {
  context_type: ["CallContract", token],
  signers: [["External", verifier, home.identity]],
  policies: [limitPolicy],
};

/** An account with these rules, in recovery round `epoch`, on a network that is at `ledger`. */
function networkWith(rules: Record<number, Rule>, { epoch = 0, readyAt = 0, ledger = 0 } = {}) {
  const answers: Record<string, (args: xdr.ScVal[]) => unknown> = {
    get_context_rules_count: () => Object.keys(rules).length,
    get_context_rule: ([id]) => {
      const rule = rules[scValToNative(id)];
      if (!rule) throw new Refused("no such rule");
      return { id: scValToNative(id), ...rule };
    },
    get_epoch: () => epoch,
    hash_signers: () => new Uint8Array(32),
    get_attempt: () => (readyAt ? { executable_after: readyAt } : undefined),
  };
  const read = async (_: string, name: string, args: xdr.ScVal[] = []) => answers[name](args);
  const server = { getLatestLedger: async () => ({ sequence: ledger }) };
  return new LetMeIn({ read, server } as unknown as Stellar, network);
}

test("finds every phone, also after others were removed", async () => {
  const { phones, strange } = await networkWith({ 1: recovery, 2: dailyLimit, 4: phone(4), 9: phone(9) }).rules(home);
  assert.deepEqual(phones, [
    { id: 4, key: key(4) },
    { id: 9, key: key(9) },
  ]);
  assert.deepEqual(strange, []);
});

test("fails rather than leave out a rule that it didn't find", async () => {
  // Numbers are never used again, so somebody can add and remove rules until theirs has a number that nobody asks for.
  const hidden = networkWith({ 0: phone(0), 1: recovery, 2: dailyLimit, 900: { ...phone(5), policies: [limitPolicy] } });
  await assert.rejects(hidden.rules(home), /Only 3 of the 4 rules/);
});

test("points out every rule that LetMeIn didn't make", async () => {
  const [stranger] = phone(6).signers;
  const { phones, strange } = await networkWith({
    0: phone(0),
    1: { ...recovery, signers: [stranger] },
    2: { ...dailyLimit, policies: [] },
    // Two keys that have to agree, a key that only works for the token, and a phone with a limit.
    3: { ...phone(3), signers: [...phone(3).signers, stranger] },
    4: { ...phone(4), context_type: ["CallContract", token] },
    5: { ...phone(5), policies: [limitPolicy] },
    6: { ...phone(6), signers: [["External", verifier, home.identity]] },
  }).rules(home);
  assert.deepEqual(phones, [{ id: 0, key: key(0) }]);
  assert.deepEqual(strange, [1, 2, 3, 4, 5, 6]);
});

const WEEK = 7 * 17_280;
const mine = { epoch: 3, newest: 4 };
const asking = (now: object, rules: Record<number, Rule> = { 0: phone(0), 4: phone(4) }) =>
  networkWith({ 1: recovery, 2: dailyLimit, ...rules }, { epoch: 3, readyAt: 1000, ...now }).progress(home, key(8), mine);

test("says how long a request waits, and until when it is good", async () => {
  assert.deepEqual(await asking({ ledger: 999 }), { state: "waiting", readyAt: 1000, ledger: 999 });
  assert.deepEqual(await asking({ ledger: 1000 }), { state: "ready", readyAt: 1000, ledger: 1000 });
  assert.equal((await asking({ ledger: 1000 + WEEK - 1 })).state, "ready");
  assert.equal((await asking({ ledger: 1000 + WEEK })).state, "late");
});

test("says how a request ended", async () => {
  assert.equal((await asking({ readyAt: 0 })).state, "withdrawn");
  assert.equal((await asking({ epoch: 4 })).state, "refused");
  assert.equal((await asking({ epoch: 4 }, { 4: phone(4), 5: phone(5) })).state, "overtaken");
  assert.deepEqual(await asking({ epoch: 4 }, { 5: phone(8) }), { state: "in", rule: 5, ledger: 0 });
});

/** Somebody else's account, that starts with one passkey. It adds the rules it is told to, the way a real one does. */
function strangeAccount() {
  const rules: Record<number, Rule> = { 0: phone(0), 4: { ...phone(4), context_type: ["CallContract", token] } };
  const terms: Record<number, unknown> = {};
  const guardian = network.practice.directory;
  const deployed: unknown[] = [];
  const { stellar } = networkWith(rules);
  const read = async (contract: string, name: string, args: xdr.ScVal[] = []) => {
    if (name === "get_config") return terms[scValToNative(args[0])];
    return stellar.read(contract, name, args);
  };
  const deploy = async (code: Uint8Array, args: xdr.ScVal[]) => {
    deployed.push(Buffer.from(code).toString("hex"), ...args.map((arg) => scValToNative(arg)));
    return guardian;
  };
  const send = async (contract: string, name: string, args: xdr.ScVal[], approve: unknown) => {
    assert.deepEqual([contract, name, approve], [ACCOUNT, "add_context_rule", "the owner"]);
    const [context_type, , , signers, policies] = args.map((arg) => scValToNative(arg));
    const id = Math.max(...Object.keys(rules).map(Number)) + 1;
    rules[id] = { context_type, signers, policies: Object.keys(policies) };
    [terms[id]] = Object.values(policies);
    return { value: { id } };
  };
  return { app: new LetMeIn({ read, deploy, send } as unknown as Stellar, network), rules, terms, guardian, deployed };
}

test("gives any account the same two rules that ours start with, and finds them again", async () => {
  const { app, rules, terms, guardian, deployed } = strangeAccount();
  assert.equal(await app.spareKeyOf(ACCOUNT), undefined);

  const { identity } = home;
  const spareKey = { realm: "google", identity, dailyLimit: 5n * XLM, wait: 3 * DAY } as const;
  const account = await app.addSpareKey(ACCOUNT, "the owner" as never, spareKey);
  const setup = { account: ACCOUNT, identity, policy: recoveryPolicy, verifier, wait: 3 * DAY };
  assert.deepEqual(deployed, [network.code.guardian, setup]);
  assert.deepEqual([rules[5], rules[6]], [recovery, dailyLimit]);
  assert.deepEqual(terms, {
    5: { guardians: [guardian], threshold: 1, delay_ledgers: 3 * DAY, expiry_ledgers: 7 * DAY },
    6: { spending_limit: 5n * XLM, period_ledgers: DAY },
  });

  assert.deepEqual(account.rules, { recovery: 5, dailyLimit: 6 });
  assert.deepEqual(await app.spareKeyOf(ACCOUNT), account);
  assert.deepEqual(await app.rules(account), { phones: [{ id: 0, key: key(0) }], strange: [4] });
});

test("speaks to the rules by the numbers they have on that account", async () => {
  const account = { ...home, guardian: network.practice.directory, rules: { recovery: 5, dailyLimit: 6 } };
  const calls: Record<string, unknown[]> = {};
  const answers: Record<string, unknown> = { get_context_rules_count: 0, get_epoch: 1, get_spent_in_period: 0n };
  const note = async (_: string, name: string, args: xdr.ScVal[] = [], approve?: Approve) => {
    const signed = approve && scValToNative(await approve.sign(new Uint8Array(32)));
    calls[name] = [...args.map((arg) => scValToNative(arg)), signed?.context_rule_ids];
    return answers[name] ?? (name === "hash_signers" ? new Uint8Array(32) : { value: {} });
  };
  const server = {
    getLatestLedger: async () => ({ sequence: 100 }),
    getHealth: async () => ({ oldestLedger: 1, latestLedger: 100 }),
    getEvents: async ({ filters: [{ topics }] }: { filters: { topics: string[][] }[] }) => {
      calls.events = topics[0].map((topic) => scValToNative(xdr.ScVal.fromXdr(topic, "base64")));
      return { events: [] };
    },
  };
  const app = new LetMeIn({ server, read: note, send: note } as unknown as Stellar, network);
  const number = (name: string, at: number) => calls[name].at(at);

  await app.allowance(account);
  assert.deepEqual([number("get_spending_limit_data", 0), number("get_spent_in_period", 0)], [6, 6]);
  const login = async () => "a login";
  await app.pay(account, ACCOUNT, XLM, app.withGoogle(account, login));
  assert.deepEqual(number("transfer", -1), [6]);

  const claim = await app.askForAccount(account, key(8), login);
  assert.deepEqual([number("get_epoch", 0), number("approve", 3)], [5, 5]);
  await app.progress(account, key(8), claim);
  assert.equal(number("get_attempt", 2), 5);
  await app.requests(account);
  assert.equal(number("events", 2), 5);
  for (const come of ["tryToFinish", "finish"] as const) {
    await app[come](account, key(8));
    assert.deepEqual(number("add_context_rule", -1), [5], come);
    delete calls.add_context_rule;
  }
  await app.cancel(account, app.withPhone(account, 3, { key: key(1), sign: async (digest) => digest }));
  assert.deepEqual([number("cancel", 0), number("cancel", -1)], [5, [3]]);
});

test("reports which spare-key rules are still active, and adds another phone", async () => {
  assert.deepEqual(await networkWith({ 0: phone(0), 1: recovery, 2: dailyLimit }).spareKeyRules(home), {
    recovery: 1,
    dailyLimit: 2,
  });
  assert.deepEqual(await networkWith({ 0: phone(0), 1: recovery }).spareKeyRules(home), {
    recovery: 1,
    dailyLimit: undefined,
  });
  assert.deepEqual(await networkWith({ 0: phone(0) }).spareKeyRules(home), {
    recovery: undefined,
    dailyLimit: undefined,
  });

  const { app, rules } = strangeAccount();
  const { rule } = await app.addPhone(home, key(9), "the owner" as never);
  assert.deepEqual(rules[rule], phone(9));
});
