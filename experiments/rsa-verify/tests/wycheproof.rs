//! Runs the public Wycheproof RSA-2048 / SHA-256 vectors against the compiled contract.
use serde_json::Value;
use soroban_sdk::{Bytes, BytesN, Env};
mod w {
    soroban_sdk::contractimport!(file = "target/wasm32v1-none/release/rsa_spike.wasm");
}

#[test]
fn wycheproof() {
    let file = include_str!("../vec/wycheproof_rsa_signature_2048_sha256_test.json");
    let doc: Value = serde_json::from_str(file).unwrap();
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    let c = w::Client::new(&e, &e.register(w::WASM, ()));
    let (mut accepted, mut refused, mut wrong_size, mut relaxed, mut other_exponent) =
        (0, 0, 0, 0, 0);
    for g in doc["testGroups"].as_array().unwrap() {
        let key = &g["publicKey"];
        // Google's keys use e = 65537. The contract supports nothing else.
        if key["publicExponent"] != "010001" {
            other_exponent += g["tests"].as_array().unwrap().len();
            continue;
        }
        let n = hex::decode(key["modulus"].as_str().unwrap()).unwrap();
        let n: [u8; 256] = n[n.len() - 256..].try_into().unwrap();
        for t in g["tests"].as_array().unwrap() {
            let (id, want) = (&t["tcId"], t["result"].as_str().unwrap());
            let msg = hex::decode(t["msg"].as_str().unwrap()).unwrap();
            let sig = hex::decode(t["sig"].as_str().unwrap()).unwrap();
            // BytesN<256> refuses any other length before the contract runs.
            let Ok(sig) = <[u8; 256]>::try_from(sig) else {
                assert_ne!(want, "valid", "case {id}");
                wrong_size += 1;
                continue;
            };
            let got = c.verify(
                &BytesN::from_array(&e, &n),
                &Bytes::from_slice(&e, &msg),
                &BytesN::from_array(&e, &sig),
            );
            // "acceptable" marks legacy encodings. This verifier takes only the exact one.
            assert_eq!(got, want == "valid", "case {id}: {}", t["comment"]);
            if want == "acceptable" {
                relaxed += 1
            }
            if got {
                accepted += 1
            } else {
                refused += 1
            }
        }
    }
    println!("accepted {accepted}, refused {refused} (of them legacy {relaxed}), refused by length {wrong_size}, skipped e != 65537: {other_exponent}");
}
