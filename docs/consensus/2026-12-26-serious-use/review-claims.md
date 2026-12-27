<!-- Claude Sonnet as a hostile auditor of claims, alone with the brief and the repository, 2026-12-26. -->
# Hostile review: waveglass positioning for incident readers

Reviewed from code and records at `a0967147`; nothing was run. Paths are relative to the repository.

## Findings that decide the rest

1. **"Quiet" is an overclaim.** After 30 or more looks without a hit the engine says "in use less than X % of the time" (`native/core/ledger.rs`, `native/survey/lib.rs`). But a hit comes only from at most 16 peaks per frame, 10 dB over the floor (`native/spectrum.rs`, `native/core/signals.rs`). A weaker transmitter in a busy span counts as not heard. Each frame samples a short slice (`docs/guides/principle.md`), and consecutive looks are not independent trials, so the rule of three does not carry. The survey also counts 80 % of the span as seen (`native/core/watch.rs`); the HackRF record calls 75 % usable (`drivers/hackrf.json`).
2. **No record is fit to hand over as evidence.** The SigMF metadata has no hash, signature, operator, location, gain, antenna, software version or clock status. Time comes from the host clock and earlier captures are back-computed (`native/sigmf/lib.rs`). It holds only the 400 kS/s channel at the dial, only while someone watches or listens (`features/iq-recording.md`). Audio is a browser file (`features/recorder.md`).
3. **Listening is open to whoever reaches the server.** The token guards tuning, not audio, IQ or `/api/recording` (`native/server/front.rs`), and none is set by default (`README.md`).
4. **No interception notice.** I found none in the README, guides or landing.
5. **The landing's first button opens "a real radio"** (`app/?remote=home`, `site/templates/index.html`). If that host allows `LISTEN=all`, the public hears whatever it receives. Verify before anything ships.

Receive-only holds for the server and the WebUSB HackRF. The product also transmits through a Flipper Zero, including from the device's own buttons (ADR 0016). `principle.md`'s "A radio only ever receives here" is false.

## 1. Situations of real use

In every case: keep this off the suspect network, do not discuss it in the suspect room, do not touch a found object, and record that a negative result proves nothing. Stop and call a TSCM specialist or the police if there is a threat, a found device, extortion or anything destined for court. Call incident responders for any intrusion.

| Reader sees | First ten minutes | Tool shows | Cannot show |
|---|---|---|---|
| Suspected analogue audio bug | Make a known test sound, look near it, headphones only | Spectrum, WFM/NFM/AM | Digital, encrypted, burst, hopping, wired or recording-only devices |
| Unexplained carrier near a site | Compare site active and inactive, note gains | Spectrum, survey, changes | Source, direction, distance, owner |
| Handheld radio traffic around premises | Confirm legal basis first, note occupancy | PMR446/2 m/marine views | Digital voice content, who speaks |
| 433.92 MHz sensor or remote activity | Open the Devices tab | Four listed protocol families (`protocols/`) | Other protocols, rolling codes, device identity |
| Intermittent interference, alarm link failing | Watch the band, note times | Uncalibrated level changes | Proof of jamming |
| A transmission just heard | Save it now, hash it outside the tool, write down who and when | Last 30 s by default, via the API | Anything not tuned; chain of custody |

## 2. What must be refused, in print

- "Is my room, car or office clean?" Never.
- Finding GSM/LTE bugs, GPS trackers, Wi-Fi or Bluetooth cameras or tags. The Wi-Fi and GSM views show occupancy only (`bands/*.rhai`).
- Locating a transmitter.
- Ransomware, intrusion, exfiltration over a network, attribution.
- Silent or passive devices; anything outside 1 MHz–6 GHz (HackRF) or 24–1766 MHz (RTL-SDR).
- Watching the whole range at once. The span is at most 20 MS/s through the server, 10 over WebUSB, 2.4 on RTL-SDR; there is no wide sweep yet (ADR 0022).
- Unattended long-term monitoring as a record: survey memory dies with the page or process (`features/survey.md`).
- Listening to or passing on others' communications without a legal basis.

## 3. First screen

**Headline:** See what is transmitting inside the slice of spectrum you point it at.

**Paragraph:** waveglass is receiver software for HackRF and RTL-SDR: spectrum, analogue FM and AM audio, a few 433 MHz sensor protocols and ADS-B. It does not certify a room clean, locate a transmitter, decode phones, Wi-Fi or Bluetooth, or produce evidence with a chain of custody. What you may receive, record and disclose depends on your country.

**Actions:** "What it can and cannot establish" and "Run it on your own receiver". The demo and the shared radio move lower.

| Remove | Replace with |
|---|---|
| "A software-defined radio in your browser" | The headline above |
| "shared by every browser, script and agent on your network" | "Anyone who can reach the server can listen. A token restricts tuning only." |
| "or on a HackRF plugged into your own computer" | "WebUSB for HackRF is tested against a model; no run on real hardware is recorded." |
| "max-decimated so no narrow carrier is lost" | "Each frame samples a short moment; short or weak transmissions can be missed." |
| "so the audio never clicks" | "Lost samples make gaps." |

Also qualify "Every look of the radio is remembered" (`features/survey.md`): some frames are skipped, memory is temporary, and signals are identified by frequency proximity, so two transmitters can become one history.

## 4. Use-case page

**Sections:** what you see; legal limit; when to stop; what it cannot show; first ten minutes; what the tool shows; how to read a negative; what is stored and what leaves; hardware and evidence of testing.

**Record fields:**
- `id`, `situation`, `reviewed_on`
- `claims[]`: verb (`displays|demodulates|decodes|keeps`), `feature`, `tests[]`, `limit`
- `refusals[]` (required), `stop_conditions[]`, `hand_off`
- `hardware[]`: driver, `real|model|sim`, last real run
- `range_mhz`, `span_msps`
- `retention`, `external_hosts[]`, `integrity: none|sha256|signed`, `calibrated: false`, `transmits`
- `law`: jurisdiction and reviewer, or `not reviewed`
- `en`, `cs`

**The gate refuses:**
- a missing feature or test, or a test that did not run;
- a frequency or span outside the driver record;
- a real-hardware claim backed by a model;
- words such as detect bugs, clean, secure, locate, forensic, evidence, calibrated, dBm, any, all or never, in both languages, outside `refusals`;
- differing claim sets between EN and CS;
- hosts found in the build but not listed;
- a page without refusals, stop conditions or legal status.

A gate cannot judge truth in free prose. Render capability sentences from `claims[]` and have a person review the rest.

`external_hosts` today includes the configured rendezvous and Google and Cloudflare STUN (`server/remote.json`), an optional Cloudflare relay, and OpenFreeMap tiles (`src/panels/map.js`). A direct connection reveals each side's public address (`features/remote-radio.md`). A reader handling an incident quietly must be told this.

## 5. Gaps before anyone relies on it

1. **Negative and absence statements** (waveglass): remove the percentage until sampled duration, threshold, peak cap and gain are modelled and stated beside it.
2. **Evidence package** (waveglass): SHA-256 and signed manifest, operator, location, gains, version, clock source and offset, tune log, one-button export. Majordomus records govern the repository; do not present them as custody.
3. **Missed transmissions** (algoglyph, wired by waveglass): detection over every sample, all detections rather than 16, measured probability of detection by level and duration.
4. **Private operation** (waveglass): authentication for listening and recording, TLS guidance, no third-party contact unless chosen, a visible list of connected listeners.
5. **Persistent baseline** (waveglass): save, export and compare surveys across sessions, including coverage gaps and hardware settings. A wide sweep comes after that.

Until 1, 2 and 4 are done, the pages should say: **an observation aid, not a sweep and not an evidence recorder.**
