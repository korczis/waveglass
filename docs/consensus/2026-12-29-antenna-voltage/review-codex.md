**Close #124 — Yes, with a condition.** Verify that every path to the hardware enforces the same rule, including jobs and restart. The excerpts establish no unconditional way to energise a correctly described switch on a default bridge.

**Merge #127 — No.** The default is right, but the implementation makes exceptions that the proposal does not justify.

## Findings, gravest first

1. **A driver's declaration can override a known hazard. Confirmed in the guard, hardware consequence conditional.**

   Start with a shipped switch marked `powers_antenna: true`. Have the running driver describe the same switch as `false`. Submit `POST /api/tune` with `{"switches":{"bias":true}}`. `powering()` trusts the runtime Boolean over the shipped record. B similarly trusts `powers: false`.

   A driver installed and reviewed by the operator can be a trust boundary. A description supplied by an imported or remote device cannot establish its own exemption. Preserve known hazards across conflicting descriptions. Require operator-trusted evidence to downgrade one.

2. **The guard and the hardware may interpret different requests. Confirmed gaps in classification, suspected bypasses.**

   With a test driver defining a powered switch named `rate`, submit `{"rate":true}`. `may_switch()` skips inspection. Also test a spelling alias such as `{"Bias":true}` and a malformed `switches` container. Unknown top-level names escape the unknown-switch check. Whether the worker accepts these forms is missing. For recognised names, `0`, `"false"` and `null` correctly count as potentially on.

   Read status from driver A, which describes a switch as harmless. Replace A with driver B, where it powers the antenna, before applying the tuning. The excerpts show no binding between inspection and execution. Conversely, the ordinary on → off → stale tuning race is covered by removing both spellings of the recognised switch.

   Repeat these tests through job creation, execution, import and restart. Save a powered configuration, turn it off, then restart. Verify that neither stored state nor a driver default restores power without authorisation. B's job check has no `limits.params`, and import removes only the `settings` container. Test flat setting names expressly.

3. **B mistakes Boolean `false` for a universally safe setting. Confirmed.**

   Submit `{"settings":{"unknown":false}}`. The unknown-setting check lets it through. Now describe a protected setting `bias_inhibit` currently `true` and submit `{"settings":{"bias_inhibit":false}}`. The guard forwards the change. An active-low control could energise the connector.

   Reject unknown settings regardless of value. For protected settings, strip exact echoes and refuse every other value unless its safe direction is explicitly established. Remove the `*is == true` shortcut for settings. It accepts unequal values, although it subsequently strips them. The JavaScript validator also excludes protected non-switch settings, and the diff shows no caller of `harmless()`.

4. **The opt-in permits unauthenticated physical control. Confirmed. Browser bypass conditional.**

   Start with `--antenna-power` and no token. A reachable caller can submit `{"switches":{"bias":true}}`. Documentation makes this intentional but does not sufficiently protect the hardware. Refuse startup without a token, including on loopback.

   An ordinary foreign-origin browser POST gets 403, including a simple POST. Missing Origin passes. Ordinary dotted HTTP rebinding fails `own_page()`. Matching HTTPS authorities pass, subject to TLS working at the destination, as do certain local names. No general rebinding exploit is established. Validate Host against configured authorities independently of Origin.

5. **Any tuner can interrupt the antenna supply. Confirmed.**

   An administrator enables bias. A tuner submits `{"switches":{"bias":false}}`, possibly from a stale page. The guard forwards it. A relay guest can therefore interrupt a powered installation.

   Reserve both transitions for the power authority by default. Offer an explicit operator option for unrestricted emergency shutoff where the installation warrants it.