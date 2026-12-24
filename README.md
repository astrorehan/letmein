# LetMeIn

Lose your phone, not your money.

`letmein` used to be one of the worst passwords. Now you don't need one.

LetMeIn will be a Stellar account you can get back with your Google login. The contract checks Google's signature
itself, so no server decides who gets in.

**Status: a design and one experiment. There is no product yet.**

Planned for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), which closes on
29 December 2026 at 20:00 UTC.

## How it will work

You use the account with a passkey. If the phone is gone, you sign in with Google on a new one:

1. **Right away,** you can spend up to a small daily limit you chose earlier.
2. **After a waiting period,** the new phone gets the full account.
3. **During the wait,** the old phone, if you still have it, can cancel.

So a stolen Google account gets the daily limit, and the rest has to survive a wait the owner can cancel. The smart
account, the waiting period and the daily limit come from
[OpenZeppelin's Stellar contracts](https://github.com/OpenZeppelin/stellar-contracts/tree/main/packages/accounts). The
Google check, the token reader and the registry of Google's public keys are the parts written here.

Known limits of the design:

- Someone who has both your phone and your Google account wins.
- Google replaces its signing keys, and a contract can't fetch the new ones. Someone has to post them on chain.
- Signing in with Google on chain makes your Google account ID public. Daily use with the passkey does not.

## Measured so far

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

Not built yet: reading the token's fields inside the contract, and connecting the check to an account.

```sh
cd experiments/rsa-verify
stellar contract build
cargo test -- --nocapture
```

## Prior work

- [stellar-zkLogin](https://github.com/nobak-net/stellar-zklogin) does social login on Stellar with a server that checks
  the Google token.
- [Wycheproof](https://github.com/C2SP/wycheproof) test vectors are used under the Apache 2.0 licence.

## Licence

[MIT](LICENSE)
