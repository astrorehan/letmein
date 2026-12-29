/**
 * Draws the pictures that other places show: the one next to a shared link, the icon on a phone's home screen, and the
 * two phones in the README. They come from the site itself, so run this again when the lock or the colours change:
 *
 *   npm run build && node app/e2e/pictures.ts          needs Chromium, see story.ts
 */
import { type FrameLocator, chromium } from "playwright-core";
import { preview } from "vite";

const root = new URL("..", import.meta.url).pathname;
const server = await preview({ root });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

// Only the name, the promise and the lock: next to a link it is seen at a third of this size.
const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
await card.goto(server.resolvedUrls!.local[0]);
await card.addStyleTag({
  content: `
    :root { --top: 124px }
    .top nav, .top .button, .hero .lead, .hero .actions, .hero-demo, .rack-bar, .cap text, body::after { display: none !important }
    .hero-grid, .top { padding-inline: 70px; max-width: none }
    .top .wordmark { height: 42px }
    .hero { height: 630px }
    .hero-words { max-width: none; padding: 0 } .hero-words h1 { font-size: 69px } .hero-words h1 span { display: inline }
    .rack .lock { width: 1070px; margin: -30px -30px 0 0 }
  `,
});
await card.locator('.lock[data-verdict="yes"]').waitFor();
await card.waitForTimeout(1200);
await card.screenshot({ path: `${root}public/og.jpg`, quality: 90 });

// Phones cut the corners off themselves, so the lacquer goes all the way out.
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
await icon.goto(`${server.resolvedUrls!.local[0]}icon.svg`);
await icon.evaluate(() => {
  const svg = document.documentElement as unknown as SVGSVGElement;
  svg.setAttribute("width", "180");
  svg.setAttribute("height", "180");
  svg.querySelector("path")!.setAttribute("d", "M0 0h64v64H0z");
});
await icon.screenshot({ path: `${root}public/icon-180.png` });

// The moment the old phone finds out. It really happens, on testnet, so this takes half a minute.
const story = await browser.newPage({ viewport: { width: 1280, height: 780 }, deviceScaleFactor: 2 });
story.setDefaultTimeout(120_000);
const cdp = await story.context().newCDPSession(story);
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
await story.goto(`${server.resolvedUrls!.local[0]}#/demo`);
const [old, fresh] = ["old", "new"].map((which) => story.frameLocator(`iframe[title="Your ${which} phone"]`));
const press = (on: FrameLocator, name: string) => on.getByRole("button", { name, exact: true }).first().click();
const pay = async (on: FrameLocator, amount: string) => {
  await on.getByLabel("To", { exact: true }).fill("cafe");
  await on.getByLabel("Amount", { exact: true }).fill(amount);
  await press(on, `Pay ${amount} XLM`);
};
const name = `ada-${100 + Math.floor(Math.random() * 900)}`;
await old.getByRole("link", { name: "Open an account" }).click();
await old.getByLabel("Name").fill(name);
await press(old, "Use a practice login");
await press(old, "Create a passkey");
await press(old, "Pay");
await pay(old, "3.5");
await pay(fresh, "4");
await press(fresh, `Sign in as ${name}`);
await press(fresh, "Ask for the account");
await press(fresh, `Sign in as ${name}`);
await old.getByRole("button", { name: "No, keep them out" }).waitFor();
await fresh.getByText("Your key is being cut.").waitFor();
await story.waitForTimeout(8000);
for (const frame of story.frames()) await frame.evaluate(() => scrollTo(0, 0));
await story.waitForTimeout(600);
await story.screenshot({ path: `${root}../docs/story.jpg`, quality: 82 });

await browser.close();
await server.close();
