/**
 * Uses the site the way a person would, in a real browser, on testnet: two phones with passkeys, practice logins.
 *
 *   npm run build && npm run e2e          needs Chromium; CHROMIUM_PATH says where, if Playwright can't find it
 *   SITE=https://… npm run e2e            the same against a published site
 *   SHOTS=some/folder npm run e2e         and pictures of every screen
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { type FrameLocator, type Page, chromium } from "playwright-core";
import decodeQR from "qr/decode.js";
import { preview } from "vite";

const SHOTS = process.env.SHOTS;
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 800 };
/** The narrowest phone people still use. */
const SMALL = { width: 320, height: 640 };
const server = process.env.SITE ? undefined : await preview({ root: new URL("..", import.meta.url).pathname });
const SITE = process.env.SITE ?? server!.resolvedUrls!.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ viewport: DESK });
context.setDefaultTimeout(150_000);

/** A page in a browser that has no passkeys. */
async function bare(url: string): Promise<Page> {
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("page error:", error.message));
  page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
  page.on("requestfailed", (r) => console.log("request failed:", r.url(), r.failure()?.errorText));
  await page.goto(url);
  return page;
}

/** A page with its own passkey store: a phone. */
async function phone(url: string): Promise<Page> {
  const page = await bare("about:blank");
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

/** Words and buttons that stick out of the window. The page cuts them off, so its own width says nothing about them. */
const cutOff = () =>
  [...document.querySelectorAll("a, button, input, h1, h2, h3, p, strong, small")]
    .filter((e) => !e.closest("svg, .hidden") && e.checkVisibility({ opacityProperty: true }))
    .filter((e) => {
      const { left, right, width } = e.getBoundingClientRect();
      return width > 1 && (left < -0.5 || right > innerWidth + 0.5);
    })
    .map((e) => e.textContent?.trim().slice(0, 40) || e.tagName);

/** Looks at a screen in every size. Everything has to fit. */
async function look(page: Page, name: string) {
  for (const [size, viewport] of [
    ["small", SMALL],
    ["phone", PHONE],
    ["desk", DESK],
  ] as const) {
    await page.setViewportSize(viewport);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${name} is wider than the ${size} screen`);
    assert.deepEqual(await page.evaluate(cutOff), [], `${name} is cut off on the ${size} screen`);
    if (!SHOTS) continue;
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(900);
    const dialog = await page.locator("dialog[open]").count();
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: !dialog });
  }
}

const step = (text: string) => console.log(`  ${text}`);
const click = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first().click();
const says = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first().waitFor();
const has = (page: Page, xlm: string) => page.getByRole("heading", { name: `${xlm} XLM` }).waitFor();

/** What a camera reads from the code on the page. */
async function scan(page: Page, name: string) {
  const code = page.getByRole("img", { name });
  await code.waitFor();
  const { data, ...size } = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const { width, height } = image;
    const paper = new OffscreenCanvas(width, height).getContext("2d")!;
    paper.drawImage(image, 0, 0);
    return { width, height, data: [...paper.getImageData(0, 0, width, height).data] };
  }, (await code.screenshot()).toString("base64"));
  return decodeQR({ ...size, data: Uint8Array.from(data) });
}

async function fillIn(page: Page | FrameLocator, to: string, amount: string) {
  await page.getByLabel("To", { exact: true }).fill(to);
  await page.getByLabel("Amount", { exact: true }).fill(amount);
}
async function pay(page: Page, amount: string) {
  await click(page, /^Pay$/);
  await fillIn(page, "cafe", amount);
  await click(page, `Pay ${amount} XLM`);
  await says(page, `Paid ${amount} XLM to cafe.`);
}

try {
  const name = `ada-${Date.now().toString(36)}`;
  const old = await phone(SITE);
  await look(old, "1-front");

  step(`opens ${name} with a practice login`);
  await old.getByRole("link", { name: "Open an account" }).first().click();
  await old.getByLabel("Name").fill("cafe");
  await says(old, "Someone has that name already.");
  await old.getByLabel("Name").fill(name);
  await says(old, `${name} is free`);
  await click(old, "Or try it with a practice login");
  await look(old, "2-open");
  await click(old, "Create a passkey");
  await says(old, "Cutting your key");
  await look(old, "3-cutting");
  await has(old, "100");
  await says(old, "Account opened");
  await look(old, "4-home");

  step("pays with the passkey, to a name and from a link");
  await pay(old, "10");
  await look(old, "5-paid");
  await click(old, "Close");
  await has(old, "90");
  await click(old, "Receive");
  assert.equal(await scan(old, `Pay ${name}`), `${SITE}#/pay/${name}`);
  await look(old, "6-receive");
  await click(old, "Close");
  await old.evaluate(() => {
    location.hash = "#/pay/cafe/2.5";
  });
  await says(old, "cafe is here");
  await look(old, "7-pay-link");
  await click(old, "Pay 2.5 XLM");
  await says(old, "Paid 2.5 XLM to cafe.");
  await old.evaluate(() => {
    location.hash = "#/home";
  });
  await has(old, "87.5");

  step("loses the phone, and pays with Google on a new one");
  const fresh = await phone(`${SITE}?phone=2#/lost/${name}`);
  await says(fresh, `Get ${name} back`);
  await says(fresh, "10 XLM");
  await look(fresh, "8-lost");
  await fillIn(fresh, "cafe", "4");
  await click(fresh, "Pay 4 XLM");
  await says(fresh, "Pay 4 XLM to cafe");
  await look(fresh, "9-login");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "Paid 4 XLM to cafe.");

  step("is refused as somebody else, and over the daily limit");
  await click(fresh, "Pay again");
  await fillIn(fresh, "cafe", "1");
  await click(fresh, "Pay 1 XLM");
  await click(fresh, "Sign in as somebody else");
  await says(fresh, "That is a different Google account.");
  await fillIn(fresh, "cafe", "7");
  await click(fresh, "Pay 7 XLM");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "That is more than the daily limit.");

  step("asks for the account, and the old phone says no");
  await click(fresh, "Ask for the account");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "Your key is being cut.");
  await look(fresh, "10-waiting");
  await says(old, "Someone is asking for this account");
  await look(old, "11-alarm");
  await click(old, "No, keep them out");
  await says(old, "You said no. They stay out.");
  await says(fresh, "The other phone said no");
  await look(fresh, "12-refused");

  step("asks again, waits, and comes in");
  await click(fresh, "Start over");
  await click(fresh, "Ask for the account");
  await click(fresh, `Sign in as ${name}`);
  await says(fresh, "Your key is ready");
  await look(fresh, "13-ready");
  await click(fresh, "Come in");
  await says(fresh, "You're back in");
  await look(fresh, "14-back");

  step("locks the old phone out");
  await click(fresh, "Lock the old phone out");
  await says(fresh, "The other phone is locked out.");
  await says(old, "This phone was locked out");
  await look(old, "15-locked-out");
  await pay(fresh, "20");
  await click(fresh, "Close");
  await has(fresh, "63.5");
  await says(fresh, "A phone was locked out");
  await look(fresh, "16-home-again");

  step("adds a backup passkey, manages the spare key, and signs out");
  await click(fresh, "Add a passkey");
  await click(fresh, "Create backup passkey");
  await click(fresh, "Approve with this phone");
  await says(fresh, "Backup passkey added.");
  await says(fresh, "Another phone");
  await click(fresh, "Manage");
  await click(fresh, /^Turn off$/);
  await says(fresh, "Daily spare-key spending turned off.");
  await click(fresh, "Close");
  await says(fresh, "Daily spending off");
  await click(fresh, "Sign out");
  await fresh.getByRole("dialog").getByRole("button", { name: /^Sign out$/ }).click();
  await says(fresh, "Lose your phone, not your money.");

  step("finds a wallet by contract address, and signs back in with only the passkey");
  await fresh.evaluate(() => {
    location.hash = "#/lost";
  });
  await fresh.getByLabel("Name or wallet address").fill("CDNJ3YYA5MRD4LSPD5JOTE5X7SM7H2Y4T3LK2NTYK6PRCWJA2XA7K4FX");
  await click(fresh, "Find it");
  await says(fresh, "Get CDNJ…K4FX back");
  await fresh.evaluate((name) => {
    location.hash = `#/lost/${name}`;
  }, name);
  await says(fresh, `Get ${name} back`);
  await says(fresh, "Daily spending with the spare key was turned off for this account.");
  await click(fresh, "My passkey is on this phone already");
  await has(fresh, "63.5");

  step("fails to break in");
  const thief = await phone(`${SITE}#/break-in`);
  await says(thief, "Pick a fake key and take them.");
  await look(thief, "17-break-in");
  for (const [button, answer] of [
    ["Forge the owner's login", "Google did not sign that."],
    ["Send one nobody signed", "Google never signs a login that way."],
    ["Bring my own key", "Google never signs a login that way."],
    ["Invent a Google key", "Google has no key with that name."],
    ["Use my passkey", "That key does not belong to this account."],
    ["Skip the wait", "This phone never asked, so it never waited."],
  ]) {
    await click(thief, button);
    // Two of them get the same answer, so the lock has to have moved on first.
    await says(thief, "Asking the contract");
    await says(thief, `No. ${answer}`);
    step(`  ${button}: No. ${answer}`);
  }
  await look(thief, "18-break-in-no");

  step("opens an account on the way to a payment");
  const payer = await phone(`${SITE}?phone=3#/pay/cafe/1.5`);
  await says(payer, "This link asks for 1.5 XLM");
  await look(payer, "19-link-without-account");
  await payer.getByRole("link", { name: "Open an account" }).filter({ visible: true }).last().click();
  await payer.getByLabel("Name").fill(`${name}-2`);
  await click(payer, "Or try it with a practice login");
  await click(payer, "Create a passkey");
  await click(payer, "Pay 1.5 XLM");
  await says(payer, "Paid 1.5 XLM to cafe.");

  step("tells the story on one page, with both phones in it");
  const story = await phone(`${SITE}#/demo`);
  const began = Date.now();
  const [first, second] = ["old", "new"].map((which) => story.frameLocator(`iframe[title="Your ${which} phone"]`));
  const press = (on: FrameLocator, name: string | RegExp) => on.getByRole("button", { name }).first().click();
  const signIn = `Sign in as ${name}-3`;
  await first.getByRole("link", { name: "Open an account" }).click();
  await first.getByLabel("Name").fill(`${name}-3`);
  await press(first, "Use a practice login");
  await press(first, "Create a passkey");
  await first.getByRole("heading", { name: "100 XLM" }).waitFor();
  await look(story, "20-story");
  await press(first, /^Pay$/);
  await fillIn(first, "cafe", "3");
  await press(first, "Pay 3 XLM");
  await second.getByText(`Get ${name}-3 back`).waitFor();
  await look(story, "21-story-new-phone");
  await fillIn(second, "cafe", "2");
  await press(second, "Pay 2 XLM");
  await press(second, signIn);
  await press(second, "Ask for the account");
  await press(second, signIn);
  await first.getByText("Someone is asking for this account").waitFor();
  await press(second, "Come in");
  await press(second, "Lock the old phone out");
  await press(first, "Get it back");
  await look(story, "22-story-thief");
  await press(first, "Ask for the account");
  await press(first, signIn);
  await press(second, "No, keep them out");
  await says(story, "That was all of it, on Stellar's test network. No server helped.");
  step(`  in ${Math.round((Date.now() - began) / 1000)} seconds`);
  await look(story, "23-story-told");

  step("works in a browser without passkeys");
  const guest = await bare(`${SITE}?phone=4#/open`);
  // Someone who opened an account before the site moved to these contracts.
  await guest.evaluate(() => {
    localStorage.setItem("letmein/phone/4", JSON.stringify({ key: { home: { name: "old-ada" } } }));
  });
  await guest.reload();
  await says(guest, "old-ada stayed behind");
  await click(guest, "OK");
  await guest.getByLabel("Name").fill(`${name}-4`);
  await click(guest, "Or try it with a practice login");
  await look(guest, "24-no-passkeys");
  await click(guest, "Use a practice key");
  await has(guest, "100");
  await guest.reload();
  await pay(guest, "5");
  await click(guest, "Close");
  await has(guest, "95");
  console.log("The whole story works.");
} catch (error) {
  for (const page of context.pages()) console.log(`--- ${page.url()}\n${await page.locator("body").innerText()}`);
  if (SHOTS) for (const [i, page] of context.pages().entries()) await page.screenshot({ path: `${SHOTS}/stuck-${i}.png` });
  throw error;
} finally {
  await browser.close();
  await server?.close();
}
