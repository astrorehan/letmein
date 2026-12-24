/**
 * Uses the site the way a person would, in a real browser, on testnet: two phones with passkeys, practice logins.
 *
 *   npm run build && npm run e2e          needs Chromium; CHROMIUM_PATH says where, if Playwright can't find it
 *   SITE=https://… npm run e2e            the same against a published site
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { type Page, chromium } from "playwright-core";
import { preview } from "vite";

const SHOTS = process.env.SHOTS;
const server = process.env.SITE ? undefined : await preview({ root: new URL("..", import.meta.url).pathname });
const SITE = process.env.SITE ?? server!.resolvedUrls!.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
context.setDefaultTimeout(150_000);

/** A page with its own passkey store: a phone. */
async function phone(url: string): Promise<Page> {
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("page error:", error.message));
  page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
  page.on("requestfailed", (r) => console.log("request failed:", r.url(), r.failure()?.errorText));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(url);
  return page;
}
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const step = (text: string) => console.log(`  ${text}`);
const click = (page: Page, name: string) => page.getByRole("button", { name }).click();
async function pay(page: Page, amount: string, button: string) {
  await page.getByLabel("To").fill("cafe");
  await page.getByLabel("XLM").fill(amount);
  await click(page, button);
}
const says = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first().waitFor();

try {
  const name = `ada-${Date.now().toString(36)}`;
  const old = await phone(SITE);
  await shot(old, "welcome");

  step(`opens ${name} with a practice login`);
  await old.getByRole("link", { name: "Open an account" }).click();
  await old.getByLabel("Name").fill(name);
  await old.getByText("A practice login").click();
  await shot(old, "open");
  await click(old, "Open the account");
  await says(old, "Pay someone");
  await says(old, "100");
  await shot(old, "home");

  step("pays with the passkey");
  await pay(old, "10", "Pay");
  await says(old, "Paid 10 XLM.");

  step("loses the phone, and pays with Google on a new one");
  const fresh = await phone(`${SITE}?phone=2#/lost/${name}`);
  await says(fresh, `Get ${name} back`);
  await shot(fresh, "lost");
  await pay(fresh, "4", "Pay with Google");
  await says(fresh, "Pay 4 XLM to cafe");
  await shot(fresh, "sheet");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "Paid 4 XLM.");

  step("is refused as somebody else, and over the daily limit");
  await pay(fresh, "1", "Pay with Google");
  await click(fresh, "Sign in as somebody else");
  await says(fresh, "That is a different Google account.");
  await pay(fresh, "7", "Pay with Google");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "That is more than the daily limit.");

  step("asks for the account, and the old phone says no");
  await click(fresh, "Ask for the account");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "Waiting at the door");
  await shot(fresh, "waiting");
  await says(fresh, "With Google, you can spend 6 XLM today.");
  await says(old, "Someone is asking for this account");
  await shot(old, "alarm");
  await click(old, "No, keep them out");
  await says(old, "You said no.");
  await says(fresh, "The owner's phone turned this down.");
  await shot(fresh, "no");

  step("asks again, waits, and comes in");
  await click(fresh, "Start over");
  await click(fresh, "Ask for the account");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "You can come in");
  await click(fresh, "Come in");
  await says(fresh, "Pay someone");

  step("locks the old phone out");
  await click(fresh, "Lock it out");
  await says(fresh, "The other phone is locked out.");
  await says(old, "This phone was locked out");
  await pay(fresh, "20", "Pay");
  await says(fresh, "Paid 20 XLM.");
  await says(fresh, "66");
  await shot(fresh, "home-again");

  step("finds the account again with only the passkey");
  await fresh.evaluate(() => localStorage.removeItem("letmein/phone/2"));
  await fresh.goto(`${SITE}?phone=2`);
  await click(fresh, "I have a passkey here");
  await says(fresh, "Pay someone");

  step("does the same from the page for lost phones");
  await fresh.evaluate((name) => {
    localStorage.removeItem("letmein/phone/2");
    location.hash = `#/lost/${name}`;
  }, name);
  await fresh.reload();
  await says(fresh, `Get ${name} back`);
  await shot(fresh, "lost-with-passkey");
  await click(fresh, "I have a passkey here");
  await says(fresh, "Pay someone");

  step("fails to break in");
  const thief = await phone(`${SITE}#/break-in`);
  await says(thief, "Take them.");
  for (const [button, answer] of [
    ["Forge the owner's Google login", "Google did not sign that."],
    ["Send a login nobody signed", "Google never signs a login that way."],
    ["Bring my own key along", "Google never signs a login that way."],
    ["Invent a Google key", "Google has no key with that name."],
    ["Use my own passkey", "That key does not belong to this account."],
    ["Skip the wait", "The wait is not over, or the owner said no."],
  ]) {
    await click(thief, button);
    await says(thief, answer);
    step(`  ${button}: No. ${answer}`);
  }
  await shot(thief, "break-in");
  for (const [page, file] of [
    [thief, "break-in"],
    [fresh, "home"],
  ] as const) {
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, `${file}-small`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(wide, 0, `${file} is wider than a phone's screen`);
  }
  console.log("The whole story works.");
} catch (error) {
  for (const page of context.pages()) console.log(`--- ${page.url()}\n${await page.locator("body").innerText()}`);
  throw error;
} finally {
  await browser.close();
  await server?.close();
}
