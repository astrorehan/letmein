> **Judging LetMeIn?** Start with [JUDGE.md](JUDGE.md): a four-minute path with no wallet and no Google account, the
> transactions behind the claims, what the contracts refuse, and what is not done.

# LetMeIn

[![Tests](https://github.com/astrorehan/letmein/actions/workflows/tests.yml/badge.svg)](https://github.com/astrorehan/letmein/actions/workflows/tests.yml)

**Lose your phone, not your money.**

`letmein` used to be one of the worst passwords. Now you don't need one.

LetMeIn is a Stellar account that opens with a passkey. Your Google login is the spare key: it brings you back on a new
phone, but it can't empty the account. The contract checks Google's signature itself, so no server decides who gets in.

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

It runs on testnet with play money. Nobody has audited it, so don't put real money in it. Made for
[Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail).

## Who it is for

Wallets and apps on Stellar that sign with passkeys, and the people whose only key is on one phone.

A passkey is a very good key and a bad only key. It stays inside one password manager, and some never leave the device:
passkeys in [Windows Hello or on a security key](https://support.google.com/chrome/answer/13168025) are gone when it is.
Stellar's Smart Account Kit tells the wallets built on it to
"[maintain recovery](https://github.com/stellar/smart-account-kit#readme)", and leaves the how to them. Many will need
one: of 919 Full Orbit projects whose README we could read on 24 December 2026, 118 mention passkeys.

LetMeIn is that missing part. It works as an account of its own, and
[as a spare key for a wallet that exists](#for-wallet-makers).

## What is new

A contract on Stellar that reads a Google login by itself, and a login that has less power than the phone.

| A way back in | Depends on | Someone who has your Google login gets |
| --- | --- | --- |
| A server that checks the login | The company that runs it | Everything |
| A zero-knowledge proof of the login, like [zkLogin on Sui](https://docs.sui.io/sui-stack/zklogin-integration/integration-guide) or [Keyless on Aptos](https://aptos.dev/build/guides/aptos-keyless/other) | A proving service, and a service that keeps a secret for you. Without the secret, the account is gone | Everything, if the app [keeps the secret for you](https://blog.sui.io/zklogin-best-practices-considerations/) |
| Friends who vouch for you | Friends with accounts of their own | Nothing |
| **LetMeIn** | A contract, and whoever posts Google's public keys to it: [us, for now](#before-real-money) | A small sum a day, and the rest only if your phone stays silent for the whole wait |

It has a price: zkLogin keeps your Google account ID secret, and LetMeIn makes it public the first time you use the
spare key.

The smart account, the waiting period and the daily limit are OpenZeppelin's, unchanged. New are the
[contract that checks a login](contracts/google-verifier), for 6.3% of one transaction's budget, and a
[guardian](contracts/google-guardian) that is a login instead of a friend. We found no other contract on Stellar that
checks Google's signature itself.

## How it works

You use the account with a passkey. If the phone is gone, you sign in with Google on a new one:

1. **Right away,** you can spend up to a small daily limit you chose earlier.
2. **After a waiting period,** the new phone gets the full account.
3. **During the wait,** the old phone, if you still have it, can cancel. Then nobody can ask again until two waits
   after the last request, so a thief can't keep asking until you miss one.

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
  hold.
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

- `network` is [deployments/testnet.json](deployments/testnet.json). `payer` pays the fees and has no power over the
  account.
- `phone` has a `key`, the bytes your passkey check knows it by, and `sign`, which signs 32 bytes with the passkey. The
  kit's `key` is the public key with the passkey's ID behind it.
- `login` gets 32 bytes and returns Google's ID token for them. Put the bytes in the sign-in's `nonce`, in base64url.

`npm run any-wallet` does all of this with a wallet that the kit made ([the code](scripts/any-wallet.ts)). From the run
on 24 December 2026, with
[this wallet](https://stellar.expert/explorer/testnet/contract/CA6QR7K4INRMOZROVBLBQLUANBIE47PC5BQYKL74IS3GMK2GU2XTORUD):

| Step | Who signs | Result |
| --- | --- | --- |
| The kit opens the wallet, and pays | The old phone | [opened](https://stellar.expert/explorer/testnet/tx/15929fe86f54a82ddb753ae24519199ba19f8a2ecbde361d6c5b62c976543384), [paid](https://stellar.expert/explorer/testnet/tx/6b7a2cfa0345eb9ca4d1a2b968a65f49ac25dbcb4a3473c83f2986f7f9328761) |
| LetMeIn adds the spare key, and the kit pays as before | The old phone | [paid](https://stellar.expert/explorer/testnet/tx/8fbf382ed6119d5571a394ec7f255250d60fc7027010557c00c991a67878503d) |
| The phone is gone: a payment, and a request for the wallet | Google | [paid](https://stellar.expert/explorer/testnet/tx/b5ff95de74706241f3e748f1ddea171289910efcaf012787bb3f355ed04cc735), [asked](https://stellar.expert/explorer/testnet/tx/ab05c437a23bc317e2eec11b133bb6be36ee3e66edca9e9370b01cbe5b46629c) |
| After the wait | Nobody has to | [the new phone is in](https://stellar.expert/explorer/testnet/tx/85d745cd5b7fe5cc9bf526f5291acca2a03df668692b8a1b50c96730e3c22155) |
| The kit pays on the new phone | The new phone | [paid](https://stellar.expert/explorer/testnet/tx/2eb87bfb7010263eaa7508a44ba9cc1e0650331ab0b3ebaf9902b3e3af3f641d) |
| A thief asks for the wallet, and the owner says no | Google, then the new phone | [asked](https://stellar.expert/explorer/testnet/tx/007b03c27b2410270cbc2a45afa13f854e0978aeee4461f0c42d6d2390c694d6), [refused](https://stellar.expert/explorer/testnet/tx/16c28094e4faf606910931f9e9644ab2669237d2a3d2d34e1ff6ed6e4bc91cf7) |

Google shows your users the name of the app they sign in to. To make that yours, register a client ID with Google and
deploy a verifier for it. It can use our copy of Google's keys:

```sh
stellar contract build
stellar contract deploy --network testnet --source-account you \
  --wasm target/wasm32v1-none/release/google_verifier.wasm -- \
  --registry "$(node -p 'require("./deployments/testnet.json").google.keys')" \
  --client_id "$(printf %s "$YOUR_CLIENT_ID" | xxd -p -c 999)"
```

Then pass `google: { ...network.google, clientId, verifier }` along with `passkeyVerifier`.

The [client](client) is not on npm yet. Copy the folder: it needs only `@stellar/stellar-sdk`, and runs in a browser or
in Node.

## At scale

**Accounts don't wait for each other.** Every step writes only entries of its own account, of the payer and of the payee.
So Stellar can run the transactions of different accounts
[side by side](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0063.md), and there is no server of ours
to overload.

**The login is for rare days.** With [today's limits](https://lab.stellar.org/network-limits), on testnet and on
mainnet, one ledger of about five seconds has room for 324 payments with a phone, or 45 with a Google login. That is
plenty for lost phones and too little for every coffee, so every day belongs to the passkey.

**It costs little per account.** Opening one was charged
[0.085 XLM](https://stellar.expert/explorer/testnet/tx/107c109f1ff901040dc0002e1c19ae6bf11ce1cc3cfb96d7cc0851cf93c7e26c)
on testnet. The shared contracts need about 95 XLM of rent for 90 days, however many accounts there are
(`npm run keep` pays it).

## Try it

On the site, open an account and choose **Pretend this phone is lost**. A second window acts as the new phone, with its
own memory and its own passkey. Or let [Lose a phone](https://useletmein.xyz/#/demo) show you both phones side by
side, and what to do next.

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

This opens an account, loses the phone, gets the account back and stops a thief, in about three minutes:

```sh
npm ci
npm run story
```

The phones in it are keys made up for each run, and the logins are practice ones. From the run on 24 December 2026:

| Step | Result |
| --- | --- |
| Pay with the phone | [paid](https://stellar.expert/explorer/testnet/tx/8e5cd87a5ea5603819d126d423094f3efc4252a19b60462d684d176ca524b851) |
| Phone lost: pay 4 XLM with a Google login | [paid](https://stellar.expert/explorer/testnet/tx/95e7b002606cf1013caaa6292efcfd90a5a65cb85f7c32fb6a440c0fbbbe46ab) |
| The same login again, someone else's login, or more than the daily limit | refused |
| Ask for the account on a new phone | [waiting](https://stellar.expert/explorer/testnet/tx/faa5b0d9a0f78aab2d7376f20db1926e8a1ae857d8bee5ac6fece58c4800c099) |
| Take the account before the wait is over | refused |
| After the wait | [the new phone is in](https://stellar.expert/explorer/testnet/tx/f341167e739a763d0c5342d77ebf66d4ec8e501a1976015329428e57f727160e), and [pays](https://stellar.expert/explorer/testnet/tx/5452b6d0034599890f6813ad24e86f1c32e1296009e31ceae2008901aa78c6bc) |
| Remove the old phone, then try to pay with it | [removed](https://stellar.expert/explorer/testnet/tx/90afcbf984713d0fb9f6b1030a5e78b0ed4b49fe4aa41da9d8c47d8325980bdc), refused |
| A thief with the Google account asks for the account, and the owner cancels | [asked](https://stellar.expert/explorer/testnet/tx/ccec05fa24182eda55ed7e453485c3e9bf2c47e67ff9666bf4bc68f490cc4cde), [cancelled](https://stellar.expert/explorer/testnet/tx/6d733c94d747b330c2723efbd3043aca812469c0b616c1c801d5027a4bf2bf70) |
| The thief, after the wait | refused |

The refusals happen before a transaction is sent, so they have no link. The script checks that each one fails for the
expected reason. The shared contracts are listed in [deployments/testnet.json](deployments/testnet.json).

## Tests

```sh
npm test                        # the client and the site's own logic, without a network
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
hand with a real Google account, in Chrome with passkeys in Bitwarden: we opened an account, paid 4 XLM with the Google
login, asked for the account as a second phone and got it after the wait.

Not tested yet: the site on a physical phone.

## Before real money

- **An audit** of the contracts and the client by somebody else.
- **Google's keys from more than one party.** Today we post them, and you have to trust us with that.
- **An alarm that finds you.** The site shows a request only while it is open. A wallet should send a push message too:
  every request is an event on chain, so any service can watch for it without asking us.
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
