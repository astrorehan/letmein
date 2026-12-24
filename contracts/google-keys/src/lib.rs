//! The registry of Google's public signing keys.
//!
//! A contract can't fetch Google's keys from the web, so posters post them. Each poster is meant to be another machine
//! that asks Google by itself, and a key counts only once all of them posted the same one: a thief needs every poster's
//! key to add a false one. Even then it works only after a public delay, in which anyone can compare it with Google's own
//! list, and the warden can stop it. The warden, whose key stays offline, can only take keys away.
#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env,
    Vec,
};

/// Google replaces its keys every few weeks. A key that Google keeps longer is posted again to stay in use.
pub const MAX_VALIDITY: u64 = 60 * 24 * 3600;
const DAY: u32 = 17280;
/// How long one poster's word waits for the others.
const WORD_LIFE: u32 = 7 * DAY;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum KeysError {
    /// Another key with this name is in use. Only the warden can end that early.
    NameInUse = 1,
    /// The key name is empty or longer than 128 bytes.
    BadName = 2,
    /// Not an RSA-2048 public key.
    BadKey = 3,
    /// No key with this name.
    NotFound = 4,
    /// Only a poster posts keys.
    NotAPoster = 5,
    /// The warden revoked this key. It never comes back, under any name.
    Revoked = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Entry {
    pub modulus: BytesN<256>,
    pub active_from: u64,
    pub active_until: u64,
    pub revoked: bool,
}

#[contracttype]
enum Key {
    Posters,
    Warden,
    Delay,
    Google(Bytes),
    /// The key a poster says has this name.
    Word(Bytes, Address),
    /// The hash of a revoked key.
    Banned(BytesN<32>),
}

/// One poster said it. The key does nothing until every poster did.
#[contractevent]
pub struct KeyProposed {
    #[topic]
    pub kid: Bytes,
    pub poster: Address,
    pub modulus: BytesN<256>,
}

/// Every poster said it, so the key will work from `active_from`.
#[contractevent]
pub struct KeyPosted {
    #[topic]
    pub kid: Bytes,
    pub modulus: BytesN<256>,
    pub active_from: u64,
    pub active_until: u64,
}

#[contractevent]
pub struct KeyRevoked {
    #[topic]
    pub kid: Bytes,
}

#[contract]
pub struct GoogleKeys;

#[contractimpl]
impl GoogleKeys {
    /// `delay` is in seconds and applies to every key, the first ones included. None of this can change later. A role
    /// can be a contract, such as a multisig account, that changes its own keys.
    pub fn __constructor(e: &Env, posters: Vec<Address>, warden: Address, delay: u64) {
        e.storage().instance().set(&Key::Posters, &posters);
        e.storage().instance().set(&Key::Warden, &warden);
        e.storage().instance().set(&Key::Delay, &delay);
    }

    /// Says that Google has this key. With the last poster's word it is posted, and works after the delay. Posting a
    /// key that is in use already keeps it in use for longer. Returns whether it is posted.
    pub fn post(e: &Env, poster: Address, kid: Bytes, modulus: BytesN<256>) -> bool {
        let posters = Self::posters(e);
        if !posters.contains(&poster) {
            panic_with_error!(e, KeysError::NotAPoster);
        }
        poster.require_auth();
        if kid.is_empty() || kid.len() > 128 {
            panic_with_error!(e, KeysError::BadName);
        }
        let bytes = modulus.to_array();
        if bytes[0] >> 7 == 0 || bytes[255] & 1 == 0 {
            panic_with_error!(e, KeysError::BadKey);
        }
        if e.storage().persistent().has(&banned(e, &modulus)) {
            panic_with_error!(e, KeysError::Revoked);
        }
        let now = e.ledger().timestamp();
        let in_use = Self::entry(e, kid.clone()).filter(|k| !k.revoked && now < k.active_until);
        if in_use.as_ref().is_some_and(|k| k.modulus != modulus) {
            panic_with_error!(e, KeysError::NameInUse);
        }

        let word = |poster: Address| Key::Word(kid.clone(), poster);
        let words = e.storage().temporary();
        words.set(&word(poster.clone()), &modulus);
        words.extend_ttl(&word(poster.clone()), WORD_LIFE, WORD_LIFE);
        if !posters.iter().all(|p| words.get(&word(p)) == Some(modulus.clone())) {
            KeyProposed { kid, poster, modulus }.publish(e);
            return false;
        }
        posters.iter().for_each(|p| words.remove(&word(p)));

        let active_from = in_use.map_or(now + Self::delay(e), |k| k.active_from);
        let active_until = active_from.max(now) + MAX_VALIDITY;
        save(e, &kid, &Entry { modulus: modulus.clone(), active_from, active_until, revoked: false });
        KeyPosted { kid, modulus, active_from, active_until }.publish(e);
        true
    }

    /// Stops a key at once and for good, also during its delay. The name is free again for another key.
    pub fn revoke(e: &Env, kid: Bytes) {
        Self::warden(e).require_auth();
        let mut entry = Self::entry(e, kid.clone()).unwrap_or_else(|| panic_with_error!(e, KeysError::NotFound));
        entry.revoked = true;
        save(e, &kid, &entry);
        e.storage().persistent().set(&banned(e, &entry.modulus), &());
        KeyRevoked { kid }.publish(e);
    }

    /// The key's modulus, if the key can be used right now.
    pub fn active_key(e: &Env, kid: Bytes) -> Option<BytesN<256>> {
        let now = e.ledger().timestamp();
        Self::entry(e, kid).filter(|k| !k.revoked && k.active_from <= now && now < k.active_until).map(|k| k.modulus)
    }

    /// Everything the registry holds about a key.
    pub fn entry(e: &Env, kid: Bytes) -> Option<Entry> {
        let key = Key::Google(kid);
        let entry = e.storage().persistent().get(&key);
        if entry.is_some() {
            e.storage().persistent().extend_ttl(&key, 60 * DAY, 90 * DAY);
        }
        e.storage().instance().extend_ttl(60 * DAY, 90 * DAY);
        entry
    }

    /// The key this poster says has this name, while the others haven't said the same.
    pub fn word(e: &Env, poster: Address, kid: Bytes) -> Option<BytesN<256>> {
        e.storage().temporary().get(&Key::Word(kid, poster))
    }

    pub fn posters(e: &Env) -> Vec<Address> {
        e.storage().instance().get(&Key::Posters).unwrap()
    }

    pub fn warden(e: &Env) -> Address {
        e.storage().instance().get(&Key::Warden).unwrap()
    }

    pub fn delay(e: &Env) -> u64 {
        e.storage().instance().get(&Key::Delay).unwrap()
    }
}

fn banned(e: &Env, modulus: &BytesN<256>) -> Key {
    Key::Banned(e.crypto().sha256(modulus.as_ref()).to_bytes())
}

fn save(e: &Env, kid: &Bytes, entry: &Entry) {
    let key = Key::Google(kid.clone());
    e.storage().persistent().set(&key, entry);
    e.storage().persistent().extend_ttl(&key, 60 * DAY, 90 * DAY);
}
