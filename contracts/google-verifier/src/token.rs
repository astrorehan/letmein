//! A strict reader for Google login tokens.
//!
//! It accepts less than the standards allow, on purpose. A token is refused unless there is exactly one way to read it:
//! no padding or stray bits in the base64, no spaces, escapes, nested values or repeated names in the JSON.

const MAX_FIELDS: usize = 24;

fn sextet(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'-' => Some(62),
        b'_' => Some(63),
        _ => None,
    }
}

/// Decodes unpadded base64url into `out` and returns the part that was written.
pub fn decode<'a>(text: &[u8], out: &'a mut [u8]) -> Option<&'a [u8]> {
    let len = match text.len() % 4 {
        0 => text.len() / 4 * 3,
        2 => text.len() / 4 * 3 + 1,
        3 => text.len() / 4 * 3 + 2,
        _ => return None,
    };
    if len > out.len() {
        return None;
    }
    let (mut at, mut bits, mut held) = (0, 0u32, 0u32);
    for c in text {
        held = (held << 6) | sextet(*c)? as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out[at] = (held >> bits) as u8;
            at += 1;
            held &= (1 << bits) - 1;
        }
    }
    // Leftover bits must be zero, or two different texts would decode to the same bytes.
    if held != 0 {
        return None;
    }
    Some(&out[..len])
}

/// Splits `a.b.c` into its three parts.
pub fn split(token: &[u8]) -> Option<[&[u8]; 3]> {
    let mut parts = token.split(|c| *c == b'.');
    let three = [parts.next()?, parts.next()?, parts.next()?];
    if parts.next().is_some() || three.iter().any(|p| p.is_empty()) {
        return None;
    }
    Some(three)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Value<'a> {
    Text(&'a [u8]),
    Number(u64),
    Other,
}

/// The fields of a flat JSON object.
pub struct Fields<'a> {
    names: [&'a [u8]; MAX_FIELDS],
    values: [Value<'a>; MAX_FIELDS],
    len: usize,
}

impl<'a> Fields<'a> {
    pub fn read(json: &'a [u8]) -> Option<Self> {
        let mut fields = Fields { names: [&[]; MAX_FIELDS], values: [Value::Other; MAX_FIELDS], len: 0 };
        let mut rest = json.strip_prefix(b"{")?;
        loop {
            let (name, after) = text(rest)?;
            let (value, after) = value(after.strip_prefix(b":")?)?;
            if fields.len == MAX_FIELDS || fields.get(name).is_some() {
                return None;
            }
            fields.names[fields.len] = name;
            fields.values[fields.len] = value;
            fields.len += 1;
            match after.split_first()? {
                (b',', more) => rest = more,
                (b'}', []) => return Some(fields),
                _ => return None,
            }
        }
    }

    pub fn get(&self, name: &[u8]) -> Option<Value<'a>> {
        (0..self.len).find(|i| self.names[*i] == name).map(|i| self.values[i])
    }

    pub fn text(&self, name: &[u8]) -> Option<&'a [u8]> {
        match self.get(name)? {
            Value::Text(t) => Some(t),
            _ => None,
        }
    }

    pub fn number(&self, name: &[u8]) -> Option<u64> {
        match self.get(name)? {
            Value::Number(n) => Some(n),
            _ => None,
        }
    }

    pub fn only(&self, allowed: &[&[u8]]) -> bool {
        self.names[..self.len].iter().all(|n| allowed.contains(n))
    }
}

/// Reads `"..."`: printable ASCII without escapes.
fn text(json: &[u8]) -> Option<(&[u8], &[u8])> {
    let json = json.strip_prefix(b"\"")?;
    let end = json.iter().position(|c| *c == b'"')?;
    if json[..end].iter().any(|c| *c == b'\\' || !(0x20..0x7f).contains(c)) {
        return None;
    }
    Some((&json[..end], &json[end + 1..]))
}

fn value(json: &[u8]) -> Option<(Value<'_>, &[u8])> {
    match json.first()? {
        b'"' => text(json).map(|(t, rest)| (Value::Text(t), rest)),
        b'0'..=b'9' => {
            let end = json.iter().position(|c| !c.is_ascii_digit())?;
            // Fifteen digits always fit in a u64 and in a JSON number.
            if end > 15 || (end > 1 && json[0] == b'0') {
                return None;
            }
            let n = json[..end].iter().fold(0u64, |n, c| n * 10 + (c - b'0') as u64);
            Some((Value::Number(n), &json[end..]))
        }
        _ => [&b"true"[..], b"false", b"null"]
            .iter()
            .find_map(|word| json.strip_prefix(*word))
            .map(|rest| (Value::Other, rest)),
    }
}
