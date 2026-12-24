#![no_std]
use soroban_sdk::{contract, contractimpl, Bytes, BytesN, Env};
const L: usize = 64;
type N = [u32; L];
fn load(b: &[u8; 256]) -> N {
    let mut r = [0u32; L];
    let mut i = 0;
    while i < L {
        let o = 256 - 4 * (i + 1);
        r[i] = u32::from_be_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]]);
        i += 1;
    }
    r
}
fn geq(a: &N, b: &N) -> bool {
    let mut i = L;
    while i > 0 {
        i -= 1;
        if a[i] != b[i] {
            return a[i] > b[i];
        }
    }
    true
}
fn sub(a: &mut N, b: &N) {
    let mut br = 0i64;
    for i in 0..L {
        let t = a[i] as i64 - b[i] as i64 + br;
        a[i] = t as u32;
        br = t >> 32;
    }
}
fn dbl(a: &mut N, n: &N) {
    let mut c = 0u32;
    for i in 0..L {
        let v = a[i];
        a[i] = (v << 1) | c;
        c = v >> 31;
    }
    if c == 1 || geq(a, n) {
        sub(a, n)
    }
}
fn mont(a: &N, b: &N, n: &N, ni: u32) -> N {
    let mut t = [0u32; L + 2];
    for i in 0..L {
        let ai = a[i] as u64;
        let mut c = 0u64;
        for j in 0..L {
            let x = ai * b[j] as u64 + t[j] as u64 + c;
            t[j] = x as u32;
            c = x >> 32;
        }
        let x = t[L] as u64 + c;
        t[L] = x as u32;
        t[L + 1] = (x >> 32) as u32;
        let m = t[0].wrapping_mul(ni) as u64;
        let mut c = (m * n[0] as u64 + t[0] as u64) >> 32;
        for j in 1..L {
            let x = m * n[j] as u64 + t[j] as u64 + c;
            t[j - 1] = x as u32;
            c = x >> 32;
        }
        let x = t[L] as u64 + c;
        t[L - 1] = x as u32;
        t[L] = t[L + 1].wrapping_add((x >> 32) as u32);
    }
    let mut r = [0u32; L];
    r.copy_from_slice(&t[..L]);
    if t[L] != 0 || geq(&r, n) {
        sub(&mut r, n)
    }
    r
}
const DI: [u8; 19] = [
    0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05,
    0x00, 0x04, 0x20,
];
#[contract]
pub struct Rsa;
#[contractimpl]
impl Rsa {
    /// RS256 (RSA-2048, e=65537, PKCS#1 v1.5, SHA-256): encode then compare.
    pub fn verify(env: Env, n: BytesN<256>, msg: Bytes, sig: BytesN<256>) -> bool {
        let n = load(&n.to_array());
        let s = load(&sig.to_array());
        if n[0] & 1 == 0 || n[L - 1] >> 31 == 0 || geq(&s, &n) {
            return false;
        }
        let mut inv = 1u32;
        for _ in 0..5 {
            inv = inv.wrapping_mul(2u32.wrapping_sub(n[0].wrapping_mul(inv)));
        }
        let ni = inv.wrapping_neg();
        let mut r = [0u32; L];
        sub(&mut r, &n); // R mod n
        for _ in 0..64 {
            dbl(&mut r, &n)
        } // 2^64 in Montgomery form
        for _ in 0..5 {
            r = mont(&r, &r, &n, ni)
        } // R^2 mod n
        let x = mont(&s, &r, &n, ni);
        let mut y = x;
        for _ in 0..16 {
            y = mont(&y, &y, &n, ni)
        }
        y = mont(&y, &x, &n, ni);
        let mut one = [0u32; L];
        one[0] = 1;
        let y = mont(&y, &one, &n, ni);
        let mut em = [0xffu8; 256];
        em[0] = 0;
        em[1] = 1;
        em[204] = 0;
        em[205..224].copy_from_slice(&DI);
        em[224..].copy_from_slice(&env.crypto().sha256(&msg).to_array());
        y == load(&em)
    }
}
