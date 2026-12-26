#!/usr/bin/env bash
# What the Rust tests ran, as LCOV for the coverage gate (scripts/coverage.mjs --rust): each crate's
# tests with cargo llvm-cov, so this is the tests' run too.
#
#   scripts/rust-coverage.sh <out-dir>     <out-dir>/<crate>.lcov and <crate>-lib.lcov
#
# The program's tests start the simulated radio with $WAVEGLASS_PYTHON (python3), until it is Rust too.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd) # cargo reads its settings from where it is called, so nothing moves
mkdir -p "$1"
out=$(cd "$1" && pwd)
# every crate git knows: a list written here left out native/core, and its lines had no reading
crates=$(git -C "$root" ls-files 'native/Cargo.toml' 'native/*/Cargo.toml' | xargs -n1 dirname)
for crate in $crates; do
  cargo llvm-cov --quiet --manifest-path "$root/$crate/Cargo.toml" --locked --lcov --output-path "$out/${crate//\//-}.lcov"
  # its own tests once more, apart: a function of the C ABI has one name in every test program, and
  # the programs read together say of it that it never ran
  cargo llvm-cov --quiet --manifest-path "$root/$crate/Cargo.toml" --locked --lib --lcov --output-path "$out/${crate//\//-}-lib.lcov"
done
echo "rust-coverage: $(ls "$out"/*.lcov | wc -l | tr -d ' ') reading(s) in $1"
