<!-- Claude Opus as an incident commander, alone with the brief and the repository, 2026-12-26. -->
# Review: waveglass for serious use (incident response)

**Verdict.** waveglass is a sound receiver and a weak incident instrument. It shows energy, decodes a few signals and says what it did not look at. It cannot clear a room, name a culprit or produce evidence ready for court. Most ransomware and extortion cases have no radio part: say so on the first screen.

I read the repository only and ran nothing. Statements marked *(judgement)* are mine, not the repository's.

## 1. Situations where it is of real use

**Before all of them** *(judgement)*:
- Do not discuss the suspicion in the suspect room or on a suspect network.
- Get written authority from whoever controls the site.
- Write down time, place, antenna and gain.
- Run a local server with its default loopback address (`README.md`, settings). The public demo plays **invented** stations.

| Situation | Seen first | First ten minutes | Shows | Cannot show | Stop and call |
|---|---|---|---|---|---|
| **A. Unexplained transmission in or near a room** | A carrier nobody can account for | Note frequency and level. Move the antenna, not the gain. Switch off your own equipment one item at a time. Read the plan entry. | Spectrum, waterfall, Found, frequency plan (Czech only) | Location, owner, content of digital signals, anything silent or wired | It follows the room or resists explanation: leave it in place, call a technical surveillance (TSCM) team |
| **B. Site baseline before a sensitive meeting** | A list that means nothing without an earlier one | Fix antenna, position and gain. Run `waveglass emissions --seconds 600`, save the output, repeat at the same hour. | `survey`, `emissions`, `changes`; unseen spectrum is called unknown | A saved baseline or a comparison between runs; you compare by hand | A new signal survives the checks in A |
| **C. Wireless link, alarm or GNSS fails** | A raised floor or a strong carrier on the link's frequency | Record when it fails. Watch the frequency. Compare with a second position. Check power and logs too. | Spectrum, density, `watch` (reports the noise floor's range) | Intent, source, calibrated field strength | Safety, alarm or navigation is affected: call the operator and the regulator now |
| **D. Unknown 433 MHz remote or sensor activity** | A burst when a gate or alarm acts | Open 433 MHz ISM. Trigger your own devices one by one. Match times to the access log. | Devices tab: Nexus-TH, EV1527, HT12E, HT6P20 | Rolling codes, tyre sensors, the device's own number (withheld), proof of replay | Entry matches a burst nobody sent: preserve access logs, call physical security |
| **E. Your own voice radio is readable by outsiders** | Clear speech on a channel you believed private | Confirm the channel is yours and you are authorized. Listen briefly. Stop once proven. | NFM and AM receiver | Whether anybody listened; encrypted or digital voice | Sensitive traffic was exposed: change procedure, call counsel |
| **F. A short, recurring signal must be kept** | A burst that is gone before you react | Set the dial on it and keep a viewer connected. Raise `WAVEGLASS_KEEP_S` beforehand. Fetch `/api/recording`. Hash and copy the file yourself. | SigMF archive with frequency, time and declared gaps | The rest of the span; anything before you tuned there | It may be evidence: stop experimenting, call forensics and counsel |

Sources: `.ai/repo/features/{survey,spectrum-waterfall,frequency-plan,device-protocols,iq-recording,receiver}.md`, `server/mcp.json`, `README.md`. I stop at six; more would be padding.

Two limits belong on every page:
- Panels drawn from the spectrum see ten looks a second and miss a burst between two (`band-views.md`).
- Levels are uncalibrated dBFS (`spectrum-waterfall.md`).

**The legal question on every page:** may this person, here, receive, record, keep and disclose this transmission? Ask counsel before recording content.

## 2. What must be refused

- **"Is my room bugged?" answered no.** Recorders, wired microphones, dormant devices and transmitters outside the range or below the detection threshold (10 dB over noise, `native/core/signals.rs`) stay unseen. "Nothing found" is never "clean".
- **Ransomware, extortion, intruder in the network.** The radio does not see hosts, accounts or exfiltration over wire. Isolate, preserve, call incident response.
- **Rogue Wi-Fi, deauthentication, Bluetooth trackers.** No Wi-Fi is decoded (`band-views.md`): no SSID, no BSSID, no frame type. Use a Wi-Fi analyser.
- **Fake base station (IMSI catcher).** The GSM view compares how busy carriers are (`bands/gsm-900.rhai`). It reads no cell identity.
- **Locating a transmitter.** I found no direction finding. Walking with an antenna is a crude hint.
- **Intercepting other people's communications.** Refuse the request, not only the feature.
- **Jamming or "neutralising" a device.** The server only receives. The Flipper Zero pane does transmit (`flipper-zero.md`); keep it off every incident page.
- **Evidence for court.** I found no hash, signature or custody record in the SigMF writer (`native/sigmf/lib.rs`).

## 3. First screen

**Headline:** Something is transmitting. Find out what can be known about it.

**Paragraph:** waveglass is a receiver for a HackRF or an RTL-SDR. It shows what is on the air around the frequency you tune, what appeared, what stopped, and which part of the band nobody has looked at. It does not locate a transmitter, prove a room is clean or remove an intruder from your network. If your systems are encrypted or somebody is inside them, call incident response first.

**Actions:** 1. *Choose your situation.* 2. *See what it cannot do.*

The demo moves below, labelled "Simulated signals. Not your surroundings."

| Goes (`site/templates/index.html`) | Replacement |
|---|---|
| "A software-defined radio in your browser" | "A radio receiver for examining what transmits around you" |
| "Click a marked station to listen to it." | "These signals are simulated. Nothing here is received from your surroundings." |
| "Pick what you came for." | "Choose the situation. Each page says what to do first and when to stop." |
| "One radio, everyone connected" | "Everyone who reaches the server can see and hear this radio. Restrict access before you use it." |
| "State is kept across blocks, so the audio never clicks." | "Lost samples are counted and reported. A transmission is never joined across a gap." |

The last replacement rests on `device-protocols.md`; limit it to device decoding.

## 4. Form of a use-case page

**Order:**
1. Situation, in one sentence
2. Stop conditions and who to call
3. What this cannot tell you
4. First ten minutes, numbered
5. What you will see, and innocent explanations
6. Method: receiver, antenna, settings, duration
7. How to read the result, with error sources
8. What to preserve
9. Legal questions
10. Evidence and sources
11. Revision and date

Limits stand **before** the procedure, because a frightened reader stops at the first instruction that looks usable.

**Record fields:** `id`, `title`, `situation`, `not_for`, `stop_when[]` (condition, whom to call), `steps[]` (action, minutes, feature, expected, if_not), `shows[]` (claim, feature, test), `cannot_show[]`, `false_explanations[]`, `hardware[]`, `range_hz`, `preserve[]`, `legal_questions[]`, `sources[]`, `demo_link` (marked simulated), `reviewed` (date, revision); each text in `en` and `cs`.

**A gate can check that:**
- every feature, test, tool and route exists;
- every `shows` claim names a test;
- `cannot_show`, `stop_when`, `legal_questions` and `false_explanations` are not empty;
- step minutes total ten or less;
- `range_hz` fits the named driver's record;
- both languages have the same fields and numbers;
- banned words are absent ("clean", "secure", "guaranteed", "detects bugs", "court-ready") outside `not_for` and `cannot_show`;
- a simulated link is labelled;
- metadata, canonical address and links resolve.

A gate cannot check that the advice is right. A named human practitioner must review each page; until then the page says "not reviewed by a practitioner".

## 5. Where it lets this reader down

1. **No durable baseline (waveglass).** The page forgets when it closes, `waveglass mcp` when it ends, and the server keeps no survey memory (`survey.md`). "What is new since last week?" is the central question, and there is no answer. Needs a saved survey with settings, and a comparison that refuses unlike settings.
2. **No evidence package (waveglass; record format with majordomus).** `/api/recording` keeps only the channel at the dial, in memory, while somebody watches, and has no button (`iq-recording.md`). Needs one action that writes IQ, settings, clock state, operator note and SHA-256.
3. **Listening is not access-controlled (waveglass).** `WAVEGLASS_TOKEN` guards tuning. `server/openapi.json` declares no authentication for `/api/stream`, `/api/audio`, `/api/iq` or `/api/recording`. On a compromised network an intruder could watch your investigation. Needs a read token and an incident mode: loopback, no discovery, no remote radio, no external map tiles.
4. **No unattended wide sweep (waveglass; detection kernels in algoglyph).** Sweep plans are "tested and not used yet" (`README.md`). The survey retunes nothing, and the scan moves the shared dial. Without a sweep, coverage of a room is a manual chore, and people will skip it.
5. **Weak identification and level (algoglyph for classification and calibration kernels, waveglass for display).** No calibrated dBm, no modulation classifier found, four keyed-device records plus Mode S. The reader gets "something at this frequency", not "this kind of device".

Also state plainly: the WebUSB path has no recorded run with a real HackRF (`webusb-hackrf.md`). Do not send somebody in an incident there first.

**Order of work:** publish the refusals and situations A, C and D now. Publish B and F only with their manual steps spelled out. Fix gaps 1 to 3 before the word "evidence" or "baseline" appears in any headline.
