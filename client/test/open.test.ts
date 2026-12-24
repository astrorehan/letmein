import assert from "node:assert/strict";
import { test } from "node:test";
import { type xdr, hash, scValToNative } from "@stellar/stellar-sdk";
import network from "../../deployments/testnet.json" with { type: "json" };
import { LetMeIn, type Phone, type Stellar, XLM, isName } from "../src/index.ts";
import { address, amount, bytes, struct, u32 } from "../src/network.ts";

const phone: Phone = { key: new Uint8Array(65).fill(4), sign: async (digest) => digest };
const identity = new Uint8Array(32).fill(7);

test("the phone signs the name, the spare key, the limit, the wait and the directory it opens with", async () => {
  const sent: unknown[][] = [];
  const send = async (contract: string, name: string, args: xdr.ScVal[]) => {
    sent.push([contract, name, ...args.map((arg) => scValToNative(arg))]);
    return { hash: "tx", value: { ...VAULT, identity: new Uint8Array(32), wait: 1 } };
  };
  const app = new LetMeIn({ send } as unknown as Stellar, network);
  const { home } = await app.open("vault", phone, { realm: "google", identity, dailyLimit: 5n * XLM, wait: 17280 });

  // What `Opening` is in the contract. If one of the two changes, no account opens.
  const { directory } = network.google;
  const opening = struct({
    directory: address(directory),
    name: bytes("vault"),
    identity: bytes(identity),
    daily_limit: amount(5n * XLM),
    wait: u32(17280),
  });
  const said = [directory, "open", "vault", phone.key, identity, 5n * XLM, 17280, hash(opening.toXdr())];
  assert.deepEqual(sent.flat().map(readable), said.map(readable));
  // What the phone chose, not what the node says about it.
  assert.deepEqual([home.identity, home.wait], [identity, 17280]);
});

/** Where the network put the account with the name "vault", and its guardian: the example that is open on testnet. */
const VAULT = {
  account: "CBYQJBXNTFWO6WQ64ZEPSVZJSLAGZAFV2BYKJZWXH2V5YFEY327WVAU6",
  guardian: "CAMBHJGNYQUA4X2JAQM4BUYQMZZ3DXEFUU4RX7GVIR5OKPL5DA4MZBJZ",
};

test("a node can't name an address of its own for an account", async () => {
  const other = network.token;
  const says = async (answer: object) => {
    const stellar = { read: async () => answer, send: async () => ({ hash: "tx", value: answer }) };
    const app = new LetMeIn(stellar as unknown as Stellar, network);
    const spareKey = { realm: "google" as const, identity, dailyLimit: 0n, wait: 17280 };
    return Promise.all([app.find("google", "vault"), app.open("vault", phone, spareKey)]);
  };
  const [found, { home }] = await says(VAULT);
  assert.equal(found?.account, VAULT.account);
  assert.equal(home.account, VAULT.account);
  await assert.rejects(says({ ...VAULT, account: other }), /false address for vault/);
  await assert.rejects(says({ ...VAULT, guardian: other }), /false address for vault/);
});

test("knows the names the directory takes", () => {
  for (const name of ["ada", "ada-2", "a-b-c", "a".repeat(20)]) assert.ok(isName(name), name);
  for (const name of ["", "ab", "-ada", "ada-", "a--b", "Ada", "a_b", "a b", "a".repeat(21)]) assert.ok(!isName(name), name);
});

const readable = (value: unknown) => {
  if (typeof value === "string") return Buffer.from(value).toString("hex");
  return value instanceof Uint8Array ? Buffer.from(value).toString("hex") : value;
};

/** The café in the practice realm. */
const CAFE = {
  account: "CD3E7TDDMTT5CBFUVLXFLFXYFAYVRVRJGIMIIEJ2PIJCDLRN64DWRIZY",
  guardian: "CBZBNGKDVY6K34ED7VUQM2KXXQLVBEXSRMZJMAREXH7GX5W2YXVJNBBL",
};

test("looks for a payee only where it is told to", async () => {
  const asked: string[] = [];
  const read = async (contract: string) => {
    asked.push(contract);
    return contract === network.practice.directory ? CAFE : undefined;
  };
  const app = new LetMeIn({ read } as unknown as Stellar, network);
  assert.equal(await app.find("google", "cafe"), undefined);
  assert.deepEqual(asked, [network.google.directory]);
  assert.deepEqual((await app.findAll("cafe")).map((home) => home.realm), ["practice"]);
});

test("an app with its own client ID gets a verifier for it, and a directory that trusts only that verifier", async () => {
  const { code, google, passkeyVerifier: passkey, recoveryPolicy: recovery, limitPolicy: limit, token } = network;
  const made: unknown[][] = [];
  const [verifier, directory] = [network.practice.verifier, network.practice.directory];
  // It asks the node for nothing, so the node can't slip in code of its own.
  const stellar = {
    deploy: async (what: Uint8Array, args: xdr.ScVal[]) => {
      made.push([Buffer.from(what).toString("hex"), ...args.map((arg) => scValToNative(arg))]);
      return made.length === 1 ? verifier : directory;
    },
  };
  const app = new LetMeIn(stellar as unknown as Stellar, network);
  const realm = await app.newRealm("their-app", { shortestWait: 3 * 17280, highestLimit: "5" });
  assert.deepEqual(realm, { ...google, clientId: "their-app", verifier, directory, shortestWait: 51840, highestLimit: "5" });
  assert.deepEqual(made[0].map(readable), [code.verifier, google.keys, "their-app"].map(readable));
  assert.equal(made[1][0], code.directory);
  assert.deepEqual(made[1][1], {
    account_code: new Uint8Array(Buffer.from(code.account, "hex")),
    guardian_code: new Uint8Array(Buffer.from(code.guardian, "hex")),
    google_verifier: verifier,
    ...{ passkey_verifier: passkey, recovery_policy: recovery, limit_policy: limit, token },
    shortest_wait: 51840,
    highest_limit: 5n,
  });
});
