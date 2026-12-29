> **Judging LetMeIn?** Start with [JUDGE.md](JUDGE.md): a four-minute path with no wallet and no Google account, the
> transactions behind the claims, what the contracts refuse, and what is not done.

# LetMeIn

[![Tests](https://github.com/astrorehan/letmein/actions/workflows/tests.yml/badge.svg)](https://github.com/astrorehan/letmein/actions/workflows/tests.yml)

**Lose your phone, not your money.**

`letmein` used to be one of the worst passwords. Now you don't need one.

LetMeIn is a Stellar account that opens with a passkey. Your Google login is the spare key: it brings you back on a new
phone, but it can't empty the account. The contract checks Google's signature itself, so no server decides who gets in.

- **[Watch the 48-second pitch](https://youtu.be/dfRzeqof6Eg)**: losing a phone, paying for a coffee, and stopping a thief.
- **[Lose a phone](https://useletmein.xyz/#/demo)**: both phones on one page, on Stellar testnet. No wallet needed.
- **[Break in](https://useletmein.xyz/#/break-in)**: 5,000 XLM, and seven keys that don't fit. The live contracts
  check every try.
- **Or let a script try**, in about five seconds:

```
$ git clone https://github.com/astrorehan/letmein && cd letmein && npm ci && npm run break-in
The vault holds 5,000 XLM on Stellar testnet.
...
  refused  Forge the owner's login
           Google did not sign that. Error 4 from google-verifier.
...
6 of 6 refused by the live contracts. Nothing was sent.
```

[![The old phone shows an alarm, "Someone is asking for this account", and a button to say no. On the new phone the key is still being cut](docs/story.jpg)](https://useletmein.xyz/#/demo)

It runs on Stellar testnet with play money. Made for
[Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), with all of our code
[written during it](JUDGE.md#built-during-the-hackathon).

## Who it is for

Wallets and apps on Stellar that sign with passkeys, and the people whose only key is on one phone.

A passkey is a very good key and a bad only key. It stays inside one password manager, and some never leave the device:
passkeys in [Windows Hello or on a security key](https://support.google.com/chrome/answer/13168025) are gone when it is.
Stellar's Smart Account Kit tells the wallets built on it to
"[maintain recovery](https://github.com/stellar/smart-account-kit#readme)", and leaves the how to them. Many will need
one: of 919 Full Orbit projects whose README we could read on 24 December 2026, 118 mention passkeys.

LetMeIn is that missing part. It works as an account of its own, and
[as a spare key for a wallet that exists](#for-wallet-makers). We also use it in
[Orrery](https://useorrery.xyz/), our other project for this hackathon, as the passkey owner for shared treasuries (no
third-party wallet has added it yet).

## Verification at a glance

| Check | Result | How to run |
| --- | --- | --- |
| Live vault refusals & latency | 6 of 6 refused · median 590 ms, worst 693 ms (29 Dec) | `npm run break-in` · `npm run stats` |
| Contract tests | 34 tests (including 257/257 Wycheproof vectors, `serde_json` & `num-bigint` property tests, wasm budget) | `cargo test --workspace` |
| Safeguard (mutation) checks | 88 of 88 caught by tests (47 + 41 after rewrite) | See [Tests](#tests) |
| Client & site tests | 78 unit tests + live 2-phone browser E2E on testnet | `npm test` · `npm run build && npm run e2e` |
| Dual-poster key sync (25–29 Dec) | 127 server runs (0 failed) · 19 GitHub Actions runs (19/19 passed) · 0 false keys · 90-day TTL extended | `npm run stats` · `npm run keep` |

## What is new

A contract on Stellar that reads a Google login by itself. And that login has less power than the phone.

| A way back in | Depends on | Someone who has your Google login gets |
| --- | --- | --- |
| A server that checks the login | The company that runs it | Everything |
| A zero-knowledge proof of the login, like [zkLogin on Sui](https://docs.sui.io/sui-stack/zklogin-integration/integration-guide) or [Keyless on Aptos](https://aptos.dev/build/guides/aptos-keyless/other) | A proving service, and a service that keeps a secret for you. Without the secret, the account is gone | Everything, if the app [keeps the secret for you](https://blog.sui.io/zklogin-best-practices-considerations/) |
| [Sesame](https://github.com/JayWebtech/sesame), also in this hackathon: a zero-knowledge proof, with a daily cap and a wait | Watchers who post the providers' public keys, and a service that keeps a secret for you | A small sum a day, and the rest only if nobody cancels during the wait |
| Friends who vouch for you | Friends with accounts of their own | Nothing |
| **LetMeIn** | A contract, and whoever posts Google's public keys to it: [us, for now](#before-real-money) | A small sum a day, and the rest only if your phone stays silent for the whole wait |

It has a price: zkLogin and Sesame keep your Google account ID off the chain, and LetMeIn makes it public the first time
you use the spare key. In return, it needs no service that keeps a secret for you.

The smart account, the waiting period and the daily limit are OpenZeppelin's, unchanged. New are the
[contract that checks a login](contracts/google-verifier), for 6.3% of one transaction's budget, and a
[guardian](contracts/google-guardian) that is a login instead of a friend. We found no other contract on Stellar that
checks Google's signature itself.

## How it works

You use the account with a passkey. If the phone is gone, you sign in with Google on a new one:

1. **Right away,** you can spend up to a small daily limit you chose earlier.
2. **After a waiting period,** the new phone gets the full account.
3. **During the wait,** the old phone, if you still have it, can cancel. Then nobody can ask again until two waits
   after the last request, so a thief can't keep asking until you miss one. From the home screen you can also add a
   backup passkey directly, or turn off Google daily spending and recovery if your Google account is compromised.

So a stolen Google account gets the daily limit, and the rest has to survive a wait the owner can cancel. Each
Google login approves one action: its `nonce` is the hash of that action, so the same login can't be used for anything
else.

| Contract | What it does |
| --- | --- |
| [account](contracts/account) | OpenZeppelin's smart account, opened with three rules: passkey, recovery, daily limit |
| [google-verifier](contracts/google-verifier) | Reads a Google login token and checks the signature, app, time, person and action |
| [google-guardian](contracts/google-guardian) | The spare key. It approves a recovery of its own account, only with a matching Google login, and not right after a "no" |
| [directory](contracts/directory) | Opens accounts, only with a signature by their passkey, and finds them by name, because a new phone doesn't know the old address |
| [google-keys](contracts/google-keys) | Google's public keys. A new one counts when every poster posted it, and works after a public delay |
| [openzeppelin](contracts/openzeppelin) | [OpenZeppelin's](https://github.com/OpenZeppelin/stellar-contracts/tree/main/packages/accounts) passkey check, waiting period and daily limit, unchanged |

Known limits of the design:

- Someone who has both your phone and your Google account wins.
- Google replaces its signing keys, and a contract can't fetch the new ones. Two posters do that every hour, each with a
  key of its own: [a server of ours](ops/letmein-keys.service) and [GitHub Actions](.github/workflows/keys.yml). A key
  counts only if both posted the same one, and then it works after a day. Each run also compares what was posted with
  Google's own list, and a third key, which only revokes, can stop a false one. Still, all of them are ours: whoever got
  hold of both posters without us noticing for a day could sign in as anyone. The daily limit and the cancel would still
  hold. The two are not as far apart as they should be, either: our server may also push to this repository, and so
  change what the other poster runs.
- Either poster can keep a new key out by saying nothing. Then Google logins stop when the old keys end.
- The app believes the Stellar node it asks. A dishonest one can't get anything signed that the app didn't write, and
  can't give a false address for a name. But it can hide a request from the owner.
- If both posters stop for longer than Google keeps its keys, Google logins stop too. Passkeys go on working.
- If nobody notices a recovery during the wait, it goes through. With a real Google login the wait is at least a day.
- The pause after a request is there for the owner too: whoever loses a second phone right after the first one waits
  longer.
- Signing in with Google on chain makes your Google account ID public. Daily use with the passkey does not.

## For wallet makers

Your wallet keeps its accounts, its passkeys and its code. LetMeIn adds two rules to an account and changes nothing
else. The account has to be built on OpenZeppelin's `stellar-accounts` 0.8, like those of Stellar's
[Smart Account Kit](https://github.com/stellar/smart-account-kit).

```ts
import { DAY, LetMeIn, PASSKEY_RULE, Stellar, XLM, identityOf, testnet as network } from "letmein-stellar";

// Your own passkey check goes in here. Everything else is LetMeIn's.
const stellar = new Stellar(network.rpc, network.passphrase, payer);
const letmein = new LetMeIn(stellar, { ...network, passkeyVerifier });

// Today: your user adds a spare key. Their phone approves it, twice.
const owner = letmein.withPhone({ account }, PASSKEY_RULE, phone);
const identity = identityOf(network.google.clientId, googleAccountId);
await letmein.addSpareKey(account, owner, { realm: "google", identity, dailyLimit: 10n * XLM, wait: 3 * DAY });

// The phone is gone. The new one knows only the address, and `login` signs your user in with Google.
const wallet = (await letmein.spareKeyOf(account))!;
await letmein.pay(wallet, shop, 5n * XLM, letmein.withGoogle(wallet, login)); // right away, up to the daily limit
const claim = await letmein.askForAccount(wallet, newPhone.key, login); // the wait starts
const { state } = await letmein.progress(wallet, newPhone.key, claim); // "waiting", "refused", "ready"…
if (state === "ready") await letmein.finish(wallet, newPhone.key); // the new phone is in

// On the old phone, if that was a thief.
const { waiting } = await letmein.requests(wallet);
if (waiting.length) await letmein.cancel(wallet, owner);
```

- `network` has the [addresses on testnet](deployments/testnet.json). `payer` pays the fees and has no power over the
  account.
- `phone` has a `key`, the bytes your passkey check knows it by, and `sign`, which signs 32 bytes with the passkey. The
  kit's `key` is the public key with the passkey's ID behind it.
- `login` gets 32 bytes and returns Google's ID token for them. Put the bytes in the sign-in's `nonce`, in base64url.

`npm run any-wallet` does all of this with a wallet that the kit made ([the code](scripts/any-wallet.ts)). From the run
on 24 December 2026, with
[this wallet](https://stellar.expert/explorer/testnet/contract/CDNJ3YYA5MRD4LSPD5JOTE5X7SM7H2Y4T3LK2NTYK6PRCWJA2XA7K4FX):

| Step | Who signs | Result |
| --- | --- | --- |
| The kit opens the wallet, and pays | The old phone | [opened](https://stellar.expert/explorer/testnet/tx/8f8396b9ac0a69ea3b954bbe9efccc7dd3c6573fd2e90815614ebe2925c3d948), [paid](https://stellar.expert/explorer/testnet/tx/b13f237209dbfff13f8d453a85c769396b5779e7a69b79155fdf42a67758ab53) |
| LetMeIn adds the spare key, and the kit pays as before | The old phone | [paid](https://stellar.expert/explorer/testnet/tx/10aac3cb6ada78b89a1cfd6f14ecef6e14f735f196e3bf7ef4db36d51e806d61) |
| The phone is gone: a payment, and a request for the wallet | Google | [paid](https://stellar.expert/explorer/testnet/tx/fcca53c41bbb63665699e588e224ae569c4f14a556dab2fbe0e9458c49793085), [asked](https://stellar.expert/explorer/testnet/tx/9b65e2b02bbc9e49f74156ebe2335864727de80bfde7e5cbaaa0e7e677005f12) |
| After the wait | Nobody has to | [the new phone is in](https://stellar.expert/explorer/testnet/tx/c9c8119ffe22eec4cb44b796d24204a3e748cae4e845710ff4da53d68222fccf) |
| The kit pays on the new phone | The new phone | [paid](https://stellar.expert/explorer/testnet/tx/cf70cf394ebe5a3295add5ff39104cb40e514cc028d4f4415ed1287a3285803a) |
| A thief asks for the wallet, and the owner says no | Google, then the new phone | [asked](https://stellar.expert/explorer/testnet/tx/d4eeaa430f5e873be7840573437df33a34aba3b41086d9d0078237a0325e2280), [refused](https://stellar.expert/explorer/testnet/tx/6953c8760c1aa791d3124de7671c2128c7a16b5caecab4b0aeae54d2e5ede415) |

Google shows your users the name of the app they sign in to. To make that yours, register a client ID with Google, and
have the package make the two contracts that belong to it: `await letmein.newRealm(clientId)`. They run the same code as
ours, use our copy of Google's keys, and nobody has power over them.

The package is [`letmein-stellar`](https://www.npmjs.com/package/letmein-stellar) on npm. [Its guide](client/README.md)
has the whole path, from installing it to a new phone, and [an example](examples/first-account) of one page without a
framework that runs with `npm run example`. It runs in a browser or in Node, needs only `@stellar/stellar-sdk`, and this
site is built on it.

## At scale

**Accounts don't wait for each other.** Every step writes only entries of its own account, of the payer and of the payee.
So Stellar can run the transactions of different accounts
[side by side](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0063.md), and there is no server of ours
to overload.

**The login is for rare days.** With [today's limits](https://lab.stellar.org/network-limits), on testnet and on
mainnet, one ledger of about five seconds has room for 324 payments with a phone, or 45 with a Google login. That is
plenty for lost phones and too little for every coffee, so every day belongs to the passkey.

**It costs little per account.** Opening one was charged
[0.086 XLM](https://stellar.expert/explorer/testnet/tx/e910905fda0b05f63578efa2e6d0236cad3cdcebfe5b71edceb9da6d2b22a90e)
on testnet. The shared contracts need about 120 XLM of rent for 90 days, however many accounts there are
(`npm run keep` pays it).

## Try it

On the site, open an account and use **Your keys** to add a backup passkey, manage or turn off your spare key, sign out,
or choose **Pretend this phone is lost** to open a second window as a new phone. On **I lost my phone**, you can look
up either a LetMeIn name or any Smart Account Kit contract address (`C…`). Or let
[Lose a phone](https://useletmein.xyz/#/demo) show you both phones side by side, and what to do next.

- **A practice login** works without a Google account. It has contracts of its own, and its signing key is
  [public](client/src/google.ts), so anyone can sign in as anyone. The path through the contracts is the same.
- **Your Google login** is checked against Google's real keys. Using it to pay or to ask for an account puts your Google
  account ID on a public ledger for good. Opening an account doesn't.
- **A practice key** stands in for the passkey in a browser that has none.
- **[Break in](https://useletmein.xyz/#/break-in)** throws forged logins at a live account.

There is no server. The page talks to Stellar's public testnet node, and each browser pays its own fees from the testnet
faucet. Its [content policy](vercel.json) names the only addresses it may talk to.

To run it yourself you need Node 22.18 or newer. The address has to be `http://localhost:5173`, because Google only
sends people back to addresses we registered.

```sh
npm ci
npm run dev
```

## The story as transactions

This opens an account, loses the phone, gets the account back and stops a thief, in about four minutes:

```sh
npm ci
npm run story
```

The phones in it are keys made up for each run, and the logins are practice ones. From the run on 24 December 2026:

| Step | Result |
| --- | --- |
| Pay with the phone | [paid](https://stellar.expert/explorer/testnet/tx/fb5c4eaec48b1877625b10c947eb3032bd27e44ee010b61c5a8539f39087a979) |
| Phone lost: pay 4 XLM with a Google login | [paid](https://stellar.expert/explorer/testnet/tx/16ee4514c1c0efed6989117613eda71151ea794127cc9862886d8ff23387b9de) |
| The same login again, someone else's login, or more than the daily limit | refused |
| Ask for the account on a new phone | [waiting](https://stellar.expert/explorer/testnet/tx/1eaf6dafe7220fd9561a89b125682633be5d84d3ba5f0a20471d3cdd497662be) |
| Take the account before the wait is over | refused |
| After the wait | [the new phone is in](https://stellar.expert/explorer/testnet/tx/99e0b905a58af8bf527636713ed6b3b52387d0489c79589c9e63199be26abe2e), and [pays](https://stellar.expert/explorer/testnet/tx/210f95f336d4a42c2b1c5a9fe5df563938a837524745e9031d6ed5f1f2a26eda) |
| Remove the old phone, then try to pay with it | [removed](https://stellar.expert/explorer/testnet/tx/5e525d1dfd21d68f2a9e8bee2e18b41e1f95a3ac0c58fb8930e29315d566d8fb), refused |
| A thief with the Google account asks for the account, and the owner cancels | [asked](https://stellar.expert/explorer/testnet/tx/6273c6db90756c5a0b4dbcd0466b9c95dc7cfffa74ff8a72264b4d7b15126cfb), [cancelled](https://stellar.expert/explorer/testnet/tx/06001a006457608ef05bbe19e2a9d05a99a24e81a42f35f19cec1ccda9be8a5c) |
| The thief, after the wait | refused |

The refusals happen before a transaction is sent, so they have no link. The script checks that each one fails for the
expected reason. The shared contracts are listed in [deployments/testnet.json](deployments/testnet.json).

## Tests

```sh
npm test                        # 78 unit tests for the client and the site, without a network
npm run stats                   # live Google keys, contract TTLs, and measured break-in latency on testnet
npm run build && npm run e2e    # the site in a real browser, with two phones, on testnet; needs Chromium
```

The contracts need Rust and [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.

```sh
cargo test --workspace                                     # everything, without a network
stellar contract build                                     # the files that run on Stellar
LETMEIN_WASM=1 cargo test -p story -- --include-ignored --nocapture   # the same story on those files, with costs
```

| Step | Instructions | Of the limit for one transaction |
| --- | --- | --- |
| Pay with the phone | 4,991,732 | 1.2% |
| Pay with Google | 35,618,754 | 8.9% |
| Ask for the account | 35,303,928 | 8.8% |
| Finish the recovery | 3,227,679 | 0.8% |

Testnet charged 0.020 XLM for a payment with the phone, and 0.054 for one with Google.

The token reader is compared with `serde_json` and the arithmetic with `num-bigint` on random input. To check the tests
themselves, safeguards were removed or weakened one at a time, and every time at least one test failed: 47 in the
account, verifier, guardian and key registry on 24 December 2026, and 41 in the guardian, key registry and directory
after they were rewritten the day after.

The scripts use practice logins, because Google's can't be automated. On 24 December 2026 we went through the site by
hand with a real Google account, in Chrome with passkeys in Bitwarden: we [opened an account](https://stellar.expert/explorer/testnet/tx/f47b0517c6d13f57275da63a57e7e16bafac063c20d96a4821d35a9db041c74a),
[paid 4 XLM](https://stellar.expert/explorer/testnet/tx/8e97f42924547226a6c74f45dbbc0f3ee7d78606837b0fc474a12836817e932f)
with the Google login, [asked for the account](https://stellar.expert/explorer/testnet/tx/ecc03aef6aaac347532c094365b5a7b36912c7bb0a76a5cb7930780564d8fb2c)
as a second phone and [got it after the wait](https://stellar.expert/explorer/testnet/tx/301e57ca6e95daa165ddbd20810e6cab726ea4262cb49fa58c9489c4a6d545d9).
The payment and the request carry Google's real login token. It shows the tester's Google account ID, and is linked with
their permission. That was on the contracts before these. On the ones of 25 December, nobody has paid or come back with
a real Google login yet.

On a physical phone, one account was opened by hand on 25 December, also on the contracts before these. Paying and coming
back on one are not tested yet, and neither is Safari, which may ask for a tap more when an account is opened.

## Before real money

- **An audit** of the contracts and the client by somebody else.
- **Google's keys from more than one party.** Two posters have to agree today, and both are ours.
- **An alarm that finds you.** The site shows a request only while it is open. A wallet should send a push message too:
  every request is an event on chain, so any service can watch for it without asking us. Nodes remember events for
  about a week, so an owner who looks less often can miss one.
- **A long wait.** The site offers a minute, so that people can try it. A real account should wait for days.

## The first experiment

[experiments/rsa-verify](experiments/rsa-verify) checks an RS256 signature (RSA-2048, SHA-256), the kind Google puts on
its login tokens, inside a Soroban contract.

| | |
| --- | --- |
| Cost of one check | 25,030,555 instructions, 6.3% of the 400 million allowed per transaction |
| Contract size | 4,419 bytes |
| Signatures with one bit changed | 256 of 256 refused |
| Public [Wycheproof](https://github.com/C2SP/wycheproof) vectors | 257 of 257 as expected: 7 accepted, 250 refused. The file's other 2 use an exponent this contract doesn't support |

Measured locally on 24 December 2026 with a generated key.

The same contract is on Stellar testnet:
[`CBHSE25U…32T6EX`](https://stellar.expert/explorer/testnet/contract/CBHSE25U6DOWFVEGQ5DF2TVUP5TTW65WMLHKNLKAP575IITVC332T6EX).

| Tried on testnet | Answer |
| --- | --- |
| [Generated key, valid signature](https://stellar.expert/explorer/testnet/tx/a46d137fbf9308a9852ac43a75c4cee0ec1703e602f64eb841552e52709953bb) | `true` |
| [Generated key, one digit of the signature changed](https://stellar.expert/explorer/testnet/tx/4b2507f724a8c5b7b57b5c5c452311bbd9a1ab1f4473948a05c4c9c0cfa25fd3) | `false` |
| A real Google login token, checked with Google's current public key | `true` |
| The same token with one byte of its content or its signature changed | `false` |

The real token was simulated against testnet and never sent as a transaction, because it contains the tester's Google
account ID. So there is no transaction to link for those two rows.

```sh
cd experiments/rsa-verify
stellar contract build
cargo test -- --nocapture
```

## Prior work

- [OpenZeppelin's Stellar contracts](https://github.com/OpenZeppelin/stellar-contracts) (MIT) are the smart account,
  the passkey check, the waiting period and the daily limit.
- [stellar-zkLogin](https://github.com/nobak-net/stellar-zklogin) does social login on Stellar with a server that checks
  the Google token.
- [Wycheproof](https://github.com/C2SP/wycheproof) test vectors are used under the Apache 2.0 licence.

## Licence

[MIT](LICENSE)
