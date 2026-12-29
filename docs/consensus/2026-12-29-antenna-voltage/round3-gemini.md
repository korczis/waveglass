**1. Earlier findings**

- **Still open (sure):** `own_page` still accepts dotless and `.local` `Host` over HTTP. Since cutting voltage needs no token, a LAN attacker answering for that name can still `POST /api/tune` `{"switches":{"biastee":false}}` via a browser to a local/firewalled bridge. `#124` waits on the `feed` fix below.
- **Resolved (sure):** Round 2 claims (`{"inhibit":false}`, `{"biastee":false,"switches":{"biastee":true}}`, `Gate::Many` stripping, `Radio::switches()` via `Record::told()`, single token read) are fixed.

**2. New issues in the change (gravest first)**

- **Stops an off (sure):** In `Gate::judge` (`native/server/drivers.rs`), when a powering switch and powering setting share a name (`feed` in `a_tuning_of_many_names_is_held_by_each_of_them`):
  - With switch `feed` on and setting `feed` `false`, `{"feed":false}` becomes `{}` (`powering` omits the switch; the setting pass deletes `"feed"`), leaving switch `feed` on (`tests/drivers.rs` asserts `Ok(json!({}))`).
  - With both `true`, `{"feed":false}` is refused (`Held::Powers`). Only `{"switches":{"feed":false}}` turns it off.
- **Voltage via import (sure):** In `native/server/front.rs`, `PATCH` drops non-`TELLS` `device` keys when `r.driver != was.0`, but `PUT` (`unpower(r, &was.device)`) keeps them even when changing `r.driver` to a SoapySDR module that applies old keys as settings.
- **Suspected:** `unpower` leaves non-`SHORT` top-level keys in `start`, which could set future `params` on import. `base(...)` (`native/rhai/driver.rs`) is unshown; extending a silent stored driver might allow `powers_antenna: false`.
- **Lockout (sure):** None new, beyond refusing `{"lna":8}` if a custom driver names a powering switch `lna`.

**3. Verdict: Merge yes with a condition.**

In `Gate::judge` (and `tests/drivers.rs`), keep `switches[id]: false` for `{"feed":false}` when `id` is a powering switch and the setting stands at `false`; in `PUT`, drop non-`TELLS` `device` keys when `r.driver != was.driver`.
