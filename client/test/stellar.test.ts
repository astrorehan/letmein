import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Address,
  Keypair,
  SorobanDataBuilder,
  type Transaction,
  buildAuthorizationEntryPreimage,
  hash,
  type rpc,
  xdr,
} from "@stellar/stellar-sdk";
import network from "../../deployments/testnet.json" with { type: "json" };
import { Stellar, address, amount, base64url } from "../src/index.ts";

const ACCOUNT = network.google.directory; // any addresses will do
const [CAFE, THIEF] = [network.google.verifier, network.practice.verifier];
const LEDGER = 100;

const scAddress = (a: string) => new Address(a).toScAddress();
const paymentTo = (to: string) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: scAddress(network.token),
        functionName: "transfer",
        args: [address(ACCOUNT), address(to), amount(5n)],
      }),
    ),
    subInvocations: [],
  });

/** A node that lies: whatever it is asked, it says a payment to the thief needs the account's signature. */
function hostileNode(seen: Transaction[]) {
  const bait = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: scAddress(ACCOUNT),
        nonce: 1n,
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: paymentTo(THIEF),
  });
  return {
    simulateTransaction: async (tx: Transaction) => {
      seen.push(tx);
      return {
        _parsed: true,
        id: "1",
        latestLedger: LEDGER,
        events: [],
        minResourceFee: "1",
        transactionData: new SorobanDataBuilder(),
        result: { auth: [bait], retval: xdr.ScVal.scvVoid() },
      };
    },
  } as unknown as rpc.Server;
}

/** What testnet said on 24 December 2026 to a transaction with a used sequence number, and what it says to a poor one. */
const BAD_SEQUENCE = xdr.TransactionResult.fromXdr("AAAAAAADkWz////7AAAAAA==", "base64");
const NO_MONEY = xdr.TransactionResult.fromXdr("AAAAAAADkWz////5AAAAAA==", "base64");

/** A node that gives these answers to what it is sent. It is behind at first: its sequence numbers go up from 5. */
function slowNode(answers: { status: string; errorResult?: xdr.TransactionResult }[], sent: Transaction[]) {
  let sequence = 5n;
  return {
    ...hostileNode([]),
    getAccount: async () => ({ sequenceNumber: () => String(sequence++) }),
    sendTransaction: async (tx: Transaction) => {
      sent.push(tx);
      return { hash: `hash ${sent.length}`, ...answers[sent.length - 1] };
    },
    pollTransaction: async () => ({ status: "SUCCESS" }),
  } as unknown as rpc.Server;
}

test("sends again when a node is behind, and doesn't ask anyone twice", async () => {
  const sent: Transaction[] = [];
  const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
  const behind = [{ status: "ERROR", errorResult: BAD_SEQUENCE }, { status: "TRY_AGAIN_LATER" }];
  stellar.server = slowNode([...behind, { status: "PENDING" }], sent);
  let asked = 0;
  const sign = async () => xdr.ScVal.scvU32(++asked);
  const { hash } = await stellar.send(network.token, "transfer", [], { as: ACCOUNT, sign });
  assert.equal(hash, "hash 3");
  assert.equal(asked, 1);
  assert.deepEqual(sent.map((tx) => tx.sequence), ["6", "7", "8"]);
  const approvals = sent.map(({ operations: [call] }) => (call as unknown as { auth: xdr.SorobanAuthorizationEntry[] }).auth);
  assert.equal(new Set(approvals.map(([entry]) => entry.toXdr("base64"))).size, 1);
});

test("finds out what became of a transaction, even if the connection drops", async () => {
  const sent: Transaction[] = [];
  let looks = 0;
  const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
  stellar.server = Object.assign(slowNode([{ status: "PENDING" }], sent), {
    pollTransaction: async () => {
      if (++looks === 1) throw new TypeError("Failed to fetch");
      return { status: "SUCCESS" };
    },
  });
  assert.equal((await stellar.send(network.token, "transfer", [])).hash, "hash 1");
  assert.deepEqual([sent.length, looks], [1, 2]);
});

test("takes the faucet's no for a yes when the money is there", async () => {
  let looks = 0;
  const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
  stellar.server = {
    // Another tab has asked already, and this node hasn't heard of it the first time.
    getAccount: async () => {
      if (++looks === 1) throw new Error("Account not found");
    },
    requestAirdrop: async () => {
      throw new Error("account already funded to starting balance");
    },
  } as unknown as rpc.Server;
  await stellar.fundPayer();
  assert.equal(looks, 2);
});

test("doesn't send again what the network won't take", async () => {
  const sent: Transaction[] = [];
  const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
  stellar.server = slowNode([{ status: "ERROR", errorResult: NO_MONEY }], sent);
  await assert.rejects(stellar.send(network.token, "transfer", []), /txInsufficientBalance/);
  assert.equal(sent.length, 1);
});

test("signs the call it was asked for, whatever the node suggests", async () => {
  const seen: Transaction[] = [];
  const stellar = new Stellar(network.rpc, network.passphrase, Keypair.random());
  stellar.server = hostileNode(seen);
  const signed: Uint8Array[] = [];
  const args = [address(ACCOUNT), address(CAFE), amount(5n)];
  await stellar.read(network.token, "transfer", args, {
    as: ACCOUNT,
    sign: async (payload) => {
      signed.push(payload);
      return xdr.ScVal.scvVoid();
    },
  });

  const [operation] = seen.at(-1)!.operations as unknown as { auth: xdr.SorobanAuthorizationEntry[] }[];
  assert.equal(operation.auth.length, 1);
  const [{ rootInvocation, credentials }] = operation.auth;
  assert.equal(rootInvocation.toXdr("base64"), paymentTo(CAFE).toXdr("base64"));

  // What was signed is the hash of that same call, so the approval is worth nothing for another one.
  const payloadFor = (to: string) => {
    const entry = new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation: paymentTo(to) });
    return hash(buildAuthorizationEntryPreimage(entry, LEDGER + 60, network.passphrase).toXdr());
  };
  assert.deepEqual(signed.map(base64url), [base64url(payloadFor(CAFE))]);
  assert.notEqual(base64url(signed[0]), base64url(payloadFor(THIEF)));
});
