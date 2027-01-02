# waveglass

**A software-defined radio in your browser: spectrum, waterfall, and a WFM, NFM, AM and SSB receiver
with stereo and RDS, shared by every browser, script and agent on your network.**

[![CI and Pages](https://github.com/korczis/waveglass/actions/workflows/ci.yml/badge.svg)](https://github.com/korczis/waveglass/actions/workflows/ci.yml)
[![Project page](https://img.shields.io/badge/project%20page-GitHub%20Pages-2a78d6)](https://korczis.github.io/waveglass/)
[![Live demo](https://img.shields.io/badge/live%20demo-the%20radio-1baf7a)](https://korczis.github.io/waveglass/app/)
[![Existence matrix](https://img.shields.io/badge/existence-derived%20%26%20gated-eb6834)](#the-landing-and-the-existence-matrix)
[![OpenAPI](https://img.shields.io/badge/API-OpenAPI%203-6250d6)](server/openapi.json)
[![MCP](https://img.shields.io/badge/agents-MCP%20%2B%20WebMCP-6250d6)](#for-scripts-and-agents)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-6b7280)](LICENSE)

**[Project page](https://korczis.github.io/waveglass/)** ·
**[Live demo](https://korczis.github.io/waveglass/app/)** ·
[Start here](#start-here) · [What it does](#what-it-does) · [Guides](#guides) · [How it works](#how-it-works) ·
[The signal](#the-signal-explained) · [Run it](#run-it-next-to-your-radio) ·
[Agents](#for-scripts-and-agents) · [Tests](#tests) · [Develop](#develop) ·
[Existence matrix](#the-landing-and-the-existence-matrix)

![The simulated FM band: spectrum and waterfall](docs/figures/hero.svg)

*The simulated FM band as the page shows it: spectrum with the strongest carriers marked, the
channel being listened to shaded, and a waterfall of seeded frames. Rendered by
`node scripts/figures.mjs` from `src/demo.js` and `sim/stations.json`, not a screenshot.*

One program in Rust serves a radio to every browser on your network, with an HTTP API and an MCP server,
so people and agents tune the same radio. A HackRF and an RTL-SDR (R820T tuner) are tested on hardware.
Another radio that SoapySDR has a module for needs a [short record or script](#another-radio), and nobody
has run one yet.

[**Try the live demo →**](https://korczis.github.io/waveglass/app/) (invented stations, and real DSP:
algoglyph's transmitter puts them on the air as IQ in your browser and algoglyph's receiver, the
server's own code compiled to wasm, demodulates them, locks to their pilot and decodes their RDS).

## Start here

In one minute, with nothing installed: open
[the demo on 99.1 MHz](https://korczis.github.io/waveglass/app/?f=98.000&m=wfm&listen=99.1) in a current
browser and press Space. You hear the stereo test station, its tone on the left, and see its name from RDS.
Click another signal in the spectrum to listen there. `?` lists the keys, and the explain button in the top
bar says what each part is.

| You want to | Do this | More |
|---|---|---|
| Listen to a radio somebody shares over the internet | Open their link: `https://korczis.github.io/waveglass/app/?remote=<radio>`, or with a key `?remote=<radio>#key=<key>` | [What a key allows](#a-radio-behind-nat-from-the-public-page) |
| Use the HackRF in your own computer | **Radio on this computer**, **Connect a HackRF**, in Chrome or Edge | [WebUSB](#a-hackrf-on-this-computer-webusb) |
| Run it beside your radio | Build it, then `server/native/waveglass bridge --page dist/app/index.html` | [Run it](#run-it-next-to-your-radio) |
| Run several radios on one machine | `server/native/waveglass serve`, then set them up in the page | [Several radios](#several-radios-on-one-machine) |
| Keep the radio and the page on two machines | `waveglass bridge` at the radio, `waveglass web` at the page | [Radio bridges](#radio-bridges-the-radio-on-one-machine-the-page-on-another) |
| Add a receiver, such as a narrower NFM | **Sound**, **Receivers…**, or `POST /api/profiles` | [Receive profiles](profiles/README.md) |
| Give a band a view of its own | **Edit this view**, or a script in `bands/` | [The bands](https://korczis.github.io/waveglass/guides/bands/) |
| Find out who a frequency is given to | Tune there and read the line beside the dial | [The frequency plan](allocations/README.md) |
| Read thermometers, remotes and aircraft | Open **433 MHz ISM** or **ADS-B** in the bands | [Device protocols](protocols/README.md) |
| Look up a modulation or a signal | The pages of the knowledge base, each number with its source | [The knowledge base](knowledge/README.md) |
| Save the channel you have just heard, as IQ | `GET /api/recording`, a SigMF archive | [The last seconds](#the-last-seconds-as-iq) |
| Give the radio to an agent | `waveglass mcp`, `/mcp` over HTTP, or WebMCP in the page | [For scripts and agents](#for-scripts-and-agents) |
| Change the code | Build it and run the tests of what you touch | [Develop](#develop) |

## What it does

![waveglass listening to a simulated FM station](docs/img/demo.png#gh-light-mode-only)
![waveglass listening to a simulated FM station](docs/img/demo-dark.png#gh-dark-mode-only)

- **Listens.** Wideband FM (broadcast), narrowband FM (PMR446, 2 m, marine), AM (airband) and
  SSB (shortwave).
  Demodulated from the very samples the spectrum shows by [algoglyph](https://github.com/korczis/algoglyph)'s
  `dsp` kernels (Rust, the same code its plates explain), streamed as 48 kHz PCM, and
  played through an AudioWorklet (or scheduled audio buffers where a browser withholds it).
- **Listens in private.** `WAVEGLASS_LISTEN=key` closes the spectrum, the sound and the raw signal to whoever has no key: the page
  asks for it once, programs send it, and the server announces itself to nobody
  ([how](#a-private-radio-listening-needs-a-key)). It is off until you turn it on.
- **Keeps a weak station listenable.** In WFM the receiver reads the noise above the stereo
  multiplex (64-96 kHz, where FM noise grows as f^2 and no programme lives), reckons the audio
  SNR and, below 38 dB, cuts the treble just as far as the noise asks (high blend, on by default,
  `hb=0` turns it off). The page shows both numbers.
- **Stereo and RDS.** The receiver locks a PLL to the 19 kHz pilot, takes L-R from 38 kHz and mixes it in only
  as far as the audio SNR leaves room (L-R carries about 21 dB more noise than mono, reckoned in
  [the figure below](#the-signal-explained)), so a weak stereo station fades to clean mono instead of hiss
  (`st=0` forces mono). It decodes RDS from 57 kHz, on mono stations too: the station's name, RadioText,
  programme type and PI, shown next to the frequency, correcting the one- and two-bit bursts a weak station
  makes and counting them. The audio stream is 48 kHz stereo.
- **A channel filter you set.** The shaded channel on the spectrum is as wide as the receiver's
  filter: drag either edge, move the Width slider under the dial, or press `-` and `+` (WFM
  100-260 kHz in 10 kHz steps, NFM 4-16 kHz and AM 2-16 kHz in 0.5 kHz, USB and LSB 1.2-4 kHz in
  0.1 kHz). Narrower rejects a close
  neighbour and its hiss; wider keeps a strong station's multiplex whole. Narrower than the
  station's own deviation, the audio distorts and stereo fades, and the receiver's readings show it
  live. AM's audio stops at 4.5 kHz, so past 9 kHz a wider AM filter only lets
  more in; under about 10 kHz an NFM filter clips a 5 kHz-deviation station. A new width changes only
  the receiver's filter (algoglyph `set_width`): the pilot's lock, the stereo share and what RDS
  has read carry on. A slider or a drag previews and sends the width when you let go. A new mode
  starts from its own
  default; the width is in the link (`bw=` kHz), the API (`width`, Hz) and the `tune` tool
  (`width_khz`).
- **Shows a digital signal as its points.** Fifteen modulations of symbols (BPSK, QPSK and their
  differential and turned forms, 8-PSK, 4 to 64-QAM, 16 and 32-APSK) are receivers like the others, with
  their own settings: symbol rate, roll-off and carrier loop. They give **no sound** and read no message. The
  **Constellation** beside the dial draws the newest 256 points over the places of the modulation and says in
  words whether the receiver is locked, how far the points lie from their places (EVM), the symbol rate and the
  carrier's offset; unlocked, it says what to try. A modulation of 16 places or more is found only near its carrier: within about
  10 Hz of the dial at 4,800 symbols a second, or 50 Hz with the carrier loop at 25 ‰. A bare carrier can read as locked too, with all its dots in one place. The receiver can say locked
  at a wrong symbol rate too, so the rate has to be known. The readings come with each frame (`channel.symbols` of
  `/api/stream`). The simulator sends one such station, QPSK at 1296.2 MHz.
- **Tunes like a radio.** A large frequency display you tune digit by digit with the wheel, a
  tuning step per service, arrow keys, `[` and `]` to step through the signals in view, a click
  anywhere on the spectrum or waterfall to listen there (it means what the picture showed when you
  pressed, though the radio moves before you let go), `/` to type a frequency. Space plays and
  stops. `?` lists every shortcut.
- **Finds its gain.** **Find the gain** on the radio's pane climbs from the least gain and stops where the
  noise off the antenna outgrows the converter's own, or before a strong station fills it. It
  knows no radio by name: it reads the stages and their steps from the radio's record (`src/auto-gain.js`).
- **Corrects a radio's crystal.** A cheap receiver shows every station beside its place by the same share of the
  frequency. **Correction of its crystal (ppm)** on the radio's pane is one signed number for the device, 0 until you
  set it: above zero when a known carrier is shown too high (2 kHz too high at 100 MHz is 20 ppm). The radio is then
  asked for `f × (1 + ppm / 10^6)`, in one place, and every frequency you read, link to, record or decode is the true
  one. It is kept by the device's serial number, at a server in `crystals/` of its state and for a HackRF on USB in the
  browser. The correction is waveglass's own and SoapySDR's is never set, so nothing is corrected twice
  (`limits.ppm.by` says so). It leaves the converter's clock as it is: at 100 ppm the edge of an 8 MHz band is 400 Hz
  off. Over HTTP it is `{"ppm": 20}` to `/api/tune`; `node examples/crystal.mjs http://127.0.0.1:8073 144.800 144.8072`
  reckons it from a carrier you know ([example](examples/crystal.mjs)). Why so:
  [ADR 0033](.ai/repo/adrs/0033-one-correction-for-the-crystal.md).
- **Moves along the band.** The wheel, a trackpad or a drag over the spectrum or the waterfall
  carries the view with it, and `,` and `.` move it by a quarter; the radio is tuned after it, and
  what the waterfall has drawn stays at its frequency. The station plays on while the receiver
  reaches it, then goes along at the edge. Where the page itself scrolls (a phone), one finger
  sideways moves the band. Ctrl and the wheel zoom. The arrows beside the zoom readout pan
  by a quarter of the visible span. Press the readout to see the full span again.
  **Bands** opens the band list. Expand the panel beside the spectrum for a larger view of the
  channels, activity, devices or other panels the band provides.
  On desktop, broadcast FM opens in **FM view** with the dial, full-height station list,
  1×, 2× and 4× zoom and the audio controls below the plots; the tree of bands stays beside it until
  you fold it. **All controls** restores the receiver settings. The choice is kept in this browser.
  In the FM station list, filter by name, frequency or RadioText, or select **With RDS** or **Saved**.
  **Pin** keeps a reference frequency. **Details** compares the levels above the noise floor.
  The waterfall menu also offers persistence and maximum versus mean power. **Pause** lets
  you inspect individual spectra from up to 24 seconds in the same span.
- **Moves smoothly.** The page asks for `/api/stream?smooth=1`: about 30 spectra a second, two of
  three only to draw. A row of the waterfall is 1/30 s at any pace, so its 24 seconds never drift
  ([proven](proofs/Waveglass/Rows.lean)). A browser that cannot draw them all passes spectra over and
  stays with the radio ([proven](proofs/Waveglass/KeepUp.lean)). A reader who prefers reduced
  motion gets ten. The radio on this computer's own USB, and one behind NAT, still draw ten.
- **Plays through a network that pauses.** The player keeps 0.6 s of audio in hand, more than the
  pauses of 0.35 to 0.56 s measured on a home Wi-Fi (`src/cushion.js`). When a pause
  runs it dry it fills half as deep again, up to 1.5 s, before it plays on, so the next pause of that
  length is not heard; calm minutes shrink it back. A change of station or centre costs some of it, and it is
  whole again before the new sound begins.
- **Lets you choose how far the sound runs behind.** What is kept in hand is also how late a new station
  is heard, so **Sound delay** (Sound, *Audio*) offers **Auto** (0.6 s, as above), **Short** (0.15 s, never more
  than 0.6 s behind even after pauses) and **Steady** (1.2 s, for a way that holds the sound up for a second or
  two). It changes while it plays, is kept in this browser, and holds over another station and a reload
  ([proven](proofs/Waveglass/Cushion.lean)).
- **Scans the band.** `A` or **Scan** takes the dial from one transmission to the next. The radio
  sees its whole span at once, so the scan never waits on an empty channel: it stays while somebody
  speaks, waits a moment for the reply, and moves on; from one that never stops it moves after the
  band's `stay`. A band wider than the span is walked part by part, and **Skip** passes over one for
  the rest of the scan. Under it, a row of presets: what you kept in this band and the channels its
  plan gives a job, on Shift+1 to Shift+9.
- **Fits one screen.** On a laptop (at least 1024 by 680 px), the page does not scroll: the
  receiver strip on top (dial, RDS, audio, S-meter, squelch, recorder), spectrum and waterfall
  sharing the rest, and at the left a rail with one pane open beside it: tuning (the bands and the
  signals in view), your memories, the device you use, its sound, and about. `B` folds the pane away and the
  spectrum takes its place. `F` gives the charts the whole viewport. Below 1024 px the rail is the
  bar at the bottom and the
  sidebar is a drawer it or the menu button opens; as a column it is read by assistive tech like the
  rest of the page, and a closed drawer is hidden from it.
- **Holds still.** Live numbers change twice a second in boxes of a fixed size, every band's view has
  the same height, a list never adds or drops a row under your pointer, and no scroll stands inside
  another. Browser tests measure each of these. A signal at the edge of hearing does not blink in the
  list: it is dimmed while it is not heard, and each time it left and came back it stays twice as long
  (`src/steady.js`).
- **Changes stations in silence.** A radio still hands over a moment of the old frequency after a change, and
  a receiver plays that as noise. The page is silent until the new station is there, then its sound
  rises (`src/hush.js`).
- **Names the stations.** A second receiver on the server reads the RDS of the strong stations in
  the band, one after another, so the list, the spectrum and the API show a station's name before
  anyone tunes to it. `WAVEGLASS_SCOUT=0` switches it off.
- **Tells interference from stations.** A power supply or a USB cable puts a row of lines on the air:
  evenly spaced, always there, and nothing on any of them. Five such lines or more say "looks like
  interference" with their spacing, in the list, the panels and on the dial, where a transmitter would
  say "on air"; among more lines a row needs more of them. None is hidden: every count names them apart
  ("1 +8 interference?"), and a scan and a step to the next signal pass over them. A
  named station, a lone carrier or a channel raster is never marked, and where the display is too coarse
  to tell, the page says so (`src/interference.js`; the server judges by the same rule in
  `native/core/interference.rs`). Measuring the lines and finding the row is signal processing apart
  from it (`src/even-row.js`, `native/core/even_row.rs`), whose place is
  [algoglyph](https://github.com/korczis/algoglyph/issues/204).
- **Finds radios on the network.** The radio and the page can run on two machines: a radio bridge
  next to each radio, and one web server that finds the bridges by UDP broadcast, or by its
  settings, and lets the page choose among them (`bridge=` in the address). Discovery is off until
  you ask for it. See [Radio bridges](#radio-bridges-the-radio-on-one-machine-the-page-on-another).
- **Opens your own radio from the public page.** The button in the top bar holds every way to a radio, and
  one of them is its address on your network or VPN: the page goes straight to it, with no server in
  between. The radio may stand behind NAT as long as your computer reaches it. **Find a radio on this computer**
  looks for one here; one on another computer needs its address, for a page cannot hear how servers announce
  themselves. A page with only its simulated radio says how many real ones can be heard. See
  [Your radio from the public page](#your-radio-from-the-public-page).
- **Comes back as you left it.** The radio, the open pane, each band's panel, the volume and the squelch are
  kept in this browser, listed in the About pane and forgotten with one button. Loading the page
  again never tunes a radio others listen to, and never starts the sound. A link that says nothing of the
  squelch leaves yours as it is; `sq=0` in it opens the page with the squelch off, `sq=12` at 12 dB.
  Narrow FM and AM have a squelch of their own, `p.squelch`, and `sq` does not touch it.
- **Opens a radio at home from anywhere.** A radio behind NAT waits at a small rendezvous, the page calls it
  there, and the two talk directly and encrypted over WebRTC: no port forwarded, no VPN. Everyone may listen
  when its owner says so; a tune needs its key. See
  [A radio behind NAT](#a-radio-behind-nat-from-the-public-page).
- **Takes other radios.** What a radio offers (rates, range, gains, switches) is a JSON record in
  `drivers/`, not code. Choose a type and its own settings appear, drawn from that record. One of your own may be a
  short script: put it on the server, or add it in the page. The HackRF and the RTL-SDR (R820T tuner) are tested on
  hardware. See [Another radio](#another-radio).
- **Receivers of your own.** What the radio receives is a profile: a short script that names a compiled
  receiver, the range of each setting and how it is shown. **Receivers…** in the Sound pane adds one while the
  radio plays, and the page, HTTP and agents have it at once ([`profiles/`](profiles/README.md)). Links and
  tools that say `wfm`, `nfm` or `am` work as before.
- **Shows how a frequency became a view.** Under the band's name stand five steps: frequency, module, receiver,
  decoder, view. The frequency alone picks the module, and the module brings the rest. Point at a step and it says
  why; press it to go elsewhere, change the script, take the module's receiver, see what was decoded or turn to the
  next panel. A link needs only `?f=125&listen=121.5` or `?module=ads-b` ([rules](bands/README.md#a-band-is-a-module)).
- **A view for every band.** Broadcast FM opens a board of stations (by name, by frequency or the strongest
  first, as you choose; an order of your own is one entry in `src/order.js`), marine VHF and PMR446 a board of
  channels, airband a timeline, 433 MHz the devices heard, GSM the share of time each carrier is busy, ADS-B
  the aircraft heard, Wi-Fi the density of the spectrum. A band is one short Rhai script in
  [`bands/`](bands/README.md) that names its channels, parts and panels; three keys are enough, because
  conventions fill the rest, and a contract refuses a mistake. The bands stand in one tree by the alphabet,
  kind, use and place, with every band of the frequency plan among them, and a field finds one by its name or
  its frequency. The [tree](docs/tree.md) is one typed protocol. The tree says of each where it lies in MHz,
  what one does there, and, while the radio looks at it, how many signals are heard; a band the chosen radio
  does not receive is marked before you click it. The card beside the dial belongs to the band too: a station
  with its RDS, a channel with who spoke last, or, where there is nothing to hear, how many transmit and how
  full the band is in place of the listening controls. **Write a module** adds one of your own at the frequency on the dial, and **Edit this view** changes the script in the page, for
  your browser only. The panels see ten looks a second, so a burst between two looks is missed.
  Neighbouring channels in use at once each count, one Wi-Fi sender counts once, and the log and the
  shares of time stay while the centre moves within the band ([example](examples/channels.mjs):
  `node examples/channels.mjs http://127.0.0.1:8073 gsm-900` prints the same from a server's stream).
- **Knows what every frequency is for.** The Czech Telecommunication Office publishes the national
  frequency plan as open data. A converter in Rust checks it and joins its 27 tables into one file
  ([`allocations/`](allocations/README.md)). Beside the dial stands who the tuned frequency is given
  to and who uses it, with a link to the regulator's own page, and every band of the plan a receiver
  has a use for opens with a view of its own, made from the plan, that you can change like the others.
  The channels the regulator numbers are named there: blocks 5A to 12D of digital radio, television
  channels 21 to 48, the channels of the waterways. CB has its 80 channels in a script of its own.
- **Knows how radio works, with its sources.** [`knowledge/`](knowledge/README.md) is a tree of small
  Rhai records: modulations, signals, and the laws that hold between their numbers. Every fact names
  its source, the place in it and the words, and what was not found is said. A contract in Rust refuses
  a fact without a source, a number that breaks a law, and a signal that is not where the frequency plan
  puts it. Each record has [a page](https://korczis.github.io/waveglass/signals/) laid out as a paper is,
  with a figure computed from the record: move the modulation index, the filter or the noise and see the
  samples, the message and the spectrum change. All of it is one file for programs to read,
  [`api/knowledge.json`](https://korczis.github.io/waveglass/api/knowledge.json).
- **Device protocols as records.** What a cheap thermometer, a doorbell or a door contact sends is one
  short Rhai record in [`protocols/`](protocols/README.md): how it keys a bit, which bits hold what,
  and what proves a reading. One decoder reads them all, the build refuses a record its own example
  contradicts, and the tests of a new one write themselves. Each has
  [a page](https://korczis.github.io/waveglass/protocols/) where you build a frame, damage it and see
  what the decoder still reads.
- **Hears the devices around.** At 433 MHz the Devices tab lists the thermometers, door contacts and
  remotes the radio receives: temperature, humidity, battery or button, frequency, level and age.
  algoglyph's burst receiver finds a burst anywhere in the span and the records above read it, in
  the same Rust on the server, on a HackRF in the page and in the demo (`native/devices.rs`).
  `/api/spectrum` and the MCP tool `devices` give the same. A device's own number is never given
  out: it is "device 3" here. A burst no record reads is listed too, by its frequency, its pulse lengths and a
  guess of what it looks like, so you see that the radio hears something. `cargo bench --manifest-path native/Cargo.toml` measures what it costs
  and how many weak bursts are read.
- **Reads a recording from a file.** In the same tab, or with `waveglass read <file>`: a Flipper Zero's
  `.sub` of raw pulses, or the samples HackRF, rtl_433 and URH write (cs8, cu8, cs16, cu16, cf32). The
  records and the decoder are those of the air. A name such as `g001_433.92M_250k.cu8` says the format, the
  rate and the centre; what is missing is asked for, not guessed. A Flipper's file of an already decoded key
  is shown as a claim, not as a reading. Where several records read one frame, a switch turns between their
  readings and none is taken for the right one. The page reads the file itself and sends it nowhere
  (`native/recording.rs`). A file may be of any length: it is read piece by piece, twice from its beginning to its
  end, and a longer one takes more time but no more memory. The page shows how much is read and can stop,
  also after you tune to another band or while the radio scans: the reading goes on, one at a time, and the page says
  where its answer stands, or that the file could not be read.
  `waveglass read -` takes the recording from a pipe and keeps a copy of it in the folder for temporary files while
  it reads; where that folder is in memory (`/tmp` of some Linux systems), hours of samples would fill it, so set
  `TMPDIR` to a folder on a disk. A file that changes while it is read is refused, and the page asks you to choose it
  once more. What the answer has no room for is
  counted in its `left_out`. A SigMF recording is not read this way: give its samples alone, with their format, rate
  and centre.
- **Shows the aircraft in sight.** At 1090 MHz the ADS-B band lists each aircraft with its flight, height,
  speed and course, and draws them twice: **Sky** is a plain plot around the middle of them, **Map** is a map
  of the ground (MapLibre GL). Its tiles come from OpenFreeMap when the tab is first opened, so that server
  then learns which area you look at. A radio that serves the page alone has no map library: the tab says so,
  and Sky shows the same. Neither knows where the radio stands. The receiver needs 1 MHz of the span on each side
  of 1090 MHz, so the band opens at the centre your radio's rate allows: 1090.2 MHz on an RTL-SDR at 2.4 MS/s,
  1092 MHz at 8 MS/s. Tuned away from there, the tab, `devices_need` of `/api/spectrum` and the MCP tool
  `devices` say between which frequencies the centre may stand ([example](examples/aircraft.mjs)).
  1090 typed in the tuning field, a memory and a link end there too; the centre field of the radio form is taken
  as you write it. Opening the band sets the gain, higher or lower than it was: LNA 32 and VGA 50 on a HackRF, all
  the tuner has on an RTL-SDR. A band that asks for none gives back what stood before, also after a reload, except
  for a slider you moved. The map makes room for each aircraft that comes, until you move it; a click on one
  opens all it said and lights the way it came, and one silent for a minute leaves. Where there is none, the tabs
  say why.
- **Remembers what was found.** The panel **Found** of every band says which part of it was looked at and
  which signals are or were there, with the grounds for each. The same memory answers an agent and the command
  line.
- **Keeps the last seconds.** A server holds the newest 30 s of the channel you listen to as IQ, in memory, so a
  transmission that is over can still be saved as [SigMF](https://sigmf.org) ([how](#the-last-seconds-as-iq)).
- **Remembers stations.** `S` or the star keeps the station you hear, with its mode and its RDS
  name, in your browser; a click recalls it (mode and step included), the cross forgets it, and
  the signals in view show a kept station's name.
- **Sets the receiver, and keeps it so.** The gear beside the receiver, **Settings**, opens the parameters its
  profile declares, such as the deviation, the audio cut and how far it follows a carrier; the width and the
  squelch have sliders of their own. **Keep as a preset** stores the station with them, and a recall
  brings them back. A station whose receiver you picked by hand comes back with that receiver; one kept under
  Auto comes with the receiver of its frequency, and with what you moved off its own settings. A recall never
  turns on a voltage on the antenna: it says that it was on, and leaves it to your hand.
- **Shows what is there.** Live spectrum with peak hold, a waterfall, the strongest carriers
  snapped to the channel grid, an S-meter (dB above the noise floor), squelch, and the channel you
  listen to shaded on the spectrum.
- **Is silent while nobody speaks.** Narrow FM and AM open when a signal quiets the noise above the voice, so the
  gain does not matter. While the channel is shut, the page says so and has a button to open it. Narrow FM follows
  a transmitter up to 2.5 kHz off its frequency, but not a neighbour's channel, and names the low tone (CTCSS)
  that says which group is called. An expression of your own can decide instead. What was measured, and where it
  fails, is in [`profiles/`](profiles/README.md#the-blocks).
- **Records what you hear.** `R` starts a recording of the demodulated audio (48 kHz stereo) and ends it, a
  second or hours later. The arrow beside **Record** chooses the format: WAV and FLAC hold the samples the radio sent, Opus and
  AAC are small and offered where the browser has them, and a 32-bit float WAV is for further work. The
  file is named by frequency, mode and time, and opens in the
  [OSCILLA](https://korczis.github.io/oscilla/) analyser. A format of your own is one record in
  `src/recorder.js`.
- **Says whether a recording is whole.** Every block of sound carries the number of its first sample. What the line
  lost is asked for again, also over the internet, and put where it belongs
  ([proven](proofs/Waveglass/Whole.lean)). What the radio no longer has (it keeps the last minute, in memory) is
  silence of its length, which the page counts and a WAV or a FLAC marks (the first 10 000 gaps one by one; one longer
  than ten minutes is told and not written). "Exact" is one verdict, from what was counted as the file was written, and
  stands only of a WAV or a FLAC that is one part, whose every sample is the next one by its number, and that reaches the
  number the radio itself gave for the end when you pressed Stop. A retune, another receiver, a radio started again or
  another connection begins another part, and then the file says how many parts it has and where. An end that the radio
  did not confirm is said to be not proven; so is always the end of a server's channel that your browser demodulates.
  A line that is dead shows at once.
  Promised is that a loss is told, not that nothing is lost: while the live sound is dead the page asks for
  nothing of that time until it returns or the recording ends, and the radio has only the last minute then. In Chrome the sound
  returned by itself 2 to 5 s after outages of 4 to 15 s, so this concerns those of about a minute and more. A
  radio with an older program sends no numbers, and the page says so. The proof is about the numbers; that the page's code
  keeps to them over a bad line is tested with losses, delays and outages made from a seed (`test/whole.test.mjs`). Why it is built so is
  [ADR 0035](.ai/repo/adrs/0035-a-recording-is-whole-or-says-where-not.md).
- **Says what it measures.** Every frame carries its resolution bandwidth, averages and gains;
  levels are labelled uncalibrated dBFS; a simulated source says SIMULATED, everywhere.
- **Shares one radio.** The device opens when the first viewer or listener arrives and is released
  a few seconds after the last one leaves, so other SDR software can use it in between.
  When somebody retunes it to where there is nothing to hear, the page of whoever listened stops the sound and
  says why. The sound begins again once the same frequency can be heard ([proven](proofs/Waveglass/ListeningAgain.lean)).
  **Stop** ends the waiting, another radio or a reload forgets it, and where the browser wants a press for sound,
  the page asks for it. At another frequency the page only says where the radio is.
  The server only receives. What transmits is a
  [Flipper Zero on your own computer](#a-flipper-zero-on-this-computer-web-serial), one agreed send at a time.

| | |
|---|---|
| ![FM broadcast band](docs/figures/spectrum-fm.svg) | ![UHF around PMR446](docs/figures/spectrum-uhf.svg) |

*Both figures are rendered at build time from this repository's simulator and stations
(`node scripts/figures.mjs`); CI refuses a stale one (`--check`), as it does every figure here.*

## Guides

The guides below explain waveglass, each for the readers it names and each with a figure you drive
(its settings live in the address, and it fills the screen until Escape). The landing's
[Start here](https://korczis.github.io/waveglass/#start-here) routes every kind of reader (listen,
connect a radio, integrate, learn the DSP; `docs/guides/guides.json`) to the guides whose
`audience` names them.

Each guide is Markdown in `docs/guides/`, and a route of `scripts/routes.mjs` like every other
entity. Its numbers are read from the code at build time (`{{name}}` placeholders, filled by
`scripts/guides.mjs`), its tables are derived (the stages, the connections, the modules, the ADRs,
the settings below), and every entity it names is a link; those links are its relations, and every
page a guide explains lists it under "Explained in". A guide grows into a paper (rule `project.articles-are-papers`; the first is the principle): an abstract,
numbered equations, cited works, limits, and labs. A lab is a model you drive in the page, with tasks it
judges itself: make a tone appear where it is not, uncover a carrier under a stronger one, find the
threshold of FM. To add one, write `src/labs/<id>.js` (its controls, model, drawing and tasks;
`src/labs/kit.js` says how) and place it in an article as `<!-- lab:<id> -->`.
The DSP stages, the modes and the device protocols carry articles of the same kind: `docs/stages/<id>.md`,
`docs/modes/<id>.md` and `docs/protocols/<id>.md`, each on its entity's page. Modes or devices that share their
mathematics share one paper, `docs/papers/<id>.md`: its front matter names its members, each has a section of its
own there, and each member's page keeps an analysis and an exercise of its own signal (`scripts/families.mjs`,
`scripts/sequence.mjs`). `node scripts/copies.mjs` lists the pairs of articles that come closest to each other and refuses
two that say the same. `scripts/papers-baseline.json` lists those still to be written, and that list only shrinks.

The list is regenerated by `node scripts/figures.mjs`:

<!-- guides:begin -->
- **[The principle: from radio waves to sound](https://korczis.github.io/waveglass/guides/principle/)** (for: listen, learn; 15 sections, 37 pages linked): What a software-defined radio samples and what waveglass does with the samples, with the equations, the measurements and labs you drive: IQ, the spectrum, the channel, FM and its noise, stereo, de-emphasis, AM, SSB and RDS.
- **[The topology: who connects to what](https://korczis.github.io/waveglass/guides/topology/)** (for: connect, integrate; 23 sections, 28 pages linked): The seven ways to run waveglass (a radio host, radio bridges and a web server, the simulated radio, the public demo, a HackRF over WebUSB, your radio from the public page, a radio behind NAT) and which protocol runs on each connection between the radio, the server, browsers, scripts and agents.
- **[The architecture: processes and data flow](https://korczis.github.io/waveglass/guides/architecture/)** (for: integrate, learn; 23 sections, 42 pages linked): How waveglass is built: the processes, the one receiver written once in algoglyph and run natively and as wasm, the data flow stage by stage, every module, the build that derives the site, and the gates CI holds it to.
- **[The hardware: connecting a HackRF](https://korczis.github.io/waveglass/guides/hardware/)** (for: connect; 20 sections, 12 pages linked): How to put a HackRF or an RTL-SDR behind waveglass: the packages, the systemd unit and its settings, HTTPS for the audio, the front end's gains and the sample rate, and the WebUSB path with no server.
- **[The bands: a view for each, as a script](https://korczis.github.io/waveglass/guides/bands/)** (for: listen, integrate; 22 sections, 22 pages linked): Why every band has a view of its own, which panels it is put together from, what a panel can and cannot see, and how to write or change a band in a few lines of Rhai.
- **[A radio with a job: at work with no page open](https://korczis.github.io/waveglass/guides/jobs/)** (for: connect, integrate; 15 sections, 30 pages linked): How to give a radio something to do of its own, what its states mean, who comes first when somebody else wants the radio, and what a job never does.
<!-- guides:end -->

## How it works

```mermaid
flowchart LR
  dev[HackRF, RTL-SDR or another<br/>SoapySDR device] -->|IQ, a HackRF up to 20 MS/s| radio[radio worker<br/>one per radio]
  radio -->|FFT, Blackman-Harris,<br/>max-decimated to 1024 bins| sse[/api/stream<br/>frame/1 over SSE/]
  radio -->|channel at listen| demod[demodulator<br/>WFM / NFM / AM / SSB]
  demod -->|48 kHz PCM| audio[/api/audio/]
  radio -->|channel at listen,<br/>400 kS/s 16-bit IQ| iq[/api/iq/]
  radio -->|the last 30 s of it| rec[/api/recording<br/>SigMF/]
  iq --> worker[Web Worker: algoglyph<br/>receiver as wasm]
  sse --> page[browser: ECharts spectrum,<br/>canvas waterfall, S-meter]
  audio --> worklet[AudioWorklet ring buffer]
  worker --> worklet
  tune[/api/tune/] --> radio
  mcp[MCP server, stdio and HTTP] --> tune
  mcp --> sse
```

The receiver is algoglyph's `dsp` (`crates/algoglyph-kernels/src/dsp`), pinned by revision in
`native/Cargo.toml` and built by `scripts/native.sh` into the server's program (`native/receiver.rs`)
and the wasm module the page carries (the C ABI `ag_dsp_*`): one implementation. State is kept across blocks,
so a block's edge is not heard. The second diagram below follows the samples.

What is decided about samples and about the band is a library of its own, `native/core/` (`spectrum-core`),
with no dependency, clock, thread, file or network. The radio and the page use its blocks (which samples follow
which, and where some are missing), its ring (the last seconds) and its ledger (how often each piece of spectrum
was looked at, so "quiet" is only said with its bound). Its plans of where to look next, for a wide sweep, are
tested and not used yet.

```mermaid
flowchart LR
  subgraph server["server: algoglyph dsp, compiled in (native/receiver.rs)"]
    direction LR
    iq[IQ at the radio's rate] --> nco[NCO: the channel to 0 Hz] --> stages[polyphase decimation in stages<br/>largest factor first, 90 dB each<br/>to 400 kS/s]
    stages --> wch[WFM: channel FIR as wide as Width<br/>discriminator, de-emphasis 50/75 us]
    stages --> nch[NFM / AM: to 80 kS/s<br/>channel FIR as wide as Width,<br/>discriminator or envelope over the carrier]
    stages --> ssb[SSB: one side of the dial<br/>as wide as Width]
    wch --> rs[rational resampler<br/>to 48 kHz, pilot below -60 dB]
    nch --> rs
    ssb --> rs
    wch -. noise at 64-96 kHz .-> hb[high blend<br/>2nd-order low-pass toward 38 dB SNR]
    wch -. 19 kHz .-> pll[pilot PLL]
    pll -. 38 kHz .-> st[L-R, mixed in as far<br/>as the SNR allows]
    pll -. 57 kHz, pilot/16 .-> rds[RDS: BPSK, biphase,<br/>syndrome sync, groups 0, 2 and 4A]
    rs --> hb
    st --> hb
    hb --> lr[48 kHz L and R]
  end
  stages -. "rx=browser: /api/iq,<br/>16-bit I and Q" .-> worker["page: the same receiver as wasm<br/>in a Web Worker (ag_dsp_run_i16)"]
  worker --> play[AudioWorklet]
  lr --> api[/api/audio/]
  classDef io fill:#eff6ff,stroke:#2a78d6,color:#111827
  classDef dsp fill:#ffffff,stroke:#6b7280,color:#111827
  classDef side fill:#fff7ed,stroke:#eb6834,color:#111827
  classDef out fill:#ecfdf5,stroke:#1baf7a,color:#111827
  class iq,stages io
  class nco,wch,nch,rs dsp
  class hb,pll,st,rds side
  class lr,api,worker,play out
```

Why stages: a one-stage boxcar to 1 MS/s (the first prototype) folded a station 1.9 MHz away into
the channel, SINAD 67 -> 36 dB; on real IQ the treble was mostly folded neighbours
(`.ai/repo/adrs/0002-dsp-in-algoglyph.md`). algoglyph's tests now hold the chain to: flat within 0.1 dB
to 14 kHz, SINAD above 85 dB with a +20 dB neighbour at 1.9 MHz, any block size giving the same
audio; an 8-bit ADC and the antenna, not the receiver, set what you hear.

### The receiver follows the frequency

Tune anywhere and the page takes the receiver of the band there: AM in the air band, WFM in FM broadcast, and on CB
an FM receiver of its own. CB has at most 2 kHz of deviation on channels 10 kHz apart (ETSI EN 300 433), so NFM, made
for handheld radios, plays it too quietly and with the neighbouring channel in it. A radio with older software that
lacks that receiver takes NFM at the same narrow width, and the page says so. Where a band carries data, as DAB does, it shows the spectrum and the panels and plays nothing, instead of
noise. Pick a receiver by hand and it stays, wherever the dial goes, until you press **Auto** (or `0`); a link then
carries `hand=1`. No band shipped here brings a sideband by
itself yet: USB and LSB are picked by hand, and a radio whose older program lacks them says so and stays as it is.
A program asks for Auto with `"mode": "auto"` in `POST /api/tune` or in the MCP tool `tune`.

A radio may have several listeners. A receiver that one of them picks stays for all, also when another presses Play:
their page says so and shows that **Auto** is off, and pressing it takes the band's receiver again, for everybody. The FM
view is there only while the band's own receiver runs, because it leaves no room for the choice of another.

### Every modulation, in the receiver menu

The menu beside the receivers starts with the modulations used at the frequency you are on, by the knowledge base and
the frequency plan. Below them it lists every modulation algoglyph has or plans, by family. Those this radio receives can
be chosen. The others say why not: *decoded by itself, under Devices* (remotes, sensors and aircraft need no receiver), *not connected to this radio yet* (algoglyph follows it live, no profile here does),
*only from a recording*, *planned*, or *here only inside OFDM* (DAB+ and LTE send theirs on many carriers, which a receiver of one does not follow). The list is algoglyph's own: `node scripts/modulations.mjs` writes
`server/modulations.json`, CI checks it, and `GET /api/algoglyph-modulations` and the MCP tool `modulations` answer it.
A row opens by itself once a receive profile brings its block.

### Every stage, explained by an algoglyph plate

Each stage the page shows links to the [algoglyph](https://korczis.github.io/algoglyph/) plate
that explains it, in the page's sidebar (**DSP chain**), here, and for agents through the MCP
tool `dsp_chain` (and `GET /api/dsp-chain`). `server/dsp-chain.json` is the one place that says
which catalogue entry explains which stage; `node scripts/plates.mjs --refresh` reads algoglyph's
published catalogue into the committed snapshot `server/algoglyph-plates.json`, so a build needs
no network, and a stage links only to a plate the catalogue lists as live; the rest are plain
text with what algoglyph says of them. CI runs `node scripts/plates.mjs --check`: it fails when a
link would lead to a plate that is no longer live or the snapshot lags the map, and only warns
("could not tell", exit 12) when the catalogue cannot be fetched, since an outage is no evidence
that a link broke.

<!-- dsp-chain:begin (generated by node scripts/plates.mjs; do not edit) -->
| # | Stage | What it does | Where | algoglyph plate |
|---|---|---|---|---|
| 1 | [Blackman-Harris window](https://korczis.github.io/algoglyph/#/p/window-leakage) | Tapers each block before the FFT, so a strong carrier leaks no sidelobe above -92 dB into its neighbours. | spectrum | [Windows and spectral leakage](https://korczis.github.io/algoglyph/#/p/window-leakage) |
| 2 | [FFT](https://korczis.github.io/algoglyph/#/p/fft-butterfly) | Turns each windowed block into power per frequency bin: the spectrum. | spectrum | [Fast Fourier transform](https://korczis.github.io/algoglyph/#/p/fft-butterfly) |
| 3 | [Waterfall](https://korczis.github.io/algoglyph/#/p/stft-spectrogram) | Stacks the spectra over time, newest on top: a spectrogram (short-time Fourier transform). | spectrum | [Spectrogram](https://korczis.github.io/algoglyph/#/p/stft-spectrogram) |
| 4 | NCO | A numerically controlled oscillator mixes the channel you listen to down to 0 Hz. | WFM, NFM, AM, USB, LSB | planned in algoglyph: *Direct digital synthesis* (`direct-digital-synthesis`) |
| 5 | Polyphase decimation | Brings the sample rate down in stages to 400 kS/s, each stage rejecting by 90 dB what would fold into the channel. | WFM, NFM, AM, USB, LSB | planned in algoglyph: *Polyphase rational resampling* (`polyphase-resampler`) |
| 6 | [Channel filter](https://korczis.github.io/algoglyph/#/p/window-method-fir) | A linear-phase FIR designed by the window method (Kaiser), as wide as the Width you set. | WFM, NFM, AM, USB, LSB | [Window-method FIR design](https://korczis.github.io/algoglyph/#/p/window-method-fir) |
| 7 | [FM discriminator](https://korczis.github.io/algoglyph/#/p/fm-quadrature-demodulation) | Reads the frequency deviation from the phase step between successive IQ samples. | WFM, NFM | [FM quadrature demodulation](https://korczis.github.io/algoglyph/#/p/fm-quadrature-demodulation) |
| 8 | AM envelope detector | The magnitude of the IQ, normalised by the carrier: the modulation, whatever the signal's level. | AM | planned in algoglyph: *AM envelope detection* (`am-envelope-detector`) |
| 9 | De-emphasis | A one-pole low-pass (50 or 75 µs) that undoes the broadcaster's treble boost and cuts the hiss with it. | WFM | no algoglyph plate yet |
| 10 | Stereo pilot PLL | A phase-locked loop on the 19 kHz pilot gives the 38 kHz carrier of L-R and the 57 kHz carrier of RDS. | WFM | planned in algoglyph: *Digital phase-locked loop* (`digital-pll`) |
| 11 | RDS decoder | BPSK at 57 kHz, biphase symbols, block sync by the syndrome: the station's name, RadioText, programme type and code. | WFM | no algoglyph plate yet |
| 12 | [High blend](https://korczis.github.io/algoglyph/#/p/biquad-filters) | A second-order Butterworth low-pass (a biquad) that cuts a weak station's treble until the audio reaches 38 dB SNR, but never below 3 kHz. | WFM | [Biquad filters, poles and zeros](https://korczis.github.io/algoglyph/#/p/biquad-filters) |
| 13 | Rational resampler | Up by L, filter, down by M: from the channel's rate to the 48 kHz you hear. | WFM, NFM, AM, USB, LSB | planned in algoglyph: *Polyphase rational resampling* (`polyphase-resampler`) |
| 14 | Sideband detector | Keeps one side of the dial and turns the other away; what is left beside the missing carrier is the voice, held at an even level. | USB, LSB | no algoglyph plate yet |
| 15 | Symbol receiver | A matched filter, a timing loop and a carrier loop: one point for each symbol, held against the places of its modulation. It makes no sound. | APSK-16, APSK-32, BPSK, BPSK-PI2, D8PSK, DBPSK, DQPSK, DQPSK-PI4, PSK-8, PSK-8-3PI8, QAM-16, QAM-32, QAM-4, QAM-64, QPSK | no algoglyph plate yet |

*Derived by `node scripts/plates.mjs` from `server/dsp-chain.json` and algoglyph's [catalogue](https://korczis.github.io/algoglyph/catalogue.json) (revision `0f8c0c7`, fetched 2026-12-26); a stage links only to a plate the catalogue lists as live, and CI checks the links against the live catalogue (`--check`).*
<!-- dsp-chain:end -->

## The signal, explained

What the receiver takes apart, drawn from the same numbers the simulator and the receiver use.

![The FM multiplex of the simulated stereo test station](docs/figures/fm-multiplex.svg)

*The baseband of the simulated 99.1 MHz station after an FM discriminator: synthesised from its
entry in `sim/stations.json` with the pilot and RDS levels of `native/sim.rs`, then a
Blackman-Harris window and an FFT (`node scripts/figures.mjs`).*

A stereo FM station sends one composite signal. Mono listeners hear L+R below 15 kHz. The 19 kHz
pilot tells a stereo receiver to look for L-R, sent as two sidebands around 38 kHz, twice the
pilot; RDS sits at 57 kHz, three times the pilot. With the tone on the left only, L+R and L-R
carry the same tone, which is why the line at the bottom of the band and the pair around 38 kHz
stand equally tall. The dashed line is the noise of a weak station: an FM discriminator's noise
rises with frequency, so L-R, high up, is the noisy part, and the receiver measures that noise
above the multiplex, where no programme lives, to set the high blend.

![De-emphasis response and the noise L-R adds over mono](docs/figures/deemphasis.svg)

*The two de-emphasis choices of the API (`deemph` in `server/openapi.json`), and the noise L-R
adds over mono in the audio band, integrated from the f² noise in closed form
(`node scripts/figures.mjs`).*

Broadcasters boost the treble before transmission and the receiver cuts it again (de-emphasis),
which also cuts the treble-heavy noise. It cuts mono's noise more than L-R's, because L-R's noise
comes from around 38 kHz, where the f² curve is already high across the whole audio band. That
difference is why a weak station is better heard in mono, and why the receiver mixes L-R in only
as far as the audio SNR leaves room.

![One RDS group of the simulated station](docs/figures/rds-group.svg)

*One group 0A of the simulated station's RDS, encoded as `native/rds_code.rs` encodes it: the data
from `sim/stations.json`, the check words from its generator and offset words
(`node scripts/figures.mjs`).*

RDS sends groups of four 26-bit blocks. Each block is 16 bits of data and a 10-bit check word
with the block's offset word added; the receiver slides a window over the bits until the
syndrome names an offset, which is how it finds where a block begins and corrects the short
error bursts a weak station makes. Groups 0A carry the station's name two characters at a time;
groups 2A carry the RadioText.

## Run it next to your radio

It runs as one program. A real radio needs SoapySDR and the device's module (on Debian or Ubuntu:
`libsoapysdr0.8` and `soapysdr-module-hackrf` or `soapysdr-module-rtlsdr`); the simulator needs nothing. To
build it: Rust (the version in `.rust-version`) with the `wasm32-unknown-unknown` target, and Node 22+ with
Yarn and Zola (the version in `.zola-version`) for the page. `scripts/native.sh` also runs the crates' tests;
`--no-tests` leaves them out.

```sh
scripts/native.sh                       # the program and the page's wasm: server/native, src/wasm
yarn install && node scripts/build.mjs  # dist/: the landing and the radio (dist/app/)
export WAVEGLASS_PAGE=dist/app/index.html
# then one of these; each listens on http://127.0.0.1:8073
server/native/waveglass bridge                         # the HackRF
server/native/waveglass bridge --device driver=rtlsdr  # an RTL-SDR
server/native/waveglass bridge --device driver=sim     # no hardware: the seeded simulator
server/native/waveglass serve                          # several radios, set up in the page
```

`waveglass --help` lists the commands, and `waveglass <command> --help` the settings of one; [the
reference](docs/reference.md) has them all, with the variables of the environment. `bridge` is one radio,
with the page when `--page` names it; `serve` runs many; `web` is the page over bridges elsewhere.

| Setting | Flag / environment | Default |
|---|---|---|
| Listen addresses (comma-separated) | `--addr` / `WAVEGLASS_ADDR` | `127.0.0.1` |
| Port | `--port` / `WAVEGLASS_PORT` | `8073` |
| Device of `bridge` (SoapySDR arguments, or `driver=sim`) | `--device` / `WAVEGLASS_DEVICE` | `driver=hackrf` |
| Bearer token required to tune | `WAVEGLASS_TOKEN` | none: anyone who reaches the page tunes; when set, the page asks for it and keeps it in that browser |
| Who may see and hear the radio: `all`, or `key`, who has the key `waveglass listen-key` made | `--listen` / `WAVEGLASS_LISTEN` | `all` |
| The proxy whose word on where a request comes from counts for the limit on wrong keys, and the header it sets: `127.0.0.1=X-Forwarded-For`; several separated by commas | `--callers` / `WAVEGLASS_CALLERS` | none: the connection's address |
| The key to listen with, for `mcp`, `remote`, `web` and the questions at a private radio; with it they ask the radio directly, past any proxy of the environment | `WAVEGLASS_LISTEN_KEY` | none |
| Let `bridge` turn on a switch that puts a voltage on the antenna (the RTL-SDR's bias tee); it can damage what is connected | `--antenna-power` / `WAVEGLASS_ANTENNA_POWER` | off: nobody turns it on over HTTP, not from the same machine either. It starts only with `WAVEGLASS_TOKEN` set. Turning it off is open to whoever may tune, as that ends the hazard. A setting that a radio describes itself takes this option at any new value, "off" too, unless it says that it powers nothing |
| Name shown for the station (`bridge`; `serve` shows each radio's own) | `WAVEGLASS_STATION` | the host name |
| Read the names of the band's other stations in the background | `WAVEGLASS_SCOUT` | `1`; `0` is off |
| Keep the last seconds of the channel listened to, 1.6 MB each | `WAVEGLASS_KEEP_S` | `30`, at most `600`; `0` keeps none |
| systemd units shown in the station card | `WAVEGLASS_SERVICES` | `waveglass` |
| Where the radios, your drivers, your receivers and the digests of the admin key and the listening key are kept | `--state` / `WAVEGLASS_STATE` | `~/.local/state/waveglass` |
| Addresses that are one radio and manage nothing (`serve`): `<id>=<address>:<port>` | `--only` / `WAVEGLASS_ONLY` | none |
| The SoapySDR library, when it is in an unusual place | `WAVEGLASS_SOAPYSDR` | found by its name |
| The page to serve at `/` | `--page` / `WAVEGLASS_PAGE` | `bridge`: none, the API alone; `web` and `serve`: `dist/app/index.html` |
| Announce the radio by UDP broadcast, or (web) find those that do | `--discover` / `WAVEGLASS_DISCOVERY=1` | off |
| UDP port of the beacons | `--discovery-port` / `WAVEGLASS_DISCOVERY_PORT` | `8074` |
| Where a beacon goes: a broadcast address, or one web server | `--discovery-addr` / `WAVEGLASS_DISCOVERY_ADDR` | `255.255.255.255` |
| Bridges `waveglass web` reaches without discovery (comma-separated) | `--bridges` / `WAVEGLASS_BRIDGES` | none |
| Sites whose pages may use this radio from a browser (comma-separated) | `--origins` / `WAVEGLASS_ORIGINS` | none |
| What a guest's press does on a device you share from the served page: `at-once` or `confirm`; your own choice in the page goes over it | `--guest-presses` / `WAVEGLASS_GUEST_PRESSES` | `at-once`; another word is refused at the start |
| Who tells the gate where a request comes from, so that one caller has at most 4 rooms and 11 waiting requests: `peer`, or a header its proxy sets itself | `--callers` / `WAVEGLASS_GATE_CALLERS` | none: only the bounds for all together |
| The bridge's id in a page's address | `--id` / `WAVEGLASS_BRIDGE_ID` | random for each start |

`deploy/waveglass.service` runs `waveglass bridge` with the page under systemd, as an unprivileged user in the
`plugdev` group, reading `/etc/waveglass.env`. Browsers grant AudioWorklet only to a secure origin (HTTPS, or
localhost); on plain HTTP from another machine the page plays through scheduled audio buffers
instead, which works but buffers more. A TLS proxy in front (for example `tailscale serve
--https=8443 http://127.0.0.1:8073`) gives every browser the low-latency path.

### A private radio: listening needs a key

`WAVEGLASS_TOKEN` guards tuning. Whoever reaches the server still sees the spectrum, hears the sound and can take
the raw signal. With `WAVEGLASS_LISTEN=key` they need a key for that too:

```sh
server/native/waveglass listen-key                        # the key, shown once; the server keeps its SHA-256
export WAVEGLASS_TOKEN=$(openssl rand -hex 16)            # 16 characters or more: it opens listening too
WAVEGLASS_LISTEN=key server/native/waveglass serve        # likewise bridge and web
WAVEGLASS_LISTEN_KEY=... node examples/private.mjs        # a program shows the key as a bearer
```

The default is `all`: everybody who reaches the server listens. In one thing every server and program differs from versions
before the key, also with `all`: a secret goes through the proxy that `HTTP_PROXY` or `ALL_PROXY` names over `https` alone. With a tuning
token, `mcp` and the questions ask an `http` address directly; so do `remote` and `uplink`, and `serve` asks the processes of its own
radios directly always. Where such an address is reached through a proxy only, give it `https`. A `WAVEGLASS_LISTEN` that is set and empty is refused. With `key`:

- **Everything is closed but a short list:** the page and its files, `/healthz`, and the entrance (`/api/enter`,
  `/api/leave`). Any other path answers 401 without a key, one added later too; `x-key` in
  [`server/openapi.json`](server/openapi.json) says which key each takes. The program does not start without a
  listening key, or with a tuning token shorter than 16 characters.
- **Three keys open listening:** the listening key, the tuning token and the admin key. The listening key listens and does
  nothing else: it tunes nothing, manages nothing and powers no antenna. With no tuning token set, nobody tunes but the
  holder of the admin key.
- **The page asks for the key once** and does not keep it. The server answers with a cookie that no script reads and
  that a page of another site cannot use. Browsers keep cookies by host name and not by port, so another service on
  another port of the same name is sent it too: give the radio a host name of its own if you do not trust every
  service there. That session ends after 12 hours, when you press Leave this radio, and when the server
  stops; its running streams end with it. At most 64 sessions run at once.
- **Programs send the key as a bearer** (`Authorization: Bearer …`). `waveglass mcp`, `remote`, `web` and the questions
  (`survey`, `emissions`, `changes`, `explain`) take it from `WAVEGLASS_LISTEN_KEY`. `web` shows it only to the bridges
  that `--bridges` names, never with a tune, and does not start with it while it is open itself: whoever reached it would
  listen with your key. With the key set, `mcp` and the questions ask the radio directly, past any proxy that `HTTP_PROXY` names; `waveglass radio`, which shows the admin key, always does.
  Who sends another secret passes the proxy by for an `http://` address and uses it for an `https://` one, which it cannot
  read: `mcp` and the questions with a `WAVEGLASS_TOKEN` alone, `remote` to its rendezvous, `uplink` to its gate and home.
- **Who guesses is shut out by address.** After five different wrong keys from one address every key from it is refused for a
  minute, the right one too, with 429 and a `Retry-After`. Sessions listen on and streams that run go on, and so does every other
  address; nobody tunes from the address that is shut out. Callers behind one proxy are one address here, unless
  `WAVEGLASS_CALLERS` names that proxy and its header. The server says at its start when the tuning token looks
  thought of and not made by chance.
- **Who is connected** stands in the page and at `/api/connected`, for the holder of the tuning token or the admin key: who sees,
  hears or takes the raw signal, since when and from which address. It counts running streams alone: a program that asks
  again and again for whole answers (`/api/spectrum`, `/api/status`) is not in it. An agent at `/mcp` stands there under
  the server's own address, and who comes through a proxy, `waveglass web` or `waveglass remote` under that program's.
- **It announces itself to nobody:** `--discover` is left aside. The page loads nothing from another server, so the
  aircraft map has no map drawn under it.

`deploy/waveglass.service` reads no home folder, where the digest is kept by default, so there a private radio does not
start until it has a folder of its own:

```sh
sudo install -d -o waveglass -g plugdev /var/lib/waveglass
sudo -u waveglass /opt/waveglass/server/native/waveglass listen-key --state /var/lib/waveglass
sudo systemctl edit waveglass        # [Service], and under it StateDirectory=waveglass
sudo systemctl restart waveglass     # after the settings below
```

The settings are `WAVEGLASS_LISTEN=key` and a `WAVEGLASS_TOKEN` in `/etc/waveglass.env`. Drivers, receivers and corrections of your own
are read from that folder then too: copy them there first.

A new key is made by `waveglass listen-key` again; restart the server, and the old one and every session are void.

It encrypts nothing. Over plain HTTP the key and the sound can be read on the way, and the page says so when it is opened from
another machine: put TLS or a VPN in front. It hides neither the open port nor the radio's own emissions, and it
does not protect against whoever controls the machine. The WebRTC side is a program of its own: `waveglass remote` lets in whom
`WAVEGLASS_REMOTE_LISTEN` says, whatever is set here, and says so when it starts with `all` and a listening key. Pages of `--origins` cannot enter; they get no live stream of a
private radio. A proxy in front keeps the `Host` header, or the page is taken for another site's and cannot enter. [Proven in Lean](proofs/Waveglass/Entrance.lean) is
a model of the sessions: no order of entering, leaving, waiting and restarting lets anybody listen without a key, and a
session once over stays over. That the program does what the model says, its short list of paths and the digests are held
by tests.
Why it is built so is [ADR 0034](.ai/repo/adrs/0034-listening-can-need-a-key.md).

### Several radios on one machine

`waveglass serve` runs every radio you configure, each as a process of its own: one that breaks or is
changed leaves the others playing, and what you set is there after a restart.

```sh
server/native/waveglass admin-key                         # the key that manages the radios, shown once
server/native/waveglass serve &                           # http://127.0.0.1:8073, no radio yet
export WAVEGLASS_ADMIN_KEY=...                            # the key from the first line
server/native/waveglass radio add attic hackrf name=Attic
server/native/waveglass radio add garden rtlsdr name=Garden serial=00000001
server/native/waveglass radio on attic                    # likewise off, remove; list says how each fares
server/native/waveglass radio keep attic                  # from now on it starts with the tuning it has now
```

**Or set them up in the page.** Open the radio's name in the top bar and press Set up this server's radios (or
open `/?setup=1`), and give the admin key. Find devices lists what is plugged in; each radio gets a name, a
switch and the tuning it starts with, by controls its driver's record describes. What you type is a draft until
you save it, and a radio somebody else changed meanwhile is shown both ways. Export writes the set to a file; an
import says what it would change before it does, starts new radios switched off and never puts a voltage on an
antenna: a switch, a setting or any other name that its driver does not have is dropped from what it starts with, and so is anything new among `device` that does not tell
one device from another, since some modules of SoapySDR set the bias tee by it. A radio that is given another driver, by an import too, loses the same. [Try it on invented radios](https://korczis.github.io/waveglass/app/?setup=1).

**Give a radio a job.** A radio with a job works with no page open, so two radios can each do something of their
own. There are four kinds. `listen`: the radio stays on one station with its receiver, and whoever opens it hears it at
once. `watch`: the radio stands on a band, and the server keeps when it last received,
the noise floor, the strongest signal and the last frame as a row of at most 64 levels. `decode`: it stands on a
band and the server keeps what its thermometers, contacts, remotes or aircraft said, while you listen to FM on the
other radio. `scan`: it goes through a range wider than it sees at once, window by window, and the server remembers
what it found and what it has not looked at.

```sh
server/native/waveglass radio job garden watch freq=433920000 rate=2000000   # it starts when nobody reads the radio
server/native/waveglass radio job garden          # watch 433.9200 MHz: running, noise -81.2 dBFS, strongest ...
server/native/waveglass radio job garden stop     # and start, remove
server/native/waveglass radio job garden decode freq=434000000 rate=2000000 protocols=nexus-th keep.readings=500
server/native/waveglass radio readings garden     # what it received, the newest last
server/native/waveglass radio job garden listen listen=99100000 profile=wfm   # one station, for whoever comes
```

Or set it in the page: **Job** on a radio's card in the set-up view, or **Its job** beside the band of the radio you look
at, both with the admin key. The form has the fields of that kind and of that radio only (`server/jobs.json`,
`GET /api/jobs`), it offers no switch that puts a voltage on the antenna, and the server's refusal stands under the
field it names (`field` in the answer). What a `decode` job has read stands there too, the newest first.

A `decode` job keeps the newest 1000 readings of the last 24 hours unless `keep` says otherwise (at most 4000, at most
a week; [proven](proofs/Waveglass/Readings.lean)), **in memory only: a restart of the server forgets them**.
Tune beside the devices' own frequency, 434 MHz for 433.92: in the very middle of a band stands the radio's own spike.
A protocol nobody knows and a band no protocol sends in are refused when the job is saved. The list of radios carries
the newest reading, `/api/readings` all of them, and an agent asks the tool `readings`. A device has the number the
job gave it, never its own.

The job comes back after a restart of the server or of the radio's process, unless you stopped it. A job saved
while somebody uses the radio waits until they have been gone for 5 seconds; `start` does not wait. An open page and a
listener use it. An agent that only looks does not, unless it took the radio over: its tools read `/api/stream?holds=0` and
`/api/spectrum?holds=0`, as any program may that takes what is received anyway. Anybody may listen
inside its band. A tuning that would leave the band, or put a voltage on the antenna, is answered 409 with the job's name until it says `"take": true`:
then the job is `paused`, `held` says by whom and until when, and it goes on after `{"give": true}`, after 60 seconds with
nobody there, or an hour after the last tuning. The page asks with a card, an agent has `take_over` and `give_back`. A job
from a newer server costs its radio the job only; a server older than jobs refuses the file, so remove them first. A radio at work holds its device and counts as one of its `viewers`; `job_viewers` in its status says how many of
them are jobs, so equal numbers mean that nobody watches. A job begins from the tuning the radio is saved with, so nothing
of who had it stays, and every switch that powers an antenna is off. A receiver it names has its own defaults for all the job does not say, and `receiver` of a `listen` job says them all. No job transmits or puts a voltage on
an antenna: one that says so is refused when it is saved and again before it runs
([the proof for the antenna](proofs/Waveglass/Jobs.lean)). In the API a job is `job` of a radio, set with `PATCH /api/radios/<id>`
and the admin key; anybody who sees the radio reads it and its state in `/api/bridges` and `/api/status`, with `now`, the server's time, from which its ages are counted, an agent
with the tools `bridges` and `jobs`, which change nothing. A job as a file: [listen](examples/jobs/listen-fm.json), [watch](examples/jobs/watch-433-mhz.json), [decode](examples/jobs/decode-433-mhz.json), [scan](examples/jobs/scan-fm.json); [an example of each state](test/job-states.json), and [why it is built
so](.ai/repo/adrs/0028-a-radio-has-a-job.md).

**What a radio's process is.** The same program: `waveglass serve` starts `waveglass worker` for each radio
(`native/radio`). SoapySDR and the device's module are loaded when a real device is opened; `waveglass find`
lists the devices they see. Each listener has a queue of its own: a slow one loses its oldest data and the
others notice nothing, which is [proven in Lean](proofs/Waveglass/Hub.lean). A radio that gives more samples
than its rate allows is giving old ones again, and is opened anew
([proven](proofs/Waveglass/Pace.lean)). After another frequency the driver's buffers still hold samples of the old
one: they are read away, and then one buffer and 120 ms more are passed over, counted in samples, so that a
computer that was held up shows nothing of the old frequency under the new one
([proven](proofs/Waveglass/Settle.lean)). Why it is built so is
[ADR 0017](.ai/repo/adrs/0017-the-radio-in-rust.md).

The page lists them in the top bar, and `?bridge=garden` names one to every route of the API. Any number of
people can listen to a radio: it sends each stream once and the server hands it on. Tuning is open, or asks
for `WAVEGLASS_TOKEN`; managing (`/api/radios`) and a switch that puts a voltage on the antenna need the admin
key, from this machine too. `WAVEGLASS_ONLY=attic=127.0.0.1:8072` adds an address that is that one radio and
manages nothing. A radio of your own needs no driver here: `native/server/examples/worker.rs` is the smallest
program the server can run as one, a page of code. Why it is built so is
[ADR 0015](.ai/repo/adrs/0015-one-server-many-radios.md).

### Programs and agents at your radios

`waveglass serve` hands every stream on to any number of readers, in the way that suits each:

| Who reads | Where |
|---|---|
| A page or a script, the spectrum as server-sent events | `curl -N 'http://127.0.0.1:8073/api/stream?bridge=attic'` |
| A player, the sound as PCM | `ffplay -f s16le -ar 48000 -ch_layout stereo 'http://127.0.0.1:8073/api/audio?bridge=attic'` |
| A program that wants several radios on one connection | WebSocket `ws://127.0.0.1:8073/api/ws`, then `{"subscribe": {"id": 1, "stream": "frames", "bridge": "attic"}}`; `smooth` for frames to draw |
| An agent, over the network | `claude mcp add --transport http attic 'http://127.0.0.1:8073/mcp?bridge=attic'` |

The set-up page shows these addresses for each radio. On the WebSocket the stream is `frames`, `audio` or `iq`,
every item is numbered, and a reader that is too slow loses its own oldest items and is told how many, so it
never holds up the radio or anybody else (`server/openapi.json` has the layout of an item). With `?numbered=1`
`/api/audio` and `/api/iq` say of each block which samples it holds, and `/api/audio/again` gives a lost piece of
the sound once more, out of the last minute (so whoever may listen can also have up to a minute from before they began); without it the bytes are bare, as they always were. The agent's tool
`watch` looks at the band for up to 30 seconds and answers with what came and went; an agent that wants more
reads a stream. A page of another site is let in to both only when `WAVEGLASS_ORIGINS` names it.

### Your radio from the public page

```sh
# at the radio: let the public page in, and ask for a token before a tune
WAVEGLASS_TOKEN=... server/native/waveglass serve --addr 0.0.0.0 --origins https://korczis.github.io
```

Then open <https://korczis.github.io/waveglass/app/>, press the radio's name in the top bar (or `C`), type the
radio's address and Connect. A number without a port means port 8073. Chrome or Edge asks once
whether the page may reach your network. The computer with the browser must reach the radio: at home, or
over a VPN such as Tailscale when the radio is behind another NAT. The page speaks the same HTTP API as every
other client ([OpenAPI](server/openapi.json)), so the spectrum, the sound, RDS, the gains and this browser's
own receiver all work.

When you pick another radio while a connection is pending, the latest choice wins.
The selector shares one cancellation signal across HTTP, WebRTC, WebUSB and local sources.
An address supplies its first status to `take()` in `src/app.js`. An obsolete USB connection
releases its handle. Each switch has its own version so a late status or tune cannot change
the new display. The Flipper has a separate session and can stay open across switches.
`test/radios.cjs` delays a network reply and a USB claim in turn to check both orders.

A page of any other site is refused a tune, with or without a token: only the radio's own page and the sites
of `--origins` may send one. Behind a proxy that changes the `Host` header, name the page's address there
too. Programs such as `curl` name no site, so nothing changes for them.

| The page says | What to do |
|---|---|
| nothing answers there | turn the radio on, listen on more than `127.0.0.1` (`--addr`), join its network or VPN |
| lets no page of this site in | start the radio with `--origins https://korczis.github.io` |
| keeps this page off your network | allow the local network in the site's settings, beside the address |
| reached by its number | use the radio's IP address, or put TLS in front of it and type `https://…` |

### A radio behind NAT, from the public page

```sh
# beside the radio host: the program that waits for callers (`waveglass remote --help` lists every setting)
export WAVEGLASS_RENDEZVOUS=https://rendezvous.example  # where it waits
export WAVEGLASS_REMOTE_ID=attic WAVEGLASS_REMOTE_NAME="Attic"
export WAVEGLASS_REMOTE_SECRET=$(openssl rand -hex 32)   # proves this radio to the rendezvous
export WAVEGLASS_REMOTE_KEY=$(openssl rand -base64 24)   # who has it may tune
export WAVEGLASS_REMOTE_LISTEN=all                       # or key: then listening needs it too
waveglass remote
# what the rendezvous must be told, once: the id and the secret's hash, never the secret
printf '%s:%s\n' attic "$(printf %s "$WAVEGLASS_REMOTE_SECRET" | shasum -a 256 | cut -d' ' -f1)"
```

**Keep the key in the Keychain.** On a Mac the key is stored once, [direnv](https://direnv.net) loads it when
you enter the repository, and `just key` prints it. No file holds the value:

```sh
# store it: the command asks for the key, so it stands in no history and no process list
security add-generic-password -U -a "$USER" -s korczis.waveglass.remote-key -w
# load it: git ignores both files
echo 'source_env_if_exists .envrc.local' > .envrc
echo 'export WAVEGLASS_REMOTE_KEY="$(security find-generic-password -s korczis.waveglass.remote-key -w)"' >> .envrc.local
direnv allow
just key              # print it; `just key | pbcopy` copies it
```

It has to be the key the radio's side was started with, so a new key is set in both places.
`just key_service=<name> key` reads another entry of the Keychain.

**What a link and its key allow.** `https://korczis.github.io/waveglass/app/?remote=attic` opens the radio for
everybody when `WAVEGLASS_REMOTE_LISTEN=all`: they see the spectrum and hear the sound. Nobody without a key
tunes. `?remote=attic#key=<key>` also brings a key: the owner's lets its reader listen and tune, a guest's
lets them do what the guest may. What stands after the `#` is not sent to a web server, and the page takes it
out of the address and keeps it in that browser. No such key manages the radios.

**What a link tunes.** A link to the page's own radio (`?f=100.5&m=wfm`, `?module=airband`) tunes it when it is
opened. A link to a radio over the internet (`?remote=attic&f=100.5&m=wfm`, `?remote=attic&module=airband`) never
does, with a key or without one: others may be listening to that radio. The page says what the link asked for:

- **With a key**, kept in this browser or brought by the link, a card names the frequency and the receiver, or the
  module, and where the radio stands. **Tune to …** goes there; a radio at work asks first whether you take it over.
- **Without one**, the strip *Listen only* names it, and *Enter key* tunes to it once the key is verified.

The card is gone once the radio took what it asks or you leave it (a take-over that fails brings it back, *Leave it* there ends it too), and once anybody tunes the radio otherwise, the question of the take-over with it; a scan
that goes on under it does not end it. Until then the address stays the link's, so loaded again or in the other
language it asks again. Afterwards the address says where the radio stands, and going back to it or loading it again
asks nothing. Nothing else you press, Play included, takes anything from the link. A radio that stands there already, or
anywhere in the band of the module, is not asked about. An address copied from the page is a link like any other: it
asks whoever opens it for the place where the radio stood when it was copied. A place the radio does not receive is said to be out of its range. The rest of the link (gains, sample rate, FFT) stays as the listeners have it.

**Unlock tuning once on a trusted device.** In *Listen only*, click a station or choose *Enter key*.
Paste the key or its entire private link for that radio. Check the target frequency and press *Verify*.
If you chose a station, verification and tuning happen together. Escape cancels the pending selection.
Under *Radio → Radios over the internet*, the status shows which radio has a saved key. *Forget key*
removes it here. To revoke access on another device, revoke its guest key on the host.

- A plain link such as `app/?remote=attic` loads that radio's saved key. A private link such as
  `app/?remote=attic#key=EXAMPLE` tries its own key first. Use the copy button for correct URL
  encoding. The legacy query form `?remote=attic&key=EXAMPLE` also works but reaches server logs.
- The page strips the parameter as it reads it. Only a verified key replaces a saved key, including
  a guest key with permission to listen only. An invalid replacement leaves the saved key intact.
- Browser storage is readable by scripts on the same origin. On a shared computer, use a temporary
  browser profile. A new hostname, protocol, port or browser profile has separate storage. Paste
  the private link in the new site's key field to verify it there. Protect the clipboard as a secret.

See the [access and tuning checks](docs/remote-access.md) for a reproducible browser experiment,
the API and WebMCP examples, the Lean model and the benchmark.

Do not hand out the owner's key. A guest gets one of its own, which can be taken back alone
([ADR 0018](.ai/repo/adrs/0018-a-guest-has-a-key-of-its-own.md)):

```sh
export WAVEGLASS_REMOTE_GUESTS=/var/lib/waveglass/guests.json   # the same for `waveglass remote`
waveglass guest add petr               # prints the link to send; it tunes and has no end
waveglass guest add eva --listen --days 7
waveglass guest list
waveglass guest revoke petr            # the link opens nothing, and who is connected by it is let go
```

The page refuses to put the main key into a guest's link: the radio itself says whose key it was given.

`deploy/waveglass-remote.service` runs `waveglass remote` under systemd with `/etc/waveglass-remote.env`. On
the page it is under *Radio*, *Radios over the internet*; once you are connected with the key, *Copy a link
with the key* gives the link that carries it. The rendezvous is `waveglass rendezvous`: run it on a public
https host with the line above in `WAVEGLASS_RADIOS`, name it in `server/remote.json` and build the page. The
published page asks the project's own, which takes only the radios enrolled there.
If the page's own simulated radio does not load, the page says why and still calls the radio of the link; *Simulated
radio* asks for it again. After three seconds the page says that it is still loading; a link goes on then, and so do the
last radio and the one of a `#radio=` link. A radio chosen by hand does not wait for it at all. If it comes late it is
shown, unless another radio is there or still called: then the page says that it has loaded. A file of the page may load
for as long as something comes; after 15 seconds of nothing it is asked for again, three times in all. A link that
tunes to a module of your own waits until your modules are read, and the page says so.
`GET /radios?covers=98&mode=wfm` lists the radios that receive a frequency.

The rendezvous can stay at home too, with no port open
([ADR 0013](.ai/repo/adrs/0013-the-rendezvous-at-home-behind-a-gate.md)). `waveglass gate` runs on the public
host and passes on nothing but the list and a call; `waveglass uplink` runs beside the rendezvous and fetches
them:

```sh
# at home: deploy/waveglass-rendezvous.service, deploy/waveglass-uplink.service
WAVEGLASS_ADDR=127.0.0.1 PORT=8077 WAVEGLASS_RADIOS=attic:... waveglass rendezvous
WAVEGLASS_GATE=https://gate.example WAVEGLASS_GATE_SECRET=... WAVEGLASS_GATE_HOME=http://127.0.0.1:8077 waveglass uplink
# on the public host: the SHA-256 of that secret
WAVEGLASS_GATE_UPLINK=... PORT=8076 waveglass gate      # with nothing before it: WAVEGLASS_GATE_CALLERS=peer
curl -s https://gate.example/healthz     # "home": true while the uplink is there
```

`scripts/gate-deploy.sh` puts the gate on Gigalixir, and `.github/workflows/gate.yml` runs it: after a change of the gate on
`main` (asked again each day), each Monday, and by hand, and always for a commit whose whole run of **CI and Pages** is green
(`scripts/gate-due.sh`).

What it opens: with `all`, anybody sees and hears what the radio receives, which says roughly where
it stands, and learns the public address of its network. It opens no other thing of that network.
Two networks that both hide their ports find no direct way. With a TURN key of Cloudflare's in the two
settings below, the radio also waits at a relay, which passes on what it cannot read
([ADR 0014](.ai/repo/adrs/0014-a-relay-where-no-direct-way-exists.md)). When a caller was answered and its
channel never opened, the log says so: how many ways of each kind the two sides named, and when the search for one
and the encryption reached which state. It names no address.

| Setting | Environment | Default |
|---|---|---|
| Where the rendezvous runs | `WAVEGLASS_RENDEZVOUS` | the one `server/remote.json` names |
| The id the rendezvous knows the radio by | `WAVEGLASS_REMOTE_ID` | none: required |
| Its public name | `WAVEGLASS_REMOTE_NAME` | the radio's label; with `WAVEGLASS_LISTEN_KEY` its id |
| The secret it proves itself with (32 characters or more) | `WAVEGLASS_REMOTE_SECRET` | none: required |
| The key to tune (16 characters or more) | `WAVEGLASS_REMOTE_KEY` | none: nobody tunes |
| The file with the guests' keys | `WAVEGLASS_REMOTE_GUESTS` | none: no guests |
| Who may listen: `all` or `key` | `WAVEGLASS_REMOTE_LISTEN` | `key` |
| Callers at once; one more place is kept for who holds the key | `WAVEGLASS_REMOTE_CALLERS` | `4` |
| The UDP ports it uses, for a firewall that must let them in | `WAVEGLASS_REMOTE_PORTS` | any |
| A relay for networks without a direct way: the id of a TURN key and its secret | `WAVEGLASS_RELAY_KEY`, `WAVEGLASS_RELAY_TOKEN` | none: direct ways alone |
| The radio's HTTP API | `WAVEGLASS_REMOTE_RADIO` | `http://127.0.0.1:8073` |

### Radio bridges: the radio on one machine, the page on another

```sh
# on the machine with the radio: the radio and its HTTP API, no page
server/native/waveglass bridge --addr 0.0.0.0 --discover --id attic
# on any other machine of the network: the page, no radio, no SoapySDR
server/native/waveglass web --discover
# where broadcast does not reach (a VPN, another subnet), name the bridges instead
server/native/waveglass web --bridges http://radio.example:8073
```

On one machine `--discover` on both sides is enough: every web server there finds the radio, with or without a
network, and a radio left at `127.0.0.1` is announced to nobody else. For another machine the bridge must
listen on an address the web server can reach (`--addr`), and anyone who reaches it can use it: set
`WAVEGLASS_TOKEN` to guard the tuning. Every request may name its radio (`/api/status?bridge=attic`); without
a name it goes to the first configured one that answers, or to one heard by broadcast when none is configured,
and `GET /api/bridges` lists them. Give each bridge an id: a random one changes with each start, and links and
the tokens kept in browsers go by it.

Discovery authenticates nobody: anyone on the network can send a beacon
(`server/bridge-beacon.schema.json`), and the address it seems to come from can be forged. The web
server asks that address who it is, with bounded questions, and lists only a bridge that answers with
the beacon's id. That does not say whose bridge it is, so **a token is passed only to a bridge named in
`--bridges`**: name the ones that need a token there. A machine with several networks sends to
255.255.255.255 on one of them only: name the other's broadcast address with `--discovery-addr`.

Checked on 2026-12-25 between two computers: a web server on one showed the HackRF of the other, and
found a second, simulated radio there by its beacon. The beacon was sent to the web server's address;
a broadcast to a whole network has been tested on one machine only.

### Another radio

`--device` takes SoapySDR's arguments, and their `driver` names a record: `drivers/hackrf.json`,
`drivers/sim.json`, `drivers/rtlsdr.json`. A record holds the sample rates, the tuning range, the
gain stages and switches with SoapySDR's names for them, the filter's share of the rate and whether
the radio leaves a spike at the centre; `server/driver.schema.json` checks it at start, and
`GET /api/status` gives the page its limits from it. A tune sets any stage by
its id (`{"gains": {"tuner": 30}, "switches": {"biastee": false}}`); the HackRF's `lna`, `vga` and
`amp` stay as they were. A switch that puts a voltage on the antenna (`powers_antenna` in the record, told in
`limits.switches`) is turned on by hand: no link touches it, a server of many radios asks for its admin key to turn it
on (the program of one radio, `bridge`, does so only when it was started with `--antenna-power`, which needs a `WAVEGLASS_TOKEN` to start), and over the
internet nobody can turn it on, whatever their key. Whoever may tune can turn it off everywhere, as that ends the hazard and must not wait for a key: "off" said beside "on"
is what counts, and a switch that has the name of a part of a tuning (`rate`) is meant among `switches` alone. One that is on may be sent along as it stands, and stays as it is. A radio's program older than this does not tell it: the shipped records then say it by the switch's id, so a driver of one's own must not give such
a switch the id of a harmless one (`amp`). A "yes" of the shipped record stands, whatever a program says of its switch. Any other switch
turned on over the internet, a setting, and a name that a tuning says by itself carry what they were judged on (`judged`): a radio whose switches say otherwise by then refuses it
(409), and so does a program too old for that word. Reviews, tests and what is still open:
[`docs/consensus/2026-12-29-antenna-voltage/`](docs/consensus/2026-12-29-antenna-voltage/decision.md).

A setting that a radio describes itself (`limits.params`) is held stricter, as nobody can tell which of its values is the safe
one: "off" of what holds a voltage back puts it on. Unless it says `powers: false`, it is refused at every value but the one it stands at, "off" too,
without the admin key or that option. At that value it may be sent along, and is taken out. Nothing among `settings` that the radio does not describe goes on. None is named like a part of a tuning
or like `lna`, `vga` and `amp`: a record that does so is refused. Lean 4 proves it
([`Drivers.lean`](proofs/Waveglass/Drivers.lean)), and the server and the page answer the proven cases. The word is the running
program's: a shipped record wins over it where it knows the name as a switch that powers the antenna, and the program of a
driver of your own is trusted, as you put it on this machine and it opens the device.

**The RTL-SDR was run on the hardware**: `"tested": true`. A dongle with the R820T tuner ran every
sample rate of its record and received broadcast FM with stereo and RDS at the default gain of 30 dB,
with no RDS block in error and no overflow. Its bias tee has not been tried, and it needs an antenna
fit for the band: with a poor one, neither stereo nor RDS came. The tests run the record against a
stand-in for SoapySDR (`native/radio/tests/soapy.c`). The page draws its
sliders and toggles from the record too, so the tuner's gain is in the form without a line of code.

**A driver of your own is a script**, in [Rhai](https://rhai.rs), in the server's folder:
`~/.local/state/waveglass/drivers/<name>.rhai` (`WAVEGLASS_STATE` moves it). It ends with a record, and it may
stand on another one:

```rhai
compose([base("rtlsdr"), #{ label: "Attic FM dongle", tested: false, rates: [2_400_000] }])
```

```sh
server/native/waveglass driver check attic-fm.rhai   # the record it makes, or what is wrong, with line and column
server/native/waveglass driver list                  # every driver there is
```

A record as plain JSON (`<name>.json`) does as well. It is then a type of radio like the others: `GET /api/drivers`
names it, **Add a radio** offers it with its own settings, and a change counts from the radio's next start.
A radio is given a driver that is there: with another name, or with the record of a device that is no radio (`flipper`),
`/api/radios` keeps nothing and answers which there are.
**The public page takes such a file too** (**Radios → Add a radio → It is not in the list**): it is read by the same
interpreter and held to the same contract, a mistake is named with its line and column, and it stays in your browser
until you remove it. It is never sent anywhere.

What a driver file **can** do: name a radio, its ranges, rates, gains and switches, and match it to a device by its USB
numbers when the page or SoapySDR can speak to it already. What it **cannot** do: teach the page a protocol it has no
code for, run while the radio plays, read a file or the network, name a program to start, or switch on by default
anything that puts a voltage on the antenna.

Three to start from are in `examples/drivers/`: a dongle held to the FM band, a HackRF behind a mast amplifier,
and an Airspy Mini, for which waveglass ships no record and which nobody has run yet. A script computes data
and reaches nothing: no file, no network, no program. A switch that any record your driver stands on says powers the antenna keeps
that mark, whether it has the key of its setting or only its id, and stays off by default, so your driver cannot take the admin key off it by accident. A switch that sets something of the device (`setting`) has to say
`powers_antenna`, true or false, or the file is refused; an amplifier (`gain`) may leave it out. A file your server already has that does not say it runs on:
that switch counts as powering the antenna, so it is off at the start and takes the admin key, until the file says otherwise.

**A device protocol of your own is a folder**, `~/.local/state/waveglass/protocols/<category>/<id>/`, with the record in
`protocol.rhai` and what the page draws of it in `panel.rhai`. `waveglass protocol check` says what is wrong with it,
and it is read from the radio's next start, with no build. Start from `examples/protocols/`; how to write one is in
[`protocols/README.md`](protocols/README.md).

## For scripts and agents

The API is described in [`server/openapi.json`](server/openapi.json) and served at
`/openapi.json`. A server with several radios takes `?bridge=<id>` on each of these:

```sh
curl -s localhost:8073/api/spectrum | jq '{freq, rbw, floor, peaks}'
curl -sN -m 8 localhost:8073/api/stream | sed -n 's/^data: //p' | tail -1 | jq .interference   # rows of lines that look like it, and why
curl -s -X POST localhost:8073/api/tune -d '{"freq": 145000000, "mode": "nfm", "listen": 145500000}'
curl -sN localhost:8073/api/audio | play -t raw -r 48000 -e signed -b 16 -c 2 -   # sox
node examples/whole.mjs http://localhost:8073 60 minute.wav   # a WAV that is whole, or says where it is not
curl -sN localhost:8073/api/iq -o channel.cs16   # the channel itself: 400 kS/s, 16-bit I then Q
curl -s localhost:8073/api/plan | jq             # what receives now, each setting and who chose it
```

### The last seconds, as IQ

A radio keeps the newest seconds of the channel it is tuned to listen to, while somebody watches or hears it.
What is over can still be saved:

```sh
curl -sOJ 'localhost:8073/api/recording?seconds=10'   # waveglass-<Hz>-<time>.sigmf; without seconds, all that is kept
```

The file is one [SigMF](https://sigmf.org) archive of the samples `/api/iq` sends: 16-bit I and Q at 400 kS/s,
with their frequency and time. A retune or lost samples begin a new capture that says how many are missing,
and [one field of our own](docs/waveglass.sigmf-ext.md) says when nobody could count them. `WAVEGLASS_KEEP_S`
sets how much is kept, in memory only: 30 s is 48 MB. The page has no button for it yet, and a radio reached
through NAT does not send it.

### Demodulate in the browser

The receiver strip's **Demodulate in** switch (`rx=browser` in the address) moves the receiver from the server
into the page. The server then sends the listened channel itself (`/api/iq`: brought to 400 kS/s by
algoglyph's channelizer, passing 130 kHz either side so every mode and width fits, 16-bit I and Q, 1.6 MB/s)
and runs no receiver for that listener; a Web Worker runs algoglyph's receiver, the same wasm module as the
demo, through its 16-bit entry (`ag_dsp_run_i16`), and the page plays what it returns. Mode, width, stereo and
blend change the Worker's receiver without touching the radio, and the stereo badge, RDS, SNR and pilot under
the frequency are then your browser's own readings. The Station card says where the receiver runs, and under
the spectrum **Receiver** shows its share of real time (above 100 % the machine cannot keep up) and the IQ
rate the network brings. A stream that breaks is opened again; after three failures in a row the server's
receiver takes over and the page says why. The browser test switches to it on the simulated radio and on the
HackRF, hears the station, reads its RDS, narrows the channel without losing RDS, retunes, and switches back;
on the simulated radio it also breaks the stream once (the page opens it again) and then for good (the
server's receiver takes over).

### Your devices, near and far

The button at the top right says which device you hear and how it fares. It opens one list: your radios
far away first, then those on this computer, at an address and built in. Each row has the same parts: a
name, its state in a word and a shape, what it is, and what you can do with it. A device that could not
be connected says why in its own row. 
**Add a radio** asks one thing first: which type. The list comes from the records in `drivers/`, those of the page's
server and your own. The moment you choose one, the ways to connect it stand under it (USB or a serial port of this
computer, this page's server, an address), and so do its own settings: a HackRF brings its LNA, VGA and amplifier, an
RTL-SDR its tuner gain and bias tee. Then there is one **Connect**. A way or a type that cannot be used here stays in the
list and says why. No button and no line of the page's code names a product. The device you choose in the browser's
own window is opened also when the browser refuses to list the devices it allowed before. A server that names its
drivers late changes only the rows that read differently, so you can go on writing in the form.

The **Device** pane shows the controls of the one that is open. They are drawn from what the device says
of itself, and a change is sent at once; with two connected, a switch stands above them. A new kind of
device needs no change of the page (rule `project.devices-are-data`):

- **A record** (`drivers/*.json`, `server/driver.schema.json`) is the whole type: its name, ranges, settings, and the
  USB numbers it goes by (`src/gear/types.js` derives the rest).
- **A driver** (`src/gear/local.js`) is the code a protocol needs, when the page has none yet. It adds
  `{ code, api, may, back, make }` to `WaveglassDrivers`, and a record names it by `code`.
  A live screen with its buttons is given to `src/gear/face.js`.
- **A source** (`src/gear/page.js`) lists some from elsewhere:
  `{ id, name, kind, transport, here, about, may }`, whatever the transport.
- **A setting** (`src/gear/params.js`) is `{ key, name, kind, min, max, step, unit, default }`: a slider, a
  switch, a list or a button. With `needs: { key, is }` it works only while an earlier one holds such a value. A wrong one is left out and named in the browser's console.
  Each says `powers: false` when it puts no voltage on the antenna. A switch that does not say so counts as one that does:
  no link touches it, and a server is stricter with it than with such a switch of the radio: it refuses "off" too. Of any other kind it is left out.

What the page knows of them changes by the events of `src/gear/state.js` only. Lean 4 proves that no order of
events leaves two devices in use or one connecting for ever; random runs check that every place on the page
says the same (`GEAR_SEED=<n>` repeats one). Why it is so: `.ai/repo/adrs/0021-devices-are-data.md`.

### One link for a friend

One link shows a friend all you add to it: each device of yours that has a screen and buttons (a Flipper), and
a radio that waits on the internet (a HackRF beside `waveglass remote`). It needs no account and no program, and
opens on a phone too.

1. Connect the device, and choose **Share it with a friend → Make a link**. With a second device, **Add it to
   your link**: the link stays the same.
2. For the radio, make your friend a key at the radio (`waveglass guest add petr`) and paste the link it prints
   under **A radio of yours in the same link**. The radio is asked whose key that is, and its main key is refused.
3. Copy the link and send it: `…/app/?remote=attic#key=<guest's key>&shared=<key>`.

Your friend has all of it in one list, sees each screen live, and tunes the radio when the guest's key allows
it. **A button they press is pressed on the device at once.** A list over your page says who pressed which button of
which device and when, the last one first, with a sign that your friend sees too, because anybody can take any name. It
stays when they have left. **Stop guests' presses** in it does that for all of them, and only that: **Let guests press
again** stands apart, where the link is.

**Whoever has this link can press everything on the device.** On a Flipper that includes sending on the air and typing
into the computer it hangs on. Send it to people you trust, and revoke it when that ends.

- When the device does not say that a button went up again, a notice over every pane tells you to press it on the device
  itself, and stays until you dismiss it.
- Presses are made in their order, a tenth of a second apart, and a guest has at most four that wait, and
  four on their way: a fifth is refused at once, also on a slow connection. One that is more
  than 5 seconds old, one too many, or one after a press that got lost is not made, nor what that friend had waiting, and
  they read which one and why. The age is told by your clock, not by theirs.
- What was sent before you stopped the presses, or changed what a press does, is not made after it.
- A press is made whole, down and up, by your page, and nothing else reaches the device in between. A friend whose
  connection breaks leaves no button down. An up that the device does not confirm is sent once more.

**Confirm each press** is a box in the same pane, off at first, and you can change it while a friend is there. The
program that serves the page can turn it on for browsers that have not chosen: `WAVEGLASS_GUEST_PRESSES=confirm`. The
pane says where the choice in force comes from. Turned on, it holds in the page that answers your guests even
when the browser cannot store it. With it on, a button is a wish: it stands over your page beside the live picture,
**Press it once** does that, and **Drop it** does not. No click confirms more than one wish, and a guest has one at a time.

- When the device shows another picture than the one the wish was made over, you say that you have looked at the new
  one before you can press.
- A wish is over after a minute, counted from the picture the friend saw, by your clock.
- The page cannot tell which press transmits or types. Look at the picture.
- A wish that waits when you turn the confirming off is dropped, not pressed.

The link has no end. It stands in the list of devices with **Revoke the link**, also when nothing is connected. The
page says that it is revoked once that is stored. Until then the room stays open, but nobody can press anything from
your click on. When the browser could not store it, the page says that the link is still good, and nobody can press
anything for as long as it answers your guests: revoke it again. Another tab that takes over goes by what is stored.
Once it is revoked it shows no new screen; the last ones stay readable at the gate for about 90 seconds. The radio's
key is taken back at the radio (`waveglass guest revoke petr`). The link opens the very device you added, by the
device's own id, and never another of its kind; a device that tells no id is shared again after it was unplugged. A
device is shown while your page is open, and the same link goes on after either page is loaded again. The radio
works without your page.

The two pages meet in a room at the public gate (`native/server/rooms.rs`), which sees only sealed bytes: the keys
stand after the `#` and reach no server. Everybody in the room signs what they say, so who has the link can pass
neither for you nor for another guest. They can see the screens and the names of the others who opened it, and can
disturb the room until you revoke the link: give it to people you trust. The gate has 32 rooms and no accounts, so a
stranger can fill it (`WAVEGLASS_GATE_CALLERS` bounds one caller, where the gate can know who calls). Then your page says
that there is no free place and tries again. Rooms already open keep their places.
A gate that is older than this has no rooms, and the page says that sharing is not available
([ADR 0019](.ai/repo/adrs/0019-a-device-in-a-page-is-shared-through-a-room.md);
[proven](proofs/Waveglass/Share.lean): no press without your word, one word one press).
`node test/share.cjs` plays all of them in real browsers, by clicks, through the real gate and a simulated radio.
[`examples/share.mjs`](examples/share.mjs) is both sides in one short program, with an invented lamp.

### A HackRF on this computer (WebUSB)

**Radios → Add a radio → HackRF → Connect** drives a HackRF One plugged into your computer from
the page itself, over WebUSB (Chrome or Edge): no server, so it works on the public page too.
`src/usb.js` speaks libhackrf's own vendor requests (receive only; no request that transmits is
ever sent): it reads the board and firmware, opens the radio at 8 MS/s (2, 4, 8 or 10 offered),
sets the baseband filter libhackrf would choose after the rate, and keeps the gains on the chips'
steps. The page draws the spectrum from the 8-bit IQ, and posts each transfer to the Worker, where
algoglyph's receiver demodulates the station `listen - centre` Hz away; at most 8 blocks wait for
it, and more are dropped and counted under the spectrum (**Receiver**: its share of real time,
the USB rate, the drops). After another centre or rate, the four transfers
in flight are held back whole, for they may hold what came before it, and then 120 ms of samples while
the radio settles: under 0.4 s at 2 MS/s, under 0.2 s at 8. A radio whose stream fails, or that leaves a request unanswered for a second, is told
as stopped, its amplifier off. The radio opens only when you click (the permission belongs to the site,
which other pages of korczis.github.io share), Disconnect switches its amplifier and the radio off and releases it, and
Forget makes the browser ask again. Closing the tab switches it off as far as the browser allows;
after a crash it keeps receiving until replugged. Linux needs a udev rule for 1d50:6089, Windows
the WinUSB driver; a program that holds the radio (this server, an SDR app) must let it go first.
The browser test drives a model of the radio (`test/fake-hackrf.js`: the firmware's answers, a
station as complex IQ, real-time pacing, a stall for anything else) through every path: the
requests and their bytes, the spectrum, the station's tone and SNR, the gains, a refused board,
request and gain, a stalled stream, a receiver that falls behind, an unplug and Forget;
`test/usb-rest.test.mjs` drives the same model through every failure of a tune, of the stream and of
closing, on a clock of its own. An amplifier that refuses to go on or off is sent off; when that is
refused too, or not answered, the page says that its state is unknown and to unplug the radio, never
that it is off. No request of the page sets the antenna's voltage. No run with
a real HackRF is recorded yet. Decision and reviews: `.ai/repo/adrs/0003-webusb-radio.md`, `docs/consensus/2026-12-14-webusb-hackrf/`.

### A Flipper Zero on this computer (Web Serial)

**Radios → Add a radio → Flipper Zero → Connect** in the top bar opens a Flipper Zero on your computer's USB port from the page itself, in
Chrome or Edge, with no server and no app. Close qFlipper first: one program holds the port. The page
shows the Flipper's live screen, so one with a broken display is usable again. Its buttons are on the
page, and on the keyboard once the screen has the focus: the arrows, Enter and Backspace, with Shift for a
long press. **Recordings on its card** lists the Sub-GHz files.

Choose a file to see its frequency, modulation and protocol. **Transmit…** says what will go on the air, and
**Transmit now** sends it, for 0.1 to 10 seconds; one agreement is good for one send, and Stop ends it
sooner. A rolling code is never sent from here, and a frequency the firmware refuses stays refused. Send
only what is yours, on a frequency you may use. The device's own menus can transmit too.

**Share it with a friend** makes a link that shows this device to somebody else: see
[One link for a friend](#one-link-for-a-friend). Files and Transmit stay with you.

**What is in the air** listens on 433.92 MHz, or on the frequency you set (281–361, 378–481 and
749–962 MHz). Each packet the Flipper decodes (AM: remotes, doorbells, sensors) is listed with its
protocol, length, key and time; a repeat is counted. It only receives, and the screen rests meanwhile.

With one permitted Flipper plugged in and not in use, **Connect** reuses its port. Otherwise the browser asks which
one. Only one program or tab can hold it. If opening fails with `NetworkError`, the page makes up to
three attempts. Disconnect it in the other tab or quit qFlipper, then try again from its row. **Forget** makes
the browser ask again. If the device opens but stays silent through a second handshake, unplug
the data cable and reconnect it. The page can reopen a permitted device after a cable change.
**Disconnect** stops recovery. A missing card leaves the screen and buttons usable.

CI runs `node test/flipper-ui.cjs http://127.0.0.1:8076/` on the build and repeats it on the published
site. It reaches Chrome's own chooser in both languages with the server response held back.
`test/fake-flipper.js` supplies the serial streams for repeatable failure and recovery tests.
`test/remote.cjs` checks that the WebRTC radio keeps playing. On a Mac with a connected Flipper,
`WAVEGLASS_REAL_RADIO=yes node test/flipper-real.cjs` exercises real Web Serial, the display, card, keys, listening and two
tabs contending for the port. It never transmits. See `.ai/repo/adrs/0016-the-radio-is-bidirectional.md`.

#### Connection examples

[Open the selector](https://korczis.github.io/waveglass/app/?pane=radios) or
[open it with the Flipper chosen](https://korczis.github.io/waveglass/app/?pane=radios&type=flipper).
Neither link grants access to USB or changes the tuning. An older link that names a type as its pane
(`?pane=<type>`) opens the same list with that type chosen. To compare a signal on two receivers,
choose **433 MHz ISM** on the spectrum source, open **Edit this view**, paste the
[Rhai example](examples/bands/433-mhz-ism.rhai) and apply it. The density panel opens first.
In the pane **Device** choose **Start listening** at 433.92 MHz. The script describes the spectrum
view only. It has no USB access. Reset the view in the editor to restore the original.

The [Flipper record](https://korczis.github.io/waveglass/api/features/flipper-zero.json)
and [selector record](https://korczis.github.io/waveglass/api/features/radio-selector.json)
carry the connection details in `facts.connection` and the page link in `app`. The same records
are in `GET /api/entities` and the MCP tool `entity`. With a matching local server running,
[this example](examples/flipper.mjs) compares the two responses.

```sh
node examples/flipper.mjs http://127.0.0.1:8073
```

In an MCP client, call `entity` with `{"kind":"feature","id":"flipper-zero"}` or substitute
`radio-selector`. Only the browser's WebMCP `status` tool can also report the current session.
Its `page` object says whether this browser has `usb` and `serial`, and lists under `devices` those it may use:
the type, the state (`idle`, `opening`, `on`, `lost`, `failed`) and what the page can do with each.
The tool reads memory without opening a port. No screen, file, device identifier, button press
or transmission is exposed through these tools.

### Tools for agents (MCP)

`waveglass mcp` is an MCP server over stdio. Each tool has
[a page](https://korczis.github.io/waveglass/tools/), made from [`server/mcp.json`](server/mcp.json):

| To | Tools |
|---|---|
| know the radio | `status`, `bridges` (the radios the server reaches; `WAVEGLASS_BRIDGE=<id>` asks one of them), `jobs` (what each does by itself, and how it fares), `presets`, `module` (what the page does with one frequency) |
| tune it | `tune`: frequency, span, gains, what is received and its settings |
| choose a receiver | `receiver_profiles`, `receiver_profile`, `receiver_plan` (what a change would come to), `receiver_apply` |
| see the band | `spectrum`, `peaks`, `watch` (what came and went in up to 30 seconds), `devices` (thermometers, remotes, aircraft), `readings` (what a radio's job kept of them while nobody watched) |
| hear a channel | `receiver` (level, and in WFM the audio SNR, the high blend, the pilot, the stereo share and RDS), `listen` (a few seconds described: level, dominant frequency, energy per band, each channel) |
| look things up | `modulations` (every one algoglyph has or plans, and which are received here), `dsp_chain`, `entity` (everything that has a page: bands, protocols, signals, laws, sources) |
| ask what was seen | `survey`, `emissions`, `changes`, `explain` |

The stdio server remembers what the radio showed while it was asked, and answers four questions about it: `survey`
(how much of a range was looked at, and what was found), `emissions` (the signals, there now or
gone), `changes` (what is new since a time) and `explain` (one frequency, and on what grounds). What
was not looked at is unknown, never quiet. The same questions work from a shell, and `waveglass --help`
lists their arguments: `server/native/waveglass emissions --seconds 10`. For Claude Code:

```sh
claude mcp add waveglass -e WAVEGLASS_URL=http://127.0.0.1:8073 -- "$PWD/server/native/waveglass" mcp
```

`spectrum`, `peaks` and `watch` also say which lines look like interference and why: `interference` holds the rows,
null until the band was watched for five seconds, so ask `watch` for 6 or more. [This example](examples/interference.mjs)
prints them from the HTTP stream and from the MCP tool:

```sh
node examples/interference.mjs http://127.0.0.1:8073
```

`waveglass serve` answers the same tools over HTTP at `/mcp` ([how](#programs-and-agents-at-your-radios)). It
keeps no memory between two requests, so there the four questions know only what they watch while they are
asked (`seconds`).

**WebMCP.** The page offers the same tools to an agent in the browser: it registers them on
`document.modelContext` (Chrome's WebMCP; elsewhere `--enable-features=WebMCP`) with the stdio
server's names, descriptions and schemas, read from the one file both use (`server/mcp.json`, which
also holds the bands the sidebar lists), and answers them from the radio it shows, so on the public
demo an agent tunes, reads RDS and listens to algoglyph's receiver with no server at all. The four
questions about what was seen are answered from the page's own memory, by the engine the stdio server
uses (`native/survey`, as wasm), and the panel **Found** of every band draws it: which part of
the band was looked at, which signals are or were there, and why each is called what it is. What
each tool does stands beside it in that file (`annotations`): most only read; `tune`,
`receiver_apply` and `listen` change the tuning every viewer shares; what comes off the air is marked
as untrusted, and `tune` as able to do damage, because it can power the antenna. A client
decides from this what it may run unasked. The
sidebar shows whether this browser registered them.

## Proofs and benchmarks

The selector and all four Flipper modules require 100% line, branch and function coverage in
their unit suites. The browser suite also checks the actual focus order, both USB entry points
and recovery while another source plays. Lean checks the bounds on keyboard navigation and USB
retries, and how replies are separated from screen updates. The gate compares the same cases
with the JavaScript implementation. Benchmarks include updating 32 rows, replacing a pending
selection, decoding a frame and opening, querying and releasing a model serial port.

Every new module of `src/` and `native/` is covered whole by its test, held to a bound by its benchmark and
proven in Lean 4 (`proofs/`), or it does not land: `node scripts/proven.mjs` (rule
`project.proven-and-measured`). [`proofs/registry.json`](proofs/registry.json) names the three for each
module, or says why there is nothing to prove. Some of what is proven: a move along the band never asks for a
frequency the radio lacks, nor for a station outside the receiver's reach; the audio in hand stays between its
bounds whatever the network does; the search for a gain never asks a stage for more than it has, nor stays
where a signal is near full scale; a call the gate lets through names one radio and no other path; a radio
gets no more calls in any minute than it may; a radio's record says nothing its schema does not name; a radio
heard on the network keeps its id whoever else claims it, and nobody is asked who they are more often than
set; every port of a range is tried; the server's connections and bodies stay within their limits; no bin of
the spectrum is lost when MCP gives it in fewer points; and a receive profile never leaves the range of the
receiver it sets, no link between blocks relabels a rate, and what is published is always a whole registry.
The gate also holds the page's code to what the proven definitions answer, and some of the Rust modules (the
cases `proofs/Cases.lean` writes); the proofs of the other Rust modules are of their written definitions, not
yet held to the code. The hook before a commit asks only for the modules the commit touches, and says how many it
left; before a push and in CI all are asked. A new worktree has no `src/wasm` yet: `scripts/native.sh --no-tests`
builds it, and the gate says so. The modules older than the rule are listed in `scripts/proven-baseline.json`, which only
shrinks.

## Tests

| What | Command | Runs against |
|---|---|---|
| DSP, demodulators, simulator, HTTP server, MCP server, the drivers' records, discovery over real UDP, a gateway between real processes, and the layers' imports | `scripts/native.sh`, or `cargo test --manifest-path native/server/Cargo.toml` for one crate | the seeded simulator, real sockets |
| The page in Chrome: tuning by click, wheel and keys, every mode by ear (880, 1000 and 700 Hz tones), squelch, maximize, reload, dark mode | `node test/e2e.cjs --mode sim` | a server with `driver=sim` |
| The built page started without a browser: a key pressed while it opens its radio, and another radio chosen in a pause | `node --test test/page-start.test.mjs` | the build |
| Every band where a voice can be tuned in, of `bands/` and of the frequency plan: a voice sent as that band is used is heard by the receiver, width and dial the page takes for it, and noise, silence, a bare carrier, another receiver and a dial a channel aside are refused; a band with sound and no case fails | `node test/voice-bands.test.mjs` | the wasm modules |
| Every name the browser suites use is defined | `node --test test/names.test.mjs` | nothing |
| The same page with no server: algoglyph's transmitter and receiver as wasm in a Worker (the page's main thread stays free), and the WebMCP tools called as an agent calls them | `node test/e2e.cjs --mode demo` | the static page (what GitHub Pages serves) |
| Devices nobody has heard of, in Chrome: listed, connected, their own settings drawn and set by pointer and keys, on a phone and a desktop, light and dark, in Czech | `node test/devices.cjs` | two invented drivers (`test/fake-devices.js`) |
| The device store: what each event allows, random runs of events, settings kept to their steps, two invented drivers | `node --test test/gear.test.mjs` | the modules of `src/gear/` |
| Radio bridges in Chrome: a web server, two bridges and the picker; a bridge that goes away and comes back | `node test/bridges.cjs` | processes it starts itself, with `driver=sim` |
| One server with many radios in Chrome: two readers at two radios, an operator who changes one while the other plays, the set-up view, its export and import | `node test/many.cjs` | a server it starts itself, with `driver=sim` |
| A radio behind NAT in Chrome: the rendezvous, its gate and uplink, WebRTC, the key, a radio that goes away | `node test/remote.cjs` | programs it starts itself, with `driver=sim` |
| What counts as one WebRTC connection too many: one that was lost is closed and replaced by one, and a second without a loss is a fault; the test above prints what became of each | `node test/connections.test.mjs` | written logs |
| How a call to a radio over the internet comes to stand: a channel that opens, or ways that are found, before the page is told that its own step is done; which reason is given when nothing comes of it | `node test/remote-open.test.mjs` | a connection played by the test |
| The parts the page loads beside itself: the check of the published page finds every one by the pattern it uses, and a part of another kind is refused | `node test/parts.test.mjs` | the sources and the workflow |
| A guest's link, from the command that prints it until it is revoked | `node test/guest.cjs` | programs it starts itself, with `driver=sim` |
| A device shared by a link: a friend's presses at once, and with the owner's word for each; the stop, a flood, a late press; the link revoked; two tabs of the owner, where one stops or revokes for the other | `node test/share.cjs` | two browsers, a gate it starts itself, models of the devices |
| The radio selector in Chrome: a public https page opens a radio on the local network by its address, each way it can fail, the board across visits, a phone | `node test/radios.cjs` | a server it starts itself, with `driver=sim` |
| A stream with lost, repeated and retuned blocks of samples: one report in Rust and in wasm | `cargo test --manifest-path native/Cargo.toml --test blocks`, `node test/blocks.test.mjs` | the radio's code and the wasm module |
| A receiver nobody knew at the build, added while it runs: on a server the page, HTTP, MCP and WebMCP tell one story of it; on the public page the browser keeps it and the server says it has none; its tone is measured, and the program and the page stay the same bytes | `node test/profiles.cjs` | a server it starts itself, with `driver=sim`, and the public page |
| The registry in the page and in the radio is one, and whatever is refused changes nothing | `node test/profiles.test.mjs`, `cargo test --manifest-path native/profile/Cargo.toml` | the wasm modules and the crate |
| Every device protocol: both ends of each field, a clock 15 % off, damaged rows, 10,000 random bursts without a reading, the time of a decode, and what the build refuses | `node test/protocols.test.mjs` | the wasm module |
| The page's blackboard: its contract, broken, newer and blocked storage, no state kept beside it, the time of a write | `node test/board.test.mjs` | the module |
| The same page on real hardware | `WAVEGLASS_REAL_RADIO=yes node test/e2e.cjs --mode live [--engine buffered]` | a server with a HackRF |
| The landing in Chrome at 390 and 1280 px, light and dark: axe WCAG 2.2 AA, every link resolves, the live band with each station marked once, who talks to whom drawn when it comes near and kept in the address, maximize and Escape, the matrix drawn from `existence.json`, a root link with the radio's state forwarded to `app/` | `node test/landing.cjs` | the static site (`dist/`) |
| The existence matrix: every anchor resolves, no gap outside the baseline; the gate refuses a planted gap | `node scripts/existence.mjs`, `node test/existence.test.mjs` | the tree |
| Every entity has its own page: one page per entity of each source, every internal link and anchor of `dist/` resolves, `server/entities.json` current | `node test/entities.test.mjs`, `node scripts/routes.mjs --check` | the tree and `dist/` |
| Every file of the program and every recorded decision has its page, made from its own words: what a module gives, uses and is held to is what its code, its tests and its proofs name, and the two drawings of the architecture guide are made from the same | `node test/module-pages.test.mjs` | the tree |
| Every value of a station, a band, a tool, an operation, a receiver of symbols, an example, a module and a decision, and what holds a stage, a protocol and a feature, stands on its page in both languages, and one that is missing or wrong is refused; a decision says first what changed since, a module what it owes, and known private words trip the gate; every channel's link tunes a radio that receives it; the answers the pages print are what the program gives | `node scripts/told.mjs`, `node test/told.test.mjs`, `node scripts/answers.mjs --check` | `dist/`, and the program for the last |
| Every entity page in Chrome: loads and mounts its components, canonical, OpenGraph, JSON-LD, filter, sort, maximize, search, theme, a newer build announced, every link into the radio, axe WCAG 2.2 AA at 390 and 1280 px; each guide's figure loaded on use and driven (a slider, a mode, a node, maximize, Escape, the address restored on reload, the theme) | `node test/entities.cjs [--sample n] [--part k/n]` | the static site (`dist/`) |
| The parts of that suite, which CI runs side by side, are together the whole: every route, lab and step in one of them, about as much in each, and a job for each before the deploy and on production | `node test/entity-parts.test.mjs` | `dist/` and the workflow |
| The site bar on every type of page (the landing, a catalogue, an entity page, a guide, the radio, the 404 page) at 390 and 1280 px, light and dark: the head and its card, 44 px targets, 16 px text, no sideways scroll, Flowbite 4 tokens and no raw gray, the menu, the footer, the Alpine theme toggle, axe WCAG 2.2 AA, no console error; in the page of the API every kind of control Swagger UI draws is used, over every operation of both documents | `node test/site.cjs` | `dist/` served as Pages serves it |
| Every page opens, and one link of each kind on each kind of page is clicked and arrives | `node test/ui.cjs` | `dist/` |
| Every control, page, form and address parameter was used with real input by one of the browser suites; a probe finds them, [`ui/tested.rhai`](ui/tested.rhai) says what counts and what is untried, with the reason | `node scripts/ui-tested.mjs test/.out/cov-*.ui.json` | the suites, run with `WG_COVERAGE` |
| The owner's site audit on the build, under the path Pages serves it from, against a baseline that only shrinks (now empty); the landing is held to the marketing form by `scripts/site-audit-exempt.yaml` | `node scripts/site-audit.mjs` | `dist/` |
| Every published Markdown file: links, anchors, heading levels; every command, setting, route, tool, script and suite is told and nothing that is gone; a changed source came with its document ([how](#the-documents-stay-in-step)); against a baseline that only shrinks (now empty) | `node scripts/markdown.mjs` | the tree and the commits since `origin/main` |
| Both gates refuse what they must, and the hooks select what `gates.yaml` declares | `node test/surface-gates.test.mjs` | fixtures and Chrome |
| A release's notes say what the feature registry says, limits included | `node test/release-notes.test.mjs` | fixtures and the tree |
| A release is a build verified on production, recorded from the archive a reader downloads | `node test/release.test.mjs` | git and GitHub, replayed |
| A suite judges its own tree's build: one that takes an address stops before the browser when a server of this computer shows another revision than `dist/`, or another page under the same one (`ours` in `test/request.cjs`). A published site is not asked, nor is `--mode live`; a `dist/` older than the tree is not seen | `node test/request.test.mjs` | servers on free ports |
| No test opens a radio, whatever is plugged in or answers on the network: every test that can start one goes through one lock (`native/radio/tests/no_radio`, `test/no-radio.cjs`), and one that does not is refused by its line. Those for real hardware run only with `WAVEGLASS_REAL_RADIO=yes` | `node test/no-radio.test.mjs` | the tests themselves |
| The receivers on a real RTL-SDR: FM with stereo and RDS, narrow FM and its squelch, the air band, CB, sidebands, devices at 433 MHz, aircraft, a digital carrier as points, 50 retunes. Each step is `heard`, `nothing on the air` or `wrong`, writes its numbers as it ends, and says whether there is sound, whether it is a signal or noise, and whether it is a voice; of a broadcast station it says what told it (pilot, RDS, a clear signal), and a test tone, repeated blocks and clipping are `wrong`. A band tells its floor and gain, `DEAF HERE` where noise drowns it, and how near a strong carrier weak signals are lost. A whole run takes up to 23 minutes, 12 of them for voices. A radio in use is refused, and let go of when somebody comes. The tuning is put back at the end, whatever ends the run; after a kill, or when the radio did not take it, `--restore test/.out/real-radio.tuning.json` does it, and no other run begins before that | `WAVEGLASS_REAL_RADIO=yes node test/real-radio.mjs --url http://127.0.0.1:8073` | a server with an RTL-SDR |
| That suite itself, on a radio made in the test: every verdict, a voice told from hiss, tones, selective calls, keys and data, short calls, a steady carrier between two channels, dense music beside hiss, and the tuning that comes back after lost answers, a restarted program, a Ctrl-C at any stage and a `kill -9` | `node test/real-radio.test.mjs` | a radio made in the test |
| Every package of `yarn.lock` resolves from a public registry | `node test/lockfiles.test.mjs` | the lockfile |
| Done: on `main`, served by Pages, verified there | `node scripts/done.mjs` | GitHub and production |
| Every part of CI left the readings of its suites, and CI builds once, tests that build and publishes it | `node test/readings.test.mjs` | the workflow and fixtures |
| Every changed line ran under the tests | `node scripts/coverage.mjs --browser … --rust …` | the readings below |
| Every line of the page's code ran in a browser, every line of the Rust under its tests, or says why not | `node scripts/coverage.mjs --whole --browser … --rust …` | the readings of the suites CI runs |

Receiver quality is measured, not judged by ear: `cargo bench --manifest-path native/Cargo.toml --bench receiver`
sends a synthetic stereo broadcast (pre-emphasised tones on L and R, 19 kHz pilot, 38 kHz L-R) with and
without a strong neighbour through the WFM chain, and reports flatness and the signal against all else.

**Every voice band is heard, and a gate says so** (rule `project.every-voice-band-is-heard`). `test/voice-bands.mjs`
derives the bands from the shipped records, so a new one joins by itself, and takes how each is sent from the
frequency plan and the knowledge base, so a wrong receiver in a record fails. The voice is made of tones by algoglyph's
transmitter, with seeded noise 20 dB under its carrier, and goes through the page's own Worker program: this proves the
receiver and its settings, not that anybody sends on a band.

**New code is tested, and a gate says so.** Every line a change adds or modifies must run under
the tests (rule `project.new-code-tested`). The browser test records which lines of `src/**/*.js` ran,
in the page and in every Worker it starts (`WG_COVERAGE=<file>`: V8 block coverage, the Workers
attached over CDP and mapped back to `src/dsp.js`); `scripts/rust-coverage.sh` records
`native/` over the crates' tests; Node records `scripts/`. `scripts/coverage.mjs`
then refuses any changed line none of them ran, by file and line, unless the line says why it
cannot run (`// untested: <reason>`, listed in every run). With `--whole` it judges the page's code
and the Rust whole: every line of `src/**/*.js` ran in Chrome and every line of `native/` under the crates'
tests, or says why not. `test/coverage-gate.test.mjs` proves it
refuses what it must.

On every pull request and every push to `main`, CI (`.github/workflows/ci.yml`) runs the crates' tests and
benchmarks beside one build of the receiver and the page. The jobs that need it then test that build side by side: the
gates and every browser suite, with coverage. One job puts their readings together (`scripts/readings.mjs`
refuses when a suite's is missing, or one is there that no gate would read) and judges the controls and the lines. From `main` it deploys
the site to GitHub Pages only when all of it passed; then checks that production serves the pushed commit
(`revision.txt`) and passes the radio's and the landing's browser tests there.

**Done means merged, deployed and verified, and `finish` asks.** `node scripts/done.mjs` answers 0
only when the head is on `main`, the build GitHub Pages serves contains it, and that build's
Verify production jobs all passed (10 not yet, 12 could not tell). It is the `at-finish` gate of
`.ai/repo/ci/gates.yaml`, and the policy requires `publication_current`, so `majordomus finish
--outcome completed` refuses work that has not reached production (rule
`fleet.done-means-deployed-and-verified`). With `WAVEGLASS_LIVE_URL` set it judges the radio
host's receiver the same way. `test/done.test.mjs` replays every reading it can give.

**A release is a commit production already serves.** Its notes are derived from the feature registry,
each feature's limits included, so they claim nothing its page does not say:
`node scripts/release-notes.mjs`. `node scripts/release.mjs publish` releases the version
`package.json` declares: it refuses a commit whose Verify production did not pass, attaches the very
archive GitHub Pages deployed, reads it back and writes its digest to
[`.ai/repo/releases/`](.ai/repo/releases/). Every page's footer links the newest release; all of them
are on [GitHub](https://github.com/korczis/waveglass/releases).

### The documents stay in step

A list of what there is, is derived: [the reference](docs/reference.md), the tables between marks in this file, and the
indexes of [the decisions](.ai/repo/adrs/README.md) and [the rules](.ai/repo/rules/project/README.md) are written by
`node scripts/figures.mjs`, the DSP chain by `node scripts/plates.mjs`, and CI refuses a stale one. They are made
from the files git tracks or has staged alone, so a private record in a checkout never reaches them. For the rest
`node scripts/markdown.mjs` refuses (rule `project.markdown-in-sync`):

- a command, setting, route, tool, script or suite that says nothing of itself, and a variable the reference has not,
- a command, setting, route or tool that a document names and the program has not,
- a change to a source of [`scripts/markdown-map.json`](scripts/markdown-map.json) without a change to the document it
  is described in. Read that text and mend it, or say in the commit message why it still holds:
  `Markdown: <rule>: <reason>`. The gate prints every such reason. Before a commit it only reminds; before a push and in
  CI it refuses.

## The landing and the existence matrix

[The project page](https://korczis.github.io/waveglass/) is the site's root, and the radio is at
[`app/`](https://korczis.github.io/waveglass/app/). A link to the root that carries the radio's
state (`?f=…&bw=…`, or a hash that names no section of the landing) still opens the radio: the
landing forwards it to `app/` with its query and hash. Nothing on the landing is typed:
`scripts/landing.mjs` derives its model, which Zola renders with `site/templates/` ([ADR
0004](.ai/repo/adrs/0004-zola-and-two-languages.md)), from the feature registry
(`.ai/repo/features/*.md`), the stations, `server/openapi.json`, `server/mcp.json`, the tests and
this README (its figures, their captions, the run block), and draws a live band with the demo's
own simulator; the hero's centre, the matrix's filter and a maximized view live in the address.
On a phone its long lists are rows a finger moves. A long list shows its first members with a link to all of them, six on a
phone, 12 rows or 24 names on a wide screen; `test/landing.cjs` keeps the page under 20 phone screens and 30 wide ones, and no
card stands empty beside a long one.

A feature exists when it is tested, documented, enforced, on the landing, deployed, explained
where it is used, in the UI, and reachable by API and MCP (fleet rule
`fleet.capability-exists-on-every-surface`). Each feature names its evidence anchors (a test step,
a README phrase, an element id a test drives, an API path, an MCP tool) and `scripts/existence.mjs`
resolves them against the tree: a renamed step or a removed control fails the gate. A column that
does not apply carries its reason in the feature's record; a gap must be listed in
`scripts/existence-baseline.json`, which only shrinks (rule `project.landing-is-derived`). The
table below is regenerated by `node scripts/figures.mjs`, and `--check` refuses a stale one; on the
landing every cell links to its evidence at the served commit, and `existence.json` serves the
same data to a program.

<!-- existence:begin -->
| Feature | Tested | Documented | Enforced | Landing | Deployed | Explained | UI | API + MCP |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| [Spectrum and waterfall](.ai/repo/features/spectrum-waterfall.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-spectrum-waterfall) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Scan and presets](.ai/repo/features/scan-presets.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-scan-presets) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Memory of the band](.ai/repo/features/survey.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-survey) | [yes](test/e2e.cjs) | [yes](src/panels/found.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [WFM, NFM, AM and SSB receiver](.ai/repo/features/receiver.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-receiver) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Your own receivers](.ai/repo/features/receive-profiles.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-receive-profiles) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Receiver settings](.ai/repo/features/receiver-settings.md) | [yes](test/profiles.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-receiver-settings) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Constellation](.ai/repo/features/constellation.md) | [yes](test/profiles.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-constellation) | [yes](test/e2e.cjs) | [yes](src/panels/constellation.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Squelch and carrier following](.ai/repo/features/voice-squelch.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-voice-squelch) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [The tree of bands](.ai/repo/features/band-tree.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-band-tree) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Station names](.ai/repo/features/station-names.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-station-names) | [yes](test/e2e.cjs) | [yes](src/cards/station.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [From a frequency to a view](.ai/repo/features/frequency-modules.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-frequency-modules) | [yes](test/e2e.cjs) | [yes](src/band-path.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Frequency plan](.ai/repo/features/frequency-plan.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-frequency-plan) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Interference](.ai/repo/features/interference.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-interference) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Sound delay](.ai/repo/features/sound-delay.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-sound-delay) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Band views](.ai/repo/features/band-views.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-band-views) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Knowledge base](.ai/repo/features/knowledge-base.md) | [yes](test/entities.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-knowledge-base) | [yes](test/entities.cjs) | [yes](src/allocations.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Device protocols](.ai/repo/features/device-protocols.md) | [yes](test/protocols.test.mjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-device-protocols) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Stereo and RDS](.ai/repo/features/stereo-rds.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-stereo-rds) | [yes](test/e2e.cjs) | [yes](src/cards/station.js) | [yes](native/profile/blocks.json) | [yes](server/openapi.json) |
| [High blend for weak stations](.ai/repo/features/high-blend.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-high-blend) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](native/profile/blocks.json) | [yes](server/openapi.json) |
| [Corrects a radio's crystal](.ai/repo/features/crystal-correction.md) | [yes](native/radio/tests/engine.rs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-crystal-correction) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Channel width](.ai/repo/features/channel-width.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-channel-width) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Tunes like a radio](.ai/repo/features/tuning.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-tuning) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Memories](.ai/repo/features/memories.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-memories) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](src/index.html) | n/a |
| [Remembers the page](.ai/repo/features/page-memory.md) | [yes](test/radios.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-page-memory) | [yes](test/radios.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Recorder](.ai/repo/features/recorder.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-recorder) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Samples to keep](.ai/repo/features/iq-recording.md) | [yes](native/core/tests/ring.rs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-iq-recording) | n/a | n/a | n/a | n/a |
| [One screen, deep links](.ai/repo/features/one-screen.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-one-screen) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Sidebar for every reader](.ai/repo/features/sidebar-a11y.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-sidebar-a11y) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Demodulate in the browser](.ai/repo/features/browser-receiver.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-browser-receiver) | n/a | [yes](src/app.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [HackRF over WebUSB](.ai/repo/features/webusb-hackrf.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-webusb-hackrf) | [yes](test/e2e.cjs) | [yes](src/gear/add.js) | [yes](src/index.html) | n/a |
| [Flipper Zero](.ai/repo/features/flipper-zero.md) | [yes](test/flipper-ui.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-flipper-zero) | [yes](test/flipper-ui.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [One link for a friend](.ai/repo/features/guest-link.md) | [yes](test/share.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-guest-link) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [DSP chain, explained by algoglyph](.ai/repo/features/dsp-chain-plates.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-dsp-chain-plates) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Every modulation](.ai/repo/features/every-modulation.md) | [yes](test/modulations.test.mjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-every-modulation) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Agents, MCP and WebMCP](.ai/repo/features/agents.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-agents) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [The public demo](.ai/repo/features/public-demo.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-public-demo) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [One radio, shared](.ai/repo/features/shared-server.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-shared-server) | [yes](test/e2e.cjs) | [yes](src/app.js) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Private radio](.ai/repo/features/private-radio.md) | [yes](native/server/tests/entrance.rs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-private-radio) | n/a | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Radio bridges](.ai/repo/features/sdr-bridges.md) | [yes](test/bridges.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-sdr-bridges) | n/a | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Many radios](.ai/repo/features/many-radios.md) | [yes](test/many.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-many-radios) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Radio over the internet](.ai/repo/features/remote-radio.md) | [yes](test/remote.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-remote-radio) | n/a | [yes](src/index.html) | [yes](src/index.html) | n/a |
| [Radio selector](.ai/repo/features/radio-selector.md) | [yes](test/radios.test.mjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-radio-selector) | [yes](test/flipper-ui.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Radio in one program](.ai/repo/features/rust-radio.md) | [yes](native/radio/tests/soapy.rs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-rust-radio) | n/a | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Landing and existence matrix](.ai/repo/features/landing-matrix.md) | [yes](test/landing.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-landing-matrix) | [yes](test/landing.cjs) | [yes](site/templates/index.html) | [yes](site/templates/index.html) | n/a |
| [Entity pages](.ai/repo/features/entity-pages.md) | [yes](test/entities.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-entity-pages) | [yes](test/entities.cjs) | [yes](site/templates/index.html) | [yes](site/templates/index.html) | [yes](server/openapi.json) |
| [Guides](.ai/repo/features/guides.md) | [yes](test/entities.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-guides) | [yes](test/entities.cjs) | [yes](site/templates/index.html) | [yes](site/templates/index.html) | [yes](server/openapi.json) |
| [The radio explains itself](.ai/repo/features/app-explained.md) | [yes](test/e2e.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-app-explained) | [yes](test/e2e.cjs) | [yes](src/index.html) | [yes](src/index.html) | [yes](server/openapi.json) |
| [Done means deployed and verified](.ai/repo/features/done-gate.md) | [yes](test/done.test.mjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-done-gate) | n/a | [yes](site/templates/index.html) | n/a | n/a |
| [The site bar](.ai/repo/features/site-bar.md) | [yes](test/site.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-site-bar) | [yes](test/landing.cjs) | [yes](site/templates/index.html) | n/a | n/a |
| [English and Czech](.ai/repo/features/two-languages.md) | [yes](test/entities.cjs) | [yes](README.md) | [yes](.github/workflows/ci.yml) | [yes](https://korczis.github.io/waveglass/#feature-two-languages) | [yes](test/entities.cjs) | [yes](site/templates/index.html) | [yes](src/index.html) | n/a |
<!-- existence:end -->

## Every entity has its own page

Every thing the radio's data holds has its own page on the site, derived from the file it comes from, and a
catalogue per kind. The list at the end of this section names every kind, its source and its members.
`scripts/routes.mjs` is the one place that lists them: it yields each entity's path, title, breadcrumbs,
previous and next, catalogue row, search entry, relations and the radio state that opens it, and its `link()`
is the one link function every mention goes through (the landing, the catalogues, the pages and the list
below). A page is a list of data-driven component specs (`site/templates/components.html`: facts, stat cards,
searchable and sortable tables, ECharts bars whose every bar opens its page, linked badges), rendered
statically so every fact is in the markup, and mounted in the browser by `src/entity.js` (filter, sort and
maximize in the address, a search over every page, the theme, a notice when the site serves a newer build).
Where the radio can act on an entity, its page opens the radio in that state: a station tuned and listened to,
a band with its mode and step, a mode with its default width.

The pages a reader looks something up on say everything their record holds. A band shows its channels, each opening the
radio on it, its parts, what its panels show, the gain it asks for and what the Czech frequency plan says of its range. A
station says how to tell that you receive it. An operation and a tool list what they take and what they answer, with a
request to copy and the answer the program gave. A receiver of symbols draws its places and says how many bits a second
they carry. An example (`examples/`, `docs/examples/`) stands on its page whole, to copy, with
what its own first comment says it shows, how to use it, which tests read or run it, and links to the bands, protocols,
receivers, radios, tools and operations it touches, each of which links back. A DSP stage, a protocol and a feature say
which test, benchmark and Lean theorems hold the modules they rest on, from `proofs/registry.json`; where the registry
names none, neither does the page. `node scripts/told.mjs` compares each page with its record, in both languages, and
refuses a value that is missing or another one (rule `project.no-thin-page`). The answers are recorded from the simulated radio by
`node scripts/answers.mjs`; its `--check` asks the program again.

The program itself is part of it, so an article never has to send its reader to GitHub. Each file of `native/`,
`src/` and `scripts/` has a page (`scripts/modules.mjs`): what it does in one sentence and in its own words, every
name it gives the others, what it uses and what uses it, drawn, the cases of its tests, its measured bounds, what is
proven of it and the features it is part of. Each decision of `.ai/repo/adrs/` opens with a plain sentence
(`docs/guides/decisions.json`), and its record follows whole, in both languages, what changed since first and with a
link to the later decision that changed it. The labs of the articles (`src/labs/`) stand in their articles and have
no page of their own.

Each page carries its canonical address, OpenGraph and schema.org JSON-LD; `sitemap.xml`,
`robots.txt`, `llms.txt` and `search.json` are derived from the same routes, and so is the static
JSON API (`api/index.json`, `api/<kind>.json`, `api/<kind>/<id>.json`), described by
[`api/openapi.json`](https://korczis.github.io/waveglass/api/openapi.json). For programs the same
index is `server/entities.json` (written by `node scripts/routes.mjs`; CI's `--check` refuses a
stale one), answered by the MCP tool `entity` (stdio and WebMCP) and by `GET /api/entities` on the
radio's server. Left out, each with its reason: algoglyph's plates have their own pages on
algoglyph's site (a stage links to its plate), the API's schemas are shown on the operations that
use them, and the tests, rules and figures are evidence about the product, linked from the
feature pages. The radio's sidebar links to them by their address on the site, because the radio
is also served by `waveglass serve`, where they do not exist.

Gated by rule `project.every-entity-has-a-page`: `node test/entities.test.mjs` holds the routes to
one page per entity of each source and walks `dist/` for every internal link and anchor, and
`node test/entities.cjs` loads every route in Chrome, checks each mounts its components, drives the
interactions, opens the radio from every link into it, and runs axe at 390 and 1280 px.

<!-- entities:begin -->
- **[Guides](https://korczis.github.io/waveglass/guides/)** (6, from `docs/guides`): [The principle: from radio waves to sound](https://korczis.github.io/waveglass/guides/principle/), [The topology: who connects to what](https://korczis.github.io/waveglass/guides/topology/), [The architecture: processes and data flow](https://korczis.github.io/waveglass/guides/architecture/), [The hardware: connecting a HackRF](https://korczis.github.io/waveglass/guides/hardware/), [The bands: a view for each, as a script](https://korczis.github.io/waveglass/guides/bands/), [A radio with a job: at work with no page open](https://korczis.github.io/waveglass/guides/jobs/)
- **[Family papers](https://korczis.github.io/waveglass/papers/)** (5, from `docs/papers`): [Amplitude and phase shift keying](https://korczis.github.io/waveglass/papers/apsk/), [Coherent phase keying](https://korczis.github.io/waveglass/papers/coherent-psk/), [Differential phase keying](https://korczis.github.io/waveglass/papers/differential-psk/), [Quadrature amplitude modulation](https://korczis.github.io/waveglass/papers/qam/), [Tables that turn](https://korczis.github.io/waveglass/papers/rotating-tables/)
- **[Stations](https://korczis.github.io/waveglass/stations/)** (17, from `sim/stations.json`): [Sim FM 1, 96.3 MHz](https://korczis.github.io/waveglass/stations/96-3-mhz/), [Sim FM 2, 97.7 MHz](https://korczis.github.io/waveglass/stations/97-7-mhz/), [Sim FM 3, 99.1 MHz](https://korczis.github.io/waveglass/stations/99-1-mhz/), [Sim FM 4, 101.5 MHz](https://korczis.github.io/waveglass/stations/101-5-mhz/), [Sim FM 5, 103.9 MHz](https://korczis.github.io/waveglass/stations/103-9-mhz/), [Sim airband, 124.45 MHz](https://korczis.github.io/waveglass/stations/124-45-mhz/), [Sim 2 m beacon, 144.8 MHz](https://korczis.github.io/waveglass/stations/144-8-mhz/), [Sim marine 16, 156.8 MHz](https://korczis.github.io/waveglass/stations/156-8-mhz/), [Sim door contact, 433.82 MHz](https://korczis.github.io/waveglass/stations/433-82-mhz/), [Sim thermometer, 433.92 MHz](https://korczis.github.io/waveglass/stations/433-92-mhz/), [Sim PMR, 446.05625 MHz](https://korczis.github.io/waveglass/stations/446-05625-mhz/), [Sim GSM 1, 942.4 MHz](https://korczis.github.io/waveglass/stations/942-4-mhz/), [Sim GSM 2, 950.2 MHz](https://korczis.github.io/waveglass/stations/950-2-mhz/), [Sim ADS-B, 1090 MHz](https://korczis.github.io/waveglass/stations/1090-mhz/), [Sim QPSK, 1296.2 MHz](https://korczis.github.io/waveglass/stations/1296-2-mhz/), [Sim Wi-Fi 5, 2432 MHz](https://korczis.github.io/waveglass/stations/2432-mhz/), [Sim Wi-Fi 7, 2442 MHz](https://korczis.github.io/waveglass/stations/2442-mhz/)
- **[Bands](https://korczis.github.io/waveglass/bands/)** (10, from `bands`): [CB radio](https://korczis.github.io/waveglass/bands/cb-radio/), [FM broadcast](https://korczis.github.io/waveglass/bands/fm-broadcast/), [Airband](https://korczis.github.io/waveglass/bands/airband/), [2 m amateur](https://korczis.github.io/waveglass/bands/2-m-amateur/), [Marine VHF](https://korczis.github.io/waveglass/bands/marine-vhf/), [433 MHz ISM](https://korczis.github.io/waveglass/bands/433-mhz-ism/), [PMR446](https://korczis.github.io/waveglass/bands/pmr446/), [GSM 900](https://korczis.github.io/waveglass/bands/gsm-900/), [ADS-B](https://korczis.github.io/waveglass/bands/ads-b/), [Wi-Fi 2.4 GHz](https://korczis.github.io/waveglass/bands/wi-fi-2-4-ghz/)
- **[Device protocols](https://korczis.github.io/waveglass/protocols/)** (47, from `protocols`): [Acurite 609TXC](https://korczis.github.io/waveglass/protocols/acurite-609txc/), [Alecto V1 gust](https://korczis.github.io/waveglass/protocols/alecto-v1-gust/), [Alecto V1 rain](https://korczis.github.io/waveglass/protocols/alecto-v1-rain/), [Alecto V1 wind](https://korczis.github.io/waveglass/protocols/alecto-v1-wind/), [Alecto V1](https://korczis.github.io/waveglass/protocols/alecto-v1/), [Ambient F007TH](https://korczis.github.io/waveglass/protocols/ambient-f007th/), [Auriol AFW2A1](https://korczis.github.io/waveglass/protocols/auriol-afw2a1/), [Brennenstuhl RCS 1000](https://korczis.github.io/waveglass/protocols/brennenstuhl-rcs-1000/), [Bresser 3CH](https://korczis.github.io/waveglass/protocols/bresser-3ch/), [Conrad RSL366](https://korczis.github.io/waveglass/protocols/conrad-rsl366/), [Digitech XC0324](https://korczis.github.io/waveglass/protocols/digitech-xc0324/), [Dooya](https://korczis.github.io/waveglass/protocols/dooya/), [EMOS E6016R](https://korczis.github.io/waveglass/protocols/emos-e6016r/), [Eurochron EFTH-800](https://korczis.github.io/waveglass/protocols/eurochron-efth-800/), [EV1527](https://korczis.github.io/waveglass/protocols/ev1527/), [GT-WT-03](https://korczis.github.io/waveglass/protocols/gt-wt-03/), [Hollarm](https://korczis.github.io/waveglass/protocols/hollarm/), [HT12E](https://korczis.github.io/waveglass/protocols/ht12e/), [HT600](https://korczis.github.io/waveglass/protocols/ht600/), [HT6P20](https://korczis.github.io/waveglass/protocols/ht6p20/), [KlikAanKlikUit](https://korczis.github.io/waveglass/protocols/klikaanklikuit/), [LaCrosse TX141-Bv2](https://korczis.github.io/waveglass/protocols/lacrosse-tx141-bv2/), [LaCrosse TX141-Bv3](https://korczis.github.io/waveglass/protocols/lacrosse-tx141-bv3/), [LaCrosse TX3 humidity](https://korczis.github.io/waveglass/protocols/lacrosse-tx3-humidity/), [LaCrosse TX3](https://korczis.github.io/waveglass/protocols/lacrosse-tx3/), [Mode S](https://korczis.github.io/waveglass/protocols/mode-s/), [Nexus-TH](https://korczis.github.io/waveglass/protocols/nexus-th/), [Opus XT300](https://korczis.github.io/waveglass/protocols/opus-xt300/), [Oregon THGR810](https://korczis.github.io/waveglass/protocols/oregon-thgr810/), [Oregon WGR800](https://korczis.github.io/waveglass/protocols/oregon-wgr800/), [Paradox Magellan](https://korczis.github.io/waveglass/protocols/paradox-magellan/), [Prologue](https://korczis.github.io/waveglass/protocols/prologue/), [PT2262](https://korczis.github.io/waveglass/protocols/pt2262/), [Rubicson](https://korczis.github.io/waveglass/protocols/rubicson/), [TFA Drop](https://korczis.github.io/waveglass/protocols/tfa-drop/), [ThermoPro TX-2](https://korczis.github.io/waveglass/protocols/thermopro-tx-2/), [TX141W](https://korczis.github.io/waveglass/protocols/tx141w/), [Vauno EN8822](https://korczis.github.io/waveglass/protocols/vauno-en8822/), [Visonic PowerCode](https://korczis.github.io/waveglass/protocols/visonic-powercode/), [WH0530](https://korczis.github.io/waveglass/protocols/wh0530/), [WH1050](https://korczis.github.io/waveglass/protocols/wh1050/), [WH1080](https://korczis.github.io/waveglass/protocols/wh1080/), [WH2](https://korczis.github.io/waveglass/protocols/wh2/), [WH2A](https://korczis.github.io/waveglass/protocols/wh2a/), [WH5](https://korczis.github.io/waveglass/protocols/wh5/), [X10 Security](https://korczis.github.io/waveglass/protocols/x10-security/), [X10](https://korczis.github.io/waveglass/protocols/x10/)
- **[Modulations](https://korczis.github.io/waveglass/modulations/)** (42, from `knowledge/modulations`): [Amplitude modulation (family)](https://korczis.github.io/waveglass/modulations/amplitude/), [Amplitude shift keying](https://korczis.github.io/waveglass/modulations/ask/), [On-off keying](https://korczis.github.io/waveglass/modulations/ook/), [Continuous-wave telegraphy (Morse code)](https://korczis.github.io/waveglass/modulations/cw/), [Double-sideband amplitude modulation](https://korczis.github.io/waveglass/modulations/am-dsb/), [Double-sideband modulation with suppressed carrier](https://korczis.github.io/waveglass/modulations/dsb-sc/), [Independent-sideband modulation](https://korczis.github.io/waveglass/modulations/isb/), [Pulse amplitude modulation](https://korczis.github.io/waveglass/modulations/pam/), [Pulse position modulation](https://korczis.github.io/waveglass/modulations/ppm/), [Pulse width modulation](https://korczis.github.io/waveglass/modulations/pwm/), [Single-sideband modulation with suppressed carrier](https://korczis.github.io/waveglass/modulations/ssb/), [Vestigial-sideband modulation](https://korczis.github.io/waveglass/modulations/vsb/), [Angle modulation (family)](https://korczis.github.io/waveglass/modulations/angle/), [Frequency modulation](https://korczis.github.io/waveglass/modulations/fm/), [Audio frequency shift keying](https://korczis.github.io/waveglass/modulations/afsk/), [Frequency shift keying](https://korczis.github.io/waveglass/modulations/fsk/), [Continuous-phase frequency shift keying](https://korczis.github.io/waveglass/modulations/cpfsk/), [Four-level frequency shift keying (4FSK, C4FM)](https://korczis.github.io/waveglass/modulations/4fsk/), [Gaussian frequency shift keying](https://korczis.github.io/waveglass/modulations/gfsk/), [Minimum shift keying](https://korczis.github.io/waveglass/modulations/msk/), [Gaussian minimum shift keying](https://korczis.github.io/waveglass/modulations/gmsk/), [Frequency-modulated continuous wave](https://korczis.github.io/waveglass/modulations/fmcw/), [Phase modulation](https://korczis.github.io/waveglass/modulations/pm/), [Phase shift keying](https://korczis.github.io/waveglass/modulations/psk/), [Binary phase shift keying](https://korczis.github.io/waveglass/modulations/bpsk/), [Differential binary phase shift keying](https://korczis.github.io/waveglass/modulations/dbpsk/), [Quadrature phase shift keying](https://korczis.github.io/waveglass/modulations/qpsk/), [Differential QPSK](https://korczis.github.io/waveglass/modulations/dqpsk/), [Offset quadrature phase shift keying](https://korczis.github.io/waveglass/modulations/oqpsk/), [π/4-shifted differential QPSK](https://korczis.github.io/waveglass/modulations/pi4-dqpsk/), [Differential eight-phase shift keying](https://korczis.github.io/waveglass/modulations/d8psk/), [Combined amplitude and angle modulation (family)](https://korczis.github.io/waveglass/modulations/combined/), [Amplitude and phase shift keying](https://korczis.github.io/waveglass/modulations/apsk/), [Quadrature amplitude modulation](https://korczis.github.io/waveglass/modulations/qam/), [Multicarrier modulation (family)](https://korczis.github.io/waveglass/modulations/multicarrier/), [DFT-spread OFDM](https://korczis.github.io/waveglass/modulations/dft-s-ofdm/), [Orthogonal frequency division multiplexing](https://korczis.github.io/waveglass/modulations/ofdm/), [Spread spectrum (family)](https://korczis.github.io/waveglass/modulations/spread/), [Binary offset carrier modulation](https://korczis.github.io/waveglass/modulations/boc/), [Chirp spread spectrum](https://korczis.github.io/waveglass/modulations/css/), [Direct sequence spread spectrum](https://korczis.github.io/waveglass/modulations/dsss/), [Frequency hopping spread spectrum](https://korczis.github.io/waveglass/modulations/fhss/)
- **[Signals](https://korczis.github.io/waveglass/signals/)** (50, from `knowledge/signals`): [Aviation](https://korczis.github.io/waveglass/signals/aviation/), [ILS (instrument landing system)](https://korczis.github.io/waveglass/signals/ils/), [VOR (VHF omnidirectional range)](https://korczis.github.io/waveglass/signals/vor/), [Aircraft voice radio (VHF airband)](https://korczis.github.io/waveglass/signals/airband-voice/), [ACARS (aircraft text messages)](https://korczis.github.io/waveglass/signals/acars/), [VDL Mode 2 (aviation data link)](https://korczis.github.io/waveglass/signals/vdl-mode-2/), [Mode S (secondary radar replies)](https://korczis.github.io/waveglass/signals/mode-s/), [ADS-B (1090 MHz extended squitter)](https://korczis.github.io/waveglass/signals/ads-b/), [Devices and sensors](https://korczis.github.io/waveglass/signals/devices/), [Wireless M-Bus (utility meters)](https://korczis.github.io/waveglass/signals/wireless-m-bus/), [Short-range devices at 433 and 868 MHz](https://korczis.github.io/waveglass/signals/srd-433-868/), [Simple 433 MHz remotes](https://korczis.github.io/waveglass/signals/ook-remote/), [LoRa and LoRaWAN](https://korczis.github.io/waveglass/signals/lora/), [UHF RFID tags](https://korczis.github.io/waveglass/signals/rfid-uhf/), [Sigfox](https://korczis.github.io/waveglass/signals/sigfox/), [Z-Wave](https://korczis.github.io/waveglass/signals/z-wave/), [Bluetooth Classic (BR/EDR)](https://korczis.github.io/waveglass/signals/bluetooth-br-edr/), [Bluetooth Low Energy](https://korczis.github.io/waveglass/signals/bluetooth-le/), [Wi-Fi at 2.4 GHz](https://korczis.github.io/waveglass/signals/wifi-24/), [IEEE 802.15.4 (Zigbee, Thread)](https://korczis.github.io/waveglass/signals/ieee-802-15-4/), [Mobile and home networks](https://korczis.github.io/waveglass/signals/networks/), [5G NR](https://korczis.github.io/waveglass/signals/nr-5g/), [LTE (4G)](https://korczis.github.io/waveglass/signals/lte/), [GSM (2G)](https://korczis.github.io/waveglass/signals/gsm/), [DECT cordless phones](https://korczis.github.io/waveglass/signals/dect/), [Professional radio networks](https://korczis.github.io/waveglass/signals/professional/), [POCSAG paging](https://korczis.github.io/waveglass/signals/pocsag/), [DMR](https://korczis.github.io/waveglass/signals/dmr/), [TETRA](https://korczis.github.io/waveglass/signals/tetra/), [Radio and television](https://korczis.github.io/waveglass/signals/broadcast/), [AM radio broadcasting (long and medium wave)](https://korczis.github.io/waveglass/signals/am-broadcast/), [FM radio broadcasting](https://korczis.github.io/waveglass/signals/fm-broadcast/), [RDS (Radio Data System)](https://korczis.github.io/waveglass/signals/rds/), [DAB+ digital radio](https://korczis.github.io/waveglass/signals/dab-plus/), [DVB-T2 digital television](https://korczis.github.io/waveglass/signals/dvb-t2/), [Radios for everybody](https://korczis.github.io/waveglass/signals/everybody/), [CB radio](https://korczis.github.io/waveglass/signals/cb-radio/), [PMR446 walkie-talkies](https://korczis.github.io/waveglass/signals/pmr446/), [Satellites](https://korczis.github.io/waveglass/signals/satellites/), [Meteor-M LRPT (digital weather satellite pictures)](https://korczis.github.io/waveglass/signals/meteor-lrpt/), [NOAA APT (analogue weather satellite pictures)](https://korczis.github.io/waveglass/signals/noaa-apt/), [GPS L1 C/A (civil GPS signal)](https://korczis.github.io/waveglass/signals/gps-l1-ca/), [Ships and rescue](https://korczis.github.io/waveglass/signals/maritime/), [NAVTEX (maritime safety text)](https://korczis.github.io/waveglass/signals/navtex/), [DSC (digital selective calling)](https://korczis.github.io/waveglass/signals/dsc/), [Marine VHF voice radio](https://korczis.github.io/waveglass/signals/marine-vhf/), [AIS (ship identification)](https://korczis.github.io/waveglass/signals/ais/), [Weather, science and time](https://korczis.github.io/waveglass/signals/science/), [DCF77 (radio time signal)](https://korczis.github.io/waveglass/signals/dcf77/), [Vaisala RS41 weather balloon](https://korczis.github.io/waveglass/signals/radiosonde-rs41/)
- **[Laws](https://korczis.github.io/waveglass/laws/)** (6, from `knowledge/laws`): [Bit rate from symbol rate](https://korczis.github.io/waveglass/laws/bit-rate/), [Bits in a symbol from the number of states](https://korczis.github.io/waveglass/laws/bits-per-symbol/), [Carson's rule](https://korczis.github.io/waveglass/laws/carson/), [Length of a frame from its bits](https://korczis.github.io/waveglass/laws/frame-duration/), [Modulation index of FSK](https://korczis.github.io/waveglass/laws/modulation-index/), [Number of states from the bits in a symbol](https://korczis.github.io/waveglass/laws/states/)
- **[Sources](https://korczis.github.io/waveglass/sources/)** (125, from `knowledge/sources`): each on a page of its own, all in the catalogue
- **[Modes](https://korczis.github.io/waveglass/modes/)** (22, from `profiles/receive`): [WFM](https://korczis.github.io/waveglass/modes/wfm/), [NFM](https://korczis.github.io/waveglass/modes/nfm/), [AM](https://korczis.github.io/waveglass/modes/am/), [USB](https://korczis.github.io/waveglass/modes/usb/), [LSB](https://korczis.github.io/waveglass/modes/lsb/), [CB FM](https://korczis.github.io/waveglass/modes/analog-fm-citizens-band/), [Look](https://korczis.github.io/waveglass/modes/analysis-spectrum/), [APSK-16](https://korczis.github.io/waveglass/modes/apsk-16/), [APSK-32](https://korczis.github.io/waveglass/modes/apsk-32/), [BPSK](https://korczis.github.io/waveglass/modes/bpsk/), [BPSK-PI2](https://korczis.github.io/waveglass/modes/bpsk-pi2/), [D8PSK](https://korczis.github.io/waveglass/modes/d8psk/), [DBPSK](https://korczis.github.io/waveglass/modes/dbpsk/), [DQPSK](https://korczis.github.io/waveglass/modes/dqpsk/), [DQPSK-PI4](https://korczis.github.io/waveglass/modes/dqpsk-pi4/), [PSK-8](https://korczis.github.io/waveglass/modes/psk-8/), [PSK-8-3PI8](https://korczis.github.io/waveglass/modes/psk-8-3pi8/), [QAM-16](https://korczis.github.io/waveglass/modes/qam-16/), [QAM-32](https://korczis.github.io/waveglass/modes/qam-32/), [QAM-4](https://korczis.github.io/waveglass/modes/qam-4/), [QAM-64](https://korczis.github.io/waveglass/modes/qam-64/), [QPSK](https://korczis.github.io/waveglass/modes/qpsk/)
- **[DSP stages](https://korczis.github.io/waveglass/stages/)** (15, from `server/dsp-chain.json`): [Blackman-Harris window](https://korczis.github.io/waveglass/stages/window/), [FFT](https://korczis.github.io/waveglass/stages/fft/), [Waterfall](https://korczis.github.io/waveglass/stages/waterfall/), [NCO](https://korczis.github.io/waveglass/stages/nco/), [Polyphase decimation](https://korczis.github.io/waveglass/stages/decimation/), [Channel filter](https://korczis.github.io/waveglass/stages/channel-filter/), [FM discriminator](https://korczis.github.io/waveglass/stages/fm-discriminator/), [AM envelope detector](https://korczis.github.io/waveglass/stages/am-envelope/), [De-emphasis](https://korczis.github.io/waveglass/stages/de-emphasis/), [Stereo pilot PLL](https://korczis.github.io/waveglass/stages/pilot-pll/), [RDS decoder](https://korczis.github.io/waveglass/stages/rds/), [High blend](https://korczis.github.io/waveglass/stages/high-blend/), [Rational resampler](https://korczis.github.io/waveglass/stages/resampler/), [Sideband detector](https://korczis.github.io/waveglass/stages/sideband/), [Symbol receiver](https://korczis.github.io/waveglass/stages/symbols/)
- **[Drivers](https://korczis.github.io/waveglass/drivers/)** (4, from `drivers`): [Flipper Zero](https://korczis.github.io/waveglass/drivers/flipper/), [HackRF](https://korczis.github.io/waveglass/drivers/hackrf/), [RTL-SDR](https://korczis.github.io/waveglass/drivers/rtlsdr/), [Simulated radio](https://korczis.github.io/waveglass/drivers/sim/)
- **[Features](https://korczis.github.io/waveglass/features/)** (50, from `.ai/repo/features`): [Spectrum and waterfall](https://korczis.github.io/waveglass/features/spectrum-waterfall/), [Scan and presets](https://korczis.github.io/waveglass/features/scan-presets/), [Memory of the band](https://korczis.github.io/waveglass/features/survey/), [WFM, NFM, AM and SSB receiver](https://korczis.github.io/waveglass/features/receiver/), [Your own receivers](https://korczis.github.io/waveglass/features/receive-profiles/), [Receiver settings](https://korczis.github.io/waveglass/features/receiver-settings/), [Constellation](https://korczis.github.io/waveglass/features/constellation/), [Squelch and carrier following](https://korczis.github.io/waveglass/features/voice-squelch/), [The tree of bands](https://korczis.github.io/waveglass/features/band-tree/), [Station names](https://korczis.github.io/waveglass/features/station-names/), [From a frequency to a view](https://korczis.github.io/waveglass/features/frequency-modules/), [Frequency plan](https://korczis.github.io/waveglass/features/frequency-plan/), [Interference](https://korczis.github.io/waveglass/features/interference/), [Sound delay](https://korczis.github.io/waveglass/features/sound-delay/), [Band views](https://korczis.github.io/waveglass/features/band-views/), [Knowledge base](https://korczis.github.io/waveglass/features/knowledge-base/), [Device protocols](https://korczis.github.io/waveglass/features/device-protocols/), [Stereo and RDS](https://korczis.github.io/waveglass/features/stereo-rds/), [High blend for weak stations](https://korczis.github.io/waveglass/features/high-blend/), [Corrects a radio's crystal](https://korczis.github.io/waveglass/features/crystal-correction/), [Channel width](https://korczis.github.io/waveglass/features/channel-width/), [Tunes like a radio](https://korczis.github.io/waveglass/features/tuning/), [Memories](https://korczis.github.io/waveglass/features/memories/), [Remembers the page](https://korczis.github.io/waveglass/features/page-memory/), [Recorder](https://korczis.github.io/waveglass/features/recorder/), [Samples to keep](https://korczis.github.io/waveglass/features/iq-recording/), [One screen, deep links](https://korczis.github.io/waveglass/features/one-screen/), [Sidebar for every reader](https://korczis.github.io/waveglass/features/sidebar-a11y/), [Demodulate in the browser](https://korczis.github.io/waveglass/features/browser-receiver/), [HackRF over WebUSB](https://korczis.github.io/waveglass/features/webusb-hackrf/), [Flipper Zero](https://korczis.github.io/waveglass/features/flipper-zero/), [One link for a friend](https://korczis.github.io/waveglass/features/guest-link/), [DSP chain, explained by algoglyph](https://korczis.github.io/waveglass/features/dsp-chain-plates/), [Every modulation](https://korczis.github.io/waveglass/features/every-modulation/), [Agents, MCP and WebMCP](https://korczis.github.io/waveglass/features/agents/), [The public demo](https://korczis.github.io/waveglass/features/public-demo/), [One radio, shared](https://korczis.github.io/waveglass/features/shared-server/), [Private radio](https://korczis.github.io/waveglass/features/private-radio/), [Radio bridges](https://korczis.github.io/waveglass/features/sdr-bridges/), [Many radios](https://korczis.github.io/waveglass/features/many-radios/), [Radio over the internet](https://korczis.github.io/waveglass/features/remote-radio/), [Radio selector](https://korczis.github.io/waveglass/features/radio-selector/), [Radio in one program](https://korczis.github.io/waveglass/features/rust-radio/), [Landing and existence matrix](https://korczis.github.io/waveglass/features/landing-matrix/), [Entity pages](https://korczis.github.io/waveglass/features/entity-pages/), [Guides](https://korczis.github.io/waveglass/features/guides/), [The radio explains itself](https://korczis.github.io/waveglass/features/app-explained/), [Done means deployed and verified](https://korczis.github.io/waveglass/features/done-gate/), [The site bar](https://korczis.github.io/waveglass/features/site-bar/), [English and Czech](https://korczis.github.io/waveglass/features/two-languages/)
- **[Examples](https://korczis.github.io/waveglass/examples/)** (26, from `examples`): [aircraft.mjs](https://korczis.github.io/waveglass/examples/aircraft/), [433-mhz-ism.rhai](https://korczis.github.io/waveglass/examples/bands-433-mhz-ism/), [cb-radio.rhai](https://korczis.github.io/waveglass/examples/bands-cb-radio/), [site-868.rhai](https://korczis.github.io/waveglass/examples/bands-site-868/), [last-call.js](https://korczis.github.io/waveglass/examples/cards-last-call/), [channels.mjs](https://korczis.github.io/waveglass/examples/channels/), [crystal.mjs](https://korczis.github.io/waveglass/examples/crystal/), [airspy-mini.rhai](https://korczis.github.io/waveglass/examples/drivers-airspy-mini/), [attic-fm.rhai](https://korczis.github.io/waveglass/examples/drivers-attic-fm/), [hackrf-behind-lna.rhai](https://korczis.github.io/waveglass/examples/drivers-hackrf-behind-lna/), [flipper.mjs](https://korczis.github.io/waveglass/examples/flipper/), [interference.mjs](https://korczis.github.io/waveglass/examples/interference/), [decode-433-mhz.json](https://korczis.github.io/waveglass/examples/jobs-decode-433-mhz/), [listen-fm.json](https://korczis.github.io/waveglass/examples/jobs-listen-fm/), [scan-fm.json](https://korczis.github.io/waveglass/examples/jobs-scan-fm/), [watch-433-mhz.json](https://korczis.github.io/waveglass/examples/jobs-watch-433-mhz/), [module.mjs](https://korczis.github.io/waveglass/examples/module/), [loudest.js](https://korczis.github.io/waveglass/examples/panels-loudest/), [private.mjs](https://korczis.github.io/waveglass/examples/private/), [cellar-meter](https://korczis.github.io/waveglass/examples/protocols-weather-cellar-meter/), [share.mjs](https://korczis.github.io/waveglass/examples/share/), [whole.mjs](https://korczis.github.io/waveglass/examples/whole/), [one-flat-floor.rhai](https://korczis.github.io/waveglass/examples/profiles-one-flat-floor/), [only-our-group.rhai](https://korczis.github.io/waveglass/examples/profiles-only-our-group/), [tetra-carrier.rhai](https://korczis.github.io/waveglass/examples/profiles-tetra-carrier/), [voice-narrow.rhai](https://korczis.github.io/waveglass/examples/profiles-voice-narrow/)
- **[MCP tools](https://korczis.github.io/waveglass/tools/)** (24, from `server/mcp.json`): [status](https://korczis.github.io/waveglass/tools/status/), [bridges](https://korczis.github.io/waveglass/tools/bridges/), [tune](https://korczis.github.io/waveglass/tools/tune/), [spectrum](https://korczis.github.io/waveglass/tools/spectrum/), [peaks](https://korczis.github.io/waveglass/tools/peaks/), [devices](https://korczis.github.io/waveglass/tools/devices/), [jobs](https://korczis.github.io/waveglass/tools/jobs/), [readings](https://korczis.github.io/waveglass/tools/readings/), [watch](https://korczis.github.io/waveglass/tools/watch/), [presets](https://korczis.github.io/waveglass/tools/presets/), [module](https://korczis.github.io/waveglass/tools/module/), [receiver](https://korczis.github.io/waveglass/tools/receiver/), [receiver_profiles](https://korczis.github.io/waveglass/tools/receiver-profiles/), [receiver_profile](https://korczis.github.io/waveglass/tools/receiver-profile/), [receiver_plan](https://korczis.github.io/waveglass/tools/receiver-plan/), [receiver_apply](https://korczis.github.io/waveglass/tools/receiver-apply/), [listen](https://korczis.github.io/waveglass/tools/listen/), [modulations](https://korczis.github.io/waveglass/tools/modulations/), [dsp_chain](https://korczis.github.io/waveglass/tools/dsp-chain/), [entity](https://korczis.github.io/waveglass/tools/entity/), [survey](https://korczis.github.io/waveglass/tools/survey/), [emissions](https://korczis.github.io/waveglass/tools/emissions/), [changes](https://korczis.github.io/waveglass/tools/changes/), [explain](https://korczis.github.io/waveglass/tools/explain/)
- **[HTTP API operations](https://korczis.github.io/waveglass/operations/)** (42, from `server/openapi.json`): [GET /healthz](https://korczis.github.io/waveglass/operations/get-healthz/), [GET /readyz](https://korczis.github.io/waveglass/operations/get-readyz/), [POST /api/enter](https://korczis.github.io/waveglass/operations/post-api-enter/), [POST /api/leave](https://korczis.github.io/waveglass/operations/post-api-leave/), [GET /api/connected](https://korczis.github.io/waveglass/operations/get-api-connected/), [GET /api/bridges](https://korczis.github.io/waveglass/operations/get-api-bridges/), [GET /api/drivers](https://korczis.github.io/waveglass/operations/get-api-drivers/), [GET /api/radios](https://korczis.github.io/waveglass/operations/get-api-radios/), [POST /api/radios](https://korczis.github.io/waveglass/operations/post-api-radios/), [PUT /api/radios](https://korczis.github.io/waveglass/operations/put-api-radios/), [GET /api/radios/found](https://korczis.github.io/waveglass/operations/get-api-radios-found/), [PATCH /api/radios/{id}](https://korczis.github.io/waveglass/operations/patch-api-radios-id/), [DELETE /api/radios/{id}](https://korczis.github.io/waveglass/operations/delete-api-radios-id/), [GET /api/status](https://korczis.github.io/waveglass/operations/get-api-status/), [GET /api/readings](https://korczis.github.io/waveglass/operations/get-api-readings/), [GET /api/survey](https://korczis.github.io/waveglass/operations/get-api-survey/), [GET /api/emissions](https://korczis.github.io/waveglass/operations/get-api-emissions/), [GET /api/changes](https://korczis.github.io/waveglass/operations/get-api-changes/), [GET /api/explain](https://korczis.github.io/waveglass/operations/get-api-explain/), [GET /api/params](https://korczis.github.io/waveglass/operations/get-api-params/), [GET /api/profiles](https://korczis.github.io/waveglass/operations/get-api-profiles/), [POST /api/profiles](https://korczis.github.io/waveglass/operations/post-api-profiles/), [DELETE /api/profiles/{id}](https://korczis.github.io/waveglass/operations/delete-api-profiles-id/), [GET /api/plan](https://korczis.github.io/waveglass/operations/get-api-plan/), [POST /api/plan](https://korczis.github.io/waveglass/operations/post-api-plan/), [GET /api/algoglyph-modulations](https://korczis.github.io/waveglass/operations/get-api-algoglyph-modulations/), [GET /api/dsp-chain](https://korczis.github.io/waveglass/operations/get-api-dsp-chain/), [GET /api/bands](https://korczis.github.io/waveglass/operations/get-api-bands/), [GET /api/module](https://korczis.github.io/waveglass/operations/get-api-module/), [GET /api/modules](https://korczis.github.io/waveglass/operations/get-api-modules/), [GET /api/jobs](https://korczis.github.io/waveglass/operations/get-api-jobs/), [GET /api/protocols](https://korczis.github.io/waveglass/operations/get-api-protocols/), [GET /api/entities](https://korczis.github.io/waveglass/operations/get-api-entities/), [POST /api/tune](https://korczis.github.io/waveglass/operations/post-api-tune/), [GET /api/spectrum](https://korczis.github.io/waveglass/operations/get-api-spectrum/), [GET /api/stream](https://korczis.github.io/waveglass/operations/get-api-stream/), [GET /api/iq](https://korczis.github.io/waveglass/operations/get-api-iq/), [GET /api/recording](https://korczis.github.io/waveglass/operations/get-api-recording/), [GET /api/audio](https://korczis.github.io/waveglass/operations/get-api-audio/), [GET /api/audio/again](https://korczis.github.io/waveglass/operations/get-api-audio-again/), [GET /api/ws](https://korczis.github.io/waveglass/operations/get-api-ws/), [POST /mcp](https://korczis.github.io/waveglass/operations/post-mcp/)
- **[Modules](https://korczis.github.io/waveglass/modules/)** (306, from `scripts/modules.mjs`): each on a page of its own, all in the catalogue
- **[Decisions](https://korczis.github.io/waveglass/decisions/)** (34, from `.ai/repo/adrs`): [ADR 0001: The name waveglass, and what v1 is](https://korczis.github.io/waveglass/decisions/0001-name-and-scope/), [ADR 0002: The receiver's DSP lives in algoglyph and runs in the browser](https://korczis.github.io/waveglass/decisions/0002-dsp-in-algoglyph/), [ADR 0003: The page drives a HackRF over WebUSB](https://korczis.github.io/waveglass/decisions/0003-webusb-radio/), [ADR 0004: The site is rendered by Zola, in English and Czech](https://korczis.github.io/waveglass/decisions/0004-zola-and-two-languages/), [ADR 0005: The radio, the web and the bridges between them are separate layers](https://korczis.github.io/waveglass/decisions/0005-radio-web-and-bridges/), [ADR 0006: A band is a Rhai script, and its view is composed of shared panels](https://korczis.github.io/waveglass/decisions/0006-bands-in-rhai/), [ADR 0007: A radio behind NAT meets the public page at a rendezvous and talks to it directly](https://korczis.github.io/waveglass/decisions/0007-radio-behind-nat/), [ADR 0008: One selector for every radio, one blackboard for the page's state, and a direct way to a radio at an address](https://korczis.github.io/waveglass/decisions/0008-one-selector-one-board/), [ADR 0009: A device protocol is a record in Rhai, composed of levels, read by one decoder; the first block of a flow](https://korczis.github.io/waveglass/decisions/0009-device-protocols-are-records/), [ADR 0010: The devices heard are one Rust module for the server and the page, and a device's own number never leaves it](https://korczis.github.io/waveglass/decisions/0010-devices-heard-in-one-rust/), [ADR 0011: Aircraft are devices of one more kind of keying, read by algoglyph and kept in the same table](https://korczis.github.io/waveglass/decisions/0011-aircraft-are-devices/), [ADR 0012: The server moves to one Rust program, a part at a time, and the MCP server is the first](https://korczis.github.io/waveglass/decisions/0012-the-server-in-rust/), [ADR 0013: The rendezvous runs beside the radio, and a small public gate is its door](https://korczis.github.io/waveglass/decisions/0013-the-rendezvous-at-home-behind-a-gate/), [ADR 0014: Where two networks find no direct way, the radio waits at a TURN relay](https://korczis.github.io/waveglass/decisions/0014-a-relay-where-no-direct-way-exists/), [ADR 0015: One server runs many radios, each a process of its own, and remembers them](https://korczis.github.io/waveglass/decisions/0015-one-server-many-radios/), [ADR 0016: The radio is bidirectional; a transmission is agreed to one at a time, bounded and always ended](https://korczis.github.io/waveglass/decisions/0016-the-radio-is-bidirectional/), [ADR 0017: A radio is a process of the one Rust program, and SoapySDR is loaded when it is needed](https://korczis.github.io/waveglass/decisions/0017-the-radio-in-rust/), [ADR 0018: A guest has a key of its own, which can be limited and revoked](https://korczis.github.io/waveglass/decisions/0018-a-guest-has-a-key-of-its-own/), [ADR 0019: A device in one page is shown in another through a sealed room at the gate](https://korczis.github.io/waveglass/decisions/0019-a-device-in-a-page-is-shared-through-a-room/), [ADR 0020: A reading is weighed by its proof, what stays open is said, and every decoder of others has a kept fate](https://korczis.github.io/waveglass/decisions/0020-a-reading-is-weighed-and-its-source-is-kept/), [ADR 0021: Devices are data; one store, one list, and settings drawn from descriptors](https://korczis.github.io/waveglass/decisions/0021-devices-are-data/), [ADR 0022: The next big step is a recorded experiment, from the samples to the decoded value and back](https://korczis.github.io/waveglass/decisions/0022-a-recorded-experiment-comes-first/), [ADR 0024: The protocol decoder is one file for each coding, check and step](https://korczis.github.io/waveglass/decisions/0024-the-decoder-is-one-file-a-part/), [ADR 0025: What is known of modulations and signals is a tree of small cited records, completed by laws](https://korczis.github.io/waveglass/decisions/0025-knowledge-is-a-tree-of-records/), [ADR 0026: What a radio receives is a profile, data that is installed while it runs](https://korczis.github.io/waveglass/decisions/0026-receivers-are-profiles/), [ADR 0028: A radio has a job, so several radios work at once](https://korczis.github.io/waveglass/decisions/0028-a-radio-has-a-job/), [ADR 0029: A frequency leads to a module, and the module brings the rest](https://korczis.github.io/waveglass/decisions/0029-a-frequency-leads-to-a-module/), [ADR 0030: A device protocol and its panel are folders the server reads when a radio starts](https://korczis.github.io/waveglass/decisions/0030-protocols-are-read-while-it-runs/), [ADR 0031: A receiver of speech follows its carrier, and says what it hears](https://korczis.github.io/waveglass/decisions/0031-a-receiver-follows-its-carrier/), [ADR 0032: A demodulator says what it gives, and the menu and the panes follow from it](https://korczis.github.io/waveglass/decisions/0032-a-pane-belongs-to-an-output/), [ADR 0033: A radio's crystal has one correction, ours, applied where the hardware is tuned](https://korczis.github.io/waveglass/decisions/0033-one-correction-for-the-crystal/), [ADR 0034: Listening can need a key, and the server then contacts nobody it was not told to](https://korczis.github.io/waveglass/decisions/0034-listening-can-need-a-key/), [ADR 0035: A recording is whole, or says where it is not](https://korczis.github.io/waveglass/decisions/0035-a-recording-is-whole-or-says-where-not/), [ADR 0036: A recording is read in pieces, twice from its beginning to its end](https://korczis.github.io/waveglass/decisions/0036-a-recording-is-read-in-pieces/)
<!-- entities:end -->

## The site bar

Every page the build writes meets the owner's site bar, and the same shell gives it to each:
`site/templates/base.html` gives it the head (`scripts/shell.mjs`: title, a description of 50 to 170
characters, canonical, OpenGraph and Twitter with the page's own card, schema.org JSON-LD with its
breadcrumbs, the theme before the first paint), the Flowbite Pro marketing navbar (fixed, its menu folded
behind a button under `lg`), the Pro sitemap footer and the breadcrumb, for the landing, every catalogue and
entity page and the 404 page; the radio keeps its Pro admin shell and takes its head and its sidebar footer
from the same module. The markup is written in Flowbite 4's semantic tokens (`bg-neutral-primary*`,
`text-heading`, `text-body`, `border-default`, `rounded-base`, `bg-brand`, `text-fg-brand`; `styles/app.css`
imports `flowbite/src/themes/default`), never raw `gray-*`.

- **Mobile first.** Every link, button and input a finger uses is at least 44x44 px, and on a
  phone no text is under 16 px: below `sm` the small steps of the type scale are the base size.
- **Alpine.** Self-hosted (`alpinejs` from `node_modules`, inlined or served as
  `assets/alpine.min.js`); the dark-mode toggle is `$store.theme` (`src/theme.js`), kept in
  `localStorage` under Flowbite's key, and every chart redraws on its `dark-mode` event.
- **A card per page.** `scripts/og.mjs` draws each page's 1200x630 card from its route and renders
  it to PNG with librsvg (`og/<page>.png`); a build without `rsvg-convert` writes SVG and says so.
  The cards are drawn last, a few at a time, so a missing translation is said before the longest part of
  the build; one drawn before is copied from `node_modules/.cache/og` (`test/og.test.mjs`).
- **Site files.** `404.html` leads home from any depth (root-relative links), next to the sitemap,
  `robots.txt` and `llms.txt` the routes already give. The radio asks `api/status` whether a server
  stands behind it; the static site answers that with a file that is no JSON, so the public demo
  runs its simulator with no failed request.
- **Public packages only.** `test/lockfiles.test.mjs` refuses a `yarn.lock` entry outside
  `registry.yarnpkg.com` and `registry.npmjs.org`; install with
  `yarn add <pkg> --registry https://registry.yarnpkg.com`.

`node test/site.cjs` serves `dist/` the way GitHub Pages does (under `/waveglass/`, with
`404.html` for a missing path) and checks every type of page in Chrome at 390 and 1280 px, light
and dark; Verify production fetches the 404 page and the cards from production. The owner's
`site-audit` skill judges the whole site from outside:
`node ~/.claude/skills/site-audit/site-audit.cjs http://127.0.0.1:<port>/waveglass/ --site-url
https://korczis.github.io/waveglass/ --axe` exits 0 on a local build served under `/waveglass/`.

## Two languages

Every page of the site is in English and, at the same path under
[`cs/`](https://korczis.github.io/waveglass/cs/), in Czech
([ADR 0004](.ai/repo/adrs/0004-zola-and-two-languages.md)). Everything is written once, in English, where it
is derived; Zola renders each page for each language, and `scripts/i18n.mjs` puts the Czech words in from the
one catalogue, `i18n/cs.json`: whole sentences, with a number as `{1}` so a derived figure may change, in the
text, the attributes a screen reader says and the data the page's scripts draw (`src/i18n.js`). The build
refuses a sentence without a translation and a translation nothing says, so a page is never half in English.
The figures of `docs/figures` are drawn once; the build translates the words in them (`dist/cs/figures/`), by
the same catalogue. An element marked `translate="no"` (a name, a quoted source) is left alone.
`node test/i18n.test.mjs` proves it, and every browser suite reads both languages. The radio is translated the
same way (`dist/cs/app/`): its controls, its readings and what its server and Workers answer; a radio host
serves it at `/?lang=cs`, and its switch keeps the tuning. An agent is answered in English in both.


## The simulator

`sim/stations.json` declares invented stations (none is a recording of a real place): FM broadcasters with a
tone each, an AM airband station, a PMR446 channel, a beacon at 2 m, a QPSK carrier, a thermometer and a door
contact, aircraft, and carriers and bursts that stand for ships, GSM and Wi-Fi. The server's simulator (`native/sim.rs`, the `driver=sim` device) and
the browser simulator (`src/demo.js`, the public demo) both read it, so CI, the demo and the README figures
show the same band.

The public demo has no radio, but its audio is no recording either. When you listen, the stations
within the receiver's reach go on the air as 400 kS/s IQ through algoglyph's transmitter
(`synth::Transmitter`: the tone, pre-emphasised, the 19 kHz pilot, L-R on 38 kHz, RDS on 57 kHz,
the band's noise), and algoglyph's receiver, the same wasm module and ABI the server calls natively,
demodulates them (`src/dsp.js`). Both run in a Web Worker the page builds from its own code, so a
block of DSP never stalls the page and a background tab keeps playing; the page only sends it the
tuning and plays what comes back. The stereo badge, the station name, the RadioText, the SNR and the RDS block count
the page shows are that receiver's own readings; the Station card names the pinned revision.
99.1 MHz is the classic stereo test: its tone on the left only, so with headphones on you hear the
stereo decoder work (switch Stereo off and it moves to the middle), in the demo and in the
server's simulator alike, and the tests measure the right channel at least 20 dB down.

```mermaid
flowchart LR
  st[sim/stations.json] -->|plan, on every tune| w
  subgraph w[Web Worker]
    tx[algoglyph transmitter<br/>wasm, 400 kS/s IQ] --> rx[algoglyph receiver<br/>wasm: WFM, NFM, AM, SSB,<br/>pilot PLL, RDS]
  end
  rx -->|48 kHz stereo| player[AudioWorklet]
  rx -->|SNR, pilot, separation, RDS| ui[receiver strip]
```

## Develop

```sh
git config core.hooksPath .githooks     # the gates that run before a commit and a push; `majordomus finish` refuses without it
scripts/native.sh                       # every crate's tests, the program and the wasm
yarn install && node scripts/build.mjs  # dist/, the whole site
node scripts/serve.mjs dist 8076        # http://127.0.0.1:8076/, the radio at /app/
node test/e2e.cjs --mode demo           # that page in Chrome; --chrome <path> where it is not /usr/bin/google-chrome
```

There is no Python here, and `node scripts/python.mjs` refuses any. Most of what waveglass knows is a record,
and each kind has one command that checks it and writes the file the program reads:

| You change | Then run | It is explained in |
|---|---|---|
| a band, `bands/*.rhai` | `node scripts/bands.mjs` | [bands/README.md](bands/README.md) |
| a device protocol, `protocols/*.rhai` | `node scripts/protocols.mjs` | [protocols/README.md](protocols/README.md) |
| a shipped receiver, `profiles/receive/` | `node scripts/profiles.mjs` | [profiles/README.md](profiles/README.md) |
| a radio's record, `drivers/*.json` | nothing: it is read at start | [Another radio](#another-radio) |
| the frequency plan, `allocations/` | `cargo run --release --manifest-path native/allocations/Cargo.toml` | [allocations/README.md](allocations/README.md) |
| the knowledge base, `knowledge/` | `cargo run --release --manifest-path native/knowledge/Cargo.toml` | [knowledge/README.md](knowledge/README.md) |
| a DSP stage, `server/dsp-chain.json` | `node scripts/plates.mjs` | [Every stage](#every-stage-explained-by-an-algoglyph-plate) |
| a tool, an operation, what one answers | `node scripts/answers.mjs`, then the next row | [Every entity](#every-entity-has-its-own-page) |
| a guide, a feature, a tool, an operation | `node scripts/routes.mjs && node scripts/figures.mjs` | [Every entity](#every-entity-has-its-own-page) |

A new module comes with its test, its benchmark and its proof ([above](#proofs-and-benchmarks)), an English
text with its Czech one in `i18n/cs.json` ([Two languages](#two-languages)), and a decision worth keeping with
an [ADR](.ai/repo/adrs/README.md). How the parts fit is
[the architecture guide](https://korczis.github.io/waveglass/guides/architecture/).

## Licence

MIT. The page is built on Flowbite and Tailwind CSS, with ECharts for the charts, Cytoscape.js (MIT) and ELK's
elkjs (EPL-2.0) for the guides' node graphs, and MapLibre GL JS (BSD-3-Clause) for the map of the aircraft.

## AI agents

This repository is supervised by Majordomus. An agent starts at [AGENTS.md](AGENTS.md).
