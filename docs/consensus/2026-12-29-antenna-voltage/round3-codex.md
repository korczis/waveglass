**Verdict — no merge.**

1. **Confirmed import gap, potential voltage.** `Front::unpower` receives the previous device arguments by radio ID alone on `PUT`. Unlike `PATCH`, it does not check whether the driver changed.

   Start with radio `a` on `rtlsdr`, with the admin having stored `{"device":{"biastee":"true"}}`. Import the same ID with `{"driver":"airspy","device":{"biastee":"true"}}`.

   The filter certainly retains the argument. Whether voltage appears depends on the destination module accepting that spelling and applying it on open. The old driver's approval carries across hardware. Pass an empty `known` on driver changes and test the import path.

2. **Confirmed lost off in the gate model.** `a_tuning_of_many_names_is_held_by_each_of_them` explicitly expects `{"feed":false}` to become `{}` when the switch is on and the same-named setting stands at false. The setting's unchanged-value removal consumes the switch's off. `{"switches":{"feed":false}}` survives. No current radio implements described settings, so this is latent. Resolve the ambiguity before enabling them.

3. **Confirmed loss of legitimate startup values.** Import `{"start":{"rate":2000000}}` under a driver with a powering switch named `rate`. `unpower` removes the sample rate. A powering switch named `switches` likewise removes the whole nested map, including harmless switches. Apply the same name distinction as `own_word` here. Actual startup failure remains unproven.

**Earlier findings:** I see none wrongly refuted or still open in the live tuning paths. The older-program compatibility restriction was explicitly accepted. I see no demonstrated new tuning-only voltage bypass or authorized-user lockout. The import discrepancy blocks merge.