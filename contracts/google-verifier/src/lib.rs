//! Checks a Google login inside a contract.
//!
//! It is a verifier for OpenZeppelin smart accounts: a "signature" here is a Google login token whose `nonce` is the
//! hash of the action being approved. Google signs the token, so the token approves that one action and nothing else.
#![no_std]

mod rsa;
mod token;

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env,
    Vec,
};
use stellar_accounts::verifiers::{utils::base64_url_encode, Verifier};
use token::Fields;

const MAX_TOKEN: usize = 2048;
const ISSUER: &[u8] = b"https://accounts.google.com";
/// Google's clock may be ahead of the ledger's, which is set when the ledger closes.
const CLOCK_SKEW: u64 = 300;
const MAX_LIFETIME: u64 = 3600;
const DAY: u32 = 17280;
const IDENTITY_TAG: &[u8] = b"letmein/google/v1";

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LoginError {
    /// The token is not three base64url parts, or is too long.
    BadToken = 1,
    /// The header is not exactly RS256 with a key name.
    BadHeader = 2,
    /// Google's key with this name is not in the registry, or not active.
    UnknownKey = 3,
    /// Google did not sign this token.
    BadSignature = 4,
    /// The token's content can't be read in exactly one way.
    BadContent = 5,
    /// The token was not issued by Google.
    WrongIssuer = 6,
    /// The token was made for a different app.
    WrongApp = 7,
    /// The token has expired, or is not valid yet.
    WrongTime = 8,
    /// The token approves a different action.
    WrongAction = 9,
    /// The token belongs to a different Google account.
    WrongPerson = 10,
    /// The identity is not 32 bytes long.
    BadIdentity = 11,
}

#[contracttype]
enum Key {
    Registry,
    ClientId,
}

/// What this contract needs from the registry of Google's public keys.
#[contractclient(name = "KeysClient")]
pub trait Keys {
    fn active_key(e: Env, kid: Bytes) -> Option<BytesN<256>>;
}

#[contract]
pub struct GoogleVerifier;

#[contractimpl]
impl GoogleVerifier {
    /// `client_id` is the app's Google client ID. Neither value can change later.
    pub fn __constructor(e: &Env, registry: Address, client_id: Bytes) {
        e.storage().instance().set(&Key::Registry, &registry);
        e.storage().instance().set(&Key::ClientId, &client_id);
    }

    /// The identity a Google account ID (`sub`) has in this app. An account stores this hash instead of the ID.
    pub fn identity(e: &Env, sub: Bytes) -> BytesN<32> {
        let client_id: Bytes = e.storage().instance().get(&Key::ClientId).unwrap();
        identity(e, &client_id, &sub)
    }
}

#[contractimpl]
impl Verifier for GoogleVerifier {
    type KeyData = Bytes;
    type SigData = Bytes;

    /// `hash` is the action, `key_data` the 32-byte identity, `sig_data` the login token as Google sent it.
    fn verify(e: &Env, hash: Bytes, key_data: Bytes, sig_data: Bytes) -> bool {
        e.storage().instance().extend_ttl(60 * DAY, 90 * DAY);
        check(e, &hash, &key_data, &sig_data).unwrap_or_else(|err| panic_with_error!(e, err));
        true
    }

    fn canonicalize_key(e: &Env, key_data: Bytes) -> Bytes {
        if key_data.len() != 32 {
            panic_with_error!(e, LoginError::BadIdentity);
        }
        key_data
    }

    fn batch_canonicalize_key(e: &Env, key_data: Vec<Bytes>) -> Vec<Bytes> {
        Vec::from_iter(e, key_data.iter().map(|k| Self::canonicalize_key(e, k)))
    }
}

/// Every part is length-prefixed, so no two different inputs hash the same bytes.
fn identity(e: &Env, client_id: &Bytes, sub: &Bytes) -> BytesN<32> {
    let mut all = Bytes::from_slice(e, IDENTITY_TAG);
    for part in [client_id, sub] {
        all.extend_from_array(&part.len().to_be_bytes());
        all.append(part);
    }
    e.crypto().sha256(&all).to_bytes()
}

fn check(e: &Env, action: &Bytes, person: &Bytes, login: &Bytes) -> Result<(), LoginError> {
    use LoginError::*;

    if person.len() != 32 {
        return Err(BadIdentity);
    }
    if login.len() as usize > MAX_TOKEN {
        return Err(BadToken);
    }
    let buffer = login.to_buffer::<MAX_TOKEN>();
    let [header, content, signature] = token::split(buffer.as_slice()).ok_or(BadToken)?;

    // The header names the key. Any field beyond these three is refused, which rules out tricks that bring a key along.
    let mut space = [0u8; 512];
    let head = token::decode(header, &mut space).and_then(Fields::read).ok_or(BadHeader)?;
    let kid = head.text(b"kid").ok_or(BadHeader)?;
    let is_jwt = head.get(b"typ").is_none() || head.text(b"typ") == Some(b"JWT");
    if head.text(b"alg") != Some(b"RS256") || !is_jwt || !head.only(&[b"alg", b"kid", b"typ"]) {
        return Err(BadHeader);
    }

    let registry: Address = e.storage().instance().get(&Key::Registry).unwrap();
    let modulus = KeysClient::new(e, &registry).active_key(&Bytes::from_slice(e, kid)).ok_or(UnknownKey)?;

    let mut space = [0u8; 256];
    let signature: &[u8; 256] =
        token::decode(signature, &mut space).and_then(|s| s.try_into().ok()).ok_or(BadSignature)?;
    let signed = login.slice(..(header.len() + 1 + content.len()) as u32);
    if !rsa::verify(&modulus.to_array(), &e.crypto().sha256(&signed).to_array(), signature) {
        return Err(BadSignature);
    }

    let mut space = [0u8; MAX_TOKEN];
    let claims = token::decode(content, &mut space).and_then(Fields::read).ok_or(BadContent)?;

    if claims.text(b"iss") != Some(ISSUER) {
        return Err(WrongIssuer);
    }
    let client_id: Bytes = e.storage().instance().get(&Key::ClientId).unwrap();
    let ours = |v: Option<&[u8]>| v.is_some_and(|v| Bytes::from_slice(e, v) == client_id);
    if !ours(claims.text(b"aud")) || (claims.get(b"azp").is_some() && !ours(claims.text(b"azp"))) {
        return Err(WrongApp);
    }

    let now = e.ledger().timestamp();
    let (issued, expires) = (claims.number(b"iat").ok_or(WrongTime)?, claims.number(b"exp").ok_or(WrongTime)?);
    let starts = match claims.get(b"nbf") {
        None => issued,
        Some(_) => claims.number(b"nbf").ok_or(WrongTime)?,
    };
    let lifetime = expires.checked_sub(issued).ok_or(WrongTime)?;
    if expires <= now || issued > now + CLOCK_SKEW || starts > now + CLOCK_SKEW || lifetime > MAX_LIFETIME {
        return Err(WrongTime);
    }

    let action: BytesN<32> = action.clone().try_into().map_err(|_| WrongAction)?;
    let mut nonce = [0u8; 43];
    base64_url_encode(&mut nonce, &action.to_array());
    if claims.text(b"nonce") != Some(&nonce) {
        return Err(WrongAction);
    }

    let sub = claims.text(b"sub").filter(|s| !s.is_empty()).ok_or(WrongPerson)?;
    if Bytes::from(identity(e, &client_id, &Bytes::from_slice(e, sub))) != *person {
        return Err(WrongPerson);
    }
    Ok(())
}
