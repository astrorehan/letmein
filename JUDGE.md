# LetMeIn: guide for judges

LetMeIn is a Stellar account that opens with a passkey, and has a spare key for the day the phone is gone: the owner's
Google login. What is new is who checks that login. **The contract reads Google's login token and checks Google's
signature itself, so no server decides who gets in. And the login has less power than the phone: a small sum a day, and
the rest only after a wait that the owner can stop.** It is live on Stellar testnet. Start with one of these three:

1. **[Lose a phone](https://useletmein.xyz/#/demo)**: two phones on one page, each with its own memory and
   passkeys. Eight steps, about four minutes, up to two of them waiting. No wallet, no Google account.
2. **[Break in](https://useletmein.xyz/#/break-in)**: 5,000 XLM, and seven keys that don't fit. The live contracts
   check every try, in about three seconds each.
3. **Let a script break in from your machine.** Node 22.18 or newer, no keys, about five seconds once it is installed:
   `git clone https://github.com/astrorehan/letmein && cd letmein && npm ci && npm run break-in`

| | |
|---|---|
| **Site** | https://useletmein.xyz/ (testnet, no sign-up) |
| **Video** | [48-second pitch on YouTube](https://youtu.be/dfRzeqof6Eg) |
| **On chain** | [The contract that checks Google logins](https://stellar.expert/explorer/testnet/contract/CDUU64ROD5B2NNCP7SNSL2LC3ODU2IJHNAYN5MMU366ZELOWLLZIGHPX) · [The vault](https://stellar.expert/explorer/testnet/contract/CBYQJBXNTFWO6WQ64ZEPSVZJSLAGZAFV2BYKJZWXH2V5YFEY327WVAU6) · [A wallet from Stellar's own kit, with our spare key](https://stellar.expert/explorer/testnet/contract/CDNJ3YYA5MRD4LSPD5JOTE5X7SM7H2Y4T3LK2NTYK6PRCWJA2XA7K4FX) · [Every address](deployments/testnet.json) |
| **The code that checks Google** | [token.rs](contracts/google-verifier/src/token.rs) reads the login, and [rsa.rs](contracts/google-verifier/src/rsa.rs) checks the signature: 278 lines together, comments included |
| **For wallet makers** | [How to give your wallet a spare key](README.md#for-wallet-makers) |

## LetMeIn in one minute

**What happens to a passkey wallet when the phone is gone?** Passkeys sync inside one password manager, and only if sync
is on. Whoever moves from an iPhone to Android, or kept the passkey in Windows Hello or on a security key, can lose the
money along with it.

1. **Every day, the phone.** Its passkey does everything, and Google is never asked.
2. **Phone gone: sign in with Google on any other one.** It can spend a small daily limit right away, and ask for the
   whole account. That comes after a wait the owner chose.
3. **Google login stolen: little to take.** The thief gets the daily limit. When they ask for the rest, the owner's phone
   shows an alarm, and one tap keeps them out.

Every login approves one action and no other. Its `nonce` is the hash of that action, and Google signs the nonce too. So
nobody can use a login a second time, or for something else.

**Why Stellar.** The network checks passkeys itself, and OpenZeppelin's accounts already have a waiting period and a
daily limit. What was missing was a signer that understands Google. It fits in 9% of one transaction's budget, and a
payment with it was charged 0.054 XLM on testnet.

## The judge path: four minutes, no wallet

| Do this | What you should see |
|---|---|
| Open [Lose a phone](https://useletmein.xyz/#/demo). On the old phone press **Open an account**, type a name, press **Use a practice login**, then **Create a passkey** | Two keys are cut in the shape of your name. After about 20 seconds you have an account on testnet, with 100 XLM of play money |
| Press **Pay**, and send 3 XLM to `cafe` | Your passkey signs. It is paid in about four seconds, with a link to the transaction |
| On the new phone, send 2 XLM to `cafe`, and press **Sign in as** you | A phone that never saw this account pays from it, with the login alone, up to 10 XLM a day |
| Press **Ask for the account**, and wait a minute | The new phone's key is being cut. On the old phone an alarm appears: **Someone is asking for this account**. But that phone is gone, so nobody says no |
| Press **Come in**, then **Lock the old phone out** | The new phone has everything. A few seconds later the old one says it was locked out |
| Now be a thief, who found the old phone and has your Google login too. On the old phone press **Get it back**, then **Ask for the account** | The button may count down first, for up to a minute: right after a request nobody can ask again, so a thief can't keep asking. Then the alarm is on the new phone |
| On the new phone press **No, keep them out** | The old phone is told no. This is how a thief with your Google login ends |
| Open [Break in](https://useletmein.xyz/#/break-in) and try the keys | The key goes into the lock, and stops at the check that refused it, with the error number and a link to the contract |
| There, with a Google account of your own: **Use my real Google login** | "That is a different Google account". See the first claim below for what that proves. Nothing is sent, so your login stays off the public record |

## The judging criteria

| Criterion | Where to look |
|---|---|
| **Working product** | The path above, then `npm run stats`, `npm run break-in`, and `npm run story` from a fresh clone. [Tests run on every push](https://github.com/astrorehan/letmein/actions/workflows/tests.yml). On 29 December: 6/6 live vault refusals (median 590 ms, worst 693 ms), 127 server poster runs (0 failed) and 19/19 GitHub Actions key-sync runs (0 false keys), all shared contract TTLs extended to 90 days |
| **Innovation** | A Soroban contract that checks Google's RSA signature itself, instead of a server or a zero-knowledge proof. The login is a spare key, not the only one. [How it compares](README.md#what-is-new), and what it costs in privacy |
| **Market fit** | For wallets that sign with passkeys. Stellar's Smart Account Kit tells the wallets built on it to "[maintain recovery](https://github.com/stellar/smart-account-kit#readme)", and has no flow for it. LetMeIn [fits its wallets as they are](README.md#for-wallet-makers): one call adds it, `#/lost` recovers any `C…` contract address directly, and the kit goes on paying. Accounts share no data, so [they don't wait for each other](README.md#at-scale). Our own other hackathon project, [Orrery](https://useorrery.xyz/), uses `letmein-stellar` live on testnet for passkey treasury owners; no third-party wallet has added it yet |
| **Code quality** | 78 tests of the client and the site, 34 of the contracts (including 257/257 Wycheproof vectors and property tests), and [a test](app/e2e/story.ts) that uses the site in a real browser, with two phones, on testnet. [Safeguards](README.md#tests) in the contracts were removed or weakened one at a time, 88 times in all, and each time a test failed |

## Check the claims

| Claim | Proof |
|---|---|
| **The contract accepts Google's real signature** | On [Break in](https://useletmein.xyz/#/break-in), **Use my real Google login** is refused with [error 10](contracts/google-verifier/src/lib.rs): a different person. That is the last of its checks. So Google's signature, the app, the time and the action were all right |
| **It accepts nothing else** | [257 of 257](contracts/google-verifier/src/test.rs) of the public Wycheproof test signatures get the right answer, and every forgery on **Break in** is refused |
| **The login alone can't empty the account** | It [pays 4 XLM](https://stellar.expert/explorer/testnet/tx/16ee4514c1c0efed6989117613eda71151ea794127cc9862886d8ff23387b9de). Two more would be over the daily limit of 5, and are refused |
| **A new phone gets in, but only after the wait** | It [asks](https://stellar.expert/explorer/testnet/tx/1eaf6dafe7220fd9561a89b125682633be5d84d3ba5f0a20471d3cdd497662be), is refused before the time, and [is in](https://stellar.expert/explorer/testnet/tx/99e0b905a58af8bf527636713ed6b3b52387d0489c79589c9e63199be26abe2e) after it |
| **The owner can stop a thief** | The thief [asks](https://stellar.expert/explorer/testnet/tx/6273c6db90756c5a0b4dbcd0466b9c95dc7cfffa74ff8a72264b4d7b15126cfb), the owner's phone [says no](https://stellar.expert/explorer/testnet/tx/06001a006457608ef05bbe19e2a9d05a99a24e81a42f35f19cec1ccda9be8a5c), and after the wait the thief is still refused |
| **It fits a wallet we didn't make** | Stellar's Smart Account Kit [opened it](https://stellar.expert/explorer/testnet/tx/8f8396b9ac0a69ea3b954bbe9efccc7dd3c6573fd2e90815614ebe2925c3d948). It got our spare key, lost its phone, [came back](https://stellar.expert/explorer/testnet/tx/c9c8119ffe22eec4cb44b796d24204a3e748cae4e845710ff4da53d68222fccf), and the kit [pays on the new phone](https://stellar.expert/explorer/testnet/tx/cf70cf394ebe5a3295add5ff39104cb40e514cc028d4f4415ed1287a3285803a) |
| **No server of ours is in between** | [vercel.json](vercel.json) lists the only addresses the page may ask: Stellar's testnet node, its faucet, and Google's list of keys |

The phones and logins in these transactions are made up by the scripts below. A real Google login was tried by hand on
the contracts before these: it [paid 4 XLM](https://stellar.expert/explorer/testnet/tx/8e97f42924547226a6c74f45dbbc0f3ee7d78606837b0fc474a12836817e932f),
[asked for the account](https://stellar.expert/explorer/testnet/tx/ecc03aef6aaac347532c094365b5a7b36912c7bb0a76a5cb7930780564d8fb2c)
and [got it after the wait](https://stellar.expert/explorer/testnet/tx/301e57ca6e95daa165ddbd20810e6cab726ea4262cb49fa58c9489c4a6d545d9)
([more](README.md#tests)). The first two show the tester's Google account ID, and are linked with their permission.

## What the contracts refuse

`npm run break-in` and `npm run story` show all of these. They fail before anything is sent, so there is no transaction
to open.

| Someone tries to | Refused with |
|---|---|
| Forge a login with the owner's ID in it | 4, Google did not sign that |
| Send one that says it needs no signature, or that brings a key of its own | 2, Google never signs that way |
| Name a key that Google doesn't have | 3, no such key |
| Use a real login of somebody else | 10, a different Google account |
| Use one login for a second payment | 9, it approves something else |
| Spend more than the daily limit with a login | 3221, over the limit |
| Take the account without asking, before the wait is over, or after the owner said no | 3238, no approval to use |
| Sign with a passkey that isn't the account's | 3002, not a key of this account |
| Pay with a phone that was locked out | 3000, there is no such rule any more |

## Run it yourself

The first four need Node 22.18 or newer, and no key or wallet: they make the testnet accounts they use.

| Command | Takes | Ends with |
|---|---|---|
| `npm run stats` | 6 s | Live active Google keys, 90-day TTLs, and `Break-in: 6/6 refused · median … ms · worst … ms` |
| `npm run break-in` | 5 s | `6 of 6 refused by the live contracts. Nothing was sent.` |
| `npm run story` | About 4 min | `Left in the account: 16 XLM, and 1 phone can use it` |
| `npm run any-wallet` | About 3 min | `2 phones can use the wallet: the new one, and the old one until Ada removes it.` |
| `npm test` | 20 s | 78 tests passed |
| `npm run build && npm run e2e` | About 8 min, after `npx playwright-core install chromium` | `The whole story works.` |
| `cargo test --workspace` | A few minutes to build, then 1 | 30 tests passed. The other 4 need the [compiled contracts](README.md#tests) |

## Built during the hackathon

The submission period opened on 14 December 2026 at 16:00 UTC. The
[first commit](https://github.com/astrorehan/letmein/commit/5a9f68410d6e78576cfb888cf583d4454b311799) is from
24 December at 03:26 UTC, and all of the code was written since then. The account, the waiting period and the daily limit
come from [OpenZeppelin](contracts/openzeppelin), unchanged.

## What is not done

- **Mainnet, and the outside audit that comes before it.** So far we reviewed the security ourselves.
- **Third-party users.** Our own other project, [Orrery](https://useorrery.xyz/), uses `letmein-stellar` on testnet for passkey treasury owners, and [the package](https://www.npmjs.com/package/letmein-stellar) is on npm since 25 December 2026, but no external wallet has added it yet.
- **An alarm that finds you.** The site shows a request only while it is open. Every request is an event on chain, so a
  wallet can send its user a message without asking us.
- **Google's keys from more than one party.** Google replaces them every few weeks, and a contract can't fetch them. A
  new one counts only when two posters agree, and works a day later. Both posters are
  [ours](README.md#how-it-works), so you have to trust us with that.
- **A real Google login on these contracts.** They replaced the first ones on 25 December. On those we did the whole path
  with one, by hand.
- **The whole path on a physical phone.** One account was opened on one, by hand. The rest was tested in desktop browsers,
  at the sizes of phones.

## If something doesn't work

| Problem | What to do |
|---|---|
| Your browser has no passkeys, or won't make one | Press **Use a practice key**, right below |
| Your password manager wants to replace the first passkey | Save the second one as a new one. The two phones need a key each |
| The site can't reach testnet | Reload. It uses Stellar's public test servers and has none of its own |
| **Use my real Google login** says Google has no key with that name | Google changed its keys a moment ago, and ours arrive after a delay. Try the other keys |
| Anything else | [Open an issue](https://github.com/astrorehan/letmein/issues) |
