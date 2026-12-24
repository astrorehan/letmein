import assert from "node:assert/strict";
import { test } from "node:test";
import { type xdr, hash, scValToNative } from "@stellar/stellar-sdk";
import network from "../../deployments/testnet.json" with { type: "json" };
import { LetMeIn, type Phone, type Stellar, XLM } from "../src/index.ts";
import { address, amount, bytes, struct, u32 } from "../src/network.ts";

const phone: Phone = { key: new Uint8Array(65).fill(4), sign: async (digest) => digest };
const identity = new Uint8Array(32).fill(7);

test("the phone signs the name, the spare key, the limit, the wait and the directory it opens with", async () => {
  const sent: unknown[][] = [];
  const send = async (contract: string, name: string, args: xdr.ScVal[]) => {
    sent.push([contract, name, ...args.map((arg) => scValToNative(arg))]);
    return { hash: "tx", value: {} };
  };
  const app = new LetMeIn({ send } as unknown as Stellar, network);
  await app.open("google", "ada", phone, identity, 5n * XLM, 17280);

  // What `Opening` is in the contract. If one of the two changes, no account opens.
  const { directory } = network.google;
  const opening = struct({
    directory: address(directory),
    name: bytes("ada"),
    identity: bytes(identity),
    daily_limit: amount(5n * XLM),
    wait: u32(17280),
  });
  const said = [directory, "open", "ada", phone.key, identity, 5n * XLM, 17280, hash(opening.toXdr())];
  assert.deepEqual(sent.flat().map(readable), said.map(readable));
});

const readable = (value: unknown) => {
  if (typeof value === "string") return Buffer.from(value).toString("hex");
  return value instanceof Uint8Array ? Buffer.from(value).toString("hex") : value;
};

test("looks for a payee only where it is told to", async () => {
  const asked: string[] = [];
  const read = async (contract: string) => {
    asked.push(contract);
    return contract === network.practice.directory ? { account: "C", guardian: "C" } : undefined;
  };
  const app = new LetMeIn({ read } as unknown as Stellar, network);
  assert.equal(await app.find("google", "cafe"), undefined);
  assert.deepEqual(asked, [network.google.directory]);
  assert.deepEqual((await app.findAll("cafe")).map((home) => home.realm), ["practice"]);
});
