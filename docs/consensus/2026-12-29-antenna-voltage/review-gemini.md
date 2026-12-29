### 1. Can #124 be closed? Remaining ways to power the antenna
**No.** Gaps and unverified paths in the excerpts:
- **CSRF / DNS rebinding (`native/server/web.rs`):** With `bridge --antenna-power` and no token, `own_page(origin, host)` trusts any `http://` origin matching `Host` without a dot (single-label host), ending in `.local`/`.ts.net`, or an IP literal, plus matching `https://` origins. A rebound single-label/`.local` page can send a simple `POST /api/tune` (no preflight) to turn voltage on.
- **Stored startup config (`native/server/front.rs`):** `Front` calls `radio.start.remove(id)` only at top level and only when `record["switches"]` has `powers_antenna == true`. Nested `radio.start["switches"][id]` or switches omitting `powers_antenna` in `record` (even when `SHIPPED` says `true`) remain.
- **Top-level key spelling (`native/server/drivers.rs`):** `powering()` rejects unknown keys in `update["switches"]`, not top-level keys in `update`. Any alias or case variant accepted by `worker::tune` or a driver (suspected; not shown) bypasses `powering()`.
- **`chooses(k)` / `NO_SWITCH` / `/api/plan` (suspected):** `may_switch()` skips `kept_off`/`unpowered` when all keys match `NO_SWITCH` or `chooses(k)`, and `POST /api/plan` skips bearer auth and `Origin` checks in `web.rs`. Unshown definitions leave both unconfirmed.
- **Races:** `kept_off()` returns 403 or removes the switch key from `out`, so a status-vs-tune race cannot re-enable a switch.

### 2. `--antenna-power` without a token
Unacceptable, even when documented or bound to loopback. Without a token, `own_page` still exposes loopback `bridge` to browser CSRF from local/rebound origins, and LAN/tunnel exposure risks hardware damage. Refuse to start `--antenna-power` without a non-empty `--token` (or require an explicit unsafe flag).

### 3. Default in B and `powers: false` trustworthiness
- **Default:** Failing closed (`powers !== false` counts as powering) is right, but broken in `src/gear/params.js`: defaulting `limits.params` to `powers: true` trips `if (d.powers && d.kind !== 'switch')`, rejecting every non-switch powering setting (e.g., a voltage `range`).
- **Trustworthiness:** `powers: false` in a driver's `limits.params` is only as trustworthy as that driver/bridge. Unlike `switches` (checked against `SHIPPED`), `settings` have no fallback check, and `jobs::powers` (`native/server/jobs.rs`) ignores `limits.params`.

### 4. Letting any tuner turn voltage off
No. Turning voltage off avoids over-voltage damage, but lets any relay link holder or unprivileged tuner cut power to a shared preamp or transverter—a denial of service remote users cannot undo. Turning antenna power off on relays and multi-radio servers should require admin/owner privilege, or exclude non-guest switches.

### 5. Verdicts and findings
- **Close #124:** **No.**
- **Merge B:** **No** (fix findings 3–5 first).

**Findings (gravest first):**

1. **CSRF / DNS rebinding powers antenna on `--antenna-power` bridge without token (Sure)**
   1. Start `waveglass bridge --antenna-power` without `--token`.
   2. Victim opens `http://rebind:PORT` (DNS rebound to `127.0.0.1`) or an allowed local/`.ts.net` origin.
   3. Page sends `POST /api/tune` (`text/plain`, `{"bias_tee":true}`): no preflight, `own_page` returns `true`, auth skipped, voltage turns on.

2. **Stored `radio.start` keeps nested or unannotated powering switches (Sure of scrub bug; suspect boot replay)**
   1. Store/import a radio with `radio.start` containing `{"switches":{"bias_tee":true}}`, or `record["switches"]` omitting `powers_antenna` (while `SHIPPED` sets `true`).
   2. `Front` only removes top-level `id` when `s["powers_antenna"] == true`.
   3. Radio boot replays `radio.start`, applying voltage.

3. **`jobs::powers` omits `limits.params` in B, passing top-level settings (Sure)**
   1. Submit a job with `{"voltage":12}` (top-level key of a `limits.params` setting).
   2. `jobs::powers` sets only `limits.switches` in `said`; `described` is empty, returning `Ok(None)`.
   3. Job saves (though `Front::powered` may block at run time—suspected).

4. **Top-level keys and `NO_SWITCH`/`chooses(k)` bypass `kept_off` (Sure of filter gap; suspect driver aliases)**
   1. `POST /api/tune` with `{"Bias_Tee":true}` (or `{"freq":12}` under B if a setting uses a `NO_SWITCH` key).
   2. `may_switch()` returns `false` or `powering()` returns `Ok([])`, forwarding untouched to `worker::tune`.

5. **UI rejects non-switch powering settings in B (Sure)**
   1. Radio emits `limits.params: [{"key":"bias_v","kind":"range",...}]` without `powers: false`.
   2. `params.js` sets `powers: true`, then rejects `bias_v` (`d.powers && d.kind !== 'switch'`), hiding it from UI and `harmless()`.
