import assert from "node:assert/strict";
import { test } from "node:test";
import { type xdr, xdr as x } from "@stellar/stellar-sdk";
import network from "../../deployments/testnet.json" with { type: "json" };
import { type Home, LetMeIn, type Stellar, address, amount } from "../src/index.ts";
import { list, struct, symbol, u32 } from "../src/network.ts";

const ME = "CDFASVDPRKBEPOF62WCJ3ZOZGM2Y3EBEAIABK3X6MXYWFZH73CWDGYXN";
const CAFE = network.practice.verifier; // any other address will do
const home = { name: "ada", realm: "practice", account: ME } as Home;

/** One ledger holds one event here, so the ledger's number is also the event's. */
const event = (ledger: number, topic: xdr.ScVal[], value: xdr.ScVal, txHash = `tx${ledger}`) => ({
  id: String(ledger).padStart(10, "0"),
  ledger,
  ledgerClosedAt: "2026-12-24T12:00:00Z",
  txHash,
  topic,
  value,
});
const me = address(ME);
const EVENTS = [
  event(
    11,
    [symbol("context_rule_added"), u32(0)],
    struct({ context_type: list([symbol("Default")]), name: x.ScVal.scvString("passkey") }),
  ),
  // The two rules that aren't phones are no news to the owner.
  event(
    12,
    [symbol("context_rule_added"), u32(1)],
    struct({ context_type: list([symbol("CallContract")]), name: x.ScVal.scvString("recovery") }),
  ),
  event(40, [symbol("transfer"), address(CAFE), me, x.ScVal.scvString("native")], amount(1_000_000_000n)),
  event(300, [symbol("transfer"), me, address(CAFE), x.ScVal.scvString("native")], amount(25_000_000n)),
  event(900, [symbol("spending_limit_enforced"), me], x.ScVal.scvVoid(), "spare"),
  event(901, [symbol("transfer"), me, address(CAFE), x.ScVal.scvString("native")], amount(40_000_000n), "spare"),
  event(1500, [symbol("recovery_quorum_reached"), me, u32(1)], struct({ epoch: u32(0), executable_after: u32(1512) })),
  event(1505, [symbol("recovery_cancelled"), me], struct({ epoch: u32(0) })),
  event(
    2600,
    [symbol("context_rule_added"), u32(4)],
    struct({ context_type: list([symbol("Default")]), name: x.ScVal.scvString("recovered") }),
  ),
  event(2700, [symbol("context_rule_removed"), u32(0)], x.ScVal.scvVoid()),
];

/** What testnet says to a look at too many ledgers. The SDK throws it just like this, and it isn't an `Error`. */
const TOO_BIG = { code: -32001, message: "[-32001] request exceeded processing limit threshold" };

/** A node with these events, which refuses to look at more than `most` ledgers at once. */
function node(most: number) {
  let asked = 0;
  const getEvents = async ({ startLedger, endLedger }: { startLedger: number; endLedger: number }) => {
    asked++;
    if (endLedger - startLedger > most) throw TOO_BIG;
    return { events: EVENTS.filter((e) => e.ledger >= startLedger && e.ledger < endLedger) };
  };
  return { stellar: { server: { getEvents } } as unknown as Stellar, asked: () => asked };
}

const TOLD = [
  "opened",
  "got 1000000000",
  "paid 25000000",
  "paid 40000000 with Google",
  "asked",
  "said-no",
  "phone-added",
  "phone-removed",
];

for (const most of [1000, 300]) {
  test(`tells what happened, from a node that looks at ${most} ledgers at once`, async () => {
    const { stellar, asked } = node(most);
    const { happened, missed } = await new LetMeIn(stellar, network).history(home, 1, 3000);
    const told = happened.map((h) => {
      if (h.kind === "paid") return `paid ${h.amount}${h.google ? " with Google" : ""}`;
      return h.kind === "got" ? `got ${h.amount}` : h.kind;
    });
    assert.deepEqual(told, TOLD);
    assert.equal(missed, 0);
    assert.equal(asked() > 3, most < 1000);
  });
}

test("says how many ledgers it couldn't look at", async () => {
  const { happened, missed } = await new LetMeIn(node(10).stellar, network).history(home, 1, 1001);
  assert.deepEqual([happened, missed], [[], 1000]);
});
