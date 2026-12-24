use crate::{GoogleKeys, GoogleKeysClient, KeysError, MAX_VALIDITY};
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    vec, Address, Bytes, BytesN, Env, IntoVal,
};

const DELAY: u64 = 3 * 3600;
const START: u64 = 1_000;

struct Registry {
    e: Env,
    keys: GoogleKeysClient<'static>,
    a: Address,
    b: Address,
    warden: Address,
    kid: Bytes,
    modulus: BytesN<256>,
}

impl Registry {
    /// Two posters, and everyone's signature counts as given.
    fn new() -> Self {
        let e = Env::default();
        e.ledger().set_timestamp(START);
        e.mock_all_auths();
        let [a, b, warden] = [(); 3].map(|_| Address::generate(&e));
        let posters = vec![&e, a.clone(), b.clone()];
        let keys = GoogleKeysClient::new(&e, &e.register(GoogleKeys, (posters, &warden, DELAY)));
        let (kid, modulus) = (Bytes::from_slice(&e, b"kid"), BytesN::from_array(&e, &[255; 256]));
        Registry { e, keys, a, b, warden, kid, modulus }
    }

    fn at(&self, time: u64) -> bool {
        self.e.ledger().set_timestamp(time);
        self.keys.active_key(&self.kid).is_some()
    }

    fn post_both(&self, modulus: &BytesN<256>) -> bool {
        self.keys.post(&self.a, &self.kid, modulus);
        self.keys.post(&self.b, &self.kid, modulus)
    }

    fn other(&self) -> BytesN<256> {
        BytesN::from_array(&self.e, &[253; 256])
    }
}

#[test]
fn a_key_works_after_the_delay_and_until_it_ages() {
    let r = Registry::new();
    assert!(r.post_both(&r.modulus));
    for (time, active) in [
        (START, false),
        (START + DELAY - 1, false),
        (START + DELAY, true),
        (START + DELAY + MAX_VALIDITY - 1, true),
        (START + DELAY + MAX_VALIDITY, false),
    ] {
        assert_eq!(r.at(time), active, "{time}");
    }
}

#[test]
fn every_poster_has_to_say_the_same() {
    let r = Registry::new();
    assert!(!r.keys.post(&r.a, &r.kid, &r.modulus));
    assert!(!r.keys.post(&r.a, &r.kid, &r.modulus), "saying it twice is still one poster");
    assert!(!r.keys.post(&r.b, &r.kid, &r.other()), "not the same key");
    assert_eq!(r.keys.entry(&r.kid), None);
    assert_eq!(r.keys.word(&r.a, &r.kid), Some(r.modulus.clone()));

    // A false word doesn't stand in the way of a true one.
    assert!(r.keys.post(&r.b, &r.kid, &r.modulus));
    assert_eq!(r.keys.entry(&r.kid).unwrap().modulus, r.modulus);
    assert_eq!((r.keys.word(&r.a, &r.kid), r.keys.word(&r.b, &r.kid)), (None, None), "said and done");
}

#[test]
fn a_key_that_google_keeps_is_renewed_without_a_break() {
    let r = Registry::new();
    r.post_both(&r.modulus);
    // Again during the delay: it doesn't start sooner.
    r.e.ledger().set_timestamp(START + DELAY / 2);
    r.post_both(&r.modulus);
    assert!(!r.at(START + DELAY - 1));
    assert!(r.at(START + DELAY));

    let late = START + DELAY + MAX_VALIDITY - 1;
    r.e.ledger().set_timestamp(late);
    assert!(!r.keys.post(&r.a, &r.kid, &r.modulus), "one poster can't renew it either");
    assert!(r.keys.post(&r.b, &r.kid, &r.modulus));
    assert!(r.at(late), "in use all along");
    assert!(r.at(late + MAX_VALIDITY - 1));
    assert!(!r.at(late + MAX_VALIDITY));

    // Once it has aged out, it starts over with the delay.
    r.post_both(&r.modulus);
    assert!(!r.at(late + MAX_VALIDITY + DELAY - 1));
    assert!(r.at(late + MAX_VALIDITY + DELAY));
}

#[test]
fn a_name_in_use_keeps_its_key() {
    let r = Registry::new();
    r.post_both(&r.modulus);
    for time in [START, START + DELAY] {
        r.e.ledger().set_timestamp(time);
        assert_eq!(r.keys.try_post(&r.a, &r.kid, &r.other()), Err(Ok(KeysError::NameInUse.into())));
    }
    r.e.ledger().set_timestamp(START + DELAY + MAX_VALIDITY);
    assert!(r.post_both(&r.other()), "free again");
}

/// A false key under the name of a real one can be put right.
#[test]
fn a_revoked_key_never_comes_back_but_its_name_does() {
    let r = Registry::new();
    assert_eq!(r.keys.try_revoke(&r.kid), Err(Ok(KeysError::NotFound.into())));
    r.post_both(&r.other());
    r.keys.revoke(&r.kid);
    assert!(!r.at(START + DELAY));
    assert_eq!(r.keys.try_post(&r.a, &r.kid, &r.other()), Err(Ok(KeysError::Revoked.into())));
    let name = Bytes::from_slice(&r.e, b"another name");
    assert_eq!(r.keys.try_post(&r.a, &name, &r.other()), Err(Ok(KeysError::Revoked.into())));

    r.post_both(&r.modulus);
    assert!(!r.at(START + 2 * DELAY - 1), "with a new delay");
    assert!(r.at(START + 2 * DELAY));
}

/// Each role signs for itself, and only for its own part.
#[test]
fn roles_are_apart() {
    let r = Registry::new();
    for who in [&r.warden, &Address::generate(&r.e)] {
        assert_eq!(r.keys.try_post(who, &r.kid, &r.modulus), Err(Ok(KeysError::NotAPoster.into())));
    }
    r.post_both(&r.modulus);

    let as_only = |who: &Address, fn_name, args| {
        let invoke = MockAuthInvoke { contract: &r.keys.address, fn_name, args, sub_invokes: &[] };
        r.e.mock_auths(&[MockAuth { address: who, invoke: &invoke }]);
    };
    for who in [&r.a, &r.b] {
        as_only(who, "revoke", (&r.kid,).into_val(&r.e));
        assert!(r.keys.try_revoke(&r.kid).is_err(), "a poster can't revoke");
        as_only(who, "post", (&r.a, &r.kid, &r.modulus).into_val(&r.e));
        assert_eq!(r.keys.try_post(&r.a, &r.kid, &r.modulus).is_ok(), who == &r.a, "nor speak for the other");
    }
    as_only(&r.warden, "revoke", (&r.kid,).into_val(&r.e));
    r.keys.revoke(&r.kid);
}

#[test]
fn bad_keys_are_refused() {
    let r = Registry::new();
    let mut even = [255; 256];
    even[255] = 254;
    let mut short = [255; 256];
    short[0] = 127;
    for bad in [even, short] {
        let refused = r.keys.try_post(&r.a, &r.kid, &BytesN::from_array(&r.e, &bad));
        assert_eq!(refused, Err(Ok(KeysError::BadKey.into())));
    }
    for name in [&[][..], &[1; 129]] {
        let refused = r.keys.try_post(&r.a, &Bytes::from_slice(&r.e, name), &r.modulus);
        assert_eq!(refused, Err(Ok(KeysError::BadName.into())));
    }
}
