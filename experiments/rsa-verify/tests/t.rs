use soroban_sdk::{Bytes, BytesN, Env};
mod w {
    soroban_sdk::contractimport!(file = "target/wasm32v1-none/release/rsa_spike.wasm");
}
#[test]
fn cost() {
    let e = Env::default();
    let id = e.register(w::WASM, ());
    let c = w::Client::new(&e, &id);
    let n: [u8; 256] = *include_bytes!("../vec/n");
    let s: [u8; 256] = *include_bytes!("../vec/sig");
    let m = include_bytes!("../vec/msg");
    let ok = c.verify(
        &BytesN::from_array(&e, &n),
        &Bytes::from_slice(&e, m),
        &BytesN::from_array(&e, &s),
    );
    println!("valid={ok} msg={}B wasm={}B", m.len(), w::WASM.len());
    println!("{:?}", e.cost_estimate().resources());
    assert!(ok);
    let mut bad = 0;
    for i in 0..256 {
        let mut t = s;
        t[i] ^= 1;
        if !c.verify(
            &BytesN::from_array(&e, &n),
            &Bytes::from_slice(&e, m),
            &BytesN::from_array(&e, &t),
        ) {
            bad += 1
        }
    }
    let mut mm = *m;
    mm[9] ^= 1;
    assert!(!c.verify(
        &BytesN::from_array(&e, &n),
        &Bytes::from_slice(&e, &mm),
        &BytesN::from_array(&e, &s)
    ));
    println!("tampered signatures refused {bad}/256");
    assert_eq!(bad, 256);
}
