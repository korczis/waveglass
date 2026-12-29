---
title: The hardware: connecting a HackRF
description: How to put a HackRF or an RTL-SDR behind waveglass: the packages, the systemd unit and its settings, HTTPS for the audio, the front end's gains and the sample rate, and the WebUSB path with no server.
---

## What you need

A HackRF One or an RTL-SDR dongle, on a machine that will be the radio host. These two have run on the
hardware. Another device SoapySDR has a module for needs a record or a short script of its own
([how](file:README.md)) and is only expected to work. The server is one program; it needs SoapySDR and the
device's module (on Debian or Ubuntu: `libsoapysdr0.8` and `soapysdr-module-hackrf` or
`soapysdr-module-rtlsdr`). The build needs Rust with the `wasm32-unknown-unknown` target, and Node 22 or later
with Yarn and Zola (the version in [.zola-version](file:.zola-version)), for the page. Where the host sits
among the browsers, scripts and agents is [the topology guide](guide:topology).

<!-- spec:run -->

## As a service: the unit and its settings

[deploy/waveglass.service](file:deploy/waveglass.service) runs `waveglass bridge`, one radio with its page,
under systemd as the unprivileged user `{{service_user}}` in the group `{{service_group}}`, the group that may
open the radio's USB device, with the system's files read-only to it (`ProtectSystem=strict`) and no new
privileges. Settings that belong to one station (the addresses to listen on, a token, the station's name) live
outside the repository, in `{{env_file}}`, which the unit reads if it exists. `--device` takes SoapySDR's own
device arguments, and the `driver` they name is a record in `drivers/` ({{drivers}}), which says what that
radio takes; a radio without one is refused, with the names of those there are. The RTL-SDR's record has run
on the hardware, a dongle with the R820T tuner: every sample rate, stereo and RDS. Its bias tee has not been
tried.

It turns the bias tee on only when it is started with `--antenna-power`; without that nobody can over HTTP, not from
the same machine either. With that option it does not start until `WAVEGLASS_TOKEN` holds a token, such as the output
of `openssl rand -hex 16`: otherwise whoever reaches the program could put a voltage on the antenna. Whoever may tune
can always turn it off, as that ends the hazard and must not wait for a key. That holds for a switch of the record. A
setting that a radio describes itself is refused without that option at any new value, "off" too, unless it says that it
powers nothing: nobody can tell which side of it is safe.

A driver of your own says of each switch that sets something of the device whether it puts a voltage on the antenna:
`powers_antenna: true` or `false`. `waveglass driver check` refuses a file that does not, and names the line. A file that
your server already has and that does not say it goes on working: the switch counts as one that powers the antenna, is off
at the start and takes the admin key, until the file says otherwise. An amplifier (a switch with a `gain`) may leave it out.

<!-- spec:settings -->

## HTTPS, for the audio

Browsers grant an AudioWorklet only to a secure origin: HTTPS, or the machine's own loopback. On
plain HTTP from another machine the page plays through scheduled audio buffers instead, which
works but buffers more. A TLS proxy in front of the host's port gives every browser the
low-latency path; the server itself listens on the loopback by default, so the proxy is the only
way in unless `--addr` says otherwise.

## The front end's gains

A HackRF has three gain stages before its converter, and waveglass sets each only to a value the
chips take:

- **LNA**, the low-noise amplifier: 0 to {{lna_max}} dB in steps of {{lna_step}} dB
  ({{lna_default}} by default);
- **VGA**, the baseband amplifier: 0 to {{vga_max}} dB in steps of {{vga_step}} dB
  ({{vga_default}} by default);
- **the RF amplifier**: off or on. SoapySDR calls the step {{amp_db}} dB; the HackRF's makers give about 11 dB.

An RTL-SDR has one tuner gain. The page draws the sliders and switches of the radio it shows, from that
radio's record.

The server refuses a value between steps ([a tuning request](operation:post-api-tune) answers
what it takes); over WebUSB the page rounds to the nearest step. Too little gain buries a weak
station in the converter's noise; too much lets a strong one clip and spread across the band.
Each spectrum frame says the gains it was taken with, so a reading can always be repeated.

<!-- spec:figure -->

## Sample rate and span

The sample rate is the width of the spectrum you see, centred on the frequency you tune: {{server_rates}} MS/s
for a HackRF through the server. The server sets the HackRF's baseband filter to {{baseband_pct}} % of the
rate, and a channel you listen to must lie within {{listen_pct}} % of the span either side of the centre, less
at a low rate, where the widest channel filter must still fit. Past {{filter_edge_pct}} % the filter already
weakens it, so centre the span nearer to a weak station. The receiver then decimates whatever the rate is to
its {{dsp_rate_ks}} kS/s channel, so the span you choose changes what you see around the station, not the
channel the receiver demodulates. The FFT size sets the resolution bandwidth, the rate over the size; every
frame states it. [The FM broadcast band](band:fm-broadcast) opens at the default rate, {{default_rate_ms}}
MS/s, wide enough for several stations at once.

## WebUSB: a HackRF on this computer

With no radio host at all, [a HackRF over WebUSB](feature:webusb-hackrf) plugs into the computer that runs the
browser (Chrome or Edge) and is driven by the page itself ([src/usb.js](file:src/usb.js)), on the public demo
too. It offers {{usb_rates}} MS/s, sets the baseband filter libhackrf would choose (the MAX2837's widest not
above {{usb_filter_pct}} % of the rate) and keeps the gains on the chips' steps. The radio opens only when you
click, the permission belongs to the site, and Forget makes the browser ask again.

- **Linux** needs read-write access to USB device `{{usb_id}}`, through a udev rule;
  **Windows** needs the WinUSB driver; macOS needs nothing.
- **One owner.** If the radio host's server, an SDR program or another tab holds the radio, the
  page cannot claim it: stop the other one first.

The decision and its reviews are [ADR 0003](file:.ai/repo/adrs/0003-webusb-radio.md); what the code
does not say is in
[the WebUSB lesson](file:.ai/repo/knowledge/curated/webusb-hackrf.md).

## What transmits

The server only receives, and over WebUSB the page sends only the requests that read the board, set the
frequency, rate, filter and gains, and switch reception on and off: never one that transmits yet. A Flipper
Zero on your own computer does transmit, one recording at a time and only after you agree to it
([ADR 0016](file:.ai/repo/adrs/0016-the-radio-is-bidirectional.md)). The stations of the public demo are
invented, so nothing you hear there is a recording of a real place.
