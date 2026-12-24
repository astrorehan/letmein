//! Opens accounts and finds them again by name.
//!
//! Someone with a new phone doesn't know the address of their account, but they do remember a name. This contract has no
//! owner and no power over an account once it is open.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, vec, Address, Bytes, BytesN,
    ContractExecutable, Env,
};
use stellar_accounts::{
    policies::{social_recovery::SocialRecoveryAccountParams, spending_limit::SpendingLimitAccountParams},
    smart_account::Signer,
};

const DAY: u32 = 17280;
/// About a minute. Short enough to try things out, far too short for real money.
pub const SHORTEST_WAIT: u32 = 12;
pub const LONGEST_WAIT: u32 = 30 * DAY;
/// How long a new phone has to finish after the wait. After that, it has to ask again.
const TIME_TO_FINISH: u32 = 7 * DAY;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum DirectoryError {
    /// Another account has this name.
    NameTaken = 1,
    /// A name is 3 to 20 characters: a to z, 0 to 9 and hyphens.
    BadName = 2,
    /// The wait is too short or too long.
    BadWait = 3,
}

/// The contracts every account here is made of. They can't change later.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Parts {
    pub account_code: BytesN<32>,
    pub guardian_code: BytesN<32>,
    pub google_verifier: Address,
    pub passkey_verifier: Address,
    pub recovery_policy: Address,
    pub limit_policy: Address,
    /// The token the daily limit is for.
    pub token: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Entry {
    pub account: Address,
    pub guardian: Address,
    /// The hashed Google account that is the spare key.
    pub identity: BytesN<32>,
    /// Ledgers between asking for the account and getting it.
    pub wait: u32,
}

/// `Setup` of the google-guardian contract.
#[contracttype]
struct GuardianSetup {
    verifier: Address,
    identity: BytesN<32>,
    policy: Address,
}

/// `Setup` of the account contract.
#[contracttype]
struct AccountSetup {
    passkey: Signer,
    recovery_policy: Address,
    recovery: SocialRecoveryAccountParams,
    google: Signer,
    token: Address,
    limit_policy: Address,
    limit: SpendingLimitAccountParams,
}

#[contracttype]
enum Key {
    Parts,
    Name(Bytes),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub name: Bytes,
    pub account: Address,
}

#[contract]
pub struct Directory;

#[contractimpl]
impl Directory {
    pub fn __constructor(e: &Env, parts: Parts) {
        e.storage().instance().set(&Key::Parts, &parts);
    }

    pub fn parts(e: &Env) -> Parts {
        e.storage().instance().extend_ttl(60 * DAY, 90 * DAY);
        e.storage().instance().get(&Key::Parts).unwrap()
    }

    /// Opens an account. Anyone may open one, with any passkey: it holds nothing yet.
    pub fn open(
        e: &Env,
        name: Bytes,
        passkey: BytesN<65>,
        identity: BytesN<32>,
        daily_limit: i128,
        wait: u32,
    ) -> Entry {
        if !(3..=20).contains(&name.len()) || !name.iter().all(|c| matches!(c, b'a'..=b'z' | b'0'..=b'9' | b'-')) {
            panic_with_error!(e, DirectoryError::BadName);
        }
        if !(SHORTEST_WAIT..=LONGEST_WAIT).contains(&wait) {
            panic_with_error!(e, DirectoryError::BadWait);
        }
        let key = Key::Name(name.clone());
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, DirectoryError::NameTaken);
        }

        let parts = Self::parts(e);
        let deployer = |role: &[u8]| {
            let mut salt = Bytes::from_slice(e, role);
            salt.append(&name);
            e.deployer().with_current_contract(e.crypto().sha256(&salt))
        };
        let guardian = deployer(b"guardian/").deploy_contract(
            ContractExecutable::Wasm(parts.guardian_code),
            (GuardianSetup {
                verifier: parts.google_verifier.clone(),
                identity: identity.clone(),
                policy: parts.recovery_policy.clone(),
            },),
        );
        let account = deployer(b"account/").deploy_contract(
            ContractExecutable::Wasm(parts.account_code),
            (AccountSetup {
                passkey: Signer::External(parts.passkey_verifier, passkey.into()),
                recovery_policy: parts.recovery_policy,
                recovery: SocialRecoveryAccountParams {
                    guardians: vec![e, guardian.clone()],
                    threshold: 1,
                    delay_ledgers: wait,
                    expiry_ledgers: TIME_TO_FINISH,
                },
                google: Signer::External(parts.google_verifier, identity.clone().into()),
                token: parts.token,
                limit_policy: parts.limit_policy,
                limit: SpendingLimitAccountParams { spending_limit: daily_limit, period_ledgers: DAY },
            },),
        );

        let entry = Entry { account: account.clone(), guardian, identity, wait };
        e.storage().persistent().set(&key, &entry);
        e.storage().persistent().extend_ttl(&key, 60 * DAY, 90 * DAY);
        Opened { name, account }.publish(e);
        entry
    }

    pub fn find(e: &Env, name: Bytes) -> Option<Entry> {
        let key = Key::Name(name);
        let entry = e.storage().persistent().get(&key);
        if entry.is_some() {
            e.storage().persistent().extend_ttl(&key, 60 * DAY, 90 * DAY);
        }
        entry
    }
}
