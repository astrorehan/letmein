mod common;
use common::*;
use letmein_account::{PASSKEY_RULE, RECOVERY_RULE};
use soroban_sdk::Bytes;

const OLD: u8 = 1;
const NEW: u8 = 2;

#[test]
fn the_phone_spends_as_usual() {
    let w = World::new();
    assert!(w.pay_with_phone(&Phone::new(OLD), PASSKEY_RULE, &w.shop, 20 * USDC));
    assert_eq!(w.balance(), 30 * USDC);
    assert!(!w.pay_with_phone(&Phone::new(NEW), PASSKEY_RULE, &w.thief, USDC));
}

/// Lose the phone, sign in with Google, buy a coffee, wait, get everything back, lock the old phone out.
#[test]
fn a_lost_phone_does_not_lose_the_money() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    let (old, new) = (Phone::new(OLD), Phone::new(NEW));

    assert!(w.pay_with_google(&w.shop, 4 * USDC, google));
    assert!(w.ask_for_account(&new, google));
    assert!(w.finish(&new).is_none(), "the wait has not passed");
    w.wait(DELAY - 1);
    assert!(w.finish(&new).is_none(), "one ledger early");
    w.wait(1);
    let rule = w.finish(&new).expect("the new phone is in");

    assert!(w.pay_with_phone(&new, rule, &w.shop, 40 * USDC));
    assert_eq!(w.balance(), 6 * USDC);
    assert!(w.remove_rule(&new, rule, PASSKEY_RULE));
    assert!(!w.pay_with_phone(&old, PASSKEY_RULE, &w.thief, USDC), "the old phone is locked out");
}

/// A thief with the Google account gets the daily limit, and the owner's phone stops the rest.
#[test]
fn a_stolen_google_account_does_not_empty_the_account() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    let (owner, thief) = (Phone::new(OLD), Phone::new(66));

    assert!(!w.pay_with_google(&w.thief, 50 * USDC, google), "everything at once");
    assert!(w.pay_with_google(&w.thief, 5 * USDC, google), "the daily limit");
    assert!(!w.pay_with_google(&w.thief, 1, google), "one more stroop");
    assert!(w.ask_for_account(&thief, google));

    w.wait(DELAY / 2);
    assert!(w.cancel(&owner));
    w.wait(DELAY);
    assert!(w.finish(&thief).is_none(), "cancelled");
    assert_eq!(w.balance(), 45 * USDC);
}

#[test]
fn the_daily_limit_comes_back() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    assert!(w.pay_with_google(&w.shop, 5 * USDC, google));
    assert!(!w.pay_with_google(&w.shop, USDC, google));
    w.wait(2 * DAY);
    assert!(w.pay_with_google(&w.shop, 5 * USDC, google));
}

#[test]
fn a_google_login_can_not_use_the_other_rules() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    assert!(!w.pay_with_google_as(0, &w.thief, USDC, google), "the passkey's rule");
    assert!(!w.pay_with_google_as(1, &w.thief, USDC, google), "the recovery rule");
    assert!(!w.allow_with_google(&w.thief, google), "an allowance");
    assert_eq!(w.balance(), 50 * USDC);
}

#[test]
fn logins_that_do_not_fit_are_refused() {
    let w = World::new();
    let now = w.time();
    let new = Phone::new(NEW);
    let other_google = Google::new(9);

    type Login<'a> = Box<dyn Fn([u8; 32]) -> String + 'a>;
    let cases: [(&str, Login); 5] = [
        ("another person", Box::new(|a| w.google.login("111111111111111111111", &a, now))),
        ("another action", Box::new(|_| w.google.login(SUB, &[0; 32], now))),
        ("expired", Box::new(|a| w.google.login(SUB, &a, now - 3600))),
        ("signed by someone else", Box::new(|a| other_google.login(SUB, &a, now))),
        ("not a token", Box::new(|_| "LET ME IN!!!".into())),
    ];
    for (name, login) in &cases {
        assert!(!w.pay_with_google(&w.thief, USDC, login), "pay: {name}");
        assert!(!w.ask_for_account(&new, login), "recover: {name}");
    }
    assert_eq!(w.balance(), 50 * USDC);
}

#[test]
fn without_googles_key_only_the_phone_works() {
    let w = World::new();
    w.revoke_google_key();
    let google = |action| w.google.login(SUB, &action, w.time());
    assert!(!w.pay_with_google(&w.shop, USDC, google));
    assert!(!w.ask_for_account(&Phone::new(NEW), google));
    assert!(w.pay_with_phone(&Phone::new(OLD), PASSKEY_RULE, &w.shop, 50 * USDC));
}

#[test]
fn the_guardian_only_talks_about_recoveries() {
    let w = World::new();
    let (policy, me) = (&w.recovery.address, &w.account.address);
    assert!(w.guardian_agrees(&[(policy, "approve")], me));
    assert!(!w.guardian_agrees(&[(policy, "approve")], &w.shop), "someone else's account");
    assert!(!w.guardian_agrees(&[(policy, "revoke_approval")], me), "a thief could take the owner's request away");
    assert!(!w.guardian_agrees(&[(policy, "cancel")], me));
    assert!(!w.guardian_agrees(&[(&w.usdc.address, "approve")], me), "same name, other contract");
    assert!(!w.guardian_agrees(&[(&w.usdc.address, "transfer")], me));
    let and_more = [(policy, "approve"), (&w.usdc.address, "transfer")];
    assert!(!w.guardian_agrees(&and_more, me), "a request with something else behind it");
}

/// A thief with the Google account can't tire the owner out: after a "no", asking again takes two waits.
#[test]
fn after_a_no_the_next_request_has_to_wait() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    let (owner, thief) = (Phone::new(OLD), Phone::new(66));
    let start = w.e.ledger().sequence();
    assert!(w.ask_for_account(&thief, google));
    assert!(w.ask_for_account(&Phone::new(67), google), "two requests at a time are fine: one no ends both");
    w.wait(DELAY - 1);
    assert!(w.cancel(&owner), "a no at the last moment");
    assert!(!w.ask_for_account(&thief, google));
    w.wait(DELAY);
    assert_eq!(w.e.ledger().sequence(), start + 2 * DELAY - 1);
    assert!(!w.ask_for_account(&thief, google), "one ledger early");
    w.wait(1);
    assert!(w.ask_for_account(&thief, google));
    w.wait(DELAY);
    assert!(w.finish(&thief).is_some(), "the wait itself is as long as before");
}

/// Refused requests must not push the next one away, or a stranger could lock the owner out.
#[test]
fn only_a_request_that_counts_starts_the_pause() {
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    let guardian = google_guardian::GoogleGuardianClient::new(&w.e, &w.guardian);
    let epoch = w.recovery.get_epoch(&RECOVERY_RULE, &w.account.address);
    assert_eq!(guardian.asks_from(&epoch), 0);
    assert!(!w.ask_for_account(&Phone::new(66), |a| Google::new(9).login(SUB, &a, w.time())));
    assert!(w.ask_for_account(&Phone::new(NEW), google));
    let next = w.e.ledger().sequence() + 2 * DELAY;
    assert_eq!(guardian.asks_from(&epoch), 0, "while the request is open, another phone may ask too");

    assert!(w.cancel(&Phone::new(OLD)));
    assert_eq!(w.recovery.get_epoch(&RECOVERY_RULE, &w.account.address), epoch + 1);
    assert_eq!(guardian.asks_from(&(epoch + 1)), next);
}

/// One stolen poster's key is not enough to sign in as anyone.
#[test]
fn a_false_google_key_needs_every_poster() {
    let w = World::new();
    let forger = Google::new(33);
    let kid = Bytes::from_slice(&w.e, b"looks-like-google");
    let forged = |action: [u8; 32]| forger.login_with("looks-like-google", SUB, &action, w.time());
    w.e.mock_all_auths();
    assert!(!w.keys.post(&w.posters[0], &kid, &forger.modulus(&w.e)));
    w.e.set_auths(&[]);
    assert!(!w.pay_with_google(&w.thief, USDC, forged));
    assert!(!w.ask_for_account(&Phone::new(66), forged));

    // The test's Google key is accepted only because both said the same. So would this one be.
    w.e.mock_all_auths();
    assert!(w.keys.post(&w.posters[1], &kid, &forger.modulus(&w.e)));
    w.e.set_auths(&[]);
    assert!(w.pay_with_google(&w.thief, USDC, forged));
}

/// What people use stays alive while they use it.
#[test]
fn storage_in_use_is_kept() {
    use soroban_sdk::testutils::storage::Instance;
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    w.wait(50_000);
    assert!(w.pay_with_google(&w.shop, USDC, google));
    assert!(w.ask_for_account(&Phone::new(NEW), google));
    for contract in [&w.account.address, &w.guardian, &w.verifier.address, &w.keys.address] {
        let left = w.e.as_contract(contract, || w.e.storage().instance().get_ttl());
        assert!(left >= 60 * DAY, "{left}");
    }
}
