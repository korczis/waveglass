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
  tuning's own, and among `switches` it is judged. Such an id needs no refusal when a record is loaded: it can only
  make tunings be refused that need not be.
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
