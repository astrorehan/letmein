//! A test network with every contract, a phone, a fake Google and USDC.
#![allow(dead_code)]

use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use google_guardian::GoogleGuardian;
use google_keys::{GoogleKeys, GoogleKeysClient};
use google_verifier::{GoogleVerifier, GoogleVerifierClient};
use letmein_account::{Account, AccountClient, Setup, DAILY_LIMIT_RULE, PASSKEY_RULE, RECOVERY_RULE};
use oz_social_recovery_policy::{SocialRecoveryPolicyContract, SocialRecoveryPolicyContractClient};
use oz_spending_limit_policy::SpendingLimitPolicyContract;
use oz_webauthn_verifier::WebauthnVerifierContract;
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use rand_chacha::{rand_core::SeedableRng, ChaCha20Rng};
use rsa::{
    pkcs1v15, sha2::Sha256, signature::SignatureEncoding, signature::Signer as _, traits::PublicKeyParts, RsaPrivateKey,
};
use soroban_sdk::{
    auth::{Context, ContractContext},
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        Hash as XdrHash, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs, Limits, ScVal,
        SorobanAddressCredentials, SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation,
        SorobanCredentials, ToXdr, VecM, WriteXdr,
    },
    Address, Bytes, BytesN, Env, IntoVal, Map, String as SorobanString, Symbol, TryFromVal, Val,
};
use stellar_accounts::{
    policies::{
        social_recovery::{SocialRecoveryAccountParams, RECOVERED_RULE_NAME},
        spending_limit::SpendingLimitAccountParams,
    },
    smart_account::{AuthDigestPreimage, AuthPayload, ContextRuleType, Signer},
    verifiers::webauthn::WebAuthnSigData,
};

pub const CLIENT_ID: &str = "letmein-test.apps.googleusercontent.com";
pub const KID: &str = "test-key-1";
pub const SUB: &str = "109876543210987654321";
pub const NOW: u64 = 1_800_000_000;
pub const USDC: i128 = 10_000_000;
pub const DELAY: u32 = 1_000;
pub const EXPIRY: u32 = 5_000;
pub const DAY: u32 = 17_280;

pub fn scval<T: IntoVal<Env, Val>>(e: &Env, v: T) -> ScVal {
    ScVal::try_from_val(e, &v.into_val(e)).unwrap()
}

/// Turns the hash of an action into a proof.
pub type Sign<'a> = &'a dyn Fn([u8; 32]) -> Bytes;

/// A Google that signs whatever the test asks for.
pub struct Google(pkcs1v15::SigningKey<Sha256>, [u8; 256]);

impl Google {
    pub fn new(seed: u8) -> Self {
        let key = RsaPrivateKey::new(&mut ChaCha20Rng::from_seed([seed; 32]), 2048).unwrap();
        let modulus = key.n().to_bytes_be().try_into().unwrap();
        Google(pkcs1v15::SigningKey::new(key), modulus)
    }

    pub fn sign(&self, header: &str, content: &str) -> String {
        let signed = format!("{}.{}", B64.encode(header), B64.encode(content));
        let signature = self.0.sign(signed.as_bytes()).to_vec();
        format!("{signed}.{}", B64.encode(signature))
    }

    pub fn modulus(&self, e: &Env) -> BytesN<256> {
        BytesN::from_array(e, &self.1)
    }

    pub fn login(&self, sub: &str, action: &[u8; 32], now: u64) -> String {
        self.login_with(KID, sub, action, now)
    }

    /// A login signed with the key called `kid`.
    pub fn login_with(&self, kid: &str, sub: &str, action: &[u8; 32], now: u64) -> String {
        self.sign(
            &format!(r#"{{"alg":"RS256","kid":"{kid}","typ":"JWT"}}"#),
            &format!(
                r#"{{"iss":"https://accounts.google.com","azp":"{CLIENT_ID}","aud":"{CLIENT_ID}","sub":"{sub}","at_hash":"x","nonce":"{}","iat":{now},"exp":{}}}"#,
                B64.encode(action),
                now + 3600
            ),
        )
    }
}

/// A phone: a passkey, signing the way a browser does.
pub struct Phone(SigningKey);

impl Phone {
    pub fn new(seed: u8) -> Self {
        Phone(SigningKey::from_slice(&[seed; 32]).unwrap())
    }

    pub fn key(&self) -> [u8; 65] {
        self.0.verifying_key().to_encoded_point(false).as_bytes().try_into().unwrap()
    }

    pub fn signer(&self, w: &World) -> Signer {
        Signer::External(w.webauthn.clone(), Bytes::from_array(&w.e, &self.key()))
    }

    pub fn sign(&self, e: &Env, digest: &[u8; 32]) -> Bytes {
        let client = format!(
            r#"{{"type":"webauthn.get","challenge":"{}","origin":"https://letmein.example","crossOrigin":false}}"#,
            B64.encode(digest)
        );
        let client = Bytes::from_slice(e, client.as_bytes());
        let mut auth = [7u8; 37];
        auth[32] = 0x05; // user present and verified
        let auth = Bytes::from_array(e, &auth);
        let mut message = auth.clone();
        message.append(&e.crypto().sha256(&client).to_bytes().into());
        let hash = e.crypto().sha256(&message).to_array();
        let signature: Signature = self.0.sign_prehash(&hash).unwrap();
        let signature = signature.normalize_s().unwrap_or(signature);
        let bytes: [u8; 64] = signature.to_bytes().into();
        WebAuthnSigData { signature: BytesN::from_array(e, &bytes), authenticator_data: auth, client_data: client }
            .to_xdr(e)
    }
}

pub fn call(contract: &Address, name: &str, args: Vec<ScVal>) -> SorobanAuthorizedInvocation {
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: contract.into(),
            function_name: name.try_into().unwrap(),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: VecM::default(),
    }
}

pub struct World {
    pub e: Env,
    pub google: Google,
    /// Two machines that ask Google for its keys, and whoever can take a key away.
    pub posters: [Address; 2],
    pub warden: Address,
    pub keys: GoogleKeysClient<'static>,
    pub verifier: GoogleVerifierClient<'static>,
    pub webauthn: Address,
    pub recovery: SocialRecoveryPolicyContractClient<'static>,
    pub usdc: TokenClient<'static>,
    pub limit_policy: Address,
    pub guardian: Address,
    pub account: AccountClient<'static>,
    pub shop: Address,
    pub thief: Address,
    nonce: std::cell::Cell<i64>,
}

/// Installs a contract: the Rust code, or with `LETMEIN_WASM=1` the file `stellar contract build` made, which is what
/// runs on Stellar.
macro_rules! install {
    ($e:expr, $contract:expr, $file:literal, $args:expr $(,)?) => {
        install!($e, &Address::generate(&$e), $contract, $file, $args)
    };
    // The same, at an address that was chosen before.
    ($e:expr, $at:expr, $contract:expr, $file:literal, $args:expr $(,)?) => {
        if from_wasm() {
            $e.register_at($at, wasm($file).as_slice(), $args)
        } else {
            $e.register_at($at, $contract, $args)
        }
    };
}

/// The file `stellar contract build` made for a contract.
pub fn wasm(file: &str) -> Vec<u8> {
    let path = format!("{}/../../target/wasm32v1-none/release/{file}.wasm", env!("CARGO_MANIFEST_DIR"));
    std::fs::read(path).expect("run `stellar contract build` first")
}

pub fn from_wasm() -> bool {
    std::env::var("LETMEIN_WASM").is_ok()
}

impl World {
    /// Ada's account: 50 USDC, 5 USDC a day with Google, her Google account as the spare key.
    pub fn new() -> Self {
        let e = Env::default();
        e.cost_estimate().budget().reset_unlimited();
        e.ledger().with_mut(|l| {
            l.timestamp = NOW;
            l.sequence_number = 1_000;
            l.protocol_version = 30;
            l.min_persistent_entry_ttl = 100_000;
            l.min_temp_entry_ttl = 100_000;
            l.max_entry_ttl = 3_110_400;
        });
        let google = Google::new(1);
        let posters = [Address::generate(&e), Address::generate(&e)];
        let warden = Address::generate(&e);
        let roles = (vec![&e, posters[0].clone(), posters[1].clone()], &warden, 0u64);
        let keys = GoogleKeysClient::new(&e, &install!(e, GoogleKeys, "google_keys", roles));
        let client_id = Bytes::from_slice(&e, CLIENT_ID.as_bytes());
        let verifier =
            GoogleVerifierClient::new(&e, &install!(e, GoogleVerifier, "google_verifier", (&keys.address, client_id)));
        let webauthn = install!(e, WebauthnVerifierContract, "oz_webauthn_verifier", ());
        let recovery = SocialRecoveryPolicyContractClient::new(
            &e,
            &install!(e, SocialRecoveryPolicyContract, "oz_social_recovery_policy", ()),
        );
        let limit_policy = install!(e, SpendingLimitPolicyContract, "oz_spending_limit_policy", ());

        e.mock_all_auths();
        for poster in &posters {
            keys.post(poster, &Bytes::from_slice(&e, KID.as_bytes()), &google.modulus(&e));
        }
        let usdc = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();

        let identity = verifier.identity(&Bytes::from_slice(&e, SUB.as_bytes()));
        let account = Address::generate(&e);
        let guardian = install!(
            e,
            GoogleGuardian,
            "google_guardian",
            (google_guardian::Setup {
                verifier: verifier.address.clone(),
                identity: identity.clone(),
                policy: recovery.address.clone(),
                account: account.clone(),
                wait: DELAY,
            },),
        );
        let setup = Setup {
            passkey: Signer::External(webauthn.clone(), Bytes::from_array(&e, &Phone::new(1).key())),
            recovery_policy: recovery.address.clone(),
            recovery: SocialRecoveryAccountParams {
                guardians: vec![&e, guardian.clone()],
                threshold: 1,
                delay_ledgers: DELAY,
                expiry_ledgers: EXPIRY,
            },
            google: Signer::External(verifier.address.clone(), identity.into()),
            token: usdc.clone(),
            limit_policy: limit_policy.clone(),
            limit: SpendingLimitAccountParams { spending_limit: 5 * USDC, period_ledgers: DAY },
        };
        let account = AccountClient::new(&e, &install!(e, &account, Account, "letmein_account", (setup,)));
        StellarAssetClient::new(&e, &usdc).mint(&account.address, &(50 * USDC));
        e.set_auths(&[]);

        World {
            google,
            posters,
            warden,
            keys,
            verifier,
            webauthn,
            recovery,
            usdc: TokenClient::new(&e, &usdc),
            limit_policy,
            guardian,
            account,
            shop: Address::generate(&e),
            thief: Address::generate(&e),
            nonce: std::cell::Cell::new(1),
            e,
        }
    }

    pub fn wait(&self, ledgers: u32) {
        self.e.ledger().with_mut(|l| {
            l.sequence_number += ledgers;
            l.timestamp += ledgers as u64 * 5;
        });
    }

    pub fn time(&self) -> u64 {
        self.e.ledger().timestamp()
    }

    pub fn balance(&self) -> i128 {
        self.usdc.balance(&self.account.address)
    }

    /// What Stellar hashes when `root` is approved with this nonce.
    fn payload(&self, nonce: i64, expires: u32, root: &SorobanAuthorizedInvocation) -> [u8; 32] {
        let preimage = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
            network_id: XdrHash(self.e.ledger().get().network_id),
            nonce,
            signature_expiration_ledger: expires,
            invocation: root.clone(),
        });
        let xdr = preimage.to_xdr(Limits::none()).unwrap();
        self.e.crypto().sha256(&Bytes::from_slice(&self.e, &xdr)).to_array()
    }

    fn entry(
        &self,
        who: &Address,
        root: SorobanAuthorizedInvocation,
        sign: impl FnOnce([u8; 32]) -> ScVal,
    ) -> SorobanAuthorizationEntry {
        let nonce = self.nonce.replace(self.nonce.get() + 1);
        let expires = self.e.ledger().sequence() + 100;
        let signature = sign(self.payload(nonce, expires, &root));
        SorobanAuthorizationEntry {
            credentials: SorobanCredentials::Address(SorobanAddressCredentials {
                address: who.into(),
                nonce,
                signature_expiration_ledger: expires,
                signature,
            }),
            root_invocation: root,
        }
    }

    /// The account approves `root` under `rule`, with the given signer. `None` means nobody signs.
    pub fn approve_as_account(
        &self,
        rule: u32,
        root: SorobanAuthorizedInvocation,
        signer: Option<(Signer, Sign)>,
    ) -> SorobanAuthorizationEntry {
        let e = &self.e;
        self.entry(&self.account.address, root, |payload| {
            let context_rule_ids = vec![e, rule];
            let digest = AuthDigestPreimage {
                account: self.account.address.clone(),
                signature_payload: BytesN::from_array(e, &payload),
                context_rule_ids: context_rule_ids.clone(),
            }
            .digest(e)
            .to_array();
            let mut signers = Map::new(e);
            if let Some((signer, sign)) = signer {
                signers.set(signer, sign(digest));
            }
            scval(e, AuthPayload { signers, context_rule_ids })
        })
    }

    pub fn google_signer(&self, sub: &str) -> Signer {
        let id = self.verifier.identity(&Bytes::from_slice(&self.e, sub.as_bytes()));
        Signer::External(self.verifier.address.clone(), id.into())
    }

    fn transfer_call(&self, to: &Address, amount: i128) -> SorobanAuthorizedInvocation {
        let e = &self.e;
        call(&self.usdc.address, "transfer", std::vec![scval(e, &self.account.address), scval(e, to), scval(e, amount)])
    }

    pub fn pay_with_phone(&self, phone: &Phone, rule: u32, to: &Address, amount: i128) -> bool {
        let entry = self.approve_as_account(
            rule,
            self.transfer_call(to, amount),
            Some((phone.signer(self), &|digest| phone.sign(&self.e, &digest))),
        );
        self.e.set_auths(&[entry]);
        self.usdc.try_transfer(&self.account.address, to, &amount).is_ok()
    }

    /// `login` turns the hash of the payment into a Google login token.
    pub fn pay_with_google(&self, to: &Address, amount: i128, login: impl Fn([u8; 32]) -> String) -> bool {
        self.pay_with_google_as(DAILY_LIMIT_RULE, to, amount, login)
    }

    pub fn pay_with_google_as(
        &self,
        rule: u32,
        to: &Address,
        amount: i128,
        login: impl Fn([u8; 32]) -> String,
    ) -> bool {
        let entry = self.approve_as_account(
            rule,
            self.transfer_call(to, amount),
            Some((self.google_signer(SUB), &|digest| Bytes::from_slice(&self.e, login(digest).as_bytes()))),
        );
        self.e.set_auths(&[entry]);
        self.usdc.try_transfer(&self.account.address, to, &amount).is_ok()
    }

    /// Signs in with Google on a new phone and asks for the account.
    pub fn ask_for_account(&self, phone: &Phone, login: impl Fn([u8; 32]) -> String) -> bool {
        let e = &self.e;
        let epoch = self.recovery.get_epoch(&RECOVERY_RULE, &self.account.address);
        let signers = vec![e, phone.signer(self)];
        let root = call(
            &self.recovery.address,
            "approve",
            std::vec![
                scval(e, &self.guardian),
                scval(e, epoch),
                scval(e, &signers),
                scval(e, RECOVERY_RULE),
                scval(e, &self.account.address),
            ],
        );
        let entry =
            self.entry(&self.guardian, root, |payload| scval(e, Bytes::from_slice(e, login(payload).as_bytes())));
        e.set_auths(&[entry]);
        self.recovery.try_approve(&self.guardian, &epoch, &signers, &RECOVERY_RULE, &self.account.address).is_ok()
    }

    /// Tries to let `spender` pull money later, which would go around the daily limit.
    pub fn allow_with_google(&self, spender: &Address, login: impl Fn([u8; 32]) -> String) -> bool {
        let e = &self.e;
        let (from, amount, until) = (&self.account.address, USDC, e.ledger().sequence() + 100);
        let args = std::vec![scval(e, from), scval(e, spender), scval(e, amount), scval(e, until)];
        let entry = self.approve_as_account(
            DAILY_LIMIT_RULE,
            call(&self.usdc.address, "approve", args),
            Some((self.google_signer(SUB), &|digest| Bytes::from_slice(e, login(digest).as_bytes()))),
        );
        e.set_auths(&[entry]);
        self.usdc.try_approve(from, spender, &amount, &until).is_ok()
    }

    /// Asks the guardian directly whether it approves some calls about `account`, with a login made for exactly those.
    pub fn guardian_agrees(&self, calls: &[(&Address, &str)], account: &Address) -> bool {
        let e = &self.e;
        let payload = BytesN::from_array(e, &[7; 32]);
        let login = Bytes::from_slice(e, self.google.login(SUB, &[7; 32], self.time()).as_bytes());
        let mut contexts = vec![e];
        for (contract, name) in calls {
            contexts.push_back(Context::Contract(ContractContext {
                contract: (*contract).clone(),
                fn_name: Symbol::new(e, name),
                args: vec![
                    e,
                    self.guardian.into_val(e),
                    0u32.into_val(e),
                    vec![e, Phone::new(2).signer(self)].into_val(e),
                    RECOVERY_RULE.into_val(e),
                    account.into_val(e),
                ],
            }));
        }
        e.try_invoke_contract_check_auth::<google_guardian::GuardianError>(
            &self.guardian,
            &payload,
            login.into_val(e),
            &contexts,
        )
        .is_ok()
    }

    /// Finishes a recovery. Nobody signs: the policy checks the wait. Returns the new phone's rule.
    pub fn finish(&self, phone: &Phone) -> Option<u32> {
        let e = &self.e;
        let name = SorobanString::from_str(e, RECOVERED_RULE_NAME);
        let signers = vec![e, phone.signer(self)];
        let none: Map<Address, Val> = Map::new(e);
        let root = call(
            &self.account.address,
            "add_context_rule",
            std::vec![
                scval(e, ContextRuleType::Default),
                scval(e, &name),
                ScVal::Void,
                scval(e, &signers),
                scval(e, none.clone()),
            ],
        );
        e.set_auths(&[self.approve_as_account(RECOVERY_RULE, root, None)]);
        self.account
            .try_add_context_rule(&ContextRuleType::Default, &name, &None, &signers, &none)
            .ok()
            .map(|rule| rule.unwrap().id)
    }

    /// The phone stops every recovery that is waiting.
    pub fn cancel(&self, phone: &Phone) -> bool {
        let e = &self.e;
        let root =
            call(&self.recovery.address, "cancel", std::vec![scval(e, RECOVERY_RULE), scval(e, &self.account.address)]);
        let entry =
            self.approve_as_account(PASSKEY_RULE, root, Some((phone.signer(self), &|digest| phone.sign(e, &digest))));
        e.set_auths(&[entry]);
        self.recovery.try_cancel(&RECOVERY_RULE, &self.account.address).is_ok()
    }

    /// A phone removes a rule, such as the lost phone's.
    pub fn remove_rule(&self, phone: &Phone, with: u32, rule: u32) -> bool {
        let root = call(&self.account.address, "remove_context_rule", std::vec![scval(&self.e, rule)]);
        let entry =
            self.approve_as_account(with, root, Some((phone.signer(self), &|digest| phone.sign(&self.e, &digest))));
        self.e.set_auths(&[entry]);
        self.account.try_remove_context_rule(&rule).is_ok()
    }

    pub fn revoke_google_key(&self) {
        self.e.mock_all_auths();
        self.keys.revoke(&Bytes::from_slice(&self.e, KID.as_bytes()));
        self.e.set_auths(&[]);
    }
}
