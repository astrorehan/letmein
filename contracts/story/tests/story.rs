mod common;
use common::*;
use letmein_account::PASSKEY_RULE;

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
    let policy = &w.recovery.address;
    assert!(w.guardian_agrees(policy, "approve"));
    assert!(w.guardian_agrees(policy, "revoke_approval"));
    assert!(!w.guardian_agrees(policy, "cancel"));
    assert!(!w.guardian_agrees(&w.usdc.address, "approve"), "same name, other contract");
    assert!(!w.guardian_agrees(&w.usdc.address, "transfer"));
}
