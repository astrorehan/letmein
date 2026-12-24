//! Opening an account by name, and using it like the one in the story. Deploying from a contract needs the wasm files.
//!
//! `stellar contract build && cargo test -p story --test directory -- --ignored`
mod common;
use common::*;
use directory::{Directory, DirectoryClient, DirectoryError, Entry, Opening, Parts, LONGEST_WAIT};
use letmein_account::{AccountClient, PASSKEY_RULE};
use soroban_sdk::{token::StellarAssetClient, xdr::ToXdr, Bytes, BytesN};

const SHORTEST_WAIT: u32 = 100;
const HIGHEST_LIMIT: i128 = 1_000 * USDC;
const THIEF_SUB: &str = "666666666666666666666";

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
        shortest_wait: SHORTEST_WAIT,
        highest_limit: HIGHEST_LIMIT,
    };
    DirectoryClient::new(&w.e, &w.e.register(Directory, (parts,)))
}

fn opening(w: &World, directory: &DirectoryClient, name: &str, sub: &str) -> Opening {
    Opening {
        directory: directory.address.clone(),
        name: Bytes::from_slice(&w.e, name.as_bytes()),
        identity: w.verifier.identity(&Bytes::from_slice(&w.e, sub.as_bytes())),
        daily_limit: 5 * USDC,
        wait: DELAY,
    }
}

fn sign(w: &World, phone: &Phone, opening: &Opening) -> Bytes {
    phone.sign(&w.e, &w.e.crypto().sha256(&opening.to_xdr(&w.e)).to_array())
}

/// Opens an account for the passkey `key`, with a proof that may be someone else's.
fn open(
    w: &World,
    directory: &DirectoryClient,
    o: &Opening,
    key: &Phone,
    proof: &Bytes,
) -> Result<Entry, soroban_sdk::Error> {
    let key = BytesN::from_array(&w.e, &key.key());
    directory
        .try_open(&o.name, &key, &o.identity, &o.daily_limit, &o.wait, proof)
        .map(|entry| entry.unwrap())
        .map_err(|e| e.unwrap())
}

#[test]
#[ignore = "needs the wasm files"]
fn an_account_opened_by_name_works_like_the_one_in_the_story() {
    let mut w = World::new();
    let directory = directory(&w);
    let (old, new) = (Phone::new(1), Phone::new(2));
    let o = opening(&w, &directory, "ada", SUB);

    assert_eq!(directory.find(&o.name), None);
    let entry = open(&w, &directory, &o, &old, &sign(&w, &old, &o)).unwrap();
    assert_eq!(directory.find(&o.name), Some(entry.clone()));
    let again = open(&w, &directory, &o, &old, &sign(&w, &old, &o));
    assert_eq!(again.unwrap_err(), DirectoryError::NameTaken.into());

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
    assert!(w.cancel(&old));
    assert!(!w.ask_for_account(&new, google), "the guardian knows this account's wait");
    w.wait(2 * DELAY);
    assert!(w.ask_for_account(&new, google));
    w.wait(DELAY - 1);
    assert!(w.finish(&new).is_none());
    w.wait(1);
    let rule = w.finish(&new).unwrap();
    assert!(w.pay_with_phone(&new, rule, &w.shop, 44 * USDC));
    assert_eq!(w.balance(), 0);
}

/// Someone sees Ada's opening on its way. They can't take her name with her passkey and their own choices.
#[test]
#[ignore = "needs the wasm files"]
fn nobody_opens_an_account_with_someone_elses_passkey() {
    let w = World::new();
    let directory = directory(&w);
    let (ada, thief) = (Phone::new(1), Phone::new(66));
    let hers = opening(&w, &directory, "ada", SUB);
    let proof = sign(&w, &ada, &hers);

    let theirs = [
        Opening { identity: opening(&w, &directory, "ada", THIEF_SUB).identity, ..hers.clone() },
        Opening { daily_limit: HIGHEST_LIMIT, ..hers.clone() },
        Opening { wait: SHORTEST_WAIT, ..hers.clone() },
        Opening { name: Bytes::from_slice(&w.e, b"ada2"), ..hers.clone() },
    ];
    for o in &theirs {
        assert!(open(&w, &directory, o, &ada, &proof).is_err(), "her proof is for her own choices");
        assert!(open(&w, &directory, o, &ada, &sign(&w, &thief, o)).is_err(), "their proof is not for her passkey");
    }
    assert!(open(&w, &directory, &hers, &thief, &proof).is_err(), "her proof with another passkey");
    let elsewhere = Opening { directory: w.shop.clone(), ..hers.clone() };
    assert!(open(&w, &directory, &hers, &ada, &sign(&w, &ada, &elsewhere)).is_err(), "a proof for another directory");
    assert_eq!(directory.find(&hers.name), None);

    // Sending hers for her is fine. It opens exactly what she chose.
    assert_eq!(open(&w, &directory, &hers, &ada, &proof).unwrap().identity, hers.identity);
}

#[test]
#[ignore = "needs the wasm files"]
fn names_waits_and_limits_have_limits() {
    let w = World::new();
    let directory = directory(&w);
    let phone = Phone::new(1);
    let try_it = |name: &str, wait, daily_limit| {
        let o = Opening { wait, daily_limit, ..opening(&w, &directory, name, SUB) };
        open(&w, &directory, &o, &phone, &sign(&w, &phone, &o))
    };
    for name in
        ["", "ab", "Ada", "ada lovelace", "ada.", "аda", "abcdefghijklmnopqrstu", "ada-", "-ada", "a--da", "---"]
    {
        assert_eq!(try_it(name, DELAY, USDC).unwrap_err(), DirectoryError::BadName.into(), "{name}");
    }
    for wait in [0, SHORTEST_WAIT - 1, LONGEST_WAIT + 1] {
        assert_eq!(try_it("ada", wait, USDC).unwrap_err(), DirectoryError::BadWait.into(), "{wait}");
    }
    for limit in [-1, HIGHEST_LIMIT + 1, i128::MAX] {
        assert_eq!(try_it("ada", DELAY, limit).unwrap_err(), DirectoryError::BadLimit.into(), "{limit}");
    }
    for (name, wait, limit) in
        [("ada", SHORTEST_WAIT, 1), ("a-1", LONGEST_WAIT, HIGHEST_LIMIT), ("abcdefghijklmnopqrst", DELAY, USDC)]
    {
        assert!(try_it(name, wait, limit).is_ok(), "{name}");
    }
}
