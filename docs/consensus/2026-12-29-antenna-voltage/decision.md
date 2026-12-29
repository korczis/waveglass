# Decision: who may put a voltage on a radio's antenna

2026-12-29. From the brief, three reviews that did not see one another (`review-codex.md`, `review-gemini.md`,
`review-deepseek.md`), and tests of their claims against the real program. The reviewers saw excerpts of the code
as it stood then. What they say is a claim; what stands below was run, unless it says that it was read.

## Where all three agree

- **The default of #127 is right.** A setting that a radio describes itself counts as powering the antenna until it
  says that it does not.
- **`--antenna-power` without a token should not start.** That it is documented is not enough.
- **#127 was not to be merged as it stood.** Its author has changed it since: a setting's "off" is a value like any
  other, an undescribed name is refused whatever its value, and every way to a radio goes through one gate, proven in
  `proofs/Waveglass/Drivers.lean`. The reviewers have not seen that version.

## Where they part

- **Turning off.** GPT-6 and Gemini: not everybody, since whoever may tune could cut the supply of a mast amplifier.
  DeepSeek: everybody, since that ends the hazard.
- **#124.** GPT-6 would close it once every path is checked, the two others not yet. The paths are checked below.

## How the claims were tested

About 600 tunings each were sent to the program of one radio, to the server of many and through the relay. The radio was the
simulated one, with a driver whose twenty switches all power the antenna and carry the names a tuning uses for
something else. After every tuning the radio was asked what is on (`native/server/tests/volts/mod.rs`). No device was
opened.

## What held, and is mended

| Claim | What was seen | Now |
|---|---|---|
| A program's `powers_antenna: false` beats the shipped record (GPT-6) | The relay let `{"switches":{"biastee":true}}` through and it came on | A shipped "yes" stands. A shipped record whose file lacks the mark is given it as it is read, so an import, a job and the radio go by it too |
| The status is read from one radio, the tuning reaches the next (GPT-6) | Through the relay, a switch came on at a radio started with `--antenna-power`, judged by the harmless one before it | A tuning that turns something on carries `judged`, what it was judged on. The radio refuses it if its own switches say otherwise, and a program too old for that word refuses the word |

The second is the relay's alone: the program of one radio judges in its own process, and a server of many reaches
each run of a radio by an address and a secret of that run (read).

## What did not hold

- **A switch named like a key of a tuning** (`rate`, `listen`; DeepSeek, Gemini, GPT-6). By itself such a name is read as the
  tuning's own, and among `switches` it is judged. Such an id needs no refusal when a record is loaded. This was held
  too broadly: beside the tuning's own word its "off" got lost (the second round, below).
- **Another spelling** (`Bias`), a `switches` that is no object, `0`, `"false"`, `null`, a name said twice. All refused, or
  read alike by the guard and the radio.
- **A stored start that keeps the switch among the others** (Gemini, DeepSeek). An import loses it in both places. A
  start that the admin key stores is kept, which is that key's right, and a job begins without the voltage over it,
  also when the server finds the job as it starts.
- **An import with a name that nobody knows.** The radio does not start, and says which name.
- **A record that leaves the mark out.** A driver of one's own that does so for a known switch is refused as it is read.
- **A plan, an agent's tools, a receiver's package.** A plan changes nothing, the tools go the way of any tuning, and a
  package that names switches is refused.
- **DNS rebinding with `http://evil.example`** (DeepSeek). `own_page` refuses a name with a dot over plain http, 403,
  also at a program started with `--antenna-power`, which then needed no token.

## The second round

The same three reviewers read the mended version (`round2-codex.md`, `round2-gemini.md`, `round2-deepseek.md`). Verdicts: no; yes
with a condition; yes with a condition. Each claim was tried again, on the program of one radio, on the server of many and
through the relay, with an invented driver on the simulated radio (`native/server/tests/volts/mod.rs`, `off_gets_through`).

| Claim | What was seen | Now |
|---|---|---|
| A name said by itself is one radio's switch and the next one's setting, whose "off" may be the dangerous side; `{"inhibit":false}` and `{"lna":1}` carry no `judged` (GPT-6, Gemini) | It went on without it. No radio takes such a setting yet, so no voltage came on | A name by itself carries `judged`. A number or "off" for `lna`, `vga` or `amp` does not: instead a record that calls a setting so, or like a part of a tuning, is refused as it is read |
| `{"rate":2000000,"switches":{"rate":false}}` does not turn off a switch called `rate` (GPT-6) | True: refused by a server of many. The program of one radio and the relay answered 200 and left the voltage on | A tuning's own word says nothing of a switch: such a one is meant among `switches` alone, as the radio reads it |
| `{"biastee":false,"switches":{"biastee":true}}` is dropped and nothing is said (Gemini) | True where the switch is on | "Off" said beside "on" counts, in either order, and goes on as "off" |
| A server of many refuses a switch sent as it stands, 401, which the two others let by (Gemini) | True | All three take it out and let the rest go on. It stays as it is |
| `Radio::switches()` lacks the described settings of the status, so a judgement would never agree (DeepSeek, Gemini) | True once a radio has any. It also lacked what they stand at, so a server of many could not tell what stands | Both are made by one function, `Record::told`, with what everything stands at beside it. A radio with an invented setting takes a harmless switch over the relay, 200 |
| `Own::open` reads the token twice (GPT-6) | True. Nothing outside the program could use it | It is read once |

**The first round refuted the second of these wrongly.** DeepSeek had said it of `rate`, and it was right. What was tried was another request: `{"rate":true}` alone, and `rate` among `switches`
going **on**. Both were and are refused. Nobody had sent the sample rate beside the switch going off.

What was wanted both ways could be had for a short name: "off" reaches a program older than `judged`, and no radio
reads it as a setting. For any other name by itself an older program refuses the request with or without that word,
so nothing is lost; "off" among `switches` never needs it. That an older program is refused harmless switches from the
internet until it is updated (GPT-6) stands as decided. A start-up tuning that the admin stores may still hold a name that no record knows (Gemini):
such a radio does not start, and says which name. Lean proves the rule for a switch (`off_gets_through`,
`no_on_passes`, `only_what_stands_is_dropped`, `closed_gates_are_alike`, `off_alone_is_no_settings`), and
`native/server/tests/drivers.rs` holds the program to its 480 cases.

## The third round

The same three read the version of the second round and of the two gaps below (`round3-codex.md`, `round3-gemini.md`,
`round3-deepseek.md`). Verdicts: no; yes with a condition; yes with a condition. All three name the first of these.

| Claim | What was seen | Now |
|---|---|---|
| An import that gives a radio another driver keeps what the admin had stored in `device` for the first (all three) | True: `{"serial":"7","bias":"true"}` went whole from one driver to the next. A change of the driver alone already dropped it | Only what was stored under the same driver counts as known |
| `{"feed":false}` is dropped where a switch and a setting are both called `feed`, the switch is on and the setting stands at "off" (GPT-6, Gemini) | True at the gate, and a test even expected it. No record has such a pair | The "off" goes on, for the switch. A record that calls both alike is refused as it is read |
| An import under a driver whose powering switch is called `rate` or `switches` loses the sample rate or all switches (GPT-6) | True | A tuning's own words stay, and such a switch is taken out among `switches` |
| An import keeps a described setting that its start names by itself (DeepSeek), or any name that is no short one (Gemini) | True. No shipped record describes a setting, and a radio does not start with a name it does not know, but the next driver may know it | An import keeps by itself only a tuning's own words and what this driver's record has |
| A driver of one's own that stands on a stored one which keeps silent brings an explicit "no" along (Gemini, suspected) | Not so: it is silent too, refused when new and counted as powering when stored. A "no" is there only where its author writes it | A test holds it |

The name without a dot in the Host header (Gemini, again) stays as decided below.

## Two gaps beside the gates

A review of #169 by a session that had not seen it found no way past the three gates with the shipped records. It found
two older gaps beside them, and suspected a third. Each was tried on the simulated radio with an invented driver.

| Gap | What was seen | Now |
|---|---|---|
| A driver of one's own whose switch leaves `powers_antenna` out | "Not said" became "no": the switch was on from the start, and whoever may tune could turn it on | A switch that sets something of the device has to say it, or the file is refused with its line. A file that is stored already runs on, and its switch counts as powering the antenna, off at the start, until the file says otherwise |
| An import or a stored start with a switch that this driver does not have | It was kept, and would have come on with the next driver that has it | An import drops it, and a radio that is given another driver loses it, unless the same change says it anew |
| `device` of an import, such as `biastee=true` | It was kept, and goes to SoapySDR as what opens the device. Read in the published sources, not tried: SoapyAirspy writes each argument that is named like a setting of its own, its bias tee among them, and SoapySDRPlay writes every argument it does not use to open the device. SoapyRTLSDR and SoapyHackRF set no voltage by it | An import keeps what tells one device from another (`serial`, `label`, `index`, `tuner`, `mode`) and what this server already had for that radio. Another driver keeps the first alone. What the admin sets for a radio stands |

The same review named the cause of the 401 at a server of many (above), and that the page sent a powering switch again
after "Take over" when it could not draw it, its label being too long. The page now goes by all the radio said, drawn
or not, and leaves a described setting that may power the antenna out of what "Apply" sends.

Open: `match` of a driver of one's own goes to SoapySDR as well. Whoever writes such a file is trusted with it, as with
its switches; it is not read for words that a module may take as a setting. The page knows the switches of all shipped
records at once, the server those of the radio's own driver, so the page can hold a harmless setting for one that
powers the antenna, never the other way round for a radio that says it.

## The Host header stays as it is

Gemini's narrower case is right in principle: `own_page` takes a name without a dot, and one in `.local`, over http.
An attacker would have to answer for such a name on the victim's own network (mDNS, or its DNS server or search
domain) and serve the page on the radio's port. Whoever stands there can already ask an open program directly; the
way round matters only for a program that listens on this machine alone or behind a firewall. To hold Host against the
program's own names would refuse reverse proxies, names of containers and aliases until each is named in `--origins`.
A token closes it without that price, and the program no longer opens this way without one (below).

A request without an Origin comes from a program, not a page: browsers name the site on a POST.

## Decided by the owner

Asked by the session that coordinates the work, and passed on by it, 2026-12-29:

> Souhlasíš, aby se program s --antenna-power bez hesla nespustil a aby napětí směl vypnout každý, kdo smí ladit?

> ano, souhlasím s obojím

In English: "Do you agree that the program with --antenna-power does not start without a password, and that whoever
may tune may turn the voltage off?" "Yes, I agree with both."

1. **`--antenna-power` does not start without a token**, on this machine alone either: without one, whoever reaches the
   program could turn the voltage on. A token that is empty or of blanks is none. `Own::open` in `native/server/web.rs`
   refuses it before a radio is opened, and says how to set one; `an_open_bridge_has_a_token` in
   `proofs/Waveglass/Drivers.lean`. The option is `bridge`'s alone: a server of many radios asks for its admin key, and
   the relay lets nobody.
2. **Whoever may tune may turn such a switch off**, at the program of one radio, at a server of many and over the
   internet: "off" ends the hazard and must not wait for a key. The price is known: a stranger who may tune can cut a supply
   that others need, and cannot give it back. A test holds it at each of the three. A setting's "off" stays a value like
   any other, since of a setting nobody can tell which side is safe.
