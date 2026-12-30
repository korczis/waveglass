# Receive profiles

A profile says what a radio receives: which compiled receiver runs, what its settings may be and how it is
shown. It is data, a short [Rhai](https://rhai.rs) script that answers one map. Put in while Waveglass runs,
it is there at once in the page, over HTTP and for agents. Nothing is built and nothing restarts.

`profiles/receive/**/manifest.rhai` are the shipped ones. `node scripts/profiles.mjs` checks them and writes
`server/profiles.json`.

## Your first receiver

Some handheld radios send with half the usual deviation. The shipped narrowband receiver hears them, but
quietly and with the neighbour's channel in it. The whole receiver for them is
[`voice-narrow.rhai`](../docs/examples/profiles/voice-narrow.rhai):

```rhai
compose([base("waveglass.profile.analog.fm.voice"), #{
  id: "local.profile.analog.fm.voice-narrow", version: "1.0.0",
  label: "Narrow voice (2.5 kHz)", short: "NFM-N",
  about: "Voice sent with 2.5 kHz of deviation, on channels 6.25 or 12.5 kHz apart.",
  parameters: #{
    width: #{ min: 4000, max: 10000, "default": 8000 },
    deviation: #{ "default": 2500 },
    audio_cut: #{ "default": 3000 },
  },
  presentation: #{ step: 6250 },
}])
```

1. In the page open **Sound**, then **Receivers…**. The text there is this example.
2. **Check and add.** What is wrong is said with the field or the line, and then nothing changes.
3. Choose **Narrow voice** beside the quick buttons. Its three settings appear with their ranges.

`test/profiles.cjs` does this in a real browser, on a server and in the public page, and measures the tone it hears.

## Where a package lives

| Put in | Who may | Who receives with it |
| --- | --- | --- |
| the page of a server | who has its admin key (`waveglass admin-key`) | every radio of that server, for everybody; kept in `<state>/profiles` |
| the public page | you | the simulated radio and a HackRF on this computer; kept in this browser |
| the page of somebody else's radio | who runs that radio, on their server | |

Over HTTP:

```sh
jq -Rs '{source: .}' docs/examples/profiles/voice-narrow.rhai |
  curl -H "Authorization: Bearer $WAVEGLASS_ADMIN_KEY" -H 'Content-Type: application/json' -d @- http://127.0.0.1:8073/api/profiles
```

`GET /api/profiles` lists what is installed. `POST /api/plan` says what a tuning would come to and changes
nothing. `DELETE /api/profiles/<id>` takes a package out, unless a radio receives or starts with it. An agent
has the tools `receiver_profiles`, `receiver_profile`, `receiver_plan` and `receiver_apply`, and installs nothing.

## The map

| Key | What it is |
| --- | --- |
| `schema`, `host` | `1` and `1`: the form of the map, and of the blocks and functions it counts on |
| `id` | `<namespace>.profile.<name>`: small letters, digits, dashes. `waveglass.` is for the shipped ones |
| `version` | three numbers |
| `label`, `short`, `about` | at most 80, 12 and 600 characters |
| `group` | where it belongs, such as `["analog", "fm"]` |
| `compose` | the blocks by a name of your own: `#{ block, from }`. `from` is `source` or `<name>.<output>` |
| `rules` | optional: an expression for a decision, see [Rules](#rules-your-own-decisions) |
| `parameters` | for each setting a part of what the block takes: `min`, `max`, `step`, `values`, `default`, `label`, `help` |
| `presentation` | `step`: the dial's step, Hz. `stay`: seconds a scan stays. `occupied`: how wide a signal is on the air, Hz. `dc_guard`: how near the centre the radio's own carrier disturbs, Hz |

`base("<id>")` is a shipped profile as a map, and `compose([a, b])` lays `b` over `a`, key by key, so a
package says only what differs. `default` is a word of Rhai's own, so it stands in quotes.

## The blocks

| Block | Gives | Settings |
| --- | --- | --- |
| `waveglass.block.receiver.fm-broadcast` | audio, level, station | `width`, `deemph`, `stereo`, `blend` |
| `waveglass.block.receiver.fm-voice` | audio, level | `width`, `deviation`, `audio_cut`, `squelch`, `hang`, `afc`, `ctcss` |
| `waveglass.block.receiver.am-voice` | audio, level | `width`, `squelch`, `hang`, `afc` |
| `waveglass.block.algoglyph.usb`, `.lsb` | audio, level | `width` |
| `waveglass.block.analysis.spectrum` | spectrum | none |
| `waveglass.block.sink.audio` | what you hear | none |
| `waveglass.block.algoglyph.<row>` (15: PSK, QAM, APSK) | level, symbols; no sound | `symbol-rate`, `rolloff`, `carrier-loop` |

The fifteen receivers of symbols have no package here. Their profiles, `waveglass.profile.symbols.<row>`, are
derived from algoglyph's list by `scripts/profiles.mjs`, with every range, default and text. Numbers are whole:
where a kernel wants a fraction, `per` in the parameter says how many units make one (`rolloff` 35 is 0.35).
The receiver can say locked at a wrong symbol rate too, so the rate has to be known.

A package may stand on one of them. [`tetra-carrier.rhai`](../docs/examples/profiles/tetra-carrier.rhai) says of
the π/4-DQPSK receiver what a TETRA carrier has: 18,000 symbols a second, a roll-off of 0.35 and channels 25 kHz
apart. Its points show whether the carrier is held, how clean it is and how far off its frequency; what is sent
over it is not read. `test/dsp.test.mjs` holds it to a carrier made in the test; it was not tried on the air.

Their contracts are in [`blocks.json`](../native/profile/blocks.json) and in the answer of `GET /api/profiles`.
`server/mcp.json` and `server/openapi.json` repeat some of their limits, and `node test/profiles.test.mjs`
refuses a difference.
A receiver is one block: a profile sets it and cannot change its inside. Another kind of demodulation needs
a kernel in [algoglyph](https://github.com/korczis/algoglyph), a contract here, its two bindings
(`native/receiver.rs`, `src/dsp.js`) and a new build.

`squelch` (dB) is how far a signal must quiet the noise above the voice before it is heard; `0` is always open.
The shipped voice profiles have it on, so that an empty channel is silent: FM at 4 dB, AM at 2. Both were chosen by
measurement. Speech as understandable as the other's is let through, and noise alone never opened either in ten minutes. Silence
does not mean that nobody is there: a weaker voice is shut out too, until you open the squelch.

| Voice over the noise of its channel | FM at 4 dB lets through | AM at 2 dB lets through |
| --- | --- | --- |
| 2 dB | 2 to 10 % (index 0.50 to 0.61) | 0 % (0.50) |
| 3 dB | 93 to 99 % (0.55 to 0.65) | 6 % (0.54) |
| 4 dB | 100 % (0.58 to 0.70) | 24 % (0.56) |
| 5 dB | 100 % | 97 % (0.58) |
| 6 dB | 100 % | 100 % (0.60) |

The index is STOI, a calculated measure of how much of speech is understood, 1 being all; the two numbers of FM are for
2.5 and 5 kHz of deviation. In AM the noise came as near as 1.8 dB to opening it, so a rare click is possible; 3 dB is
safe from that and loses voices under 7 dB.
**Limits:** two synthetic voices in white noise, no recording from the air. A hum, a pulse or a neighbour's carrier on an
empty channel is not covered and may open it.

A steady carrier beside a station makes a tone with it, and a tone above the voice looks like noise to the squelch.
Measured with the station 15 dB over the noise of its channel. The number is the index with the squelch open; alone the
station has 0.93 in FM and 0.81 in AM. "Shut" is what the usual squelch does with it:

| Line beside the station | FM: as strong | 5 dB weaker | 10 dB weaker | AM: as strong | 5 dB weaker | 10 dB weaker |
| --- | --- | --- | --- | --- | --- | --- |
| 1 kHz | heard (0.48) | heard (0.81) | heard (0.86) | heard (0.67) | heard (0.75) | heard (0.78) |
| 3 kHz | shut (0.41) | heard (0.83) | heard (0.87) | heard (0.74) | heard (0.78) | heard (0.79) |
| 5 kHz | shut (0.39) | **shut (0.89)** | heard (0.93) | **shut (0.76)** | **shut (0.79)** | **shut (0.80)** |

**Limit:** a steady line about 5 kHz beside the station can keep the squelch shut though the station would be understood,
in AM even a line 10 dB weaker. Open it by hand then. A lower setting is no cure: in FM 2 dB lets that station through,
but ten minutes of empty noise read up to 2.2 dB, and in AM the usual 2 dB is shut already.

`hang` (ms) is how long the squelch stays open after the signal has gone, so that a short fade does not cut a word;
what is heard meanwhile is the noise. `0` shuts it at once.

`afc` (Hz) is how far the channel may follow a transmitter that is off its frequency; `0` leaves it where it is
tuned. Narrow FM follows 2500 Hz, AM none.

What is left of the offset stands in the sound as a constant and takes its room. Above the full scale of 5 kHz it clips:

| Off the dial | A handheld, 2.5 kHz of swing: not followed / followed | A ship, 5 kHz of swing: not followed / followed |
| --- | --- | --- |
| 1 kHz | 0 / 0 % | 21 / 0 % |
| 2 kHz | 0 / 0 % | 33 / 0 % |
| 3 kHz | 21 / 0 % | 40 / 13 % |
| 4 kHz | 42 / 0 % | 29 / 28 % |

The table counts clipped samples of a 1 kHz tone, 30 dB over the noise of its channel of 12 kHz.
A carrier read more than 4.5 kHz off is a neighbour's, and the channel stays where it is tuned. Without that a voice 10 kHz
away and 30 dB over the noise took a CB channel over, and a weaker call in it was lost.
**Limits:** the loud words of a transmitter more than 2.5 kHz off can still clip. A neighbour 10 kHz away and 30 dB over the
noise, or 12.5 kHz and 60 dB, is heard in a channel of 12 kHz and opens its squelch. While it speaks over a call here, the
two are read as one carrier and the channel sways: a call 10 dB weaker than such a neighbour kept 14 dB over all else with
`afc` at 0 and 6 dB with 2500. Set `afc` to 0 then. A steady carrier less than 4.5 kHz away is followed. All of it is synthetic.

`ctcss` names the low tone under a voice, about a second after it began. All 50 common tones were told apart, each sent up
to 0.3 % too high or too low; one farther off is not named rather than taken for its neighbour.

`squelch`, `hang`, `afc` and `ctcss` change while somebody speaks. On a radio's own receiver the voice goes on; in the
receiver of the page a new `squelch` or `hang`, and everywhere a new `width`, cuts it for about 30 ms.

## Rules: your own decisions

A package may put an expression in the place of a decision. This one opens for one group on a shared channel
([`only-our-group.rhai`](../docs/examples/profiles/only-our-group.rhai)):

```rhai
rules: #{ squelch: "usual && tone_hz == 88.5" },
```

| Rule | Asked | Knows | Answers |
| --- | --- | --- | --- |
| `floor` | once a look | `usual`, the floor at its places along the band, dBFS; `median` | such a list, or one number |
| `squelch` | once a block | `usual`; `open`, as it was; `noise_db`, against an empty channel; `level_db`; `tone_hz`, 0 without one; `off_hz`; `open_db`, `close_db` | `true` or `false` |
| `afc` | once a block | `usual`; `before`, the correction so far; `off_hz`; `tone_hz`; `heard` | the correction, Hz |

`usual` is what would be decided without the rule. Beside Rhai's arithmetic there are `pick(when, this, that)`,
`raise(floor, dB)`, `lower(a, b)` and `higher(a, b)`. Numbers are given to a tenth.

A rule only computes. It reaches no file, no network and no radio, and cannot transmit. One that is misspelt is
refused with its name; one that fails later leaves the usual decision, and the page says so under **Sound**.
The page shows the expressions of a package before it takes it. Over HTTP, read them in the refusal
`carries_rules` and send the package again with `"accept_rules": true`.

To see what the curve of the noise floor changes, put in
[`one-flat-floor.rhai`](../docs/examples/profiles/one-flat-floor.rhai): one number for the whole band.

## From modes to profiles

Nothing has to change. `wfm`, `nfm`, `am`, `usb`, `lsb` and the names of
the symbol receivers (`qpsk`, `qam-16`) are short names of shipped profiles; [the reference](../docs/reference.md#receivers)
lists them all.

| Before | Now, beside it |
| --- | --- |
| `?m=nfm&bw=11` in a link | `m` takes any id; other settings are `p.<name>`, such as `p.deviation=2500` |
| `?m=nfm&sq=12` in a link | `p.squelch=12`; `sq` is by level and counts only where a receiver has no squelch of its own, `p.squelch=0` opens it |
| `{"mode": "nfm", "width": 11000}` | `{"profile": "waveglass.profile.analog.fm.voice", "parameters": {"width": 11000}}` |
| `deemph`, `blend`, `stereo` in an answer | the same values also in `parameters` |
| `limits.modes` in the status | `limits.profiles`: every profile, with its settings |
| a band's `mode: "am"` for a band only looked at | `mode: "waveglass.profile.analysis.spectrum"` and `hear: "am"` |

Send `expect` with the `configuration` you read, and a change somebody else made in between is not overwritten.
