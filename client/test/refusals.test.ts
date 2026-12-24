import assert from "node:assert/strict";
import { test } from "node:test";
import network from "../../deployments/testnet.json" with { type: "json" };
import { Refused, explain } from "../src/index.ts";
import { patiently } from "../src/stellar.ts";

const refusedBy = (...failures: Refused["failures"]) => Object.assign(new Refused("no"), { failures });

test("the same number means something else in each contract", () => {
  const says = (contract: string) => explain(refusedBy({ contract, code: 10 }), network)?.text;
  assert.equal(says(network.google.verifier), "That is a different Google account.");
  assert.equal(says(network.practice.verifier), "That is a different Google account.");
  assert.equal(says(network.token), "There is not enough money in the account.");
  assert.equal(says(network.limitPolicy), undefined);
});

test("knows a guardian by its low numbers, and an account by its high ones", () => {
  const contract = "CDFASVDPRKBEPOF62WCJ3ZOZGM2Y3EBEAIABK3X6MXYWFZH73CWDGYXN";
  const by = (code: number) => explain(refusedBy({ contract, code }), network)?.by;
  assert.deepEqual([by(3), by(3000), by(4)], ["the guardian", "the account", undefined]);
});

test("names the contract that said no first", () => {
  const account = "CDFASVDPRKBEPOF62WCJ3ZOZGM2Y3EBEAIABK3X6MXYWFZH73CWDGYXN";
  const error = refusedBy(
    { contract: account, code: 9999 },
    { contract: network.limitPolicy, code: 3221 },
    { contract: account, code: 3003 },
  );
  assert.deepEqual(explain(error, network), {
    text: "That is more than the daily limit.",
    contract: network.limitPolicy,
    by: "the daily limit",
    code: 3221,
  });
});

test("asks again when the network fails, but never when a contract refuses", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ask = (error: Error, failures: number) => {
    let asked = 0;
    const answer = patiently(async () => {
      if (++asked <= failures) throw error;
      return "yes";
    });
    return { answer, asked: () => asked };
  };
  const pass = async () => {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
      t.mock.timers.tick(1000);
    }
  };

  const busy = ask(new Error("503"), 2);
  await pass();
  assert.equal(await busy.answer, "yes");
  assert.equal(busy.asked(), 3);

  const down = ask(new Error("503"), 9);
  down.answer.catch(() => {});
  await pass();
  await assert.rejects(down.answer, /503/);
  assert.equal(down.asked(), 3);

  const refused = ask(refusedBy({ contract: network.token, code: 10 }), 9);
  await assert.rejects(refused.answer, Refused);
  assert.equal(refused.asked(), 1);
});
