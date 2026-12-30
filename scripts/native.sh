#!/usr/bin/env bash
# Builds the receiver's DSP from algoglyph's pinned revision (native/Cargo.toml, Cargo.lock):
#   src/wasm/agdsp.wasm                    the page's receiver and devices heard (native/devices.rs), inlined by scripts/build.mjs
#   src/wasm/rhai.wasm                     the interpreter of bands/*.rhai (native/rhai)
#   src/wasm/survey.wasm                   what the radio showed, remembered (native/survey), for the page
#   src/wasm/profile.wasm                  what can be received and how (native/profile), for the page's own radios
#   src/wasm/waves.wasm                    the waves of the knowledge base (native/waves)
#   server/native/waveglass                the server and its commands (native/server), the DSP compiled in
# --no-tests leaves the crates' tests to scripts/rust-coverage.sh, which runs them too (CI).
# All are build outputs and never committed. Needs cargo and the wasm32-unknown-unknown target.
set -euo pipefail
cd "$(dirname "$0")/.."
tests=1; [ "${1:-}" = --no-tests ] && tests=
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/native/target}"
mkdir -p server/native src/wasm
cargo rustc --quiet --manifest-path native/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_dsp.wasm" src/wasm/agdsp.wasm
node -e '
  const names = WebAssembly.Module.exports(new WebAssembly.Module(require("fs").readFileSync(process.argv[1]))).map((e) => e.name);
  const need = ["ag_dsp_abi", "ag_dsp_wfm_new", "ag_dsp_nfm_new", "ag_dsp_am_new", "ag_dsp_chan_new", "ag_dsp_input", "ag_dsp_input_i16", "ag_dsp_run", "ag_dsp_run_i16", "ag_dsp_output", "ag_dsp_level", "ag_dsp_wfm_blend", "ag_dsp_snr", "ag_dsp_cutoff", "ag_dsp_wfm_stereo", "ag_dsp_pilot", "ag_dsp_separation", "ag_dsp_rds", "ag_dsp_rds_len", "ag_dsp_squelch", "ag_dsp_squelch_force", "ag_dsp_squelch_open", "ag_dsp_squelch_noise", "ag_dsp_offset", "ag_dsp_afc", "ag_dsp_correct", "ag_dsp_correction", "ag_dsp_ctcss", "ag_dsp_ctcss_hz", "ag_dsp_free", "ag_dsp_modem_new", "ag_dsp_modem_open", "ag_dsp_modem_set", "ag_dsp_modem_status", "ag_dsp_tx_new", "ag_dsp_tx_stereo", "ag_dsp_text", "ag_dsp_tx_rds", "ag_dsp_tx_noise", "wg_look_new", "wg_look_input_i8", "wg_look_run", "wg_look_take", "wg_look_floors", "wg_look_stand", "wg_look_answer", "wg_look_free", "wg_devices_new", "wg_devices_text", "wg_devices_records", "wg_devices_input", "wg_devices_input_i8", "wg_devices_run", "wg_devices_report", "wg_devices_replay", "wg_devices_answer", "wg_devices_free", "wg_recording_input", "wg_recording_open", "wg_recording_take", "wg_recording_share", "wg_recording_read", "wg_recording_answer", "wg_symbols_new", "wg_symbols_text", "wg_symbols_open", "wg_symbols_run", "wg_symbols_free", "memory"];
  const missing = need.filter((n) => !names.includes(n));
  if (missing.length) { console.error("native.sh: the wasm module lacks " + missing.join(", ")); process.exit(1); }
' src/wasm/agdsp.wasm
# The devices heard (native/devices.rs, native/abi.rs): their tests, off a simulated air.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/Cargo.toml --locked
# What a scanner decides (native/core): its tests.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/core/Cargo.toml --locked
# A cut of the channel as a SigMF archive (native/sigmf): its tests.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/sigmf/Cargo.toml --locked
# The band views' scripting host (native/rhai, ADR 0006): its tests, then the module the build and the page run.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/rhai/Cargo.toml --locked
cargo rustc --quiet --manifest-path native/rhai/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_rhai.wasm" src/wasm/rhai.wasm
# What the radio showed (native/survey): its tests, then the page's module.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/survey/Cargo.toml --locked
cargo rustc --quiet --manifest-path native/survey/Cargo.toml --release --locked --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_survey.wasm" src/wasm/survey.wasm
# What can be received (native/profile): its tests, then the page's module.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/profile/Cargo.toml --locked
cargo rustc --quiet --manifest-path native/profile/Cargo.toml --release --locked --features page --target wasm32-unknown-unknown --lib --crate-type cdylib
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_profile.wasm" src/wasm/profile.wasm
# A radio and its device (native/radio): its tests.
[ -z "$tests" ] || cargo test --quiet --manifest-path native/radio/Cargo.toml --locked
# The waves the knowledge pages draw (native/waves); scripts/rust-coverage.sh runs their tests.
cargo rustc --quiet --manifest-path native/waves/Cargo.toml --release --locked --lib --crate-type cdylib --target wasm32-unknown-unknown
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/waveglass_waves.wasm" src/wasm/waves.wasm
# waveglass's own program (native/server, ADR 0012); its tests start the simulated radio.
cargo build --quiet --manifest-path native/server/Cargo.toml --release --locked
rm -f server/native/waveglass # macOS kills a program that was written over in place
cp "$CARGO_TARGET_DIR/release/waveglass" server/native/waveglass
[ -z "$tests" ] || cargo test --quiet --manifest-path native/server/Cargo.toml --locked
echo "native.sh: src/wasm/rhai.wasm ($(wc -c < src/wasm/rhai.wasm | tr -d ' ') bytes)"
echo "native.sh: src/wasm/agdsp.wasm ($(wc -c < src/wasm/agdsp.wasm | tr -d ' ') bytes) from $(grep -o 'rev = "[0-9a-f]*"' native/Cargo.toml)"
