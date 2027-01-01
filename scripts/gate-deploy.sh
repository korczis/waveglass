#!/usr/bin/env bash
# Puts the gate (native/server/gate.rs, ADR 0013) where it is hosted and waits until it answers from this commit.
#
#   scripts/gate-deploy.sh <program>    <program>: `waveglass` for Linux x86_64, built with
#                                       WAVEGLASS_REVISION=<commit>
#   GATE_APP     the application (waveglass)
#   GATE_REMOTE  its git remote; the tests push to a folder
#   GATE_URL     where it answers; read from server/remote.json, so the page and this never differ
#   GIGALIXIR_EMAIL, GIGALIXIR_API_KEY   the credential in CI; without them git asks where it keeps its own
#
# The free tier stops an application without a deploy for 30 days, so CI runs this every week too.
# Which commit it is, and when: scripts/gate-due.sh.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
program=${1:?usage: scripts/gate-deploy.sh <program>}
app=${GATE_APP:-waveglass}
remote=${GATE_REMOTE:-https://git.gigalixir.com/$app.git}
url=${GATE_URL:-$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).rendezvous' "$root/server/remote.json")}
commit=${WAVEGLASS_REVISION:-$(git -C "$root" rev-parse HEAD)}
grep -qa "$commit" "$program" || { echo "gate-deploy: $program was not built from $commit"; exit 1; }
slug=$(mktemp -d)
trap 'rm -rf "$slug"' EXIT
cp -R "$root/deploy/gate/." "$slug/"
cp "$program" "$slug/waveglass"
chmod 755 "$slug/waveglass" "$slug"/bin/*
cd "$slug"
export GIT_TERMINAL_PROMPT=0
git init -q -b main
git config core.hooksPath /dev/null
git config http.postBuffer 104857600 # one sized request: a chunked one the provider answers with 500
git config user.name 'waveglass gate'
git config user.email 'waveglass-gate'
if [ -n "${GIGALIXIR_API_KEY:-}" ]; then
  git config credential.helper ''
  # the credential is read from the environment when git asks: it is in no file and no argument
  # shellcheck disable=SC2016
  git config --add credential.helper '!f() { [ "$1" = get ] || exit 0; echo "username=$GIGALIXIR_EMAIL"; echo "password=$GIGALIXIR_API_KEY"; }; f'
fi
git add -A
# On top of what the provider holds, so the push is never forced; the time makes a weekly one a new commit.
# The provider answers 500 now and then: that is asked again, and never read as "it holds nothing".
again() { for n in 1 2 3 4 5; do "$@" && return; [ "$n" = 5 ] || sleep "$((n * ${GATE_WAIT:-5}))"; done; return 1; }
parent=()
held=$(again git ls-remote "$remote" refs/heads/main) || { echo "gate-deploy: the provider's repository cannot be read"; exit 1; }
if [ -n "$held" ]; then
  again git fetch -q --depth 1 "$remote" refs/heads/main
  parent=(-p FETCH_HEAD)
fi
new=$(git commit-tree "$(git write-tree)" ${parent[@]+"${parent[@]}"} -m "gate at $commit, $(date -u +%FT%TZ)")
again git push -q "$remote" "$new:refs/heads/main"
for _ in $(seq 1 "${GATE_TRIES:-40}"); do
  said=$(curl -fsS -m 10 "$url/healthz" 2>/dev/null || true)
  case "$said" in *"\"revision\":\"$commit\""*) echo "gate-deploy: $url answers from $commit"; exit 0 ;; esac
  sleep "${GATE_WAIT:-10}"
done
echo "gate-deploy: $url does not answer from $commit"
exit 1
