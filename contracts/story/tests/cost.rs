//! What each step costs, against the limits of one Stellar transaction.
//!
//! `LETMEIN_WASM=1 cargo test -p story --test cost -- --ignored --nocapture`
mod common;
use common::*;
use letmein_account::PASSKEY_RULE;

const INSTRUCTIONS: i64 = 400_000_000;

#[test]
#[ignore = "needs the wasm files and LETMEIN_WASM=1"]
fn every_step_fits_in_a_transaction() {
    assert!(from_wasm(), "set LETMEIN_WASM=1");
    let w = World::new();
    let google = |action| w.google.login(SUB, &action, w.time());
    let (old, new) = (Phone::new(1), Phone::new(2));
    let report = |step: &str, ok: bool| {
        assert!(ok, "{step}");
        let r = w.e.cost_estimate().resources();
        println!(
            "{step:24} {:>11} instructions ({:.1}%) {:>10} bytes of memory, {} writes, {} bytes written",
            r.instructions,
            r.instructions as f64 * 100.0 / INSTRUCTIONS as f64,
            r.mem_bytes,
            r.write_entries,
            r.write_bytes
        );
        assert!(r.instructions < INSTRUCTIONS / 2, "{step} should leave room to spare");
    };
    report("pay with the phone", w.pay_with_phone(&old, PASSKEY_RULE, &w.shop, USDC));
    report("pay with Google", w.pay_with_google(&w.shop, USDC, google));
    report("ask for the account", w.ask_for_account(&new, google));
    w.wait(DELAY);
    report("finish the recovery", w.finish(&new).is_some());
}
