//! RS256: RSA-2048 with e = 65537, PKCS#1 v1.5 padding and SHA-256.
//!
//! Stellar has no RSA function, so this is Montgomery multiplication on 32-bit limbs. The padding is never parsed:
//! the whole expected block is built and compared, which leaves nothing for a padding forgery to hide in.

const LIMBS: usize = 64;
type Num = [u32; LIMBS];

/// DER prefix that says "the next 32 bytes are a SHA-256 hash".
const SHA256_PREFIX: [u8; 19] =
    [0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20];

pub(crate) fn load(bytes: &[u8; 256]) -> Num {
    let mut limbs = [0u32; LIMBS];
    for (i, limb) in limbs.iter_mut().enumerate() {
        let at = 256 - 4 * (i + 1);
        *limb = u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]);
    }
    limbs
}

fn at_least(a: &Num, b: &Num) -> bool {
    for i in (0..LIMBS).rev() {
        if a[i] != b[i] {
            return a[i] > b[i];
        }
    }
    true
}

/// a - b, dropping the final borrow.
fn subtract(a: &mut Num, b: &Num) {
    let mut borrow = 0i64;
    for i in 0..LIMBS {
        let t = a[i] as i64 - b[i] as i64 + borrow;
        a[i] = t as u32;
        borrow = t >> 32;
    }
}

fn double(a: &mut Num, n: &Num) {
    let mut carry = 0u32;
    for limb in a.iter_mut() {
        let v = *limb;
        *limb = (v << 1) | carry;
        carry = v >> 31;
    }
    if carry == 1 || at_least(a, n) {
        subtract(a, n);
    }
}

/// -1/n mod 2^32 for an odd n, by Newton's iteration.
pub(crate) fn negative_inverse(n: u32) -> u32 {
    let mut inv = 1u32;
    for _ in 0..5 {
        inv = inv.wrapping_mul(2u32.wrapping_sub(n.wrapping_mul(inv)));
    }
    inv.wrapping_neg()
}

/// a * b / 2^2048 mod n, for a and b below n.
pub(crate) fn multiply(a: &Num, b: &Num, n: &Num, n_inv: u32) -> Num {
    let mut t = [0u32; LIMBS + 2];
    for limb in a {
        let ai = *limb as u64;
        let mut carry = 0u64;
        for j in 0..LIMBS {
            let x = ai * b[j] as u64 + t[j] as u64 + carry;
            t[j] = x as u32;
            carry = x >> 32;
        }
        let x = t[LIMBS] as u64 + carry;
        t[LIMBS] = x as u32;
        t[LIMBS + 1] = (x >> 32) as u32;

        let m = t[0].wrapping_mul(n_inv) as u64;
        let mut carry = (m * n[0] as u64 + t[0] as u64) >> 32;
        for j in 1..LIMBS {
            let x = m * n[j] as u64 + t[j] as u64 + carry;
            t[j - 1] = x as u32;
            carry = x >> 32;
        }
        let x = t[LIMBS] as u64 + carry;
        t[LIMBS - 1] = x as u32;
        t[LIMBS] = t[LIMBS + 1].wrapping_add((x >> 32) as u32);
    }
    let mut r = [0u32; LIMBS];
    r.copy_from_slice(&t[..LIMBS]);
    if t[LIMBS] != 0 || at_least(&r, n) {
        subtract(&mut r, n);
    }
    r
}

/// Whether `signature` is Google-style RS256 over a message with this SHA-256 `digest`.
pub fn verify(modulus: &[u8; 256], digest: &[u8; 32], signature: &[u8; 256]) -> bool {
    let n = load(modulus);
    let s = load(signature);
    // The modulus must be odd and use all 2048 bits, and the signature must be smaller than it.
    if n[0] & 1 == 0 || n[LIMBS - 1] >> 31 == 0 || at_least(&s, &n) {
        return false;
    }

    let n_inv = negative_inverse(n[0]);

    // R = 2^2048. Start at R mod n, double 64 times, square 5 times: R^2 mod n.
    let mut r2 = [0u32; LIMBS];
    subtract(&mut r2, &n);
    for _ in 0..64 {
        double(&mut r2, &n);
    }
    for _ in 0..5 {
        r2 = multiply(&r2, &r2, &n, n_inv);
    }

    // s^65537: sixteen squarings and one multiplication.
    let base = multiply(&s, &r2, &n, n_inv);
    let mut x = base;
    for _ in 0..16 {
        x = multiply(&x, &x, &n, n_inv);
    }
    x = multiply(&x, &base, &n, n_inv);
    let mut one = [0u32; LIMBS];
    one[0] = 1;
    let x = multiply(&x, &one, &n, n_inv);

    let mut expected = [0xffu8; 256];
    expected[0] = 0;
    expected[1] = 1;
    expected[204] = 0;
    expected[205..224].copy_from_slice(&SHA256_PREFIX);
    expected[224..].copy_from_slice(digest);
    x == load(&expected)
}
