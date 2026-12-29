import assert from "node:assert/strict";
import { test } from "node:test";
import network from "../../deployments/testnet.json" with { type: "json" };
import { type Home, LetMeIn, type Stellar } from "../src/index.ts";
import { struct, u32 } from "../src/network.ts";

const home = { name: "ada", realm: "google", account: network.google.verifier } as Home;
/** What a node remembers: about a week. */
const [OLDEST, LATEST] = [1_000_000, 1_121_000];

interface Ask {
  startLedger: number;
  endLedger: number;
  limit?: number;
  cursor?: string;
}

/** An account in recovery round `epoch`, and the ledgers in which phones asked for it. */
function node(epoch: number, asked: { ledger: number; epoch: number; expires?: number }[]) {
  const looks: [number, number][] = [];
  const state = { latest: LATEST };
  const server = {
    getHealth: async () => ({ oldestLedger: OLDEST, latestLedger: state.latest }),
    getEvents: async ({ startLedger, endLedger, limit = 100, cursor }: Ask) => {
      let first = cursor === undefined ? asked.findIndex((a) => a.ledger >= startLedger) : Number(cursor);
      if (first < 0) first = asked.length;
      if (cursor === undefined) {
        assert.ok(endLedger - startLedger <= 10_000, "a node refuses to look at more than 10,000 ledgers");
        looks.push([startLedger, endLedger]);
      }
      const found = asked.slice(first, first + limit).filter((a) => cursor !== undefined || a.ledger < endLedger);
      const events = found.map(({ ledger, epoch, expires = ledger + 200_000 }) => ({
        ledger,
        value: struct({ epoch: u32(epoch), executable_after: u32(ledger + 12), expires_at: u32(expires) }),
      }));
      return { events, cursor: String(first + found.length) };
    },
  };
  const app = new LetMeIn({ server, read: async () => epoch } as unknown as Stellar, network);
  return { app, looks, state };
}

test("the alarm finds a request from any time the node remembers", async () => {
  for (const ledger of [OLDEST + 20, OLDEST + 9_019, OLDEST + 9_020, 1_060_000, LATEST]) {
    const { waiting } = await node(0, [{ ledger, epoch: 0 }]).app.requests(home);
    assert.deepEqual(waiting.map((w) => w.readyAt), [ledger + 12], String(ledger));
  }
});

test("a thief can't hide a request behind hundreds of others", async () => {
  const noise = Array.from({ length: 700 }, (_, i) => ({ ledger: 1_050_000 + i, epoch: 0 }));
  const { app } = node(1, [...noise, { ledger: 1_050_700, epoch: 1 }]);
  const { waiting } = await app.requests(home);
  assert.deepEqual(waiting.map((w) => w.readyAt), [1_050_712]);
});

test("it leaves out what the owner refused and what has expired", async () => {
  const { app } = node(2, [
    { ledger: 1_050_000, epoch: 1 },
    { ledger: 1_060_000, epoch: 2, expires: LATEST },
    { ledger: 1_070_000, epoch: 2, expires: LATEST + 1 },
  ]);
  const { waiting } = await app.requests(home);
  assert.deepEqual(waiting.map((w) => w.readyAt), [1_070_012]);
});

test("the next look is only at what is new, and forgets nothing", async () => {
  const { app, looks, state } = node(0, [
    { ledger: 1_100_000, epoch: 0 },
    { ledger: LATEST + 2, epoch: 0 },
  ]);
  const first = await app.requests(home);
  assert.equal(first.waiting.length, 1);
  looks.length = 0;
  state.latest = LATEST + 3;
  const second = await app.requests(home, first);
  assert.deepEqual(looks, [[LATEST + 1, LATEST + 4]]);
  assert.deepEqual(second.waiting.map((w) => w.readyAt), [1_100_012, LATEST + 14]);
});

test("reports no requests when recovery was turned off", async () => {
  const { Refused } = await import("../src/index.ts");
  const server = {
    getHealth: async () => ({ oldestLedger: OLDEST, latestLedger: LATEST }),
    getLatestLedger: async () => ({ sequence: LATEST }),
  };
  const app = new LetMeIn(
    {
      server,
      read: async () => {
        throw new Refused("no recovery config");
      },
    } as unknown as Stellar,
    network,
  );
  assert.deepEqual(await app.requests(home), { waiting: [], next: LATEST + 1, ledger: LATEST });
  assert.deepEqual(await app.asksFrom(home), { readyAt: 0, ledger: LATEST });
});
