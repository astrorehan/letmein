/** Puts the addresses in deployments/testnet.json into the package, so that an app doesn't have to copy them. */
import { writeFileSync } from "node:fs";
import testnet from "../deployments/testnet.json" with { type: "json" };

const code = JSON.stringify(testnet, null, 2)
  .replace(/^(\s*)"(\w+)":/gm, "$1$2:")
  .replace(/(["}])$/gm, "$1,")
  .replace(/^(.*\d)$/gm, "$1,");
const file = `import type { Network } from "./network.ts";

/** Our contracts on Stellar's testnet. Written by scripts/deploy.sh, so don't change it by hand. */
export const testnet: Network = ${code.replace(/,$/, "")};
`;
writeFileSync(new URL("../client/src/testnet.ts", import.meta.url), file);
