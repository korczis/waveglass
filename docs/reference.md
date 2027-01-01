# Reference

Every command, setting, route, tool, radio, receiver, script and test suite there is, each with what it says
of itself in the source that makes it. How to use them is in the [README](../README.md) and in the
[guides](../README.md#guides).

Between the marks everything is written by `node scripts/figures.mjs` from those sources, and CI refuses a
table that is out of date. To change a text, change it where it stands: a command's in
`native/server/main.rs`, a script's or a suite's in its first comment.

<!-- reference:begin -->

## Commands

Each is `server/native/waveglass <command>`; `--help` after one lists what it takes.

| Command | What it does |
| --- | --- |
| `serve` | The page and the API over the radios of this machine, a process for each |
| `bridge` | One radio and its API, for a web server elsewhere, or with --page for a browser |
| `web` | The page and the API over bridges elsewhere; it needs no radio |
| `find` | The devices plugged in, as JSON |
| `read <file>` | Reads a recording from a file: a Flipper's .sub, or the samples of a HackRF, rtl_433 or URH |
| `admin-key` | Makes the key that manages the radios, and shows it this once |
| `radio` | Manages the radios of a running server |
| `radio list` | The radios, and how each fares |
| `radio add <id> <driver> [<KEY=VALUE>...]` | Adds a radio, switched off; serial=&lt;serial> tells its device from another |
| `radio on <id>` | Starts a radio, and again with the server from then on |
| `radio off <id>` | Stops a radio; it stays in the list and keeps the tuning it starts with |
| `radio keep <id>` | It starts with the tuning it has now |
| `radio readings <id> [<count>]` | What its job received and kept, the newest last |
| `radio job <id> [<WHAT>...]` | What it is for: shown, set by a kind and its tuning (watch freq=433920000) or by a file (job.json), or start, stop, remove |
| `radio remove <id>` | Takes a radio out of the list |
| `driver` | The drivers there are, one's own among them |
| `driver list` | Every driver there is |
| `driver check [<file>]` | Whether one's own make a record, or what is wrong and where |
| `protocol` | The device protocols there are, one's own among them |
| `protocol list` | Every protocol there is, and the folders left out |
| `protocol check [<folder>]` | Whether one's own hold, or what is wrong and where; of one folder, the record it makes |
| `mcp` | The MCP server over stdio |
| `remote` | The radio's side of a connection from anywhere: brings a radio at home to the rendezvous |
| `guest` | Keys for guests, each limited and revoked alone |
| `guest add <name>` | Makes a guest's key and shows its link this once |
| `guest list` | The guests, what each may do and until when; no key is shown |
| `guest revoke <name>` | Ends a guest's key, and the call it holds |
| `rendezvous` | Where a page and a radio behind NAT find each other |
| `gate` | The public door of a rendezvous that runs at home |
| `uplink` | Beside that rendezvous: brings it the gate's questions |
| `survey` | How much of a range was looked at and what was found, in stretches: the part of each that was ever seen, looks, looks that heard something, the highest level and how long ago. |
| `emissions` | The signals found, strongest first: where, how strong, since when, in how many of the looks. |
| `changes` | What is new and what is gone since a time, and how much of the spectrum was looked at meanwhile. |
| `explain` | One frequency: the signal there, and what is known of it on what grounds: measured, allocated by the band plan, decoded. |

## Settings

An option wins over its variable.

| Option | Variable | Default | Of | What it is |
| --- | --- | --- | --- | --- |
| `--addr` | `WAVEGLASS_ADDR` | `127.0.0.1` | `serve`, `bridge`, `web` | The address to listen on; several separated by commas |
| `--port` | `WAVEGLASS_PORT` | `8073` | `serve`, `bridge`, `web` | The port to listen on |
| `--origins` | `WAVEGLASS_ORIGINS` |  | `serve`, `bridge`, `web` | Sites whose pages may use the radio, https://host separated by commas |
| `--guest-presses` | `WAVEGLASS_GUEST_PRESSES` |  | `serve`, `bridge`, `web` | What a guest's press does on a device shared from the served page, until its owner chooses there [default: at-once] |
| `--state` | `WAVEGLASS_STATE` |  | `serve`, `bridge`, `read`, `admin-key`, `driver`, `protocol` | The folder that remembers the radios, the drivers of one's own and the admin key's digest [default: ~/.local/state/waveglass] |
| `--page` | `WAVEGLASS_PAGE` |  | `serve` | The page served at /: the radio, not the landing [default: dist/app/index.html of the installation] |
| `--only` | `WAVEGLASS_ONLY` |  | `serve` | &lt;id>=&lt;address>:&lt;port>, an address that is one radio and manages nothing; several separated by commas |
| `--worker` | `WAVEGLASS_WORKER` |  | `serve` | Another program for the radios, started as &lt;program> worker &lt;id> &lt;arguments> |
| `--device` | `WAVEGLASS_DEVICE` | `driver=hackrf` | `bridge` | SoapySDR's arguments of the device, or driver=sim for the simulated radio |
| `--id` | `WAVEGLASS_BRIDGE_ID` |  | `bridge` | The id a page's address names this radio by; a new one for each start when not set |
| `--page` | `WAVEGLASS_PAGE` |  | `bridge` | A page to serve at /, such as dist/app/index.html; without one it is a bridge alone |
| `--antenna-power` | `WAVEGLASS_ANTENNA_POWER` |  | `bridge` | Let whoever may tune also turn on a switch that puts a voltage on the antenna: it can damage what is connected. It needs WAVEGLASS_TOKEN; without one the program does not start |
| `--discover` | `WAVEGLASS_DISCOVERY` |  | `bridge` | Announce this radio to the web servers of the network |
| `--discovery-port` | `WAVEGLASS_DISCOVERY_PORT` | `8074` | `bridge`, `web` | The UDP port of the beacons |
| `--discovery-addr` | `WAVEGLASS_DISCOVERY_ADDR` | `255.255.255.255` | `bridge` | Where the beacon goes: the broadcast address of the network, or one web server |
| `--page` | `WAVEGLASS_PAGE` |  | `web` | The page served at / [default: dist/app/index.html of the installation] |
| `--bridges` | `WAVEGLASS_BRIDGES` |  | `web` | Bridges to reach without discovery, http://host:port separated by commas |
| `--discover` | `WAVEGLASS_DISCOVERY` |  | `web` | Find the bridges that announce themselves on the network |
| `--format` |  |  | `read` | How its samples lie: cs8, cu8, cs16, cu16 or cf32 |
| `--rate` |  |  | `read` | Samples a second |
| `--centre` |  |  | `read` | The frequency in the middle of the recording, in hertz |
| `--url` | `WAVEGLASS_URL` | `http://127.0.0.1:8073` | `radio`, `mcp` | The radio's address |
| `--bridge` | `WAVEGLASS_BRIDGE` |  | `radio`, `mcp` | Which radio of a server that reaches several |
| `--radio` | `WAVEGLASS_REMOTE_RADIO` | `http://127.0.0.1:8073` | `remote` | The radio it brings, by the address it is served at |
| `--rendezvous` | `WAVEGLASS_RENDEZVOUS` |  | `remote` | Where the radio waits for callers [default: the page's own, server/remote.json] |
| `--stun` | `WAVEGLASS_STUN` |  | `remote` | STUN servers separated by commas; set and empty, none [default: server/remote.json] |
| `--id` | `WAVEGLASS_REMOTE_ID` |  | `remote` | The id the rendezvous knows it by, and a page's address names it by |
| `--name` | `WAVEGLASS_REMOTE_NAME` |  | `remote` | The name the page shows it by |
| `--listen` | `WAVEGLASS_REMOTE_LISTEN` | `key` | `remote` | Who may listen: all or key |
| `--callers` | `WAVEGLASS_REMOTE_CALLERS` | `4` | `remote` | Callers at once; one more place is kept for who holds the key |
| `--ports` | `WAVEGLASS_REMOTE_PORTS` |  | `remote` | The UDP ports a firewall lets through, such as 50000-50100 |
| `--guests` | `WAVEGLASS_REMOTE_GUESTS` |  | `remote` | The file of the guests' keys, made by `waveglass guest` |
| `--relay-api` | `WAVEGLASS_RELAY_API` | `https://rtc.live.cloudflare.com/v1/turn/keys` | `remote` | The TURN service that gives the relay's credentials |
| `--guests` | `WAVEGLASS_REMOTE_GUESTS` |  | `guest` | The file with the guests' keys as they are, so as secret as the keys themselves (ADR 0018) |
| `--id` | `WAVEGLASS_REMOTE_ID` |  | `guest` | The radio a link opens |
| `--page` | `WAVEGLASS_PAGE` | `https://korczis.github.io/waveglass/app/` | `guest` | The page a link opens |
| `--listen` |  |  | `guest add` | The guest hears and sees, and tunes nothing |
| `--days` |  |  | `guest add` | The key is over after so many days, 1 to 3650 |
| `--addr` | `WAVEGLASS_ADDR` | `0.0.0.0` | `rendezvous` | The address to listen on |
| `--port` | `PORT` | `8075` | `rendezvous` | The port to listen on |
| `--radios` | `WAVEGLASS_RADIOS` |  | `rendezvous` | Who may wait: id:sha256-of-its-secret, separated by commas |
| `--port` | `PORT` | `8076` | `gate` | The port to listen on, at every address |
| `--uplink` | `WAVEGLASS_GATE_UPLINK` |  | `gate` | The SHA-256 of the uplink's secret |
| `--callers` | `WAVEGLASS_GATE_CALLERS` |  | `gate` | Who says where a request comes from, for bounds of one caller: `peer`, where no proxy stands before the gate, or a header its proxy sets itself, whatever a client sent. Not set, there are only the bounds for all together |
| `--gate` | `WAVEGLASS_GATE` |  | `uplink` | The gate's https address |
| `--home` | `WAVEGLASS_GATE_HOME` | `http://127.0.0.1:8075` | `uplink` | The rendezvous it stands beside |

### Options of the questions

An option with no default must be given.

| Option | Default | It takes | Of | What it is |
| --- | --- | --- | --- | --- |
| `--from_mhz` | `0` | 0 to 10000 | `survey`, `emissions` | Where the range begins, MHz |
| `--points` | `50` | 1 to 2000 | `survey` | In at most how many stretches |
| `--seconds` | `5` | 0 to 3600 | `survey`, `emissions`, `changes`, `explain` | Watch the radio this long first, and remember it; 0 asks only what is remembered |
| `--to_mhz` | `10000` | 0 to 10000 | `survey`, `emissions` | Where the range ends, MHz |
| `--limit` | `30` | 1 to 500 | `emissions`, `changes` | The most signals told; `more` says how many were left out |
| `--state` | `any` | any, active, gone, unknown | `emissions` | Only those there now, gone, or not looked at lately |
| `--minutes` | `60` | 0 to 525600 | `changes` | How far back |
| `--mhz` |  | 0.001 to 10000 | `explain` | The frequency, MHz |

### Variables with no option

A secret is a variable alone: everybody on a machine can read the options of a running program. These commands take none of them as an option.

| Variable | Of | What it is |
| --- | --- | --- |
| `WAVEGLASS_TOKEN` | `serve`, `bridge`, `mcp`, `remote`, `survey`, `emissions`, `changes`, `explain` | the token a tuning needs |
| `WAVEGLASS_SCOUT` | `serve`, `bridge` | 0: the names of the band's other stations are not read in the background |
| `WAVEGLASS_KEEP_S` | `serve`, `bridge` | how many of the last seconds of a channel are kept, 0 to 600 [default: 30] |
| `WAVEGLASS_SERVICES` | `serve`, `bridge` | the systemd units the station card shows, separated by commas [default: waveglass] |
| `WAVEGLASS_SOAPYSDR` | `serve`, `bridge` | the SoapySDR library to load |
| `WAVEGLASS_STATION` | `bridge` | the name it is shown by, without it the host's |
| `WAVEGLASS_ADMIN_KEY` | `radio` | the key `waveglass admin-key` made |
| `WAVEGLASS_REMOTE_SECRET` | `remote` | what it shows the rendezvous, 32 characters or more |
| `WAVEGLASS_REMOTE_KEY` | `remote` | the key to tune, 16 characters or more |
| `WAVEGLASS_RELAY_KEY` | `remote` | a relay for networks without a direct way |
| `WAVEGLASS_RELAY_TOKEN` | `remote` | a relay for networks without a direct way |
| `WAVEGLASS_GATE_SECRET` | `uplink` | the secret, 32 characters or more |
| `WAVEGLASS_URL` | `survey`, `emissions`, `changes`, `explain` | the radio's address [default: http://127.0.0.1:8073] |
| `WAVEGLASS_BRIDGE` | `survey`, `emissions`, `changes`, `explain` | which radio of a server that reaches several |

## HTTP

The whole contract, with parameters and answers, is [`server/openapi.json`](../server/openapi.json).

| Request | What it answers |
| --- | --- |
| `GET /healthz` | The process answers |
| `GET /readyz` | The radio is present and, while streaming, delivering frames |
| `GET /api/bridges` | The radios this server reaches, the default one first: its own, or the bridges of its configuration and those it heard by UDP broadcast (also the MCP tool bridges) |
| `GET /api/drivers` | The types of radio this server knows: the shipped records and those of its drivers folder, each with its ways to be connected and its settings; with the admin key also the files that make no record, and why |
| `GET /api/radios` | The radios this server runs, each with its settings and how it fares, and what every driver takes (the server of many radios; admin key) |
| `POST /api/radios` | Add a radio (admin key) |
| `PUT /api/radios` | Import the radios in place of all: a new one starts switched off, a job it did not have is kept stopped, and no switch that powers an antenna is taken over (admin key) |
| `GET /api/radios/found` | The devices plugged in that a driver knows, each with the radio set up for it; it takes seconds (admin key) |
| `PATCH /api/radios/{id}` | Change what is named of a radio: its name, driver, device, whether it is on, the tuning it starts with, and its job, which work starts and stops (admin key) |
| `DELETE /api/radios/{id}` | Remove a radio (admin key) |
| `GET /api/status` | Device, services, versions, worker state, limits, served revision |
| `GET /api/readings` | What a radio's decode job kept: its devices and their readings, the newest first |
| `GET /api/survey` | How much of its range a scanning radio looked at, and what it found, in stretches |
| `GET /api/emissions` | The signals a scanning radio found, the strongest first |
| `GET /api/changes` | What a scanning radio found new, and what is gone, since a time |
| `GET /api/explain` | What a scanning radio knows of one frequency, and on what grounds |
| `GET /api/params` | Current tuning |
| `GET /api/profiles` | The receive profiles and blocks a radio has |
| `POST /api/profiles` | Install a receive profile while the server runs |
| `DELETE /api/profiles/{id}` | Take one's own receive profile out |
| `GET /api/plan` | What runs: the profile, its blocks, each value and whose it is |
| `POST /api/plan` | What a tuning would come to, with nothing changed |
| `GET /api/algoglyph-modulations` | Every modulation algoglyph has or plans (server/modulations.json; also the MCP tool modulations) |
| `GET /api/dsp-chain` | The receiver's DSP stages and the algoglyph plate that explains each (server/algoglyph-plates.json; also the MCP tool dsp_chain) |
| `GET /api/bands` | Every band with its centre, mode, span, channels, parts and the panels of its view, evaluated from bands/*.rhai (server/bands.json; the MCP tool presets answers the short form) |
| `GET /api/module` | What the page does with one frequency: the band it leads to and by what, its receiver, decoders and panels (also the MCP tool module) |
| `GET /api/modules` | Every module a frequency can lead to: the bands of bands/*.rhai, then those of the frequency plan, each with its decoders (server/modules.json) |
| `GET /api/jobs` | The kinds of job a radio can have, and what each takes: every field with its place in the job, its bounds or its options and its unit (server/jobs.json). |
| `GET /api/protocols` | Every device protocol with its frequency, fields, example and sources, and for on-off keyed bursts their timing, frame and checks, evaluated from protocols/*.rhai, and those of the server's own folder |
| `GET /api/entities` | Every entity the site has a page for: guides, stations, bands, device protocols, modes, DSP stages, drivers, features, examples, MCP tools and API operations, each with its facts, relations, page and static API file (server/entities.json; also the MCP tool entity) |
| `POST /api/tune` | Change the shared tuning (validated, rate-limited) |
| `GET /api/spectrum` | One fresh spectrum frame (starts the radio if it is idle) |
| `GET /api/stream` | Server-Sent Events: one Frame per event, about 10 per second, or about 30 with smooth=1 |
| `GET /api/iq` | The channel at `listen` itself, for a receiver in the browser: brought to 400 kS/s by algoglyph's channelizer (passing 130 kHz either side, so every mode and width fits), little-endian signed 16-bit I then Q, full scale 32767, about 1.6 MB/s while connected; it ends if the radio delivers nothing for 10 s |
| `GET /api/recording` | The last seconds of the channel at `listen`, though they are over: one SigMF archive (sigmf.org) of the same samples as /api/iq. |
| `GET /api/audio` | Audio of the channel at `listen`, demodulated in `mode` by algoglyph's kernels: 48 kHz stereo (left then right; mono modes send the same sample twice), signed 16-bit little-endian |
| `GET /api/ws` | Several streams of several radios on one WebSocket, from waveglass serve. |
| `POST /mcp` | The tools of waveglass mcp for an agent over HTTP (MCP Streamable HTTP without sessions, from waveglass serve): one JSON-RPC message a request. |

## Tools for agents

The arguments and what each may change are in [`server/mcp.json`](../server/mcp.json).

| Tool | What it answers |
| --- | --- |
| `status` | Device, versions, worker state, current tuning and limits. |
| `bridges` | The radios this waveglass server reaches, each with its id, name, device, whether it is simulated and whether it answers; `chosen` marks the one the other tools ask, and `job` says what a radio is for while nobody asks it for anything else and how that fares. |
| `tune` | Change the tuning every viewer shares (receive only; anyone can change it back). |
| `spectrum` | One fresh spectrum frame, summarised: centre, span, RBW, floor, peaks, and the power per bin reduced to exactly `points` values (the strongest bin of each group). |
| `peaks` | The strongest signals in the tuned band, with level above the noise floor, and the station's name where RDS gave one. |
| `devices` | The devices of known protocols heard on the tuned band: thermometers, door contacts and remotes near 433.92 MHz, aircraft at 1090 MHz. |
| `jobs` | What the radios of this server do by themselves, with nobody at them: each radio with a job, what the job is, how it fares and the last it saw; and the kinds of job there are, with what each takes. |
| `readings` | What the radio's decode job kept while nobody watched: the devices of known protocols and what each said, with times, the newest first. |
| `watch` | What came and went on the tuned band in `seconds` of watching: each signal with its strongest level, the share of the time it was there and its station's name, the noise floor's range, and where a program reads the same without an end (SSE and WebSocket of the server; none on a page that runs its own radio). |
| `presets` | Named bands the page offers, with their centre frequency. |
| `module` | What the page does with one frequency: the band it leads to and why, the receiver, the decoders and the panels of its view. |
| `receiver` | What the receiver reads of the channel it listens to: level, and in WFM the audio SNR, where the high blend cuts, the stereo pilot, how much stereo it mixes in, and the station's RDS (name, RadioText, programme type, PI, block counts); of a digital signal (PSK, QAM, APSK) the lock, symbol rate, error, carrier offset and newest points, and no sound; `demodulated_in` says which receiver read it: the server's, or (on the page, with Demodulate in: this browser) the page's own. |
| `receiver_profiles` | The receive profiles installed on this radio, as it says now: id, name, what it gives (audio, station, spectrum), where it came from. |
| `receiver_profile` | One receive profile whole: its blocks and how they are joined, each parameter with its unit, range and default. |
| `receiver_plan` | What runs on this radio now: the profile and its version, each block, each value and where it came from. |
| `receiver_apply` | Receive with this profile and these parameters. |
| `listen` | Demodulate the channel at `listen_mhz` (or the current one) in the current mode for `seconds` and describe the audio: level, dominant frequency, how much is speech-band energy, each channel. |
| `modulations` | Every modulation algoglyph has or plans, by family: whether it is followed live, only read from recorded samples, or planned. |
| `dsp_chain` | The receiver's DSP stages in the order a sample meets them (window, FFT, waterfall, NCO, decimation, channel filter, detectors, de-emphasis, pilot PLL, RDS, high blend, resampler), what each does and in which modes, and the algoglyph plate that explains each: `plate.url` where algoglyph lists the plate as live, else `plate.status` (planned, none). |
| `entity` | The things waveglass's data holds, each with its own page on the project site and its own file in the static JSON API: the guides that explain it, the invented stations, the bands, the device protocols, the knowledge base (modulations, signals, the laws that hold between their facts and the sources they are cited from), the demodulator modes, the DSP stages, the drivers, the features, the examples to copy, these MCP tools and the HTTP API's operations. |
| `survey` | How much of a range was looked at and what was found, in stretches: the part of each that was ever seen, looks, looks that heard something, the highest level and how long ago. |
| `emissions` | The signals found, strongest first: where, how strong, since when, in how many of the looks. |
| `changes` | What is new and what is gone since a time, and how much of the spectrum was looked at meanwhile. |
| `explain` | One frequency: the signal there, and what is known of it on what grounds: measured, allocated by the band plan, decoded. |

## Radios and devices

| Record | Device | Tried on the real one | Gains | Switches |
| --- | --- | --- | --- | --- |
| [`drivers/flipper.json`](../drivers/flipper.json) | Flipper Zero | yes |  |  |
| [`drivers/hackrf.json`](../drivers/hackrf.json) | HackRF | yes | LNA gain, VGA gain | RF amplifier (about +11 dB) |
| [`drivers/rtlsdr.json`](../drivers/rtlsdr.json) | RTL-SDR | yes | Tuner gain | Bias tee (4.5 V on the antenna), which puts a voltage on the antenna |
| [`drivers/sim.json`](../drivers/sim.json) | Simulated radio | — | LNA gain, VGA gain | RF amplifier (about +11 dB) |

## The address of the radio

What stands behind `?` in the address of the radio's page, or behind `#`. The page writes most of them itself, so an address that is copied opens the same radio.

| Part | For example | What it does |
| --- | --- | --- |
| `f` | `f=98.6` | The middle of the band the radio opens, MHz |
| `sr` | `sr=8` | How much of the band it opens, MHz: one of the radio's own rates |
| `fft` | `fft=4096` | Points of the spectrum's transform: more tell signals closer together apart |
| `listen` | `listen=99.1` | The frequency to receive, MHz, inside the open band |
| `m` | `m=wfm` | The receiver, by its short name or its id |
| `hand` | `hand=1` | The receiver was picked by hand, so it stays when the frequency goes to another band |
| `bw` | `bw=220` | The width of the channel filter, kHz |
| `de` | `de=50` | FM de-emphasis, microseconds: 50 in Europe, 75 in the Americas |
| `hb` | `hb=1` | WFM: cut the treble of a weak station; 0 leaves it |
| `st` | `st=1` | WFM: stereo; 0 is mono |
| `p.<name>` | `p.squelch=4` | Any other parameter of the receiver, by its name |
| `<gain or switch>` | `lna=24` | A gain of the radio, dB, or a switch, 0 or 1, by its id. One that puts a voltage on the antenna is never taken from an address |
| `step` | `step=100000` | The step of the dial, Hz |
| `sq` | `sq=0` | The squelch by level, where the receiver has none of its own; 0 is off |
| `module` | `module=pmr446` | The view of a band, by its id, where more than one lies on the frequency |
| `zoom` | `zoom=4` | How many times the spectrum is drawn closer |
| `max` | `max=1` | The spectrum fills the window |
| `explain` | `explain=1` | The explanations are open |
| `setup` | `setup=1` | The management of this server's radios is open |
| `pane` | `pane=radios` | The list of radios is open; with type, at the way to connect one |
| `type` | `type=hackrf` | Which kind of radio or device to connect, by the name of its record; it needs pane=radios |
| `demo` | `demo=1` | The simulated radio of the page, with no server and no device |
| `rx` | `rx=browser` | The receiver runs in this browser and not on the server |
| `bridge` | `bridge=attic` | Which radio of a server that has several, by its id |
| `remote` | `remote=<id>` | A radio shared over the internet, by its id; its key stands after the # |
| `lang` | `lang=cs` | The language of the page of a radio server, en or cs; on this site each language has an address of its own |
| `stood` | `stood=1` | The page writes it into the link to the other language: the address says where the radio stood and asks for nothing |
| `key` | `key=<key>` | The same as #key, for links made before; what stands before the # is sent to the server, so give the key after it |
| `#key` | `#key=<key>` | The key of a shared radio. It stands after the #, so no server sees it, and the page takes it out of the address |
| `#radio` | `#radio=<address>` | The address of a radio's own page: this page offers to add that radio |
| `#shared` | `#shared=<key>` | The key of a device somebody shares with you, taken out of the address as well |

## Keys

They work while the page has the focus and no field is being written in.

| Key | What it does |
| --- | --- |
| `Space` | Listen or stop |
| `←`, `→` | Tune one step down or up |
| `Shift`, `←/→` | Tune ten steps |
| `[`, `]` | Previous or next signal |
| `,`, `.` | Move a quarter of the view down or up the band; the wheel and a drag over the spectrum move it too |
| `A` | Scan the band, or stop the scan |
| `Shift`, `1–9` | A preset of this band |
| `−`, `+` | Narrow or widen the channel filter |
| `1`, `2`, `3`, `4`, `5` | WFM, NFM, AM, USB, LSB |
| `0` | The receiver follows the frequency |
| `M` | Mute |
| `S` | Keep the station in memories, or forget it |
| `R` | Record what you hear, or end the recording |
| `G` | Find a band, a channel or a frequency |
| `/` | Go to a frequency |
| `F` | Spectrum full screen |
| `B` | Fold the pane beside the rail, or open it |
| `C` | Choose the radio |
| `P` | Pause the display |
| `Esc` | Leave full screen |
| `E` | Explain what is on screen, with the signal chain |
| `?` | This list |

## Receivers

Where a mode is asked for, in a link, over HTTP or by a tool, the short name and the id both work.

| Short name | Id | Receiver | What it receives |
| --- | --- | --- | --- |
| `am` | `waveglass.profile.analog.am.voice` | AM (airband, shortwave) | Voice in the air band and on shortwave, levelled by the strength of its own carrier. |
| `wfm` | `waveglass.profile.analog.fm.broadcast` | Wideband FM (broadcast) | Broadcast stations between 87.5 and 108 MHz: stereo where there is a pilot, the station's name and text from RDS. |
|  | `waveglass.profile.analog.fm.citizens-band` | Narrowband FM (CB radio) | Voice on the citizens' band, where channels are 10 kHz apart. |
| `nfm` | `waveglass.profile.analog.fm.voice` | Narrowband FM (PMR, 2 m, marine) | Voice on handheld radios, amateur repeaters and the marine band. |
| `lsb` | `waveglass.profile.analog.ssb.lower` | Lower sideband | Voice in the lower sideband: amateurs below 10 MHz. |
| `usb` | `waveglass.profile.analog.ssb.upper` | Upper sideband | Voice in the upper sideband: amateurs above 10 MHz, ships and aircraft on shortwave. |
|  | `waveglass.profile.analysis.spectrum` | Spectrum only | Who sends, where and how much, for bands whose signals Waveglass does not demodulate. It gives no audio. |
| `bpsk` | `waveglass.profile.symbols.bpsk` | BPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `bpsk-pi2` | `waveglass.profile.symbols.bpsk-pi2` | π/2-BPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `qpsk` | `waveglass.profile.symbols.qpsk` | QPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `psk-8` | `waveglass.profile.symbols.psk-8` | 8-PSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `psk-8-3pi8` | `waveglass.profile.symbols.psk-8-3pi8` | 3π/8-8-PSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `dbpsk` | `waveglass.profile.symbols.dbpsk` | DBPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `dqpsk` | `waveglass.profile.symbols.dqpsk` | DQPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `dqpsk-pi4` | `waveglass.profile.symbols.dqpsk-pi4` | π/4-DQPSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `d8psk` | `waveglass.profile.symbols.d8psk` | D8PSK | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `qam-4` | `waveglass.profile.symbols.qam-4` | 4-QAM | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `qam-16` | `waveglass.profile.symbols.qam-16` | 16-QAM | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `qam-32` | `waveglass.profile.symbols.qam-32` | 32-QAM | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `qam-64` | `waveglass.profile.symbols.qam-64` | 64-QAM | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `apsk-16` | `waveglass.profile.symbols.apsk-16` | 16-APSK, rate 2/3 | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |
| `apsk-32` | `waveglass.profile.symbols.apsk-32` | 32-APSK, rate 3/4 | A digital signal, shown as the points it is made of, with its lock, symbol rate and carrier offset. It gives no sound. The receiver can say locked at a wrong symbol rate too, so the rate has to be known. |

## Scripts

Those with a command are run by a person or CI; the others are parts of them.

| Script | Command | What it does |
| --- | --- | --- |
| `scripts/answers.mjs` | `node scripts/answers.mjs` | What the program really answers: one request to each operation of server/openapi.json and one call of each tool of server/mcp.json, sent to the simulated radio of the program built from this tree,… |
| `scripts/bands.mjs` | `node scripts/bands.mjs [--root <dir>]` | The bands (ADR 0006): bands/&lt;id>.rhai evaluated by the interpreter the page also runs, checked against server/band.schema.json, completed by the conventions, and written to server/bands.json, from… |
| `scripts/build.mjs` | `node scripts/build.mjs` | Build the site into dist/ (ADR 0004): derive the model of every page, let Zola render them (scripts/zola.mjs, site/templates/), and build the radio, one self-contained file with its CSS and every… |
| `scripts/captures.mjs` | `node scripts/captures.mjs --from <a checkout of rtl_433_tests>` | How the protocols read recordings of real devices: protocols/captures.json. |
| `scripts/components.mjs` |  | The data-driven components of the entity pages (rule project.every-entity-has-a-page): a page is a list of specs, each prepared here and rendered by site/templates/components.html (Zola, ADR 0004) to… |
| `scripts/confusion.mjs` | `node scripts/confusion.mjs --from <a checkout of rtl_433_tests> [--part 3/40] [--records file] [--out file]` | Whether any protocol is taken for another: the recordings of each family held against every record. |
| `scripts/copies.mjs` | `node scripts/copies.mjs` | Whether two articles say the same (rule project.articles-are-papers): how much of the shorter one stands word for word in the other, and the longest passage they share. |
| `scripts/coverage.mjs` | `node scripts/coverage.mjs --browser <sim.json> --browser <demo.json> --rust <lcov>` | New code is tested (rule project.new-code-tested): every line a change adds or modifies in waveglass's code must have run under the tests, or carry a written reason why it cannot. |
| `scripts/devices.mjs` | `node scripts/devices.mjs [--root <dir>]` | No product in the page's generic code (rule project.devices-are-data): a device's name stands in its record (drivers/*.json) or its code (what adds itself to WaveglassDrivers), and the page draws it… |
| `scripts/done.mjs` | `node scripts/done.mjs --head <commit>` | Is this work done? |
| `scripts/drawings.mjs` |  | The pictures of the reference pages (scripts/reference.mjs), drawn when the site is built from the very data the page prints, so a reader without JavaScript has them too. |
| `scripts/escape.mjs` |  | Text put into HTML, for every script that writes some. |
| `scripts/examples.mjs` |  | The examples of the repository (examples/, docs/examples/), each a page of the site (rule project.every-entity-has-a-page). |
| `scripts/existence.mjs` | `node scripts/existence.mjs [--root <dir>] [--json <file>] [--shrink \| --init]` | The capability existence matrix (fleet rule fleet.capability-exists-on-every-surface, project rule project.landing-is-derived): for every feature of the registry (.ai/repo/features/*.md), whether it… |
| `scripts/families.mjs` |  | The papers of families (docs/papers/&lt;id>.md, rule project.articles-are-papers): one paper for modes or protocols that share their mathematics, in place of one for each. |
| `scripts/figures.mjs` | `node scripts/figures.mjs` | README figures, derived at build time from the repository's own simulator and stations, so the pictures in the README are the same model the page and CI run. |
| `scripts/formula.mjs` |  | A formula as a record writes it ("B_n = 2·R·K / log₂S") as TeX, which scripts/papers.mjs makes MathML of. |
| `scripts/gate-check.cjs` | `node scripts/gate-check.cjs --url <the site> [--radio home] [--gate https://…] [--chrome <path>] [--out <dir>]` | Whether a visitor gets the radio at home, asked as one: the public gate answers, home is connected, a radio waits, and a real Chrome opens it from the page and receives its spectrum. |
| `scripts/gate-deploy.sh` | `scripts/gate-deploy.sh <program>` | Puts the gate (native/server/gate.rs, ADR 0013) on Gigalixir and waits until it answers from this commit. |
| `scripts/gate-due.sh` | `scripts/gate-due.sh push <commit>` | Which commit's gate is to be deployed, and whether it is due. |
| `scripts/guide-render.mjs` |  | A guide's page (rule project.every-entity-has-a-page): a guide of docs/guides/ (read by scripts/guides.mjs) as the component specs of scripts/components.mjs. |
| `scripts/guides.mjs` |  | The guides' data (rule project.every-entity-has-a-page): the explainers of docs/guides/*.md, read and checked, and every fact they state that the repository can give, derived rather than typed. |
| `scripts/held.mjs` |  | What the code behind a page is tested with and what of it is proven (rules project.proven-and-measured, project.no-thin-page): proofs/registry.json names for each module its test, its benchmark and… |
| `scripts/i18n.mjs` |  | The site in another language (ADR 0004). |
| `scripts/knowledge.mjs` |  | The pages of the knowledge base (server/knowledge.json, made by native/knowledge from knowledge/): its four kinds of entity for scripts/routes.mjs, what each page says for scripts/pages.mjs, and its… |
| `scripts/labs.mjs` |  | The labs of the articles (src/labs/): each a model the reader drives, with tasks it judges itself. |
| `scripts/landing.mjs` |  | The landing page's derived parts (rule project.landing-is-derived): every block of site/templates/index.html that states a fact about the product is rendered here from the repository at build time,… |
| `scripts/leak-scan.sh` | `scripts/leak-scan.sh` | Refuse to publish what must stay private. |
| `scripts/links.mjs` |  | Is a link alive? |
| `scripts/listed.mjs` |  | The files of a folder that git has: committed, or staged for the next commit. |
| `scripts/markdown.mjs` | `node scripts/markdown.mjs [--root <dir>] [--baseline <file>]` | The Markdown gate (rule fleet.public-surfaces-stay-modern): the published Markdown (README.md docs/**/*.md, the decisions of .ai/repo/adrs/, which the site links, and the two derived indexes; GitHub… |
| `scripts/modulations.mjs` | `node scripts/modulations.mjs` | Every modulation of algoglyph, as a committed snapshot the page, the API and MCP read. |
| `scripts/native.sh` | `scripts/native.sh` | Builds the receiver's DSP from algoglyph's pinned revision (native/Cargo.toml, Cargo.lock): src/wasm/agdsp.wasm the page's receiver and devices heard (native/devices.rs), inlined by scripts/build.mjs… |
| `scripts/og.mjs` |  | The Open Graph card of every page, og/&lt;name>.png (1200x630): drawn here as SVG from the page's route, title, kind and description (scripts/routes.mjs, scripts/shell.mjs ogName) and rendered to PNG by… |
| `scripts/one-build.mjs` |  | One build of a checkout at a time: two write the same dist/, and one of them would delete what the other is still copying. |
| `scripts/pages.mjs` |  | The entity pages and what is derived with them (rule project.every-entity-has-a-page): one static page per entity of scripts/routes.mjs and one catalogue per kind, each a list of component specs… |
| `scripts/papers.mjs` |  | What makes an article of the site a paper (rule project.articles-are-papers): its equations, its literature, and the parts it must have. |
| `scripts/plates.mjs` | `node scripts/plates.mjs` | The algoglyph plates that explain the receiver's DSP stages, derived and checked. |
| `scripts/profiles.mjs` | `node scripts/profiles.mjs [--root <dir>]` | The shipped receive profiles (ADR 0026): profiles/**/manifest.rhai evaluated by the interpreter the page also runs, checked by the registry (native/profile), and written to server/profiles.json,… |
| `scripts/protocol-air.mjs` |  | What a protocol's page says of its signal, in words: how a zero and a one stand on the air, what stands before a frame and what proves it (ADR 0009, 0021). |
| `scripts/protocol-contract.mjs` |  | What a device protocol must be beyond its schema (ADR 0009), and what a complete one carries. |
| `scripts/protocols.mjs` | `node scripts/protocols.mjs [--root <dir>]` | The device protocols (ADR 0009): protocols/&lt;id>.rhai composed from the levels of protocols/base/, checked against server/protocol.schema.json and the rules of scripts/protocol-contract.mjs, proven by… |
| `scripts/proven.mjs` | `node scripts/proven.mjs` | Every module of the page and of native/ is tested whole, measured and proven, or it does not land (rule project.proven-and-measured). |
| `scripts/python.mjs` | `node scripts/python.mjs [--root <dir>]` | No Python (rule project.no-new-python): the last file was ported on 2026-12-26. |
| `scripts/quotes.mjs` | `node scripts/quotes.mjs [<source> ...]` | The words of the sources: every quotation of the knowledge base (server/knowledge.json) looked for in the document it is cited from. |
| `scripts/ranking.mjs` | `node scripts/ranking.mjs --from <a checkout of rtl_433_tests> [--out file]` | How often the record a burst really came from is among the first that native/rhai/protocol/rank.rs names, written down. |
| `scripts/readings.mjs` | `node scripts/readings.mjs <parts> <out>` | CI runs the browser suites in several jobs, and two gates judge all of them together (scripts/coverage.mjs, scripts/ui-tested.mjs). |
| `scripts/reference.mjs` |  | The pages a reader looks something up on (rule project.no-thin-page): a station, a band, a tool, an operation and a receiver of symbols. |
| `scripts/release-notes.mjs` | `node scripts/release-notes.mjs [--site <url>]` | The notes of a release, derived: what each stable feature does and what it does not, from the registry .ai/repo/features, so the notes claim nothing the feature's own page does not say. |
| `scripts/release.mjs` | `node scripts/release.mjs publish` | Publishes a release and records it. |
| `scripts/routes.mjs` | `node scripts/routes.mjs [--root <dir>]` | Every entity waveglass's data holds, one route each (rule project.every-entity-has-a-page, fleet rule fleet.every-entity-has-a-page). |
| `scripts/rust-coverage.sh` | `scripts/rust-coverage.sh <out-dir>` | What the Rust tests ran, as LCOV for the coverage gate (scripts/coverage.mjs --rust): each crate's tests with cargo llvm-cov, so this is the tests' run too. |
| `scripts/rust.mjs` |  | What the pages and the figures say of the server is read from its source, so a constant that moves or is renamed fails the build in words, and a page never states an old one. |
| `scripts/sequence.mjs` |  | What a mode of symbols does with a message, on its own page: the first symbols the simulated station of the mode sends, as bits, as places, and as bits again after the receiver has locked at a wrong… |
| `scripts/serve.mjs` | `node scripts/serve.mjs <folder> <port>` | A folder over HTTP on this computer alone, for the browser tests of the static site. |
| `scripts/shell.mjs` |  | The site's shell, one for every page (rule project.every-entity-has-a-page): the head every page carries (title, description, canonical, OpenGraph and Twitter with the page's own card, JSON-LD, the… |
| `scripts/site-audit.mjs` | `node scripts/site-audit.mjs` | The site gate (rule fleet.public-surfaces-stay-modern): the owner's site-audit, vendored in scripts/vendor/site-audit/, on the exact build CI deploys, served under the production path, and again on… |
| `scripts/sources.mjs` | `node scripts/sources.mjs --from <directory>` | What decoders the known projects have, and what became of each here: protocols/sources/inventory.json. |
| `scripts/surface-baseline.mjs` |  | The shrink-only baseline of the public-surface gates (rule fleet.public-surfaces-stay-modern): the failing checks a gate tolerates today, each with its reason and the issue that will fix it. |
| `scripts/surface-hook.mjs` | `node scripts/surface-hook.mjs pre-commit` | The surface gates on every commit and push, by hook (rule fleet.public-surfaces-stay-modern, item 6). |
| `scripts/told.mjs` | `node scripts/told.mjs [--dist dist]` | Whether a page of the reference says what its record holds (rule project.no-thin-page): every value of a station, a band, a tool, an operation, a radio, a receiver of symbols and an example, and what… |
| `scripts/touched.mjs` |  | Which modules a commit can break, so that before a commit scripts/proven.mjs asks those alone (rule project.proven-and-measured): a module whose source, test or benchmark is in the change, and one… |
| `scripts/ui-tested.mjs` | `node scripts/ui-tested.mjs <cov-x.ui.json>... [--json <file>]` | Every control, page, form and address parameter was used by a test in a real browser (rule project.every-control-tested). |
| `scripts/waveform.mjs` |  | A device burst drawn from its runs (ADR 0009): the carrier keyed on and off over time (OOK). |
| `scripts/ways.mjs` |  | The ways to work the radio's page without the mouse: what its address takes (server/address.json) and what its keys do (the table of src/app.js), as rows for the page of the API (scripts/pages.mjs)… |
| `scripts/zola.mjs` |  | Zola renders the site (ADR 0004): the page models the scripts derive are written as site/data/ and site/content/ (generated, never committed), and Zola, at the version .zola-version pins, renders… |

## Suites

The jobs are those of the next table; one that no job runs needs what CI has not.

| Command | Job of CI | What it proves |
| --- | --- | --- |
| `cargo test --manifest-path native/allocations/Cargo.toml --test plan` | rust | The converter over the regulator's own archive and over small invented tables, one fault each. |
| `cargo test --manifest-path native/core/Cargo.toml --test block` | rust | Which samples follow which. |
| `cargo test --manifest-path native/core/Cargo.toml --test even_row` | rust | The lines of a spectrum and the rows among them: the server finds what the page finds (test/even-row-cases.json). |
| `cargo test --manifest-path native/core/Cargo.toml --test follow` | rust | The band scan against the page's own (src/scanner.js), whose walk through 24 random bands is recorded in follow.jsonl, and by hand. |
| `cargo test --manifest-path native/core/Cargo.toml --test interference` | rust | Lines that look like interference: the server answers the cases the page answers (test/interference-cases.json). |
| `cargo test --manifest-path native/core/Cargo.toml --test pace` | rust | Whether a radio keeps time: one that delivers its samples faster than they last is told within a second. |
| `cargo test --manifest-path native/core/Cargo.toml --test proven` | rust | The core answers the cases of the proven definitions as they do (proofs/Cases.lean writes them, scripts/proven.mjs refuses a file that is not the newest). |
| `cargo test --manifest-path native/core/Cargo.toml --test pure` | rust | The core decides and does nothing else: no dependency, no clock, thread, file or network. |
| `cargo test --manifest-path native/core/Cargo.toml --test ring` | rust | What the ring keeps, what it lets go, and what a cut says of itself. |
| `cargo test --manifest-path native/core/Cargo.toml --test settle` | rust | How many samples are passed over after a retune, until those of the new frequency arrive. |
| `cargo test --manifest-path native/core/Cargo.toml --test sweep` | rust | The sweep of a wide range, what it records, and who has the radio. |
| `cargo test --manifest-path native/core/Cargo.toml --test watch` | rust | Signals over time, by hand: who comes, stays, goes, comes back, and who was only not looked at. |
| `cargo test --manifest-path native/json/Cargo.toml --test json` | rust | What a page and a wasm module hand each other, driven through the raw interface as the page drives it. |
| `cargo test --manifest-path native/knowledge/Cargo.toml --test contract` | rust | The knowledge engine over small trees of its own: what a record may say, what it has from its family, what the laws compute and refuse, and the order all of it stands in. |
| `cargo test --manifest-path native/profile/Cargo.toml --test carrier` | rust | Where a protocol's receiver works. |
| `cargo test --manifest-path native/profile/Cargo.toml --test choice` | rust | What a listener chose and what a request makes of it, as Rust and as the page asks it. |
| `cargo test --manifest-path native/profile/Cargo.toml --test profile` | rust | The registry and the resolver: what holds, what is refused and in what words. |
| `cargo test --manifest-path native/radio/Cargo.toml --test engine` | rust | The shared radio: on the simulated air for what it says, on a device made up here for how it fails. |
| `cargo test --manifest-path native/radio/Cargo.toml --test soapy` | rust | The binding against a library made up for it (soapy.c), called through the same C interface. |
| `cargo test --manifest-path native/radio/Cargo.toml --test source` | rust | The simulated air as a device, and queues that lose their oldest. |
| `cargo test --manifest-path native/radio/Cargo.toml --test tuning` | rust | What a request may set, on the shipped records. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test driver` | rust | The contract of a driver of one's own, through the request the page makes: what makes a record, what is refused, and the line and column that are named. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test profile` | rust | The shipped packages, one's own beside them, and the same answers through the interface of the page. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test protocol` | rust | The protocol decoder and encoder (native/rhai/protocol/) driven across the public JSON boundary `waveglass_rhai::call`, the way the page and the serialiser reach it. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test raster` | rust | How many channels a raster has (native/rhai/raster.rs), against the cases its proof carries (proofs/Waveglass/RasterCount.lean), and what a script is told of one that has too many. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test record` | rust | The rules of a protocol's record (native/rhai/record.rs), asked as the build, the server and the page ask them. |
| `cargo test --manifest-path native/rhai/Cargo.toml --test rules` | rust | The rules of a receive profile: the cases the page's module is held to as well (test/rule-cases.json). |
| `cargo test --manifest-path native/server/Cargo.toml --test crystals` | rust | The corrections of crystals this computer keeps: which device has which, and what a broken file comes to. |
| `cargo test --manifest-path native/server/Cargo.toml --test discovery` | rust | Discovery over real UDP on the loopback, and what the table refuses. |
| `cargo test --manifest-path native/server/Cargo.toml --test drivers` | rust | Drivers of one's own: the examples, what is refused, and the command line. |
| `cargo test --manifest-path native/server/Cargo.toml --test front` | rust | The server of many radios over real sockets, each radio a real process of the simulated one. |
| `cargo test --manifest-path native/server/Cargo.toml --test gate` | rust | The gate and its uplink over real sockets: what passes, what is refused, and what comes back by itself after either end was away. |
| `cargo test --manifest-path native/server/Cargo.toml --test gateway` | rust | The web server's way to other radios, over real sockets: what a bridge may answer besides the truth, and what a beacon can and cannot bring about. |
| `cargo test --manifest-path native/server/Cargo.toml --test guests` | rust | The guests of a radio: their file, and the program that keeps it. |
| `cargo test --manifest-path native/server/Cargo.toml --test hub` | rust | One source for many readers: started once, shared, ended after the last, and held up by nobody. |
| `cargo test --manifest-path native/server/Cargo.toml --test jobs` | rust | A radio's job: what may be saved, what happens to it (proofs/Waveglass/Jobs.lean, and test/job-states.json for the page), and the same over a real server with simulated radios in… |
| `cargo test --manifest-path native/server/Cargo.toml --test layers` | rust | The layers stay apart (rule project.layers-stay-apart): what each may stand on, read from the crates' manifests and the modules' own words. |
| `cargo test --manifest-path native/server/Cargo.toml --test log` | rust | Nobody reads the log: each program starts with the reading end of its output closed, and does its work. |
| `cargo test --manifest-path native/server/Cargo.toml --test mcp` | rust | The MCP server as an agent drives it: the program itself over stdio, against the simulated radio's server, and against a stand-in for the answers a healthy radio never gives. |
| `cargo test --manifest-path native/server/Cargo.toml --test modules` | rust | The module of a frequency: the server answers as the page does, and ranks as the proof says. |
| `cargo test --manifest-path native/server/Cargo.toml --test protocols` | rust | Protocols of one's own: read from their folders while the server runs, held to the rules of the shipped ones, and left out with a reason when they do not hold. |
| `cargo test --manifest-path native/server/Cargo.toml --test recorded_memory` | rust | What `waveglass read` holds in memory of a long file, and of a long pipe: a piece of it, never the whole. |
| `cargo test --manifest-path native/server/Cargo.toml --test registry` | rust | The radios' file: what is refused, what survives, and that two operators never overwrite each other unseen. |
| `cargo test --manifest-path native/server/Cargo.toml --test remote` | rust | The radio's side of a connection from anywhere, against a radio made of plain sockets, the real rendezvous and a WebRTC peer in the page's place. |
| `cargo test --manifest-path native/server/Cargo.toml --test rendezvous` | rust | The rendezvous over real sockets: who may wait, what a page finds, how a call goes there and back, and what bounds it. |
| `cargo test --manifest-path native/server/Cargo.toml --test rooms` | rust | The rooms of the gate, where two pages share a device: what they keep, for whom, and for how long. |
| `cargo test --manifest-path native/server/Cargo.toml --test scan` | rust | The job `scan` on a radio that moves: it answers a tuning like a real one, with a few frames of the old band still in its buffers, and carries the signals that stand in the band it is on. |
| `cargo test --manifest-path native/server/Cargo.toml --test supervisor` | rust | Radios as processes: switched on and off at any moment, killed, broken, two at one device, and none left over. |
| `cargo test --manifest-path native/server/Cargo.toml --test watch` | rust | The server's digest of a watched band, held to the cases the page's is held to. |
| `cargo test --manifest-path native/server/Cargo.toml --test web` | rust | `waveglass bridge` and `waveglass web` (web.rs, main.rs): the programs themselves, with the simulated radio. |
| `cargo test --manifest-path native/server/Cargo.toml --test worker` | rust | One radio behind its server's API: every answer, each refusal, and its end. |
| `cargo test --manifest-path native/server/Cargo.toml --test ws` | rust | The WebSocket on a real connection: the bytes a browser would send, and those nobody should. |
| `cargo test --manifest-path native/sigmf/Cargo.toml --test sigmf` | rust | A cut written and read again, what a stranger's tools make of it, and what is refused. |
| `cargo test --manifest-path native/survey/Cargo.toml --test survey` | rust | The four questions over frames made by hand: what they tell, what they refuse, and that the tools and the command line are the same list. |
| `cargo test --manifest-path native/Cargo.toml --test aside` | rust | The queue beside the radio, and the two that use it off the simulated air. |
| `cargo test --manifest-path native/Cargo.toml --test blocks` | rust | What the receiver of devices makes of a stream with gaps, the same here and as wasm (test/blocks.test.mjs): `BLOCKS_WRITE=1 cargo test --test blocks` writes what it says here. |
| `cargo test --manifest-path native/Cargo.toml --test carrier` | rust | Where a protocol's receiver works: the rule against algoglyph's own receiver of aircraft, and the simulated aircraft, sent and listed at every rate a radio of ours offers. |
| `cargo test --manifest-path native/Cargo.toml --test proven` | rust | Rust answers the cases of the proven definitions as they do (proofs/Cases.lean writes them, scripts/proven.mjs refuses a file that is not the newest). |
| `cargo test --manifest-path native/Cargo.toml --test receiver` | rust | The receiver on the simulated radio: every mode, the wire's forms, and what it refuses. |
| `cargo test --manifest-path native/Cargo.toml --test recording` | rust | A recording from a file (native/recording.rs): what a Flipper and the programs of a receiver write. |
| `cargo test --manifest-path native/Cargo.toml --test recording_memory` | rust | What reading a recording holds in memory (native/recording.rs): no more for a long file than for a short one. |
| `cargo test --manifest-path native/Cargo.toml --test replay` | rust | What a radio's channel kept says, saved and opened again, what the band said while it was on the air. |
| `cargo test --manifest-path native/Cargo.toml --test sim` | rust | The simulated radio against the Python one it replaced, and against what it says of itself. |
| `cargo test --manifest-path native/Cargo.toml --test spectrum` | rust | The spectrum of a frame, against a transform written out from its definition. |
| `cargo test --manifest-path native/Cargo.toml --test stations` | rust | The stations heard and the scout, on readings given by hand and on the simulated radio. |
| `cargo test --manifest-path native/Cargo.toml --test voice` | rust | What a voice receiver decides beside demodulating, on carriers made by algoglyph: the squelch, the following of a carrier, the tone, and a profile's rules in their place. |
| `cargo test --manifest-path native/waves/Cargo.toml --test waves` | rust | A wave measured against what the books say of it. |
| `node test/activity.test.mjs` | build, test | src/activity.js: who transmitted, where and for how long, read from frames by a clock the test holds. |
| `node --test test/add-radio.test.mjs` | test | "Add a radio": the types derived from their records (src/gear/types.js), the reader's own drivers (src/gear/own.js) and the view of both (src/gear/add.js) over the page's own HTML in jsdom, every… |
| `node --test test/address.test.mjs` | test | Radios by their address (src/address.js): what an address means, the list of those kept, and what is said when one does not answer. |
| `node --test test/aircraft-recording.test.mjs` | build | Aircraft through the page's own receiver, at the centre and the rate the page itself picks: a click on ADS-B, a dial at 1090 and a link, at every rate of every radio there is a record for. |
| `node test/aircraft.cjs` | radios | The ADS-B band on a radio of every sample rate ours offer, in a real browser: a click on the band puts the centre where aircraft are read, and every simulated aircraft is listed. |
| `node --test test/aircraft.test.mjs` | test | What the page says of aircraft (src/aircraft.js): who is still there, and why there are none. |
| `node --test test/allocations.test.mjs` | test | The frequency plan in the page (src/allocations.js), over the regulator's plan and a small one. |
| `node --test test/arrived.test.mjs` | test | The parts of the receiver are shown once the last of them is in the page. |
| `node --test test/audio.test.mjs` | test | The player (src/audio.js) with an AudioContext made up here: the ring of its AudioWorklet, run from the very text the page hands over, the buffers it schedules where there is no AudioWorklet, and the… |
| `node --test test/auto-gain.test.mjs` | test | The search for a gain (src/auto-gain.js), on radios that are not there. |
| `node --test test/auto-receiver.test.mjs` | build, test | When the receiver follows the frequency (src/auto-receiver.js), over the shipped profiles and modules. |
| `node --test test/band-editor.test.mjs` | build, test | The editor of modules (src/band-editor.js) over the page's own HTML in jsdom, with the interpreter the page runs: every line and branch. |
| `node --test test/band-gain.test.mjs` | test | The gain of a band (src/band-gain.js) over the repository's bands and drivers. |
| `node --test test/band-list.test.mjs` | test | The list of bands (src/band-list.js), over the bands of the repository and over invented ones. |
| `node --test test/band-path.test.mjs` | build, test | The way from the frequency to the view (src/band-path.js): its words, and its steps in a page. |
| `node --test test/band-view.test.mjs` | build, test | The view of a band (src/band-view.js): which panels stand open, what is remembered and what is painted, with panels that only say what they were asked. |
| `node test/bands.test.mjs` | build, test | The bands: the interpreter, the contract and the conventions (src/bands.js), and the build that writes server/bands.json (scripts/bands.mjs), which must refuse a script that breaks any of them. |
| `node --test test/blocks.test.mjs` | test | The receiver of devices as wasm makes of a stream with gaps exactly what it makes in Rust: the same whole-number samples, and the report native/tests/blocks.rs wrote. |
| `node test/board.test.mjs` | build, test | The page's blackboard (src/board.js): what it keeps, what it refuses, what it survives, and that nothing else in the page keeps state beside it. |
| `node --test test/bridge-rows.test.mjs` | test | The radios behind a server (src/bridges.js): the rows it tells the list of devices, the choice in the address, and when the page asks a radio anew. |
| `node test/bridges.cjs` | radios | Radio bridges in a real browser: a web server without a radio, two bridges beside it, and the page's list of radios (src/bridges.js). |
| `node --test test/browser-coverage.test.mjs` | pages | The recorder of the browser suites (test/browser-coverage.cjs) beside a page of its own making. |
| `node --test test/budget.test.mjs` | build | The time limits of one call are the ones proofs/Waveglass/Budget.lean reasons about. |
| `node --test test/captures.test.mjs` | build | The measurement of recordings (scripts/captures.mjs), on recordings made here from the records' own examples: the real ones have no licence and are on nobody's build machine. |
| `node --test test/cards.test.mjs` | test | The cards beside the dial (src/cards/) in jsdom: what each says in every state a band can be in. |
| `node --test test/carrier.test.mjs` | test | Where a band is opened so that the devices that send in it are read (src/carrier.js), over the repository's bands, protocol records and drivers. |
| `node --test test/clip.test.mjs` | test | The recorder's controls (src/clip.js), over elements a test can press. |
| `node --test test/confusion.test.mjs` | test | The confusion check (scripts/confusion.mjs), on recordings made here from the records' own examples: the real ones have no licence and are on nobody's build machine. |
| `node --test test/connections.test.mjs` | test | What counts as one connection too many (test/connections.cjs). |
| `node test/coverage-gate.test.mjs` | pages | The coverage gate refuses what it must (rule project.new-code-tested): it is proven against the change it must refuse, not only run on the one it passes. |
| `node --test test/crystal.test.mjs` | build, test | The correction of a crystal on the page (src/crystal.js): its arithmetic against proofs/Waveglass/Crystal.lean, and its field over the page's own HTML in jsdom. |
| `node --test test/cushion.test.mjs` | test | How much audio the player keeps in hand (src/cushion.js). |
| `node --test test/demo.test.mjs` | test | The radio in the page (src/demo.js): its spectrum, its peaks, what it takes and what it puts on the air. |
| `node --test test/device-panel.test.mjs` | test | The panel of a device (src/device-panel.js) in jsdom: every part, with a value, without one, and with a new one. |
| `node --test test/devices-panel.test.mjs` | test | The panel of devices heard (src/panels/devices.js) in jsdom: its rows, their order, and what it says where there are none. |
| `node test/devices.cjs` | demo | Devices nobody has heard of, in a real browser (test/fake-devices.js): the page lists them, connects them by their type, draws the controls they describe and sets them, by the pointer and by keys, on… |
| `node test/devices.test.mjs` | test | The gate of rule project.devices-are-data refuses what it must. |
| `node test/done.test.mjs` | pages | The done gate (scripts/done.mjs) on recorded answers: every exit it can give, each from the reading that causes it, and the file run as Majordomus runs it. |
| `node --test test/dsp.test.mjs` | test | algoglyph's DSP in the page (src/dsp.js): the real wasm, its receivers against its transmitters, and the Worker's program run here from the very text the page starts it with. |
| `node test/e2e.cjs` | sim, demo, verify | End-to-end test of waveglass in a real browser (Chrome via playwright-core). |
| `node --test test/early.test.mjs` | test | What runs before the first paint: the folded pane and the room for the FM view (src/rail-early.js) and the demo's banner (src/banner-early.js), over jsdom. |
| `node test/entities.cjs` | entities-1, entities-2, verify, verify-entities | End-to-end test of the entity pages (rule project.every-entity-has-a-page) in a real browser (Chrome via playwright-core), against the static site scripts/build.mjs writes. |
| `node test/entities.test.mjs` | test | The entity pages (rule project.every-entity-has-a-page): the routes yield exactly one page per entity of each source, the build wrote exactly those pages, and every internal link and anchor of every… |
| `node --test test/entity-parts.test.mjs` | test | The parts of test/entities.cjs (test/entity-parts.cjs) together are the whole: every route, lab and step is one part's, on the site as it is built, the parts are about even, and CI runs each of them,… |
| `node --test test/entity.test.mjs` | test | What a page of the site mounts (src/entity.js) in jsdom: its charts, its table, the search, the address, the notice of a newer build, and the figures of the guides over the repository's own facts and… |
| `node test/even-row.test.mjs` | test | src/even-row.js: the lines of a spectrum and the rows among them, by itself: no station, no dial. |
| `node test/examples.cjs` | entities-2 | The examples a contributor starts from (examples/bands, examples/panels, examples/cards): each is dropped into its folder in a copy of this repository, the page is built there as CI builds it, and a… |
| `node test/existence.test.mjs` | test | The existence gate refuses what it must (rule project.landing-is-derived): proven on fixture trees broken one way at a time, not only run on the tree it passes. |
| `node --test test/explorer.test.mjs` | test | The page of the API (src/explorer.js) in jsdom, with a stand-in for Swagger UI, whose own work the browser steps of test/site.cjs look at. |
| `node --test test/face.test.mjs` | test | The screen and the buttons of whichever device is open (src/gear/face.js). |
| `node --test test/families.test.mjs` | test | The papers of families (scripts/families.mjs) and the check against copies (scripts/copies.mjs), rule project.articles-are-papers: who is treated where, what is refused, and how close two articles… |
| `node --test test/flac.test.mjs` | test | FLAC (src/flac.js), read back by a decoder of its own. |
| `node test/flipper-real.cjs` | none | The page and a real Flipper Zero on this Mac's USB, through Chrome's own Web Serial: what the model of test/fake-flipper.js cannot show. |
| `node test/flipper-ui.cjs` | sim, verify | Run against the built site before deployment and against Pages afterwards. |
| `node --test test/flipper.test.mjs` | test | A Flipper Zero in the page (src/flipper/): its messages, its session, what may go on the air, and the pane. |
| `node --test test/floor.test.mjs` | test | The noise floor of a frame along its band (src/floor.js). |
| `node --test test/formula.test.mjs` | test | The formulas of the knowledge base as mathematics (scripts/formula.mjs): every one a record or a law writes can be drawn, and what stands under, over and upright is what was meant. |
| `node --test test/found.test.mjs` | test | The panel Found (src/panels/found.js) in jsdom, over the engine it ships with. |
| `node test/front-end.test.mjs` | build | The front end the demo and the WebUSB radio state (src/demo.js LIMITS) is the HackRF's record, and the words of a frame's gains name no radio. |
| `node --test test/gains.test.mjs` | test | The gain stages and switches of a radio as a form and in the page's address (src/front-end.js), over jsdom; the settings of any device drawn from their descriptors too (src/gear/params.js). |
| `node test/gate-deploy.test.mjs` | test | The gate's deploy (scripts/gate-deploy.sh) against a git folder in place of the provider: what is pushed, that a second push stands on the first, and that a gate which answers from another commit is… |
| `node --test test/gear.test.mjs` | test | The devices of the page (src/gear/): what the store allows, how a setting is held, the picture every surface reads, and the devices on this computer. |
| `node --test test/graph-figure.test.mjs` | test | The figure around a node graph (src/graph-figure.js) in jsdom, over a drawing the test holds: what of the data is drawn for the controls, the address, and what a reader is told when a library does… |
| `node --test test/graph.test.mjs` | test | The node graphs (src/graph.js) over the real Cytoscape and the real ELK, without a canvas: what is laid out, drawn, said and moved, by mouse, wheel, fingers and keys. |
| `node test/guest.cjs` | test | A guest's link in a real browser, from the command that prints it to the radio that lets it in and out: the built page, a simulated radio, `waveglass rendezvous`, `waveglass remote` and `waveglass… |
| `node --test test/hush.test.mjs` | test | The silence between two stations (src/hush.js): a radio modelled with what its buffers still hold, heard through it. |
| `node test/i18n.test.mjs` | test | The site in Czech (ADR 0004, scripts/i18n.mjs): what a message is, how a page's words are put in another language and its names, code and quotes left alone, and the build's refusal of a missing or an… |
| `node test/interference.test.mjs` | test | src/interference.js: which lines look like interference, off spectra drawn here: 1024 bins of noise as the server's display has it (the most of 16 transform bins, 8 averages), and lines, voices and… |
| `node --test test/job-form.test.mjs` | test | The form of a radio's job (src/job-form.js) in jsdom, over the example server of the set-up view: what it draws, what it sends, and where a refusal stands. |
| `node --test test/job-model.test.mjs` | test | What the form of a radio's job is made of (src/job-model.js), over the drivers, receivers and kinds this repository ships. |
| `node --test test/job-view.test.mjs` | test | The job of the radio the page shows (src/job-view.js) in jsdom, over the page's own markup: who sees what, the form with the admin key, and what a job that decodes has read. |
| `node --test test/keep-up.test.mjs` | test | A page that draws slower than its radio sends (src/keep-up.js). |
| `node --test test/knowledge.test.mjs` | test | The pages of the knowledge base (scripts/knowledge.mjs): its texts, its quantities, where the radio opens a signal, and what a record's page says. |
| `node --test test/labs.test.mjs` | test | The labs of the articles (src/labs/): each task is solved by its own answer and by nothing the lab opens with, and what a lab computes is what the article's equations say. |
| `node test/landing.cjs` | test, verify | End-to-end test of the landing (site/templates/index.html, rendered into dist/index.html) in a real browser (Chrome via playwright-core), against the static site. |
| `node --test test/landing.test.mjs` | test | The landing's script (src/landing.js) in jsdom: the live band over the demo's own simulator, the matrix from its data, and the address that carries both. |
| `node test/links.test.mjs` | pages | scripts/links.mjs on recorded answers: every verdict, each from the answers that cause it. |
| `node --test test/listening-again.test.mjs` | build, test | What becomes of a listener's sound when somebody else retunes the shared radio (src/listening-again.js), and the part of src/app.js that carries it out, with a player and a page made up here. |
| `node test/lockfiles.test.mjs` | build | Every package this public repository installs resolves from a public registry. |
| `node test/many.cjs` | radios | One server, many radios, in a real browser: the Rust server (native/server/front.rs) starts a process for each simulated radio, the page lists them, two readers hear different ones, and an operator… |
| `node --test test/map.test.mjs` | test | The "map" panel places on a real map the aircraft the decoder already placed, and loads its map library only when opened. |
| `node --test test/memories.test.mjs` | test | The stations kept in this browser (src/memories.js) over jsdom's storage. |
| `node --test test/modulations.test.mjs` | build, test | The menu of every modulation (src/modulations.js) and the snapshot it is drawn from (scripts/modulations.mjs). |
| `node --test test/module-example.test.mjs` | build | The examples of ADR 0029 do what they say: the module of one's own holds the contract and is found by its frequency before the plan's own band, and the program reads a server's answers. |
| `node --test test/modules.test.mjs` | build, test | The module of a frequency (src/modules.js), over the bands of the repository and over invented ones. |
| `node --test test/names.test.mjs` | build | Every name a browser suite uses is defined: a step that calls what nobody defines fails only in a browser, and leaves the page as it was for the steps after it. |
| `node --test test/no-radio.test.mjs` | build | No test opens a radio (test/no-radio.cjs, native/radio/tests/no_radio/mod.rs): the lock holds what it says, and every file of the tests that can start the server's program, a worker or a driver goes… |
| `node --test test/offer.test.mjs` | build, test | What a link asked of a radio far away and the card that says it (src/offer.js), every line and branch, over the page's own HTML in jsdom. |
| `node --test test/og.test.mjs` | test | How the build draws its cards (scripts/og.mjs): a few at a time, each once, a refusal by its page's name, nothing half drawn kept, and only after everything else that can refuse the build has passed. |
| `node --test test/one-build.test.mjs` | build | One build of a checkout at a time (scripts/one-build.mjs), every line and branch. |
| `node --test test/order.test.mjs` | test | The orders of a list of stations (src/order.js): by name first, the same every time, and still. |
| `node --test test/own-page.test.mjs` | pages | A page of its own for a step of a browser suite (test/own-page.cjs), beside a browser of the test's own making; what a console error says of its request, and the answer every suite gives for the… |
| `node --test test/page-start.test.mjs` | test | The built page itself, started without a browser (jsdom): what a key pressed while it opens its radio does, and what another radio chosen in a pause leaves to look back at. |
| `node --test test/pan.test.mjs` | test | Moving along the band (src/pan.js). |
| `node --test test/panels.test.mjs` | test | The panels of a band's view (src/panels/) in jsdom, over a band the test holds: what each says, what it draws and what a click does. |
| `node --test test/papers.test.mjs` | test | The articles that are papers (scripts/papers.mjs, rule project.articles-are-papers): their mathematics, literature and labs, and the list of those still to be written, which only shrinks. |
| `node --test test/parts.test.mjs` | test | The parts the page loads beside itself: the production check in ci.yml fetches those its pattern finds in the published page, so a part of another kind would be missed in silence. |
| `node --test test/patience.test.mjs` | test | How the page waits for a radio it cannot reach now (src/patience.js). |
| `node test/plates.test.mjs` | test | scripts/plates.mjs derives the DSP chain's algoglyph plates and checks them: proven here against catalogues made for the purpose, a fake fetch, and a scratch copy of the repository. |
| `node --test test/profile-editor.test.mjs` | test | The dialog of receivers of one's own (src/profile-editor.js) over the page's own HTML in jsdom, every line and branch. |
| `node test/profiles.cjs` | test | A receiver nobody knew when waveglass was built, put in while it runs, in a real browser: on a server, where the page, HTTP, MCP and WebMCP must tell one story, and in the public page alone, where… |
| `node test/profiles.test.mjs` | build, test | node test/profiles.test.mjs: the receive profiles outside a browser: what the packages of this tree say, what the page's own registry (src/profiles.js over profile.wasm and rhai.wasm) makes of them… |
| `node test/protocols.test.mjs` | build | The device protocols (ADR 0009). |
| `node test/proven.test.mjs` | test | The gate of project.proven-and-measured refuses what it must. |
| `node --test test/pulse.test.mjs` | test | The band's pulse (src/pulse.js) on a canvas that writes down its bars. |
| `node --test test/quotes.test.mjs` | test | The check of quotations against their sources (scripts/quotes.mjs), over documents of its own: nothing is fetched. |
| `node --test test/radio-key.test.mjs` | build | `just key` prints the owner's key from the Keychain. |
| `node test/radios.cjs` | test, verify | The radio selector and the board in a real browser: a page of a public https site, a radio on this computer's own network, and the way from one to the other (src/radios.js, address.js, board.js). |
| `node --test test/radios.test.mjs` | test | The selector against the application's own DOM. |
| `node --test test/rail.test.mjs` | test | The rail and its panes (src/rail.js) over the page's own HTML in jsdom, wide and on a phone. |
| `node --test test/ramp.test.mjs` | test | The colours of the waterfall (src/ramp.js). |
| `node --test test/ranking.test.mjs` | test | The measurement of the ranking (scripts/ranking.mjs) on recordings made here: the real ones are not in this repository. |
| `node --test test/readings.test.mjs` | test | The readings of CI's parts (scripts/readings.mjs) against what they must refuse, and the shape of .github/workflows/ci.yml: one build, tested by every part, judged whole, then published. |
| `node --test test/real-radio.test.mjs` | build | The suite for a real radio (test/real-radio.mjs) on a radio made here: a band of carriers behind the program's API, whose air, clock, squelch and manners each test sets. |
| `node --test test/recorder.test.mjs` | test | What a recording is written as (src/recorder.js). |
| `node --test test/recording.test.mjs` | test | The reading of a file under the devices heard (src/recording.js) in jsdom, over the receiver the page ships with. |
| `node test/release-notes.test.mjs` | test | The release notes say what the registry says and nothing more. |
| `node test/release.test.mjs` | test | The release script (scripts/release.mjs), replayed: what it publishes, what it keeps, what it refuses, and the record it writes from the archive a reader downloads. |
| `node --test test/remote-keys.test.mjs` | test | Which key for a radio over the internet the page keeps (src/remote-keys.js): a new one only once the radio confirmed it, and never the answer to an older question. |
| `node --test test/remote-open.test.mjs` | test | How a call to a radio over the internet comes to stand (src/remote.js), with a connection played here: the browser may open the channel, or find every way there is, before the page is told that its… |
| `node test/remote.cjs` | test | A radio behind NAT in a real browser: the static page as GitHub Pages serves it, a rendezvous behind its public gate and uplink (native/server/gate.rs, built by scripts/native.sh), a simulated radio… |
| `node --test test/remote.test.mjs` | test | A radio over the internet (src/remote.js) with a rendezvous, a radio and a browser's WebRTC made up here: no server is asked and no network is used. |
| `node --test test/request.test.mjs` | test | The browser suites judge this tree's own build (test/request.cjs). |
| `node --test test/room.test.mjs` | test | Devices shown on another computer (src/gear/room.js), through a gate made of a few lines here; the real one is held to it by native/server/tests/rooms.rs and test/share.cjs. |
| `node --test test/rows.test.mjs` | test | How many rows of the waterfall a frame fills (src/rows.js). |
| `node --test test/rules.test.mjs` | test | The rules of a receive profile as the page asks them, of the module scripts/native.sh builds: the cases native/rhai/tests/rules.rs holds the library to, and the proven ones. |
| `node test/rust.test.mjs` | build | node test/rust.test.mjs: the facts the site takes from the server's Rust source (scripts/rust.mjs). |
| `node --test test/scan-view.test.mjs` | test | A radio that scans, on the page (src/scan-view.js), in jsdom: over the panel Found and the engine it ships with. |
| `node test/scanner.test.mjs` | build, test | The scan (src/scanner.js) without a page: a band, readings of it, and a clock the test moves. |
| `node test/serve.test.mjs` | build | node test/serve.test.mjs: the static server of the browser tests (scripts/serve.mjs). |
| `node --test test/served-page.test.mjs` | pages | What a browser suite's own server answers (test/served-page.cjs), read without a browser: the data it puts into the page parses, and the parts the page asks for are there. |
| `node --test test/setup-model.test.mjs` | test | What the set-up view decides about radios (src/setup-model.js). |
| `node --test test/setup.test.mjs` | test | The set-up view (src/setup.js) over the page's own HTML in jsdom, and its example server (src/setup-demo.js), every line and branch. |
| `node test/share.cjs` | radios | Devices shared between two people, in the built page: the owner's browser has the modelled Flipper of test/fake-flipper.js on Web Serial and an invented device with a screen on USB, beside it a… |
| `node --test test/share.test.mjs` | test | The two sides of a shared device as the page shows them (src/gear/share.js), over the real room, store and face, with a gate of a few lines. |
| `node --test test/signals.test.mjs` | test | The signals in view (src/signals.js): the level of a channel, and its rows in jsdom, kept in place while frames come. |
| `node test/site.cjs` | entities-1 | The owner's site bar in a real browser (Chrome via playwright-core), against dist/ served the way GitHub Pages serves it: under the site's own path (package.json homepage, /waveglass/), with 404.html… |
| `node --test test/sound-delay.test.mjs` | build, test | How far the sound runs behind, as the listener chooses (src/sound-delay.js), every line and branch, over the page's own HTML in jsdom. |
| `node --test test/sources.test.mjs` | build | The list of the decoders other projects have (scripts/sources.mjs): the upstreams here are small repositories made for the test, so nothing of theirs is kept in this one and no network is needed. |
| `node test/static-waveform.test.mjs` | demo | The static burst on a device's entity page (scripts/pages.mjs + site/templates/components.html + styles/app.css + src/entity.js): every OOK protocol draws its own waveform from example.runs at build… |
| `node test/stations.test.mjs` | test | src/stations.js: the one reading of the air every part of the page shows, with no DOM and a clock the test holds. |
| `node --test test/steady.test.mjs` | test | A signal at the edge of hearing (src/steady.js). |
| `node test/supply.test.mjs` | test | The air of the browser step about interference (test/supply.cjs), drawn by the page's own simulator (src/demo.js) and judged by the page's own rule at each of the step's tunings, without a browser. |
| `node --test test/surface-gates.test.mjs` | pages | The surface gates refuse what they must (rule fleet.public-surfaces-stay-modern): the baseline refuses an unlisted failure, a stale entry and a grown baseline; the site gate judges what the audit… |
| `node --test test/survey.test.mjs` | test | The page's way to the memory of the radio (src/survey.js), over the wasm it ships. |
| `node --test test/symbols.test.mjs` | test | The receiver of symbols held to what the site says of it: the message on the page of each mode against the real station and the real receiver (the wasm of src/dsp.js), and each figure of… |
| `node --test test/tables.test.mjs` | test | The papers on QAM and on APSK held to the receiver of symbols itself (the wasm of src/dsp.js): each figure they give as measured is measured again beside the sentence that gives it, and each formula… |
| `node --test test/taken.test.mjs` | build, test | The card for a radio that works for its job (src/taken.js), every line and branch, over the page's own HTML in jsdom. |
| `node --test test/theme.test.mjs` | test | The dark mode of every page (src/theme.js) over jsdom, with Alpine's store as Alpine gives it. |
| `node --test test/tips.test.mjs` | test | The tips (src/tips.js) over jsdom, which lays nothing out: the sizes are the test's, and so is the clock. |
| `node test/told.test.mjs` | test | The pages of the reference say what their records hold (rule project.no-thin-page): the gate over the built site, and what it must refuse: a value that is missing, another one, a field nobody decided… |
| `node --test test/tree.test.mjs` | build, test | The tree and its protocol (src/tree.js, src/tree.d.ts), and the bands in it (src/band-tree.js): over the examples of docs/tree.md, over random paths and over every band there is. |
| `node --test test/tuner.test.mjs` | test | The tuning bar (src/tuner.js) over jsdom: the presets, the scan's button and words, and what each asks of the page. |
| `node --test test/turns.test.mjs` | test | The papers on phase keying by steps and on tables that turn, held to the receiver of symbols itself (the wasm of src/dsp.js): each figure they give as measured is measured again beside the sentence… |
| `node --test test/typed.test.mjs` | build, test | The numbers a person types and a link carries (src/typed.js), against the cases of proofs/Waveglass/Typed.lean. |
| `node --test test/ui-tested.test.mjs` | pages | The gate of project.every-control-tested against what it must refuse. |
| `node test/ui.cjs` | pages | Every page of the site opens, and every control of every kind of page is used as a reader uses it (rule project.every-control-tested): a link arrives where it says, anything else changes the page,… |
| `node --test test/unheard.test.mjs` | test | What runs a receiver nobody hears (src/unheard.js), over sources the test holds. |
| `node test/usb-rest.test.mjs` | test | node test/usb-rest.test.mjs: the page's own radio on USB (src/usb.js) outside a browser, on the model of a HackRF (test/fake-hackrf.js): tunes are taken one after another, and nothing is made of… |
| `node --test test/usb.test.mjs` | test | A HackRF over WebUSB (src/usb.js) against the model of one the browser test uses (test/fake-hackrf.js): no real device is opened. |
| `node --test test/voice-bands.test.mjs` | build | Every band where a voice can be tuned in is heard. |
| `node --test test/watch.test.mjs` | test | The page's digest of a watched band (src/watch.js) answers as the server's does (native/server/tests/watch.rs reads the same cases). |
| `node --test test/waterfall.test.mjs` | test | The waterfall's pixels (src/waterfall.js) on a canvas that keeps what it was asked to draw. |
| `node --test test/wave.test.mjs` | test | The drawing of a wave (src/wave.js), over every record of the knowledge base and the page's own wasm. |
| `node test/waveform.test.mjs` | build | The burst waveform (scripts/waveform.mjs): the OOK step line a record draws from its own example.runs. |
| `node --test test/webmcp.test.mjs` | build, test | The page as an MCP server for an agent in its browser (src/webmcp.js), with the tools of server/mcp.json. |
| `node --test test/words.test.mjs` | test | What a page says while it runs (src/i18n.js): messages with their values, plural forms, and a server's English heard in the reader's language. |

## Jobs of CI

| Workflow | Job | Name | Waits for |
| --- | --- | --- | --- |
| `ci.yml` | `rust` | Rust tests, coverage, costs |  |
| `ci.yml` | `build` | Receiver, page (one build) |  |
| `ci.yml` | `test` | Unit, gates, browser (remote radio, selector, landing) | build |
| `ci.yml` | `sim` | Browser (simulated server) | build |
| `ci.yml` | `demo` | Browser (static demo, devices) | build |
| `ci.yml` | `radios` | Browser (bridges, many radios, aircraft) | build |
| `ci.yml` | `entities-1` | Browser (entity pages 1 of 2, site bar) | build |
| `ci.yml` | `entities-2` | Browser (entity pages 2 of 2) | build |
| `ci.yml` | `pages` | Browser (every page, site audit) | build |
| `ci.yml` | `coverage` | Changed lines ran under tests | rust, build, test, sim, demo, radios, entities-1, entities-2, pages |
| `ci.yml` | `deploy` | Deploy Pages | rust, build, test, sim, demo, radios, entities-1, entities-2, pages, coverage |
| `ci.yml` | `verify` | Verify production | deploy |
| `ci.yml` | `verify-entities` | Verify production (entity pages 2 of 2) | deploy |
| `frequency-plan.yml` | `news` | Is the plan still what the regulator says? |  |
| `gate.yml` | `deploy` | Deploy the gate |  |
| `gate.yml` | `check` | A visitor gets the radio | deploy |
| `quotes.yml` | `quotes` | Do the sources still say it? |  |

<!-- reference:end -->

## Variables between the parts

The server sets these for the programs it starts, a service manager for the server, and CI for a build. Nobody
needs to set them by hand.

| Variable | Set by | What it is |
| --- | --- | --- |
| `STATE_DIRECTORY` | systemd (`StateDirectory=`) | the folder of `--state` when neither that option nor its variable is set |
| `WAVEGLASS_ROOT` | the server, the tests | the installation, where `drivers/`, `server/` and `dist/` are; without it, the folder the program stands in |
| `WAVEGLASS_WORKER_SECRET` | the server | what each request to a radio's process carries, new at each start |
| `WAVEGLASS_DRIVER_RECORD` | the server | the record of that radio's driver, whole |
| `WAVEGLASS_PROFILES`, `WAVEGLASS_AUTHORITY` | `serve`, for each radio's process | the folder of your own receivers, and the name of whose they are; a `bridge` has the shipped receivers alone unless you set them |
| `WAVEGLASS_PROTOCOLS` | `serve` and `bridge` | the folder of your own device protocols, under that of `--state` |
| `WAVEGLASS_CRYSTALS` | `serve` and `bridge` | the folder that keeps the correction of each radio's crystal, by its serial number, under that of `--state` |
| `WAVEGLASS_REVISION` | CI | the commit: `scripts/build.mjs` puts it in the page, the gate has it from its build, and a radio says it where no file `REVISION` lies beside the program |

## Variables of builds, gates and tests

| Variable | Read by | What it does |
| --- | --- | --- |
| `SURFACE_BASE`, `COVERAGE_BASE`, `EXISTENCE_BASE` | the gates in `scripts/` | the commit a change is measured from; without one, where the branch left `origin/main` |
| `SURFACE_STAGE`, `SURFACE_FROM` | `scripts/markdown.mjs`, `scripts/proven.mjs` | the hook that runs the gate, and before a commit what it is measured from; set by `scripts/surface-hook.mjs` |
| `PROVEN_NAMES` | `scripts/proven.mjs` | `1` names what a run before a commit left to the push and CI |
| `PROVEN_JOBS` | `scripts/proven.mjs` | how many tests run side by side, where it is not the free cores |
| `COVERAGE_ROOT` | `scripts/coverage.mjs` | another repository to judge |
| `WAVEGLASS_DENYLIST` | `scripts/leak-scan.sh`, `scripts/site-audit.mjs` | a file of words that must never be published, kept outside the repository |
| `WAVEGLASS_LIVE_URL` | `scripts/done.mjs` | a receiver that must serve the commit too |
| `WAVEGLASS_I18N_MISSING` | `scripts/build.mjs` | a file that gets every text with no Czech, for a translator |
| `ALGOGLYPH_BASE` | `scripts/plates.mjs`, `scripts/modulations.mjs` | the algoglyph site they read |
| `RTL_433_TESTS` | `scripts/confusion.mjs` | a checkout of rtl_433's recordings; without it nothing is checked, and it says so |
| `GATE_APP`, `GATE_REMOTE`, `GATE_URL`, `GATE_TRIES`, `GATE_WAIT`, `GIGALIXIR_EMAIL`, `GIGALIXIR_API_KEY` | `scripts/gate-deploy.sh` | where the gate is put, how long its answer is waited for, and the credential |
| `GATE_REPOSITORY`, `GITHUB_OUTPUT` | `scripts/gate-due.sh` | the repository whose commits are judged, where it is another one, and the file that gets the answer; it reads `GATE_URL` and `GATE_WAIT` too |
| `CHROME` | the browser suites | the browser, where it is not `/usr/bin/google-chrome` |
| `WG_COVERAGE` | the browser suites | a file for which lines of `src/` ran |
| `WG_WAIT_MS` | `test/e2e.cjs` | a shorter wait for an element that is missing, while a change is in work |
| `MIN_FREE_GIB` | the browser suites | the disk space, GiB, they need free before they start |
| `WAVEGLASS_REAL_RADIO` | the suites for real hardware | `yes` lets them open a device; no other suite can |
| `XDG_STATE_HOME` | `test/real-radio.mjs` | the folder for its notes of tunings that were not put back, where it is not `~/.local/state` |
| `WAVEGLASS_PROGRAM` | `test/profiles.cjs` | the program to test, where it is not `server/native/waveglass` |
| `WAVEGLASS_MODES1` | `test/aircraft-recording.test.mjs` | a recording of aircraft; without it the suite says that it did not run |
| `WAVEGLASS_TURNSERVER` | `native/server/tests/remote.rs` | the TURN server it starts, where it is not `turnserver` |
| `GEAR_SEED` | `test/gear.test.mjs` | the seed of a run that failed, to repeat it |
| `SAY` | `test/labs.test.mjs` | set to anything, it prints how far the FFT in single precision is off, for the figures of the article |
| `BLOCKS_WRITE`, `WAVEGLASS_WRITE` | `native/tests/blocks.rs`, `native/survey/tests/survey.rs` | write what the test expects instead of comparing it |
