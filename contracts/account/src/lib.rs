//! A LetMeIn account: OpenZeppelin's smart account, opened with three rules.
//!
//! | Rule | Who | What |
//! | --- | --- | --- |
//! | `passkey` | the phone | everything |
//! | `recovery` | the Google guardian | a new phone, after a wait the old phone can cancel |
//! | `daily limit` | a Google login | transfers of one token, up to a limit |
#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl, contracttype,
    crypto::Hash,
    vec, Address, BytesN, Env, IntoVal, Map, String, Val, Vec,
};
use stellar_accounts::{
    policies::{social_recovery::SocialRecoveryAccountParams, spending_limit::SpendingLimitAccountParams},
    smart_account::{
        self, AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType, Signer, SmartAccount, SmartAccountError,
    },
};

/// Rule numbers, in the order the constructor adds them.
pub const PASSKEY_RULE: u32 = 0;
pub const RECOVERY_RULE: u32 = 1;
pub const DAILY_LIMIT_RULE: u32 = 2;

const DAY: u32 = 17280;

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Setup {
    pub passkey: Signer,
    pub recovery_policy: Address,
    pub recovery: SocialRecoveryAccountParams,
    pub google: Signer,
    pub token: Address,
    pub limit_policy: Address,
    pub limit: SpendingLimitAccountParams,
}

#[contract]
pub struct Account;

#[contractimpl]
impl Account {
    pub fn __constructor(e: &Env, setup: Setup) {
        let me = e.current_contract_address();
        let rule = |scope: ContextRuleType, name: &str, signers: Vec<Signer>, policies: Map<Address, Val>| {
            smart_account::add_context_rule(e, &scope, &String::from_str(e, name), None, &signers, &policies);
        };
        rule(ContextRuleType::Default, "passkey", vec![e, setup.passkey], Map::new(e));
        rule(
            ContextRuleType::CallContract(me),
            "recovery",
            vec![e],
            Map::from_array(e, [(setup.recovery_policy, setup.recovery.into_val(e))]),
        );
        rule(
            ContextRuleType::CallContract(setup.token),
            "daily limit",
            vec![e, setup.google],
            Map::from_array(e, [(setup.limit_policy, setup.limit.into_val(e))]),
        );
    }
}

#[contractimpl]
impl CustomAccountInterface for Account {
    type Error = SmartAccountError;
    type Signature = AuthPayload;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signatures: AuthPayload,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        e.storage().instance().extend_ttl(60 * DAY, 90 * DAY);
        smart_account::do_check_auth(&e, &signature_payload, &signatures, &auth_contexts)
    }
}

#[contractimpl(contracttrait)]
impl SmartAccount for Account {}
