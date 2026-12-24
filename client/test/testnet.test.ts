import assert from "node:assert/strict";
import { test } from "node:test";
import deployed from "../../deployments/testnet.json" with { type: "json" };
import { testnet } from "../src/testnet.ts";

test("the package has the addresses of the last deployment", () => {
  assert.deepEqual(testnet, deployed, "run node scripts/write-testnet.ts");
});
