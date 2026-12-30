#!/usr/bin/env bash
# Which commit's gate is to be deployed, and whether it is due. Only a commit of main whose whole run of "CI and Pages" is
# green ever is: that run holds the tests of the gate and of the page that meets it.
#
#   scripts/gate-due.sh push <commit>    its run has just ended: due when the gate that answers is an older one and
#                                        what the gate is made of changed since
#   scripts/gate-due.sh week             the newest green one, on Mondays: the free tier stops what is not deployed for 30 days
#   scripts/gate-due.sh hand             the newest green one, now
#   GATE_URL     where the gate answers; read from server/remote.json
#   GITHUB_OUTPUT    gets `commit=…` and, when it is due, `yes=1`; without it they are printed
set -euo pipefail
how=${1:?usage: scripts/gate-due.sh push <commit> | week | hand}
root=$(cd "$(dirname "$0")/.." && pwd)
cd "${GATE_REPOSITORY:-$root}"
out=${GITHUB_OUTPUT:-/dev/stdout}
is() { echo "gate-due: $1"; }
if [ "$how" = week ] && [ "$(date -u +%u)" != 1 ]; then is 'not Monday'; exit 0; fi

# the runs of main itself: a pull request's green run says nothing of what was merged
green=$(gh run list --workflow ci.yml --branch main --event push --status success --limit 50 --json headSha --jq '.[].headSha')
case "$how" in
  push)
    commit=${2:?the commit whose run has ended}
    case "$green" in *"$commit"*) ;; *) is "$commit has no green run on main"; exit 1 ;; esac ;;
  week | hand) commit=${green%%$'\n'*} ;;
  *) is "no such way: $how"; exit 2 ;;
esac
[ -n "$commit" ] || { is 'main has no green run'; exit 1; }
echo "commit=$commit" >> "$out"

if [ "$how" = push ]; then
  url=${GATE_URL:-$(node -p 'JSON.parse(require("fs").readFileSync("server/remote.json", "utf8")).rendezvous')}
  served=$(curl -fsS -m 10 "$url/healthz" 2>/dev/null | sed -n 's/.*"revision":"\([0-9a-f]\{40\}\)".*/\1/p' || true)
  # one that does not answer, or answers from a commit nobody knows, is replaced
  if [ -n "$served" ] && git cat-file -e "$served^{commit}" 2>/dev/null; then
    if git merge-base --is-ancestor "$commit" "$served"; then is "the gate answers from $served, which has $commit"; exit 0; fi
    if git merge-base --is-ancestor "$served" "$commit" && git diff --quiet "$served" "$commit" -- \
      native/server deploy/gate scripts/gate-deploy.sh scripts/gate-due.sh server/remote.json .github/workflows/gate.yml .rust-version; then
      is "nothing the gate is made of changed since $served"; exit 0
    fi
  fi
fi
is "$commit is due"
echo 'yes=1' >> "$out"
