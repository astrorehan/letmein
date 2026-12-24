/**
 * Uses the package the way a stranger would: packs it, installs the file in an empty folder far from this repository,
 * and lives through the example there in a real browser, on testnet. `npm run try-package`, about three minutes.
 *
 * Needs Chromium. CHROMIUM_PATH says where, if Playwright can't find it.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, chromium } from "playwright-core";
import { preview } from "vite";

const root = new URL("..", import.meta.url).pathname;
const away = mkdtempSync(join(tmpdir(), "letmein-package-"));
const run = (cwd: string, command: string, ...args: string[]) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const step = (text: string) => console.log(`  ok  ${text}`);

try {
  const [packed] = JSON.parse(run(join(root, "client"), "npm", "pack", "--json", "--silent", "--pack-destination", away));
  step(`packed ${packed.filename}: ${packed.entryCount} files, ${Math.round(packed.size / 1000)} kB`);

  // A program in Node, with nothing but the package and the strictest reading of its types.
  const node = join(away, "node");
  cpSync(join(root, "examples/first-account"), join(away, "example"), {
    recursive: true,
    filter: (path) => !/node_modules|dist$/.test(path),
  });
  run(away, "mkdir", node);
  writeFileSync(join(node, "package.json"), `{ "type": "module", "private": true }`);
  run(node, "npm", "install", "--silent", join(away, packed.filename), "typescript@5.9.3", "@types/node@22");
  writeFileSync(
    join(node, "main.ts"),
    `import { Keypair } from "@stellar/stellar-sdk";
import { LetMeIn, Stellar, testnet } from "letmein-stellar";
import { hasPasskeys } from "letmein-stellar/browser";
const app = new LetMeIn(new Stellar(testnet.rpc, testnet.passphrase, Keypair.random()), testnet);
const cafe = await app.find("google", "cafe");
console.log(cafe?.name, typeof (await app.balance(cafe!.account)), await hasPasskeys());
`,
  );
  const types = ["--target", "es2022", "--module", "nodenext", "--strict", "--skipLibCheck"];
  run(node, "npx", "tsc", ...types, "main.ts");
  assert.equal(run(node, "node", "main.js"), "cafe bigint false\n");
  step("works in Node, with types");

  const example = join(away, "example");
  const settings = join(example, "package.json");
  const wants = JSON.parse(readFileSync(settings, "utf8"));
  wants.dependencies["letmein-stellar"] = `file:../${packed.filename}`;
  writeFileSync(settings, JSON.stringify(wants));
  run(example, "npm", "install", "--silent");
  run(example, "npm", "run", "-s", "build");
  step("the example builds");
  await tryExample(example);
} finally {
  rmSync(away, { recursive: true, force: true });
}
process.exit();

async function tryExample(folder: string) {
  const server = await preview({ root: folder, preview: { port: 5199, strictPort: true }, logLevel: "silent" });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const context = await browser.newContext();
  context.setDefaultTimeout(120_000);
  const phone = async () => {
    const page = await context.newPage();
    page.on("pageerror", (error) => console.log("page error:", error.message));
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const options = { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true } as const;
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { ...options, isUserVerified: true, automaticPresenceSimulation: true },
    });
    await page.goto(server.resolvedUrls!.local[0]);
    return page;
  };
  const press = (page: Page, name: string) => page.getByRole("button", { name }).click();
  const said = async (page: Page, text: string) => {
    await page.locator("#log li", { hasText: text }).first().waitFor();
    const wrong = await page.locator("#log .no").allTextContents();
    assert.deepEqual(wrong, []);
    step(text);
  };

  const old = await phone();
  const name = await old.locator("#name").inputValue();
  await press(old, "Open an account");
  await said(old, `${name} is open`);
  await press(old, "Get play money");
  await said(old, "Got 100 XLM of play money");
  await press(old, "Pay 1 XLM to cafe");
  await said(old, "Paid 1 XLM with the passkey");
  await old.reload();
  await press(old, "I have a passkey here");
  await said(old, `Welcome back, ${name}`);

  const thief = await phone();
  await thief.locator("#name").fill(name);
  await press(thief, "I lost my phone");
  await said(thief, `Asked for ${name}`);
  await press(old, "No, keep them out");
  await said(old, "Kept them out");
  await said(thief, `${name}: refused`);

  // The next request has to wait until two waits after the last.
  const fresh = await phone();
  await fresh.locator("#name").fill(name);
  await fresh.waitForTimeout(130_000);
  await press(fresh, "I lost my phone");
  await said(fresh, `Asked for ${name}`);
  await press(fresh, "Come in");
  await said(fresh, "The new phone is in");
  await press(fresh, "Pay 1 XLM to cafe");
  await said(fresh, "Paid 1 XLM with the passkey");
  await browser.close();
  await server.close();
}
