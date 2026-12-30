1. **No, not as the code stands.** The plain switch path is closed, and the status/tune race is not an opening: a stale `on` strips the switch from the update, a stale `off` returns 403. Still open: a powering switch or setting whose id falls under `may_switch`’s name shortcut; any setting on main; an undescribed top-level setting; jobs and other POSTs outside `/api/tune`; stored starts; and DNS rebinding when `--antenna-power` runs without a token. A driver that normalizes spelling, aliases or case would also defeat exact-id matching; I only suspect that, no driver shown does it.

2. **No.** “Documented” is not an access control. With `--antenna-power` and no token, anyone on the reachable network can turn it on, and a web page the owner visits can do so through DNS rebinding. Refuse to start with the flag and an empty token. Loopback alone is insufficient: rebinding, tunnels and local proxies reach it. Keep the token out of links.

3. **The default is right** (default-deny), but `powers:false` is only an assertion by the driver, not something the server can verify. Trust it for shipped/reviewed drivers only; an own or imported driver should not be able to exempt itself without explicit admin trust. A wrong or stale declaration still permits voltage.

4. **Yes.** Anyone allowed to tune should be able to remove the hazard, especially a relay-link holder who can never turn it on. A dark preamplifier or unpowered transverter is less harmful than an energized antenna. Log it; do not require an admin key to turn off.

5. **Close #124: no. Merge B: no.** Conditions are in the findings.

### Findings

**1. The guard is skipped by key name — sure skip, driver naming suspected.**
`web.rs` and `remote.rs::allowed` call the guard only when `may_switch(update)` is true. That returns false when every key is in `NO_SWITCH` or `chooses()`. Yet top-level switch/setting ids are supported. Where a driver names a powering control `listen`, `rate`, `gains`, `freq`, `expect`, `fft`, `take` or `give`:
`POST /api/tune {"listen":true}`
`may_switch` is false, so neither `kept_off` nor `unpowered` runs; `worker::tune` receives the update. This bypasses `--antenna-power` on a bridge and the refusal on a relay. In B, a described setting with such a key defaults to powering and still skips the check.

**2. Settings and top-level unknown ids are not refused — sure from code, reachability suspected.**
Main `powering` reads only `limits.switches`. `POST /api/tune {"settings":{"bias":true}}`, or top-level `{"bias":true}` where `bias` is a driver setting, passes both bridge and relay. B classifies described settings, but its unknown check scans only `update["settings"]`, not top-level keys. `POST /api/tune {"undescribed":true}` therefore passes if the driver accepts top-level settings; B itself checks `update.get(id)`. The rule “a setting the radio does not describe is refused” is false there.
`jobs::powers` in B builds a synthetic status with switches only, no `limits.params`: nested settings are always refused, top-level settings are never classified. Sequence: tuning-token holder creates a job with `{"tune":{"bias":true}}`; `jobs::powers` passes it.

**3. Stored starts keep powering fields — sure cleanup misses them; application without a guard is suspected.**
`front.rs` removes the whole `"settings"` object and top-level powering switch ids. It does not, in the shown loop, remove top-level setting keys or the nested `"switches"` map, although `kept_off` expects both places. A saved start containing `{"switches":{"bias":true}}` or top-level `{"bias":true}` survives cleanup and is applied on import or restart without a tuning request. The same holds for any bridge-side stored configuration; none is shown cleaned.

**4. DNS rebinding defeats the origin check when no token is required — sure.**
Start the bridge with `--antenna-power`, no token. Owner visits `http://evil.example:8123/`, resolved to 127.0.0.1. The page sends:
`fetch('/api/tune',{method:'POST',body:'{"switches":{"bias":true}}'})`
Host and Origin are both `evil.example:8123`, so `own_page` returns true; the flag bypasses `kept_off`; voltage is on. The same request from a foreign origin is correctly rejected, but an Origin-less client is accepted and a token would be the real barrier. Only `/api/tune` receives this check; other POSTs reach `worker::answer` with the token check alone.
