//! Every reason to refuse a login token, each with its own error.
mod common;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use common::*;
use google_verifier::LoginError::{self, *};
use rsa::sha2::{Digest, Sha256};
use soroban_sdk::Bytes;

const ACTION: [u8; 32] = [42; 32];
const HEADER: &str = r#"{"alg":"RS256","kid":"test-key-1","typ":"JWT"}"#;

fn content(nonce: &[u8]) -> String {
    format!(
        r#"{{"iss":"https://accounts.google.com","azp":"{CLIENT_ID}","aud":"{CLIENT_ID}","sub":"{SUB}","nonce":"{}","iat":{NOW},"exp":{}}}"#,
        B64.encode(nonce),
        NOW + 3600
    )
}

fn check_for(w: &World, person: &[u8], token: &str) -> Result<(), LoginError> {
    let bytes = |b: &[u8]| Bytes::from_slice(&w.e, b);
    match w.verifier.try_verify(&bytes(&ACTION), &bytes(person), &bytes(token.as_bytes())) {
        Ok(ok) => {
            assert!(ok.unwrap());
            Ok(())
        }
        Err(err) => {
            let err = err.unwrap();
            let all = [
                BadToken,
                BadHeader,
                UnknownKey,
                BadSignature,
                BadContent,
                WrongIssuer,
                WrongApp,
                WrongTime,
                WrongAction,
                WrongPerson,
                BadIdentity,
            ];
            Err(*all.iter().find(|e| soroban_sdk::Error::from(**e) == err).unwrap_or_else(|| panic!("{err:?}")))
        }
    }
}

fn check(w: &World, token: &str) -> Result<(), LoginError> {
    let person = w.verifier.identity(&Bytes::from_slice(&w.e, SUB.as_bytes())).to_array();
    check_for(w, &person, token)
}

#[test]
fn a_good_login_passes() {
    let w = World::new();
    let good = content(&ACTION);
    assert_eq!(check(&w, &w.google.sign(HEADER, &good)), Ok(()));
    let no_typ = r#"{"alg":"RS256","kid":"test-key-1"}"#;
    assert_eq!(check(&w, &w.google.sign(no_typ, &good)), Ok(()));
    let extra = good.replace('}', r#","email_verified":true,"nbf":1800000000}"#);
    assert_eq!(check(&w, &w.google.sign(HEADER, &extra)), Ok(()));
    let no_azp = good.replace(&format!(r#""azp":"{CLIENT_ID}","#), "");
    assert_eq!(check(&w, &w.google.sign(HEADER, &no_azp)), Ok(()));
}

#[test]
fn headers() {
    let w = World::new();
    let good = content(&ACTION);
    for (header, want) in [
        (r#"{"alg":"none","kid":"test-key-1","typ":"JWT"}"#, BadHeader),
        (r#"{"alg":"HS256","kid":"test-key-1","typ":"JWT"}"#, BadHeader),
        (r#"{"alg":"RS256","typ":"JWT"}"#, BadHeader),
        (r#"{"alg":"RS256","kid":"test-key-1","typ":"at+jwt"}"#, BadHeader),
        (r#"{"alg":"RS256","kid":"test-key-1","typ":7}"#, BadHeader),
        (r#"{"alg":"RS256","kid":"test-key-1","jku":"https://evil.example"}"#, BadHeader),
        (r#"{"alg":"RS256","kid":"test-key-1","kid":"test-key-1"}"#, BadHeader),
        (r#"{"alg":"RS256","kid":"other","typ":"JWT"}"#, UnknownKey),
    ] {
        assert_eq!(check(&w, &w.google.sign(header, &good)), Err(want), "{header}");
    }
}

#[test]
fn contents() {
    let w = World::new();
    let good = content(&ACTION);
    let now = NOW.to_string();
    let swap = |from: &str, to: &str| {
        let changed = good.replacen(from, to, 1);
        assert_ne!(changed, good, "{from}");
        changed
    };
    let aud = format!(r#""aud":"{CLIENT_ID}""#);
    let azp = format!(r#""azp":"{CLIENT_ID}""#);
    let iat = format!(r#""iat":{now}"#);
    let exp = format!(r#""exp":{}"#, NOW + 3600);
    for (content, want) in [
        (swap("https://accounts.google.com", "https://accounts.google.com.evil.example"), WrongIssuer),
        (swap("https://accounts.google.com", "accounts.google.com"), WrongIssuer),
        (swap(&aud, r#""aud":"another-app""#), WrongApp),
        (swap(&aud, &format!(r#""other":"{CLIENT_ID}""#)), WrongApp),
        (swap(&azp, r#""azp":"another-app""#), WrongApp),
        (swap(&azp, r#""azp":5"#), WrongApp),
        (swap(&exp, &format!(r#""exp":{now}"#)), WrongTime),
        (swap(&exp, &format!(r#""exp":{}"#, NOW + 3601)), WrongTime),
        (swap(&exp, &format!(r#""exp":"{}""#, NOW + 3600)), WrongTime),
        (swap(&iat, &format!(r#""iat":{}"#, NOW + 301)), WrongTime),
        (swap(&iat, &format!(r#""iat":{}"#, NOW + 3601)), WrongTime),
        (swap(&iat, r#""x":1"#), WrongTime),
        (swap(&iat, &format!(r#"{iat},"nbf":{}"#, NOW + 301)), WrongTime),
        (swap(&iat, &format!(r#"{iat},"nbf":"now""#)), WrongTime),
        (swap(&iat, &format!(r#""nbf":{now},"iat":{}"#, NOW + 301)), WrongTime),
        (swap(r#""nonce""#, r#""nonces""#), WrongAction),
        (content(&[41; 32]), WrongAction),
        (swap(SUB, "1"), WrongPerson),
        (swap(SUB, ""), WrongPerson),
        (swap(&format!(r#""{SUB}""#), "true"), WrongPerson),
        (swap(&iat, &format!(r#"{iat},"sub":"{SUB}""#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":{{}}"#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":[]"#)), BadContent),
        (swap(&iat, &format!(r#" {iat}"#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":"\u0041""#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":"é""#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":-1"#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":01"#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":1.5"#)), BadContent),
        (swap(&iat, &format!(r#"{iat},"x":1234567890123456"#)), BadContent),
        (format!("{good} "), BadContent),
        (format!("{good}{good}"), BadContent),
        ("{}".into(), BadContent),
        ("[]".into(), BadContent),
    ] {
        assert_eq!(check(&w, &w.google.sign(HEADER, &content)), Err(want), "{content}");
    }
}

#[test]
fn tokens_and_signatures() {
    let w = World::new();
    let good = w.google.sign(HEADER, &content(&ACTION));
    let parts: Vec<&str> = good.split('.').collect();
    let signature = B64.decode(parts[2]).unwrap();
    let signed = |s: &[u8]| format!("{}.{}.{}", parts[0], parts[1], B64.encode(s));

    let mut flipped = signature.clone();
    flipped[255] ^= 1;
    assert_eq!(check(&w, &signed(&flipped)), Err(BadSignature));
    assert_eq!(check(&w, &signed(&[0; 256])), Err(BadSignature));
    assert_eq!(check(&w, &signed(&[255; 256])), Err(BadSignature));
    assert_eq!(check(&w, &signed(&signature[..255])), Err(BadSignature));
    assert_eq!(check(&w, &signed(&[&signature[..], &[0]].concat())), Err(BadSignature));
    assert_eq!(check(&w, &format!("{good}=")), Err(BadSignature));
    let changed = format!("{}.{}.{}", parts[0], B64.encode(content(&ACTION).replace(SUB, "1")), parts[2]);
    assert_eq!(check(&w, &changed), Err(BadSignature));
    assert_eq!(check(&w, &Google::new(9).sign(HEADER, &content(&ACTION))), Err(BadSignature));

    // The last character of a 256-byte signature has unused bits. Setting one spells the same signature differently.
    let last = good.as_bytes()[good.len() - 1];
    let other = (b'A'..=b'z').find(|c| c.is_ascii_alphanumeric() && *c == last + 1).unwrap_or(b'B');
    let respelled = format!("{}{}", &good[..good.len() - 1], other as char);
    assert_eq!(check(&w, &respelled), Err(BadSignature));

    assert_eq!(check(&w, ""), Err(BadToken));
    assert_eq!(check(&w, "LET ME IN!!!"), Err(BadToken));
    assert_eq!(check(&w, &format!("{}.{}", parts[0], parts[1])), Err(BadToken));
    assert_eq!(check(&w, &format!("{}.{}.", parts[0], parts[1])), Err(BadToken));
    assert_eq!(check(&w, &format!("{good}.x")), Err(BadToken));
    assert_eq!(check(&w, &"a".repeat(2049)), Err(BadToken));
}

#[test]
fn identities() {
    let w = World::new();
    let good = w.google.sign(HEADER, &content(&ACTION));
    assert_eq!(check_for(&w, &[1; 32], &good), Err(WrongPerson));
    assert_eq!(check_for(&w, &[1; 31], &good), Err(BadIdentity));

    // Not even an account made for the empty ID accepts a login without an ID.
    let nobody = w.verifier.identity(&Bytes::new(&w.e)).to_array();
    let empty = content(&ACTION).replace(SUB, "");
    assert_eq!(check_for(&w, &nobody, &w.google.sign(HEADER, &empty)), Err(WrongPerson));
}

/// Written out by hand, so a change that would lock everyone out can't go unnoticed.
#[test]
fn an_identity_is_the_hash_of_the_app_and_the_person() {
    let w = World::new();
    let mut all = b"letmein/google/v1".to_vec();
    all.extend([0, 0, 0, CLIENT_ID.len() as u8]);
    all.extend(CLIENT_ID.as_bytes());
    all.extend([0, 0, 0, SUB.len() as u8]);
    all.extend(SUB.as_bytes());
    let identity = w.verifier.identity(&Bytes::from_slice(&w.e, SUB.as_bytes()));
    assert_eq!(identity.to_array(), <[u8; 32]>::from(Sha256::digest(&all)));
}
