**Verdict: no.** One earlier finding was dismissed too broadly, and the relay’s new protection has a gap that matters for #127.

1. **Potential unauthorized voltage through the relay.** Send `{"inhibit":false}`. Radio A describes `inhibit` as a switch. `Gate::Relay` permits its off value, and `rests` returns false, so no `judged` travels with it. Replace A with radio B, started with `--antenna-power` and accepting the relay’s token, where `inhibit` is a setting whose false value enables voltage. B has no judgement to check. The same issue arises with `{"lna":1}` because `rests` exempts numeric short names.

   The missing judgement is certain. Exploitation depends on B accepting those flat setting names, which the supplied radio code does not yet implement. Bind the judgement whenever interpretation depends on the radio. The Lean proof assumes that binding.

2. **Confirmed failure to turn voltage off.** The collision finding remains open. On a radio with a powered switch named `rate`, currently on, send:

   ```json
   {"rate":2000000,"switches":{"rate":false}}
   ```

   `powering` mistakes the sample rate for an on request. The non-admin server refuses it. The relay and restricted bridge strip both occurrences, leaving the voltage on. Worse, if `switches` itself is an admissible switch name, even `{"switches":{"switches":false}}` fails this way. Match flat switch names exactly as the radio does.

3. **Confirmed compatibility loss.** A harmless `{"switches":{"agc":true}}` through the new relay to an older bridge is refused because of `judged`. This is an intentional restriction, but authorized tuners lose that operation until the bridge is upgraded.

4. **Conditional token defect.** `Own::open` reads the token twice. A callback returning a valid token first and an empty one second creates an unrestricted power-enabled bridge. Read it once. I see no demonstrated remote means of changing the production environment between reads.

The shipped-record override appears repaired. The owner settled the off-policy disagreement. I see no demonstrated unauthorized voltage path in the currently implemented switch-only radio, but would keep #124 open pending the collision fix and regression tests.
