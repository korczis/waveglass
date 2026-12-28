//! Writes native/profile/live.json: a block for each modulation algoglyph receives live as sound and this
//! crate has no receiver of its own for. Its words, its range and its default are algoglyph's own.
//!   cargo run --manifest-path native/Cargo.toml --example blocks > native/profile/live.json
fn main() {
    print!("{}", waveglass_dsp::receiver::live_blocks());
}
