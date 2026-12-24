//! The token reader against serde_json, and the RSA check against Wycheproof.
use crate::{
    rsa,
    token::{decode, Fields, Value},
};
use num_bigint::BigUint;
use proptest::prelude::*;
use serde_json::Value as Json;
use soroban_sdk::{Bytes, Env};
use std::{string::String, vec, vec::Vec};

/// Whatever our reader accepts, a standard parser reads the same way.
fn agrees(text: &str) {
    let Some(ours) = Fields::read(text.as_bytes()) else { return };
    let theirs: Json = serde_json::from_str(text).unwrap_or_else(|e| panic!("{text}: {e}"));
    for (name, value) in theirs.as_object().unwrap() {
        let same = match (ours.get(name.as_bytes()).unwrap(), value) {
            (Value::Text(a), Json::String(b)) => a == b.as_bytes(),
            (Value::Number(a), Json::Number(b)) => b.as_u64() == Some(a),
            (Value::Other, Json::Bool(_) | Json::Null) => true,
            _ => false,
        };
        assert!(same, "{text}: {name}");
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200_000))]

    #[test]
    fn reads_json_like_everyone_else(pieces in prop::collection::vec(prop::sample::select(vec![
        "{", "}", "{\"a\":", "\"a\"", "\"b\"", "\"", ":", ",", ",\"b\":", "1", "0", "01", "-1", "true", "null", "\\", " ", "[", "]", "é", "x",
    ]), 0..12)) {
        agrees(&pieces.concat());
        agrees(&std::format!("{{\"a\":{}}}", pieces.concat()));
    }

    #[test]
    fn base64_has_one_spelling(text in "[A-Za-z0-9_-]{0,24}") {
        let mut space = [0u8; 32];
        if let Some(bytes) = decode(text.as_bytes(), &mut space) {
            prop_assert_eq!(encode(bytes), text);
        }
    }

    #[test]
    fn base64_reads_back(bytes in prop::collection::vec(any::<u8>(), 0..24)) {
        let mut space = [0u8; 32];
        prop_assert_eq!(decode(encode(&bytes).as_bytes(), &mut space), Some(&bytes[..]));
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(20_000))]

    /// a * b / 2^2048 mod n against num-bigint. Large moduli are favoured, because they overflow the most.
    #[test]
    fn multiplies_like_num_bigint(
        mut n in prop::collection::vec(any::<u8>(), 256),
        a in prop::collection::vec(any::<u8>(), 256),
        b in prop::collection::vec(any::<u8>(), 256),
        large in any::<bool>(),
    ) {
        n[0] |= if large { 0xff } else { 0x80 };
        n[255] |= 1;
        let big = |bytes: &[u8]| BigUint::from_bytes_be(bytes);
        let number = |x: &BigUint| {
            let bytes = x.to_bytes_be();
            let mut all = [0u8; 256];
            all[256 - bytes.len()..].copy_from_slice(&bytes);
            rsa::load(&all)
        };
        let n: BigUint = big(&n);
        let (a, b): (BigUint, BigUint) = (big(&a) % &n, big(&b) % &n);
        let r: BigUint = BigUint::from(1u8) << 2048u32;
        let want: BigUint = &a * &b * r.modinv(&n).unwrap() % &n;
        prop_assert_eq!(rsa::multiply(&number(&a), &number(&b), &number(&n), rsa::negative_inverse(number(&n)[0])), number(&want));
    }
}

/// Unpadded base64url, written the slow and obvious way.
fn encode(bytes: &[u8]) -> String {
    let abc = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let bits: Vec<u8> = bytes.iter().flat_map(|b| (0..8).rev().map(move |i| b >> i & 1)).collect();
    bits.chunks(6).map(|c| abc[(0..6).fold(0, |n, i| n * 2 + *c.get(i).unwrap_or(&0) as usize)] as char).collect()
}

#[test]
fn wycheproof() {
    let doc: Json =
        serde_json::from_str(include_str!("../testdata/wycheproof_rsa_signature_2048_sha256_test.json")).unwrap();
    let hex = |v: &Json| -> Vec<u8> {
        let s = v.as_str().unwrap();
        (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap()).collect()
    };
    let e = Env::default();
    let (mut accepted, mut refused, mut other_exponent) = (0, 0, 0);
    for group in doc["testGroups"].as_array().unwrap() {
        let tests = group["tests"].as_array().unwrap();
        if group["publicKey"]["publicExponent"] != "010001" {
            other_exponent += tests.len();
            continue;
        }
        let modulus = hex(&group["publicKey"]["modulus"]);
        let modulus: [u8; 256] = modulus[modulus.len() - 256..].try_into().unwrap();
        for test in tests {
            let digest = e.crypto().sha256(&Bytes::from_slice(&e, &hex(&test["msg"]))).to_array();
            let ok = hex(&test["sig"]).try_into().is_ok_and(|s| rsa::verify(&modulus, &digest, &s));
            // "acceptable" marks legacy encodings, which are refused here.
            assert_eq!(ok, test["result"] == "valid", "{}: {}", test["tcId"], test["comment"]);
            if ok {
                accepted += 1
            } else {
                refused += 1
            }
        }
    }
    assert_eq!((accepted, refused, other_exponent), (7, 250, 2));
}
