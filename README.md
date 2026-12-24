# LetMeIn

Lose your phone, not your money.

`letmein` used to be one of the worst passwords. Now you don't need one.

LetMeIn is a Stellar account you can get back with your Google login. The contract checks Google's signature itself, so
no server decides who gets in.

**Status: the contracts work on testnet. There is no app yet, and nobody has audited this. Don't put real money in it.**

Made for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), which closes on
29 December 2026 at 20:00 UTC.

## How it works

You use the account with a passkey. If the phone is gone, you sign in with Google on a new one:

1. **Right away,** you can spend up to a small daily limit you chose earlier.
2. **After a waiting period,** the new phone gets the full account.
3. **During the wait,** the old phone, if you still have it, can cancel.

So a stolen Google account gets the daily limit, and the rest has to survive a wait the owner can cancel. Each
Google login approves one action: its `nonce` is the hash of that action, so the same login can't be used for anything
else.

| Contract | What it does |
| --- | --- |
| [account](contracts/account) | OpenZeppelin's smart account, opened with three rules: passkey, recovery, daily limit |
| [google-verifier](contracts/google-verifier) | Reads a Google login token and checks the signature, app, time, person and action |
| [google-guardian](contracts/google-guardian) | The spare key. It approves a recovery only with a matching Google login |
| [google-keys](contracts/google-keys) | Google's public keys. A new one works only after a public delay |
| [openzeppelin](contracts/openzeppelin) | [OpenZeppelin's](https://github.com/OpenZeppelin/stellar-contracts/tree/main/packages/accounts) passkey check, waiting period and daily limit, unchanged |

Known limits of the design:

- Someone who has both your phone and your Google account wins.
- Google replaces its signing keys, and a contract can't fetch the new ones. An admin has to post them. A dishonest admin
  could post a fake key and, after the public delay, sign in as anyone. The daily limit and the cancel still apply.
- If nobody notices a recovery during the wait, it goes through.
- Signing in with Google on chain makes your Google account ID public. Daily use with the passkey does not.

## See it work

You need Node 22. This opens an account on testnet, loses the phone, gets the account back and stops a thief, in about
two minutes:

```sh
cd client && npm ci && npm run story
```

The phones and the "Google" in it are keys made up for each run, because a real login would publish someone's Google
account ID. From the run on 24 December 2026:

| Step | Result |
| --- | --- |
| Pay with the phone | [paid](https://stellar.expert/explorer/testnet/tx/59a23b10717a97e6239474cc84d5cb72f5e8be8fbe32a1caec810e826fb50f19) |
| Phone lost: pay 4 XLM with a Google login | [paid](https://stellar.expert/explorer/testnet/tx/a0ce1738c7e6f33ab046a2d14098a98b1a97bacc3ebf1ea2b51780cc29735db4) |
| The same login again, someone else's login, or more than the daily limit | refused |
| Ask for the account on a new phone | [waiting](https://stellar.expert/explorer/testnet/tx/992a10b8fe69c7d9eca41f6d378ed6354d41d05596ba06baaf8af4c8fdc8e3ad) |
| Take the account before the wait is over | refused |
| After the wait | [the new phone is in](https://stellar.expert/explorer/testnet/tx/aabf8cecadf1abd0022f2a0cc926c1d65d1f79d2933c68a293044fa56251080b) |
| Remove the old phone, then try to pay with it | [removed](https://stellar.expert/explorer/testnet/tx/468b7f36d3ae8bf0391403fa79fa926aefff64aa1c3420f73ae485b46d359ad6), refused |
| A thief with the Google account asks for the account, and the owner cancels | [asked](https://stellar.expert/explorer/testnet/tx/12e67dccd2c0a7ebc6f8d2616f952052da5ebf7fc58cca43e10950f1e6e3bb1d), [cancelled](https://stellar.expert/explorer/testnet/tx/347a265145554ff4ac12dfca73561cef0458408b1d2e1145846408b4b3b8c28d) |
| The thief, after the wait | refused |

The refusals happen before a transaction is sent, so they have no link. The script checks that each one fails for the
expected reason. The shared contracts are listed in [deployments/testnet.json](deployments/testnet.json).

## Tests

You need Rust and [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.

```sh
cargo test --workspace                                     # everything, without a network
stellar contract build                                     # the files that run on Stellar
LETMEIN_WASM=1 cargo test -p story -- --include-ignored --nocapture   # the same story on those files, with costs
```

| Step | Instructions | Of the limit for one transaction |
| --- | --- | --- |
| Pay with the phone | 4,973,945 | 1.2% |
| Pay with Google | 35,492,632 | 8.9% |
| Ask for the account | 35,145,155 | 8.8% |
| Finish the recovery | 3,196,558 | 0.8% |

The token reader is compared with `serde_json` and the arithmetic with `num-bigint` on random input. To check the tests
themselves, 47 safeguards were removed or weakened one at a time, and every time at least one test failed.

Not tested yet: a real Google login through the whole account. So far a real one has only passed the signature check
below.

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
