---
title: The hardware: connecting a HackRF
description: How to put a HackRF or an RTL-SDR behind waveglass: the packages, the systemd unit and its settings, HTTPS for the audio, the front end's gains and the sample rate, and the WebUSB path with no server.
---

## Abstract

A software radio is only as good as the numbers its converter makes. This article shows how to put a HackRF, or
another SoapySDR device, behind waveglass, and then answers the question every owner of one meets on the first
evening: how much gain? The answer lies between two limits. Under one of them the converter's own steps are louder than
the noise of the antenna, and a weak station is lost in them. Over the other a strong station no longer fits, and
what is cut off comes back as stations that do not exist. The article gives both limits as equations, shows how
the page finds a gain between them by itself, and explains where an amplifier belongs and where it does harm. Two labs
let you go past each limit. In the first, the samples are really rounded to {{adc_bits}} bits and cut.

## The question, and how to read this

What has to be connected and set so that the weakest station the antenna picks up can still be heard, while
the strongest one does no damage?

- To get a radio running, read the next three sections, and leave the gain to the page.
- To understand the sliders, read from "Where the noise comes from" to the second lab.
- To plan an antenna, a cable and an amplifier, go to "Stages in a row".

Powers are in dBm, decibels over a milliwatt. Levels after the converter are in dBFS, decibels against the
largest number it can give. $B$ is a bandwidth, $G$ a gain, $F$ a noise figure and $b$ a number of bits.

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

## Where the noise comes from

Every resistor makes noise because it is warm. [Johnson, 1928](#ref-johnson1928) measured it and
[Nyquist, 1928](#ref-nyquist1928) derived it. The power an antenna's circuit delivers in a bandwidth $B$ at the
temperature $T$ is

$$
P = kTB
$$
<a id="eq-heat"></a>

with Boltzmann's constant $k$. At room temperature, and with what the receiver adds as its noise figure $F$ in
decibels, that is

$$
P_{\mathrm{noise}} = -174\ \mathrm{dBm} + 10\log_{10}\frac{B}{1\ \mathrm{Hz}} + F
$$
<a id="eq-floor"></a>

A channel of 200 kHz and a receiver that adds 10 dB give -111 dBm. No setting gets under that. Below about 30 MHz,
and in a town nearly everywhere, the noise of machines and lightning is louder still, and a better receiver
does not help. A narrower channel does: half the bandwidth is 3 dB less noise.

## What the converter adds

The converter rounds. Its largest number is 1 and its smallest step

$$
\Delta = \frac{2}{2^{b}}
$$
<a id="eq-step"></a>

If the signal moves over many steps, the error of rounding is spread evenly over one step and has the power
$\Delta^2/12$ ([Bennett, 1948](#ref-bennett1948)). I and Q are rounded separately, so their errors add:

$$
P_{\mathrm{steps}} = 10\log_{10}\frac{\Delta^2}{6} = -6.02\,b - 1.76\ \mathrm{dBFS}
$$
<a id="eq-steps"></a>

For the {{adc_bits}} bits of a HackRF that is about -50 dBFS. It sounds little, but it is spread over the whole sample rate
$f_s$. A channel of width $B$ collects only its share, so narrowing gains

$$
g = 10\log_{10}\frac{f_s}{B}
$$
<a id="eq-share"></a>

At {{default_rate_ms}} MS/s and 200 kHz that is 16 dB. This is why a radio with {{adc_bits}} bits can receive
more than 50 dB of range at all, and why a higher sample rate is not only a wider picture.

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

The gain $G$ lifts the noise of the antenna and every signal by the same amount. The steps of the converter stay
where they are. If the antenna's noise is $d$ decibels louder than the steps, what the steps still cost is

$$
\ell = 10\log_{10}\left(1 + 10^{-d/10}\right)
$$
<a id="eq-cost"></a>

At $d$ = 0 that is 3 dB, at 5 dB it is 1.2 dB, and at 10 dB less than half a decibel. More gain than that brings
nothing. It takes room away instead, because a strong station of the power $P_{\max}$ has to stay under full scale:

$$
P_{\max} + G < 0\ \mathrm{dBFS}
$$
<a id="eq-full"></a>

<!-- spec:figure -->

## Past the limits

What happens over the limit is not simply "too loud". Two carriers at $f_1$ and $f_2$ that are cut have a
shape that no sum of the two can make. The difference lands on new frequencies, and the closest of them are

$$
2f_1 - f_2 \qquad 2f_2 - f_1
$$
<a id="eq-ghost"></a>

They lie beside the real stations, look like stations and move when you change the gain. That is the test: take 10 dB
off, and what falls by much more than 10 dB, or vanishes, was never there.

Too little gain can do the same. If the noise is smaller than one step, the error of rounding is no longer random. It
repeats with the signal, and its tones stand in the spectrum like carriers. A little noise from the antenna is
useful for that reason alone.

<!-- lab:headroom -->

## How the page finds a gain

The page can do the search itself ([src/auto-gain.js](file:src/auto-gain.js)). It climbs from the least gain to the
most in at most {{gain_levels}} levels. At level $i$ of $n$ every stage stands at the same share of its range, on the nearest of its
$m$ steps of $\delta$ decibels:

$$
g_i = g_{\min} + \delta\,\mathrm{round}\left(\frac{i\,m}{n}\right)
$$
<a id="eq-level"></a>

At each level it lets the old samples pass for {{gain_settle_ms}} ms and reads the noise floor. While the steps of the converter are
the louder noise, the floor lies flat. When the antenna takes over, the floor rises with the gain. The search
stops once the floor stands {{gain_rise_db}} dB over the flat part. The noise is then four times what it was, three parts of it from the
antenna and one from the converter, and by equation [(6)](#eq-cost) the converter costs 1.2 dB. It stops earlier if a
signal comes above {{gain_top_db}} dBFS, which leaves room for a station that fades up.

That no level asks a stage for more than it has, that a radio with a level to try is always given one, and that past the
least gain none is taken at which a signal stands near full scale is proven in Lean
([proofs/Waveglass/AutoGain.lean](file:proofs/Waveglass/AutoGain.lean)). The search names no radio: the stages and their steps come from its record.

## An example in numbers

Take the default of {{default_rate_ms}} MS/s, a receiver that adds 10 dB, and 0 dBm as full scale at no gain, as in the lab.

- By equation [(2)](#eq-floor) the noise in the whole {{default_rate_ms}} MHz is -174 + 69 + 10 = -95 dBm.
- By equation [(4)](#eq-steps) the steps of {{adc_bits}} bits are at -50 dBFS. For the antenna's noise to stand 5 dB over them,
  the gain has to be 50 dB.
- With 50 dB of gain a station of -50 dBm is at full scale. Everything stronger is cut.
- The channel of 200 kHz holds 16 dB less noise than the whole band, so -111 dBm from the antenna, and 1.2 dB more
  for the steps. If a station needs 12 dB over the noise, the weakest one that can be heard has about -98 dBm.

Between the weakest and the strongest there are 48 dB. Two stations that differ by more cannot both be received at
this rate, whatever the sliders say. If the strong one is the trouble, move the span so that it lies outside, because the radio's own filter
then weakens it before the converter. That costs nothing, and often brings more than any gain does.

## Reading the noise floor

The noise in a spectrum is not a line. Each bin of a single spectrum scatters by about 5.6 dB around its mean. Averaging $M$
spectra of separate samples makes the powers scatter less by the root of $M$ ([Welch, 1967](#ref-welch1967)):

$$
\sigma \approx \frac{4.34}{\sqrt{M}}\ \mathrm{dB}
$$
<a id="eq-scatter"></a>

once $M$ is more than a few. A frame of waveglass averages up to {{spectra}} of them, which leaves about 1.5 dB. So a change of
the floor by one decibel is not seen in one bin at a glance. The floor of a frame is taken over many bins and is far steadier. When you compare two
gains or two antennas, compare the floor and the peak each frame states, at the same rate and the same size of the FFT, and not
the height of the picture.

## Stages in a row

A signal passes a cable, perhaps an amplifier, and then the receiver. Each adds noise. With gains and noise factors as
plain ratios, not decibels, [Friis, 1944](#ref-friis1944) gave the sum:

$$
F = F_1 + \frac{F_2-1}{G_1} + \frac{F_3-1}{G_1 G_2} + \dots
$$
<a id="eq-row"></a>

Every stage counts divided by the gain before it, so the first one decides. A cable that loses $L$ decibels is a stage
with the gain $-L$ and the noise figure $L$. In front of a receiver it adds to its noise in full:

$$
F_{\mathrm{dB}} = L + F_{\mathrm{receiver}}
$$
<a id="eq-cable"></a>

An amplifier at the receiver's end cannot undo that. The same one at the antenna can. The three gain stages in a HackRF
follow the same rule: gain in the first stage hides the noise of those behind it, so for a weak station raise the LNA before the VGA.
For a strong one it is the other way round, because the first stage is also the first to be overloaded.

<!-- lab:cascade -->

## A crystal that is off

Every radio makes its frequencies from one crystal, and a cheap one is off by tens of parts per million: all stations
stand beside their place by the same share. Find a carrier whose frequency you know, a beacon for one, and write into
**Correction of its crystal (ppm)** by how much it is shown too high: 2 kHz at 100 MHz is 20 ppm, and a carrier shown too
low gives a number below zero. [examples/crystal.mjs](file:examples/crystal.mjs) reckons it for you. A crystal
drifts as it warms up, so let the radio run for some minutes first.

The number stays with the device, by its serial number, and every frequency you read is then the true one. Leave the
`ppm` of a driver or another program out of it: waveglass corrects by itself and sets none in SoapySDR. The clock of the
converter is left as it is, which at 100 ppm is 400 Hz at the edge of an 8 MHz band.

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

How far from the centre a channel may lie is

$$
|f - f_c| \le \min\left(0.45 f_s,\; \frac{f_s}{2} - 190\ \mathrm{kHz}\right)
$$
<a id="eq-reach"></a>

where 190 kHz is half of the widest channel and the slope of its filter. A channel within it lies in the band whole, with its
filter's edges, on both sides. That is proven in Lean too
([proofs/Waveglass/Tuning.lean](file:proofs/Waveglass/Tuning.lean)). In the middle of the span there is a spike of the
radio's own, so a weak station is better placed beside the centre than on it.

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

The server only receives, and over WebUSB the page sends only the
requests that read the board, set the frequency, rate, filter and gains, and switch reception on
and off: never one that transmits yet. A Flipper Zero on your own computer does transmit, one
recording at a time and only after you agree to it
([ADR 0016](file:.ai/repo/adrs/0016-the-radio-is-bidirectional.md)). The stations of the public demo are invented, so nothing you
hear there is a recording of a real place.

## Limits

- The first lab takes 0 dBm as full scale at no gain, and a receiver that adds 10 dB. Your radio has other numbers, and they change with the
  frequency. Neither has been measured for this article.
- A real radio does not only cut in the converter. Its amplifiers bend a strong signal before that, and make the same ghosts at lower levels.
- The noise figure of the HackRF is not given here, because the project has not measured it.
- An amplifier at the antenna needs power, which some radios send up the cable. Not every antenna takes that. waveglass
  never switches it on by itself.
- The formula of Friis holds for stages that are matched to each other. A bad connector is a loss that no formula here sees.
- The search for a gain listens for a few seconds. A station that comes later, and louder, is not in it.

## Conclusion

Gain does not make a radio more sensitive beyond the point where the antenna's own noise is louder than the steps of the
converter. Up to that point it is worth everything, and past it only costs room for the strong stations. Between the two limits lie
fewer decibels than one would like with {{adc_bits}} bits, so the place of the first amplifier, the length of the cable and
the width of the channel matter more than the last step of a slider.

Next: [what the receiver does with the samples](guide:principle), or [where else the radio can stand](guide:topology).

## References

<!-- references:begin -->
1. <a id="ref-johnson1928"></a>J. B. Johnson: [Thermal Agitation of Electricity in Conductors](https://doi.org/10.1103/PhysRev.32.97). *Physical Review* 32(1), 97-109, 1928.
2. <a id="ref-nyquist1928"></a>H. Nyquist: [Thermal Agitation of Electric Charge in Conductors](https://doi.org/10.1103/PhysRev.32.110). *Physical Review* 32(1), 110-113, 1928.
3. <a id="ref-bennett1948"></a>W. R. Bennett: [Spectra of Quantized Signals](https://doi.org/10.1002/j.1538-7305.1948.tb01340.x). *Bell System Technical Journal* 27(3), 446-472, 1948.
4. <a id="ref-welch1967"></a>P. Welch: [The use of fast Fourier transform for the estimation of power spectra: A method based on time averaging over short, modified periodograms](https://doi.org/10.1109/TAU.1967.1161901). *IEEE Transactions on Audio and Electroacoustics* 15(2), 70-73, 1967.
5. <a id="ref-friis1944"></a>H. T. Friis: [Noise Figures of Radio Receivers](https://doi.org/10.1109/JRPROC.1944.232049). *Proceedings of the IRE* 32(7), 419-422, 1944.
<!-- references:end -->
