import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { afterEach, test } from "node:test";
import { type Home, LetMeIn, PRACTICE_CLIENT_ID, base64url, identityOf, practiceLogin } from "../src/index.ts";
import {
  NoPasskeys,
  type Passkey,
  createPasskey,
  googleAccount,
  googleLogin,
  phoneWith,
  practicePasskey,
  returnFromGoogle,
  signIn,
} from "../src/browser/index.ts";

const identity = identityOf(PRACTICE_CLIENT_ID, "ada");
const kept = { ...Object.getOwnPropertyDescriptors(globalThis) };
/** Gives this program something only browsers have, until the test is over. */
const have = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true });
afterEach(() => {
  for (const name of ["PublicKeyCredential", "navigator", "window", "location", "history"]) {
    if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

/** A browser with a password manager in it, which has made or will make one passkey. */
function browser() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const asked: any[] = [];
  let user: Uint8Array | undefined;
  have("PublicKeyCredential", class {});
  have("navigator", {
    credentials: {
      create: async ({ publicKey: wanted }: any) => {
        asked.push(wanted);
        user = wanted.user.id;
        const spki = new Uint8Array(publicKey.export({ format: "der", type: "spki" }));
        return { id: base64url(Buffer.from("the passkey")), response: { getPublicKey: () => spki.buffer } };
      },
      get: async ({ publicKey: wanted }: any) => {
        asked.push(wanted);
        const clientDataJSON = Buffer.from(JSON.stringify({ challenge: base64url(wanted.challenge) }));
        const authenticatorData = Buffer.alloc(37, 5);
        const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
        const [a, c, signature] = [authenticatorData, clientDataJSON, sign("sha256", signed, privateKey)].map(
          (b) => new Uint8Array(b).buffer,
        );
        const response = { userHandle: user, authenticatorData: a, clientDataJSON: c, signature };
        return { id: base64url(Buffer.from("the passkey")), response };
      },
    },
  });
  return asked;
}

const home = (identity: Uint8Array, account = "C") => ({ name: "ada", realm: "practice", identity, account }) as Home;
/** LetMeIn, on a network that has these accounts, each with these phones. */
const withAccounts = (...accounts: [Home, ...Uint8Array[]][]) =>
  ({
    findAll: async (name: string) => accounts.map(([home]) => home).filter((home) => home.name === name),
    rules: async (home: Home) => ({
      phones: accounts.find(([one]) => one === home)!.slice(1).map((key, i) => ({ id: i + 3, key })),
      strange: [],
    }),
  }) as unknown as LetMeIn;

test("a passkey remembers whose account it is for, and finds it again", async () => {
  const asked = browser();
  const passkey = await createPasskey("ada", identity, { app: "Notes" });
  assert.deepEqual([asked[0].rp, asked[0].user.name], [{ name: "Notes" }, "ada"]);
  assert.ok(asked[0].user.id.length <= 64, "browsers take no longer ID");

  const other = (await practicePasskey()).key;
  const mine = home(identity);
  const found = await signIn(withAccounts([mine, other, passkey.key]));
  assert.deepEqual(found, { home: mine, passkey, rule: 4 });
});

test("a passkey for a domain signs for that domain", async () => {
  const asked = browser();
  const passkey = await createPasskey("ada", identity, { app: "Notes", domain: "example.com", label: "ada, at work" });
  assert.deepEqual([asked[0].rp, asked[0].user.name], [{ name: "Notes", id: "example.com" }, "ada, at work"]);
  await phoneWith(JSON.parse(JSON.stringify({ ...passkey, key: [] })) as Passkey).sign(new Uint8Array(32));
  assert.equal(asked[1].rpId, "example.com");
  assert.equal((await signIn(withAccounts([home(identity), passkey.key]), "example.com")).passkey.domain, "example.com");
});

test("refuses an account that has this passkey, but somebody else's spare key", async () => {
  browser();
  const { key } = await createPasskey("ada", identity, { app: "Notes" });
  const trap = home(identityOf(PRACTICE_CLIENT_ID, "a thief"));
  await assert.rejects(signIn(withAccounts([trap, key])), /Somebody else has the spare key of ada/);
  // With the real one next to it, the trap is passed over.
  const mine = home(identity);
  assert.equal((await signIn(withAccounts([trap, key], [mine, key]))).home, mine);
});

test("doesn't take a passkey for a key of an account that isn't", async () => {
  browser();
  await createPasskey("ada", identity, { app: "Notes" });
  const { key } = await practicePasskey();
  await assert.rejects(signIn(withAccounts([home(identity), key])), /does not open an account here/);
  await assert.rejects(signIn(withAccounts()), /does not open an account here/);
});

test("says so when a browser has no passkeys", async () => {
  await assert.rejects(createPasskey("ada", identity, { app: "Notes" }), NoPasskeys);
  await assert.rejects(signIn(withAccounts()), NoPasskeys);
});

/** Google's window. `answer` turns what the page asked for into what comes back in the address. */
function google(answer: (asked: URLSearchParams) => Promise<Record<string, string>> | Record<string, string>) {
  const windows: URL[] = [];
  have("location", { origin: "https://notes.example", pathname: "/" });
  have("window", {
    open: (url: string) => {
      const asked = new URL(url);
      windows.push(asked);
      setTimeout(async () => {
        const hash = `#${new URLSearchParams(await answer(asked.searchParams))}`;
        have("location", { origin: "https://notes.example", pathname: "/", hash });
        have("history", { replaceState: () => {} });
        assert.ok(returnFromGoogle());
      });
      return {};
    },
    close: () => {},
  });
  return windows;
}
const login = async (asked: URLSearchParams, nonce = asked.get("nonce")!) => ({
  state: asked.get("state")!,
  id_token: await practiceLogin("ada", new Uint8Array(Buffer.from(nonce, "base64url"))),
});

test("a Google login comes back through the window, for one action", async () => {
  const windows = google((asked) => login(asked));
  const action = new Uint8Array(32).fill(9);
  const token = await googleLogin({ clientId: "app" })(action);
  assert.equal(token.split(".").length, 3);
  const asked = windows[0].searchParams;
  assert.deepEqual([windows[0].origin, asked.get("nonce")], ["https://accounts.google.com", base64url(action)]);
  assert.deepEqual([asked.get("redirect_uri"), asked.get("scope")], ["https://notes.example/", "openid"]);
  assert.equal(await googleAccount({ clientId: "app" }), "ada");
});

test("takes no login that answers something else", async () => {
  google((asked) => login(asked, base64url(new Uint8Array(32))));
  await assert.rejects(googleLogin({ clientId: "app" })(new Uint8Array(32).fill(1)), /answered a different request/);
  google((asked) => ({ state: asked.get("state")!, error: "access_denied" }));
  await assert.rejects(googleAccount({ clientId: "app" }), /did not sign you in/);
  google((asked) => ({ state: asked.get("state")!, id_token: "no login at all" }));
  await assert.rejects(googleAccount({ clientId: "app" }), /answered a different request/);
});

test("opens no window for somebody who gave up already", async () => {
  const windows = google((asked) => login(asked));
  await assert.rejects(googleAccount({ clientId: "app", signal: AbortSignal.abort(new Error("gone")) }), /gone/);
  assert.equal(windows.length, 0);
});

test("stops waiting for Google when it is told to", async () => {
  google(async (asked) => ({ ...(await login(asked)), state: "of another window" }));
  const attempt = new AbortController();
  const waiting = googleAccount({ clientId: "app", signal: attempt.signal });
  setTimeout(() => attempt.abort(), 50);
  await assert.rejects(waiting, { name: "AbortError" });
});

test("a page that isn't coming back from Google goes on as usual", () => {
  have("location", { hash: "#/lost/ada", pathname: "/" });
  assert.equal(returnFromGoogle(), false);
});
