#!/usr/bin/env bash
# Builds the receiver's DSP from algoglyph's pinned revision (native/Cargo.toml, Cargo.lock):
#   server/native/libagdsp.so (or .dylib)  the server's, loaded by server/agdsp.py through ctypes
#                                          both with the devices heard (native/devices.rs)
#   src/wasm/agdsp.wasm                    the page's, inlined by scripts/build.mjs (base64)
#   src/wasm/rhai.wasm                     the interpreter of bands/*.rhai (native/rhai)
#   src/wasm/survey.wasm                   what the radio showed, remembered (native/survey), for the page
#   server/native/waveglass                waveglass's own program (native/server): mcp, rendezvous, gate, uplink
# --no-tests leaves the crates' tests to scripts/rust-coverage.sh, which runs them too (CI).
# All are build outputs and never committed. Needs cargo and the wasm32-unknown-unknown target.
set -euo pipefail
cd "$(dirname "$0")/.."
tests=1; [ "${1:-}" = --no-tests ] && tests=
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/native/target}"
cargo rustc --quiet --manifest-path native/Cargo.toml --release --locked --lib --crate-type cdylib
mkdir -p server/native src/wasm
for f in libwaveglass_dsp.so libwaveglass_dsp.dylib; do
  [ -f "$CARGO_TARGET_DIR/release/$f" ] || continue
  rm -f "server/native/libagdsp.${f##*.}" # macOS kills whoever loads a library that was written over in place
  cp "$CARGO_TARGET_DIR/release/$f" "server/native/libagdsp.${f##*.}"
done
cargo rustc --quiet --manifest-path native/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_dsp.wasm" src/wasm/agdsp.wasm
node -e '
  const names = WebAssembly.Module.exports(new WebAssembly.Module(require("fs").readFileSync(process.argv[1]))).map((e) => e.name);
  const need = ["ag_dsp_abi", "ag_dsp_wfm_new", "ag_dsp_nfm_new", "ag_dsp_am_new", "ag_dsp_chan_new", "ag_dsp_input", "ag_dsp_input_i16", "ag_dsp_run", "ag_dsp_run_i16", "ag_dsp_output", "ag_dsp_level", "ag_dsp_wfm_blend", "ag_dsp_snr", "ag_dsp_cutoff", "ag_dsp_wfm_stereo", "ag_dsp_pilot", "ag_dsp_separation", "ag_dsp_rds", "ag_dsp_rds_len", "ag_dsp_free", "ag_dsp_tx_new", "ag_dsp_tx_stereo", "ag_dsp_text", "ag_dsp_tx_rds", "ag_dsp_tx_noise", "ag_dsp_input_i8", "ag_dsp_run_i8", "ag_dsp_spectrum_new", "ag_dsp_spectrum_take", "ag_dsp_spectrum_averages", "ag_dsp_spectrum_floor", "ag_dsp_spectrum_peaks", "ag_dsp_spectrum_peaks_data", "wg_devices_new", "wg_devices_text", "wg_devices_records", "wg_devices_input", "wg_devices_input_i8", "wg_devices_run", "wg_devices_run_i8", "wg_devices_retuned", "wg_devices_report", "wg_devices_answer", "wg_devices_free", "memory"];
  const missing = need.filter((n) => !names.includes(n));
  if (missing.length) { console.error("native.sh: the wasm module lacks " + missing.join(", ")); process.exit(1); }
' src/wasm/agdsp.wasm
# The devices heard (native/devices.rs, native/abi.rs): their tests, off a simulated air.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/Cargo.toml --locked
# What a scanner decides (native/core): its tests.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/core/Cargo.toml --locked
# The band views' scripting host (native/rhai, ADR 0006): its tests, then the module the build and the page run.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/rhai/Cargo.toml --locked
cargo rustc --quiet --manifest-path native/rhai/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_rhai.wasm" src/wasm/rhai.wasm
# What the radio showed (native/survey): its tests, then the page's module.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/survey/Cargo.toml --locked
cargo rustc --quiet --manifest-path native/survey/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_survey.wasm" src/wasm/survey.wasm
# A radio and its device (native/radio): its tests.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/radio/Cargo.toml --locked
# waveglass's own program (native/server, ADR 0012); its tests start the simulated radio.
cargo build --quiet --manifest-path native/server/Cargo.toml --release --locked
cp "$CARGO_TARGET_DIR/release/waveglass" server/native/waveglass
[ -z "$tests" ] || cargo test --quiet --manifest-path native/server/Cargo.toml --locked
echo "native.sh: src/wasm/rhai.wasm ($(wc -c < src/wasm/rhai.wasm | tr -d ' ') bytes)"
echo "native.sh: server/native/libagdsp.* and src/wasm/agdsp.wasm ($(wc -c < src/wasm/agdsp.wasm | tr -d ' ') bytes) from $(grep -o 'rev = "[0-9a-f]*"' native/Cargo.toml)"
