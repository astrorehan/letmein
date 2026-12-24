//! The spare key: a guardian that approves with a Google login.
//!
//! OpenZeppelin's recovery policy lets guardians, which are addresses, propose a new owner for an account. This contract
//! is such an address. It has no key of its own. It agrees only when Google signed a login for exactly this approval.
#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec,
};
use stellar_accounts::verifiers::VerifierClient;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum GuardianError {
    /// A guardian only approves recoveries and takes approvals back.
    NotARecovery = 1,
    /// The Google login does not match.
    LoginRefused = 2,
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
}

#[contracttype]
enum Key {
    Setup,
}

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
        for context in contexts.iter() {
            let Context::Contract(call) = context else { return Err(GuardianError::NotARecovery) };
            let known = [Symbol::new(&e, "approve"), Symbol::new(&e, "revoke_approval")];
            if call.contract != setup.policy || !known.contains(&call.fn_name) {
                return Err(GuardianError::NotARecovery);
            }
        }
        // The login's nonce has to be this payload, so it approves this one call and Stellar never accepts it twice.
        let action: Bytes = signature_payload.to_bytes().into();
        let person: Bytes = setup.identity.into();
        if !VerifierClient::new(&e, &setup.verifier).verify(&action, &person.into_val(&e), &login.into_val(&e)) {
            return Err(GuardianError::LoginRefused);
        }
        Ok(())
    }
}
