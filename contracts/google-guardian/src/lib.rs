//! The spare key: a guardian that approves with a Google login.
//!
//! OpenZeppelin's recovery policy lets guardians, which are addresses, propose a new owner for an account. This contract
//! is such an address. It has no key of its own. It agrees only when Google signed a login for exactly this approval.
//!
//! When the owner turns a request down, the next one has to wait. So a thief with the Google account can't ask again
//! and again until the owner misses one.
#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    Address, Bytes, BytesN, Env, IntoVal, Symbol, TryFromVal, Vec,
};
use stellar_accounts::verifiers::VerifierClient;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum GuardianError {
    /// A guardian only approves recoveries of its own account.
    NotARecovery = 1,
    /// The Google login does not match.
    LoginRefused = 2,
    /// The last request ended not long ago. See `asks_from`.
    TooSoon = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Setup {
    /// The contract that checks Google logins.
    pub verifier: Address,
    /// The hashed Google account this guardian answers to.
    pub identity: BytesN<32>,
    /// The recovery policy, the only contract this guardian speaks to.
    pub policy: Address,
    /// The account this guardian is the spare key of.
    pub account: Address,
    /// Ledgers between asking for the account and getting it.
    pub wait: u32,
}

/// The last request this guardian approved.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
struct Asked {
    /// The policy counts one further whenever requests are cancelled or one is finished.
    epoch: u32,
    ledger: u32,
}

#[contracttype]
enum Key {
    Setup,
    Asked,
}

const DAY: u32 = 17280;

#[contract]
pub struct GoogleGuardian;

#[contractimpl]
impl GoogleGuardian {
    pub fn __constructor(e: &Env, setup: Setup) {
        e.storage().instance().set(&Key::Setup, &setup);
    }

    pub fn setup(e: &Env) -> Setup {
        e.storage().instance().get(&Key::Setup).unwrap()
    }

    /// The first ledger in which a request can be made in this epoch of the recovery policy. The policy's epoch goes up
    /// when a request is cancelled or finished, and the next one has to wait until two waits after the last was made.
    /// The owner could have cancelled at the very end of the first, so there is at least one quiet wait after a "no".
    ///
    /// While the epoch is the same there is no pause, so the owner's new phone can ask even if a thief asked first.
    /// One "no" ends all of those requests.
    pub fn asks_from(e: &Env, epoch: u32) -> u32 {
        let asked: Option<Asked> = e.storage().instance().get(&Key::Asked);
        match asked {
            Some(a) if a.epoch != epoch => a.ledger.saturating_add(Self::setup(e).wait.saturating_mul(2)),
            _ => 0,
        }
    }
}

#[contractimpl]
impl CustomAccountInterface for GoogleGuardian {
    type Error = GuardianError;
    /// The login token, as Google sent it.
    type Signature = Bytes;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        login: Bytes,
        contexts: Vec<Context>,
    ) -> Result<(), GuardianError> {
        let setup = Self::setup(&e);
        let epoch = epoch_of(&e, &setup, &contexts).ok_or(GuardianError::NotARecovery)?;
        let ledger = e.ledger().sequence();
        if ledger < Self::asks_from(&e, epoch) {
            return Err(GuardianError::TooSoon);
        }
        // The login's nonce has to be this payload, so it approves this one call and Stellar never accepts it twice.
        let action: Bytes = signature_payload.to_bytes().into();
        let person: Bytes = setup.identity.into();
        if !VerifierClient::new(&e, &setup.verifier).verify(&action, &person.into_val(&e), &login.into_val(&e)) {
            return Err(GuardianError::LoginRefused);
        }
        e.storage().instance().set(&Key::Asked, &Asked { epoch, ledger });
        e.storage().instance().extend_ttl(60 * DAY, 90 * DAY);
        Ok(())
    }
}

/// The epoch of the one thing a guardian agrees to: `approve(guardian, epoch, signers, rule, account)` on its policy,
/// for its own account. The policy itself refuses an epoch that isn't the current one.
fn epoch_of(e: &Env, setup: &Setup, contexts: &Vec<Context>) -> Option<u32> {
    let Some(Context::Contract(call)) = contexts.first().filter(|_| contexts.len() == 1) else { return None };
    let account = Address::try_from_val(e, &call.args.get(4)?).ok()?;
    let fits = call.contract == setup.policy && call.fn_name == Symbol::new(e, "approve") && account == setup.account;
    u32::try_from_val(e, &call.args.get(1)?).ok().filter(|_| fits)
}
