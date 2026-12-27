<!-- gpt-oss:20b, run locally with the brief and the beginning of README.md, 2026-12-26. Kept as it was said.
Not to be relied on: it says a jammer names itself in RDS, that drones appear in ADS-B, and lists bands the
receivers do not reach. It shows what a page must not say. -->

**1. Eight real‑world incident scenarios waveglass can help with**

| # | Situation | First thing a reader sees | What they do in the first 10 min | Feature(s) that show it | What it cannot show | When to stop & call an expert |
|---|-----------|--------------------------|---------------------------------|------------------------|---------------------|--------------------------------|
| 1 | A rogue FM/AM radio appears in a secure building | Spectrum with a bright carrier at the suspect frequency | Tune there, lock the PLL, read the RDS “PI/Program Type” | *Spectrum, Waterfall, RDS* | Whether the carrier is encrypted or who owns the license | If RDS says “Unknown” or the station is a non‑public broadcast – stop and involve security / legal |
| 2 | A drone is flying over a restricted area (UAV beacon on 433 MHz/1090 MHz) | ADS‑B or 433 MHz device list shows a new “UAV/Drone” entry | Capture the ADS‑B packet, note flight ID, record last 30 s of IQ | *ADS‑B tab, 433 MHz tab, IQ recorder* | The drone’s exact GPS location or pilot identity | When the signal is still being transmitted but you can’t get a flight number – alert authorities |
| 3 | A hidden audio link is used for covert comms (NFM/PMR446) | Waterfall shows a narrow band, audio is clear but without RDS | Adjust width, lock, record audio, compare with known signatures | *Waterfall, audio monitor, record* | Whether the signal is part of a licensed public‑service channel | If the channel is a licensed public‑service frequency – stop, hand over to network‑ops |
| 4 | A malicious IoT device is spamming 433 MHz thermometers | Device list shows many “thermometer” entries at 433 MHz | Capture a burst, decode payload, record IQ | *Device tab, Protocol decoder* | Whether the device is physically present in the building | If the device is not physically located – notify building security |
| 5 | An unauthorized baseband transmitter (e.g., a hidden cellular jammer) on 698 MHz | Spectrum shows a flat, wide carrier | Tune, lock, attempt to demodulate, record IQ | *Spectrum, Waterfall, IQ recorder* | The underlying modulation (GSM, LTE) – not supported | If you can’t demodulate – stop, involve telecom authority |
| 6 | A hidden FM “jamming” station at 88–108 MHz to interfere with emergency radios | Spectrum shows a high‑power carrier, audio is distorted | Lock, lower width, record audio, note RDS “jammer” | *Spectrum, RDS, audio* | Whether the jammer is legal or not | If RDS says “Jammer” – call law enforcement |
| 7 | A covert transmitter on a “dead zone” frequency (e.g., 144 MHz) used for data exfiltration | Waterfall shows a weak burst | Increase SNR, lock, record IQ, decode via protocol scripts | *Waterfall, IQ recorder, protocol decoder* | The actual data payload if it is encrypted | If payload is opaque – stop, hand over to forensic team |
| 8 | A suspicious burst on a “dead” band (e.g., 100 kHz) that could be a test of a hidden radio | Spectrum shows a brief spike | Time‑stamp, record IQ, compare to known test patterns | *Spectrum, IQ recorder, knowledge base lookup* | The purpose of the burst (testing vs. malicious) | If you can’t determine intent – notify internal security |

---

**2. Situations that must be refused – the tool can’t handle them**

| Situation | Reason it’s not supported |
|-----------|---------------------------|
| Capturing or analyzing GSM voice or data (base‑band) | No base‑band support in algoglyph or waveglass |
| Monitoring Bluetooth‑LE or Wi‑Fi channel hopping (non‑continuous spectrum) | Receiver only samples continuous RF; no protocol stack for BLE |
| Decoding satellite or deep‑space communications (e.g., DVB‑S2, L‑band) | Frequency ranges and modulation not in current DSP |
| Reading or decrypting encrypted packets (e.g., WEP, WPA2, proprietary) | No cryptography or key management in waveglass |
| Visualising or controlling hardware (antenna, gain, RF filters) beyond what the radio record exposes | Only the radio record’s fields are available |
| Performing legal compliance checks on specific national regulations (e.g., FCC licensing status) | The tool shows the plan but does not enforce licensing rules |

---

**3. Landing page copy**

| Element | Text |
|---------|------|
| **Headline** | *Secure the airwaves – fast, quiet, and professional* |
| **Paragraph** | Waveglass gives you instant, real‑time insight into every radio signal on your network – from hidden FM to rogue drones. It lets you detect, monitor, record and share evidence in seconds, so you can act before a threat escalates. |
| **Action 1** | **Start the live demo** |
| **Action 2** | **Connect your own radio** |

| Current sentence (removed) | Replacement sentence |
|----------------------------|-----------------------|
| “Open the demo on 99.1 MHz and press Space.” | “Launch the live demo on 99.1 MHz – just press Space to hear the test station.” |
| “Use the HackRF in your own computer.” | “Attach a HackRF or RTL‑SDR and let Waveglass turn your machine into a professional SDR.” |
| “Run it beside your radio.” | “Run Waveglass next to your radio and share the spectrum across all browsers on your network.” |
| “Add a receiver, such as a narrower NFM.” | “Choose a receiver profile – NFM, WFM, AM, or custom – to match the signal you’re hunting.” |
| “Give the radio to an agent.” | “Expose the radio to scripts and agents via the MCP interface for automated monitoring.” |

---

**4. Use‑case page schema**

| Section (in order) | What it contains |
|--------------------|------------------|
| **1. Title** | Short, descriptive name. |
| **2. Description** | 1‑2 sentence summary of the incident scenario. |
| **3. Prerequisites** | Hardware (radio model), network access, legal clearance. |
| **4. Setup** | Step‑by‑step guide: tune frequency, set bandwidth, start recording. |
| **5. Monitoring & Evidence** | Screenshots of spectrum, waterfall, RDS, device list, and recorded IQ/ audio. |
| **6. Findings** | What was discovered, significance, potential threat level. |
| **7. Action Items** | Immediate actions, escalation path, recommended tools. |
| **8. Legal & Compliance** | Jurisdictional caveats, privacy considerations, recommended next steps. |
| **9. References** | Links to knowledge base, protocols, regulation pages. |
| **10. Appendices** | Raw logs, config files, script snippets. |

**Record fields required for a machine‑readable gate**

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | UUID | Unique |
| `title` | string | 1–120 chars |
| `description` | string | Non‑empty |
| `prerequisites` | object | `radio`, `network`, `permissions` |
| `setup_steps` | array of strings | At least 1 step |
| `monitoring` | object | URLs to spectrum, waterfall, recordings |
| `findings` | object | `severity` enum, `evidence_id` |
| `actions` | array of strings | Recommended actions |
| `legal` | object | `jurisdiction`, `compliance_note` |
| `references` | array of strings | URLs |

**Gate checks (by CI)**

1. All required fields present.
2. `id` is a valid UUID.
3. `severity` is one of `low|medium|high|critical`.
4. `monitoring` URLs point to existing assets in the repo.
5. `legal.jurisdiction` matches a whitelisted list (e.g., `US`, `CZ`).
6. No disallowed words (e.g., “weapon”, “weaponize”).
7. Metadata `created_at` is a valid ISO‑8601 timestamp.

---

**5. Weaknesses / gaps that hurt a security‑focused user (ranked)**

| Rank | Gap | Who owns it | Why it matters to a security incident |
|------|-----|-------------|---------------------------------------|
| 1 | **No real‑time alerting** – the UI only shows live spectrum; no push notifications for suspicious activity | *waveglass* (frontend) | Security teams need immediate alerts, not a manual “refresh” |
| 2 | **Limited device‑protocol coverage** – many IoT bands lack records (e.g., 868 MHz, proprietary sensor payloads) | *waveglass* / *algoglyph* (protocol parser) | Missing decoding hampers evidence collection |
| 3 | **No built‑in legal compliance guidance** – the site lists regulations but does not auto‑flag illegal broadcasts | *majordomus* (policy engine) | Operators risk legal liability if they ignore local licensing rules |
| 4 | **No automatic transmitter identification** – you must manually identify the source; no geolocation or power‑estimation | *algoglyph* (DSP) | Faster triage requires source attribution |
| 5 | **No encrypted‑signal handling** – waveglass cannot detect or interpret encrypted (e.g., LTE, Wi‑Fi) traffic | *waveglass* (UI) | Many modern threats use encrypted radio, so this limits the tool’s usefulness |

*I’m not certain whether upcoming releases will address the encrypted‑signal gap; the current code base shows no support for base‑band or protocol stacks beyond the listed bands.*
