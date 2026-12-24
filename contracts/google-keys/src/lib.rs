//! The registry of Google's public signing keys.
//!
//! A contract can't fetch Google's keys from the web, so the admin posts them. A new key works only after a public
//! delay, during which anyone can compare it with Google's own list. Revoking works at once and is final.
#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env,
};

/// Google replaces its keys every few weeks. An older key has to be posted again to stay in use.
pub const MAX_VALIDITY: u64 = 60 * 24 * 3600;
const DAY: u32 = 17280;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum KeysError {
    /// This key name was used before. A name is never reused.
    AlreadyPosted = 1,
    /// The key name is empty or longer than 128 bytes.
    BadName = 2,
    /// Not an RSA-2048 public key.
    BadKey = 3,
    /// No key with this name.
    NotFound = 4,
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
    Admin,
    Delay,
    Google(Bytes),
}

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
    /// `delay` is in seconds and applies to every key, the first ones included.
    pub fn __constructor(e: &Env, admin: Address, delay: u64) {
        e.storage().instance().set(&Key::Admin, &admin);
        e.storage().instance().set(&Key::Delay, &delay);
    }

    /// Posts a key. It starts to work after the delay.
    pub fn post(e: &Env, kid: Bytes, modulus: BytesN<256>) {
        admin(e).require_auth();
        if kid.is_empty() || kid.len() > 128 {
            panic_with_error!(e, KeysError::BadName);
        }
        let bytes = modulus.to_array();
        if bytes[0] >> 7 == 0 || bytes[255] & 1 == 0 {
            panic_with_error!(e, KeysError::BadKey);
        }
        if Self::entry(e, kid.clone()).is_some() {
            panic_with_error!(e, KeysError::AlreadyPosted);
        }
        let active_from = e.ledger().timestamp() + Self::delay(e);
        let active_until = active_from + MAX_VALIDITY;
        let entry = Entry { modulus: modulus.clone(), active_from, active_until, revoked: false };
        save(e, &kid, &entry);
        KeyPosted { kid, modulus, active_from, active_until }.publish(e);
    }

    /// Stops a key at once, also during its delay. It can't be undone.
    pub fn revoke(e: &Env, kid: Bytes) {
        admin(e).require_auth();
        let mut entry = Self::entry(e, kid.clone()).unwrap_or_else(|| panic_with_error!(e, KeysError::NotFound));
        entry.revoked = true;
        save(e, &kid, &entry);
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

    pub fn delay(e: &Env) -> u64 {
        e.storage().instance().get(&Key::Delay).unwrap()
    }
}

fn admin(e: &Env) -> Address {
    e.storage().instance().get(&Key::Admin).unwrap()
}

fn save(e: &Env, kid: &Bytes, entry: &Entry) {
    let key = Key::Google(kid.clone());
    e.storage().persistent().set(&key, entry);
    e.storage().persistent().extend_ttl(&key, 60 * DAY, 90 * DAY);
}
