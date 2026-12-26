//! Device protocols as data (ADR 0009): a record says how a device keys its carrier, what a frame
//! holds and what proves a reading. One decoder reads every record and one encoder writes it back,
//! so a new device is a new record and no new code.
//!
//! A burst is `runs`: how long the carrier was on, off, on, ... in microseconds, starting with on.
//!
//! One concern stands in one file, and each knows only those before it:
//!
//! | module | what it knows |
//! |---|---|
//! | [`bits`] | bits, numbers and their order |
//! | [`frame`] | how many bits a frame has and what stands around them |
//! | [`coding`] | how bits stand on the air: runs to rows, and back |
//! | [`check`] | what proves a row |
//! | [`states`] | pins that are low, high or open, two bits each |
//! | [`field`] | what the bits of a row say, and back |
//! | [`burst`] | what a burst is by the records: `examine`, `decode` |
//! | [`encode`] | the burst a device of a record would send |
use serde_json::Value;

mod bits;
mod burst;
mod check;
mod coding;
mod encode;
mod field;
mod frame;
mod states;
#[cfg(test)]
#[path = "tests/samples.rs"]
mod samples;

pub use burst::{decode, examine};
pub use encode::encode;

/// The most runs a burst is read of.
const MAX_RUNS: usize = 4096;
/// The most bits a frame has.
const MAX_BITS: usize = 512;

/// The list a record keeps under `key`, empty where it has none.
fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v[key].as_array().map(Vec::as_slice).unwrap_or(&[])
}
/// Two numbers of a record, zeros where it has none.
fn pair(v: &Value) -> [f64; 2] {
    [v[0].as_f64().unwrap_or(0.0), v[1].as_f64().unwrap_or(0.0)]
}
