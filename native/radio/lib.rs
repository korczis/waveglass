//! A radio and what it takes to share it. Receive only: no code path transmits.
/// Where a protocol's receiver works: who keeps a radio on a band asks before it does (native/carrier.rs).
pub use waveglass_dsp::carrier;

pub mod engine;
pub mod fan;
pub mod soapy;
pub mod source;
pub mod tuning;
