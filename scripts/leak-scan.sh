#!/usr/bin/env bash
# Refuse to publish what must stay private.
#
#   scripts/leak-scan.sh            generic checks (CI): private addresses, MAC addresses,
#                                   device serials, e-mail addresses
#   WAVEGLASS_DENYLIST=<file> scripts/leak-scan.sh
#                                   also every word in a private denylist (one per line), kept
#                                   outside the repository on the maintainer's machine; run
#                                   before each push. The list itself is never published.
# Scans the tracked tree (git ls-files) plus dist/ when present. Exit 0 clean, 1 findings.
set -euo pipefail
cd "$(dirname "$0")/.."
files=$(git ls-files | grep -v -E '^(yarn\.lock|docs/figures/.*\.svg|docs/img/.*\.png)$' || true)
[ -d dist ] && files="$files"$'\n'"$(find dist -type f -name '*.html' -o -type f -name '*.json' -o -type f -name '*.txt' 2>/dev/null)"
found=0
check() { # label, extended regex
  local hits
  hits=$(printf '%s\n' "$files" | grep -v '^$' | xargs grep -nIiE -- "$2" 2>/dev/null | grep -v 'scripts/leak-scan.sh' \
    | sed -E 's/(clause|section|§) [0-9]+(\.[0-9]+)+//g' | grep -iE -- "$2" || true) # a clause of a standard is numbered as an address is
  if [ -n "$hits" ]; then echo "leak ($1):"; echo "$hits" | cut -c1-200; found=1; fi
}
check 'private IPv4' '\b(10\.[0-9]{1,3}|192\.168|172\.(1[6-9]|2[0-9]|3[01])|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))\.[0-9]{1,3}\.[0-9]{1,3}\b'
check 'MAC address' '\b([0-9a-f]{2}:){5}[0-9a-f]{2}\b'
check 'HackRF serial' '\b0{8,}[0-9a-f]{16}\b|\b[0-9a-f]{16}\b.*hackrf|hackrf.*\b[0-9a-f]{16}\b'
check 'e-mail address' '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
if [ -n "${WAVEGLASS_DENYLIST:-}" ]; then
  while IFS= read -r word; do
    [ -z "$word" ] && continue
    check 'denylisted word' "$(printf '%s' "$word" | sed 's/[.[\*^$()+?{}|]/\\&/g')"
  done < "$WAVEGLASS_DENYLIST"
fi
# Binary figures: screenshots must come from the simulated demo, never the live station.
for png in $(git ls-files 'docs/img/*.png' 2>/dev/null); do
  case "$png" in docs/img/demo*) ;; *) echo "leak (screenshot not from the demo): $png"; found=1 ;; esac
done
[ "$found" = 0 ] && echo "leak scan: clean"
exit "$found"
