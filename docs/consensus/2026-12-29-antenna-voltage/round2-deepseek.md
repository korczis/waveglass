1. **Open from my first review:** none of the claims I raised survives the tests. The switch-id ambiguity (`rate`, `listen`), stored start, and `evil.example` refutations hold. The `.local`/no-dot Host residual stays by decision, bounded by the token when `--antenna-power` is on; without it the bridge exposes no voltage-on. I am not sure an open, non-antenna-power bridge whose admin/owner tunes over a hostile LAN is fully harmless, since whoever reaches it can still turn a shared supply off; that is a decided price, not a bypass.

2. **New lockout — grave; sure from the shown diff:**
   `Radio::switches()` changed only in its doc comment. Its body still returns `{"driver":..., "limits":{"switches":...}}`. But `powering()` now reads `said["limits"]["params"]`, and `judged_on()` hashes it. In `web.rs`, `Own::tune` builds `said` as:
   `let mut said = self.radio.switches(); said["params"] = self.radio.tuning();`
   — top-level `params`, not `limits.params`. Therefore:
   - At a closed bridge, any request carrying `settings` reaches `powering()`, finds no described params, and returns `"this radio has no setting"` (403), even when re-sending the standing value the proof says must pass (`what_stands_goes_along`).
   - The relay computes `JUDGED` from full `status()`, which carries `limits.params`; the bridge recomputes `still()` over `said` lacking it. Every relay tuning that `rests()` tags then fails 409 once a radio describes any setting — including a harmless switch-on, even when the bridge has `--antenna-power`.
   - A server of many asks `/api/switches`; that too lacks `limits.params`, so non-admin unchanged settings are refused, and an admin job's `powering()` error falls into `map_or(true)` and marks the job as powering.

   Request: make `Radio::switches()` actually include `limits.params` and `params.settings` as its new comment says, or populate `said["limits"]["params"]` in `Own::tune` identically to `status()`; add a relay→bridge test with a described setting asserting `judged_on` equality and successful owner tuning.

   I found **no new voltage-without-right path** in the shown gate logic. The relay is never open; closed gates default unknown to powering; settings count unless plainly `powers:false`.

3. **Verdict: yes with a condition.** Fix the `limits.params` mismatch and re-run the relay/bridge setting path; without that fix, no.
