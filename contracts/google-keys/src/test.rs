use crate::{GoogleKeys, GoogleKeysClient, KeysError, MAX_VALIDITY};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Address, Bytes, BytesN, Env,
};

const DELAY: u64 = 3 * 3600;

fn setup() -> (Env, GoogleKeysClient<'static>, Bytes, BytesN<256>) {
    let e = Env::default();
    e.ledger().set_timestamp(1_000);
    let keys = GoogleKeysClient::new(&e, &e.register(GoogleKeys, (Address::generate(&e), DELAY)));
    let (kid, modulus) = (Bytes::from_slice(&e, b"kid"), BytesN::from_array(&e, &[255; 256]));
    (e, keys, kid, modulus)
}

#[test]
fn a_key_works_after_the_delay_and_until_it_ages() {
    let (e, keys, kid, modulus) = setup();
    e.mock_all_auths();
    keys.post(&kid, &modulus);
    for (time, active) in [
        (1_000, false),
        (1_000 + DELAY - 1, false),
        (1_000 + DELAY, true),
        (1_000 + DELAY + MAX_VALIDITY - 1, true),
        (1_000 + DELAY + MAX_VALIDITY, false),
    ] {
        e.ledger().set_timestamp(time);
        assert_eq!(keys.active_key(&kid).is_some(), active, "{time}");
    }
}

#[test]
fn revoking_is_final() {
    let (e, keys, kid, modulus) = setup();
    e.mock_all_auths();
    assert_eq!(keys.try_revoke(&kid), Err(Ok(KeysError::NotFound.into())));
    keys.post(&kid, &modulus);
    keys.revoke(&kid);
    e.ledger().set_timestamp(1_000 + DELAY);
    assert_eq!(keys.active_key(&kid), None);
    assert_eq!(keys.try_post(&kid, &modulus), Err(Ok(KeysError::AlreadyPosted.into())));
}

#[test]
fn only_the_admin_changes_keys() {
    let (e, keys, kid, modulus) = setup();
    assert!(keys.try_post(&kid, &modulus).is_err());
    e.mock_all_auths();
    keys.post(&kid, &modulus);
    e.set_auths(&[]);
    assert!(keys.try_revoke(&kid).is_err());
}

#[test]
fn bad_keys_are_refused() {
    let (e, keys, kid, modulus) = setup();
    e.mock_all_auths();
    let mut even = [255; 256];
    even[255] = 254;
    let mut short = [255; 256];
    short[0] = 127;
    for bad in [even, short] {
        assert_eq!(keys.try_post(&kid, &BytesN::from_array(&e, &bad)), Err(Ok(KeysError::BadKey.into())));
    }
    for name in [&[][..], &[1; 129]] {
        assert_eq!(keys.try_post(&Bytes::from_slice(&e, name), &modulus), Err(Ok(KeysError::BadName.into())));
    }
}
