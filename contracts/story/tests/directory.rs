//! Opening an account by name, and using it like the one in the story. Deploying from a contract needs the wasm files.
//!
//! `stellar contract build && cargo test -p story --test directory -- --ignored`
mod common;
use common::*;
use directory::{Directory, DirectoryClient, DirectoryError, Parts, LONGEST_WAIT, SHORTEST_WAIT};
use letmein_account::{AccountClient, PASSKEY_RULE};
use soroban_sdk::{token::StellarAssetClient, Bytes, BytesN};

fn directory(w: &World) -> DirectoryClient<'static> {
    let upload = |file| w.e.deployer().upload_contract_wasm(wasm(file).as_slice());
    let parts = Parts {
        account_code: upload("letmein_account"),
        guardian_code: upload("google_guardian"),
        google_verifier: w.verifier.address.clone(),
        passkey_verifier: w.webauthn.clone(),
        recovery_policy: w.recovery.address.clone(),
        limit_policy: w.limit_policy.clone(),
        token: w.usdc.address.clone(),
    };
    DirectoryClient::new(&w.e, &w.e.register(Directory, (parts,)))
}

#[test]
#[ignore = "needs the wasm files"]
fn an_account_opened_by_name_works_like_the_one_in_the_story() {
    let mut w = World::new();
    let directory = directory(&w);
    let name = Bytes::from_slice(&w.e, b"ada");
    let (old, new) = (Phone::new(1), Phone::new(2));
    let key = BytesN::from_array(&w.e, &old.key());
    let identity = w.verifier.identity(&Bytes::from_slice(&w.e, SUB.as_bytes()));

    assert_eq!(directory.find(&name), None);
    let entry = directory.open(&name, &key, &identity, &(5 * USDC), &DELAY);
    assert_eq!(directory.find(&name), Some(entry.clone()));
    let again = directory.try_open(&name, &key, &identity, &(5 * USDC), &DELAY);
    assert_eq!(again.unwrap_err().unwrap(), DirectoryError::NameTaken.into());

    w.guardian = entry.guardian;
    w.account = AccountClient::new(&w.e, &entry.account);
    w.e.mock_all_auths();
    StellarAssetClient::new(&w.e, &w.usdc.address).mint(&entry.account, &(50 * USDC));
    w.e.set_auths(&[]);

    let google = |action| w.google.login(SUB, &action, w.time());
    assert!(w.pay_with_phone(&old, PASSKEY_RULE, &w.shop, USDC));
    assert!(w.pay_with_google(&w.shop, 5 * USDC, google));
    assert!(!w.pay_with_google(&w.shop, 1, google));
    assert!(w.ask_for_account(&new, google));
    w.wait(DELAY - 1);
    assert!(w.finish(&new).is_none());
    w.wait(1);
    let rule = w.finish(&new).unwrap();
    assert!(w.pay_with_phone(&new, rule, &w.shop, 44 * USDC));
    assert_eq!(w.balance(), 0);
}

#[test]
#[ignore = "needs the wasm files"]
fn names_and_waits_have_limits() {
    let w = World::new();
    let directory = directory(&w);
    let open = |name: &str, wait| {
        let key = BytesN::from_array(&w.e, &Phone::new(1).key());
        let name = Bytes::from_slice(&w.e, name.as_bytes());
        directory.try_open(&name, &key, &BytesN::from_array(&w.e, &[1; 32]), &USDC, &wait).map_err(|e| e.unwrap())
    };
    for name in ["", "ab", "Ada", "ada lovelace", "ada.", "аda", "abcdefghijklmnopqrstu"] {
        assert_eq!(open(name, DELAY).unwrap_err(), DirectoryError::BadName.into(), "{name}");
    }
    for wait in [0, SHORTEST_WAIT - 1, LONGEST_WAIT + 1] {
        assert_eq!(open("ada", wait).unwrap_err(), DirectoryError::BadWait.into(), "{wait}");
    }
    for (name, wait) in [("ada", SHORTEST_WAIT), ("a-1", LONGEST_WAIT), ("abcdefghijklmnopqrst", DELAY)] {
        assert!(open(name, wait).is_ok(), "{name}");
    }
}
