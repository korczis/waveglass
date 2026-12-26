#!/usr/bin/env bash
# What the Rust tests ran, as LCOV for the coverage gate (scripts/coverage.mjs --rust): each crate's
# tests with cargo llvm-cov, so this is the tests' run too.
#
#   scripts/rust-coverage.sh <out-dir>     <out-dir>/<crate>.lcov and <crate>-lib.lcov
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd) # cargo reads its settings from where it is called, so nothing moves
mkdir -p "$1"
out=$(cd "$1" && pwd)
# Without incremental compilation (CI turns it off) rustc copies small functions into the test programs of
# other crates, and their own lines then count as never run though the tests call them. sccache refuses it.
export CARGO_INCREMENTAL=1 RUSTC_WRAPPER=
# every crate git knows: a list written here left out native/core, and its lines had no reading
crates=$(git -C "$root" ls-files 'native/Cargo.toml' 'native/*/Cargo.toml' | xargs -n1 dirname)
# A server a test kills while it writes its reading leaves half a file: that one is left out, and a line only
# it ran is then refused by the gate.
for crate in $crates; do
  cargo llvm-cov --quiet --failure-mode all --manifest-path "$root/$crate/Cargo.toml" --locked --lcov --output-path "$out/${crate//\//-}.lcov"
  # A function exported to C has one name in every test program, and the joined reading keeps one of them,
  # often one that never calls it: such a crate's own tests are read alone too, and the gate takes both.
  if git -C "$root" grep -q '^#\[no_mangle\]' -- "$crate/*.rs" ":!$crate/*/*"; then
    cargo llvm-cov --quiet --failure-mode all --manifest-path "$root/$crate/Cargo.toml" --locked --lib --lcov --output-path "$out/${crate//\//-}-lib.lcov"
  fi
done
echo "rust-coverage: $(ls "$out"/*.lcov | wc -l | tr -d ' ') reading(s) in $1"
