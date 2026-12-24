# LetMeIn

Lose your phone, not your money.

`letmein` used to be one of the worst passwords. Now you don't need one.

LetMeIn is a Stellar account you can get back with your Google login. The contract checks Google's signature itself, so
no server decides who gets in.

**Try it: [useletmein.vercel.app](https://useletmein.vercel.app/)**, on Stellar testnet with play money.
Nobody has audited this, so don't put real money in it.

Made for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), which closes on
29 December 2026 at 20:00 UTC.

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

## Try it

On the site, open an account and choose **Pretend this phone is lost**. A second window acts as the new phone, with its
own memory and its own passkey. Keep both windows side by side: ask for the account in one, and say no in the other.

- **A practice login** works without a Google account. It has contracts of its own, and its signing key is
  [public](client/src/google.ts), so anyone can sign in as anyone. The path through the contracts is the same.
- **Your Google login** is checked against Google's real keys. Using it to pay or to ask for an account puts your Google
  account ID on a public ledger for good. Opening an account doesn't.
- **[Break in](https://useletmein.vercel.app/#/break-in)** throws forged logins at a live account.

There is no server. The page talks to Stellar's public testnet node, and each browser pays its own fees from the testnet
faucet.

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
| Pay with the phone | [paid](https://stellar.expert/explorer/testnet/tx/f139672577a768f7a05ee6bd40ceb1545ff9b1bff7777fa78df0b8706f895921) |
| Phone lost: pay 4 XLM with a Google login | [paid](https://stellar.expert/explorer/testnet/tx/5715aa40bbc07bedb79fe67d15636a6a441ff9093831618f4297f5600bf77327) |
| The same login again, someone else's login, or more than the daily limit | refused |
| Ask for the account on a new phone | [waiting](https://stellar.expert/explorer/testnet/tx/4d3ea59ec409bb7de111ba0b3aa04f3c43ad0b56a2ccc1bfba44a18eb6fbcef1) |
| Take the account before the wait is over | refused |
| After the wait | [the new phone is in](https://stellar.expert/explorer/testnet/tx/b0ae6a5c6c212277e098406dbe76255c1a215b2bd4df45927daac4e89d416348) |
| Remove the old phone, then try to pay with it | [removed](https://stellar.expert/explorer/testnet/tx/3cd88e9932bfdfebd92ea72d5e0b65486b9381638f15ae7106bbe4104a5713a7), refused |
| A thief with the Google account asks for the account, and the owner cancels | [asked](https://stellar.expert/explorer/testnet/tx/1f40e1199b18a5717d8173567e6a7e490472b92c43ea71b0e402e01c8327013d), [cancelled](https://stellar.expert/explorer/testnet/tx/422e418eb1fcb9de07ddf113df3fd860691bdcff03c52ee10d4e39a18f256ddf) |
| The thief, after the wait | refused |

The refusals happen before a transaction is sent, so they have no link. The script checks that each one fails for the
expected reason. The shared contracts are listed in [deployments/testnet.json](deployments/testnet.json).

## Tests

You need Rust and [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.

```sh
cargo test --workspace                                     # everything, without a network
stellar contract build                                     # the files that run on Stellar
LETMEIN_WASM=1 cargo test -p story -- --include-ignored --nocapture   # the same story on those files, with costs
npm test                                                   # the scripts, without a network
npm run build && npm run e2e                                # the site in a real browser, with two phones, on testnet
```

| Step | Instructions | Of the limit for one transaction |
| --- | --- | --- |
| Pay with the phone | 4,991,732 | 1.2% |
| Pay with Google | 35,618,754 | 8.9% |
| Ask for the account | 35,303,928 | 8.8% |
| Finish the recovery | 3,227,679 | 0.8% |

The token reader is compared with `serde_json` and the arithmetic with `num-bigint` on random input. To check the tests
themselves, safeguards were removed or weakened one at a time, and every time at least one test failed: 47 in the
account, verifier, guardian and key registry on 24 December 2026, and 41 in the guardian, key registry and directory
after they were rewritten the day after.

The scripts use practice logins, because Google's can't be automated. On 24 December 2026 we went through the site by
hand with a real Google account, in Chrome with passkeys in Bitwarden: we opened an account, paid 4 XLM with the Google
login, asked for the account as a second phone and got it after the wait.

Not tested yet: the site on a physical phone.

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
