//! Re-exports algoglyph's streaming DSP ABI (`ag_dsp_*`) from this cdylib; see Cargo.toml.
#![deny(missing_docs)]

pub use algoglyph_kernels::dsp::abi::*;

pub use algoglyph_kernels::dsp::C32;
/// Where a protocol's receiver works: the server asks it too, without a radio (native/profile/carrier.rs).
pub use waveglass_profile::carrier;

#[allow(missing_docs)] // another branch is changing it: this comes off when that has landed
pub mod abi;
pub mod aside;
#[allow(missing_docs)] // the same
pub mod devices;
pub mod look;
pub mod rds_code;
pub mod receiver;
mod voice;
pub mod replay;
pub mod sim;
pub mod spectrum;
pub mod stations;
pub mod symbols;
