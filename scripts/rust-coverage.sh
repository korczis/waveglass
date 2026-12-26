#!/usr/bin/env bash
# What the Rust tests ran, as LCOV for the coverage gate (scripts/coverage.mjs --rust): each crate's
# tests, run once with cargo llvm-cov, so this is the tests' run too.
#
#   scripts/rust-coverage.sh <out-dir>     <out-dir>/<crate>.lcov
#
# The program's tests start the simulated radio with $WAVEGLASS_PYTHON (python3), until it is Rust too.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd) # cargo reads its settings from where it is called, so nothing moves
mkdir -p "$1"
out=$(cd "$1" && pwd)
for crate in native native/rhai native/server native/allocations native/waves native/knowledge; do
  cargo llvm-cov --quiet --manifest-path "$root/$crate/Cargo.toml" --locked --lcov --output-path "$out/${crate//\//-}.lcov"
done
echo "rust-coverage: $(ls "$out"/*.lcov | wc -l | tr -d ' ') reading(s) in $1"
