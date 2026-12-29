---
title: The principle: from radio waves to sound
description: What a software-defined radio samples and what waveglass does with the samples: IQ, the FFT behind the spectrum and the waterfall, the channel, FM, AM and SSB, stereo, de-emphasis and RDS.
---

## IQ: the radio as numbers

A software-defined radio does in software what a classic receiver does with coils and crystals.
Its front end, such as a HackRF's, takes a slice of the spectrum around the
frequency you tune, brings it down to 0 Hz and samples it as pairs of numbers: I (in phase) and Q
(in quadrature, a quarter of a period later). Each pair is one complex number, a phasor whose
angle is the signal's phase and whose length is its amplitude, so the slice is seen whole, above
and below the centre alike: as wide as the sample rate.

With a HackRF, waveglass tunes from {{freq_min_mhz}} MHz to {{freq_max_ghz}} GHz and samples at
{{server_rates}} MS/s ({{default_rate_ms}} by default), so at the default the spectrum spans
{{default_rate_ms}} MHz around the centre. Another radio has its own limits, written in its record.
A radio only ever receives here. How to
choose the rate and the gains is in [the hardware guide](guide:hardware).

## The spectrum: window, FFT, bins and resolution

About {{frame_hz}} times a second the radio host (over WebUSB, the page) takes some of the samples, cuts them
into blocks of the FFT size ({{fft_sizes}}; {{default_fft}} by default), tapers each with a
[Blackman-Harris window](stage:window) so a strong carrier leaks nothing into its neighbours, and turns it
into power per frequency bin with an [FFT](stage:fft). A bin is as wide as the sample rate divided by the FFT
size: the resolution bandwidth (RBW), {{default_rbw_khz}} kHz at the defaults. A larger FFT tells two close
carriers apart. The public demo has no samples of the whole band to cut: the page draws its spectrum from the
invented stations' levels and noise, and only the stations near the dial are really sent and demodulated.

The blocks of a frame are averaged, and the bins are reduced to {{display_bins}} for the screen by keeping the
strongest of each group, so a narrow carrier never falls between two pixels. A look is a short part of the
time between two frames, so a very short burst can fall between two looks. Each frame says its RBW, how many
blocks it averaged and the gains it was taken with; its levels are dBFS, relative to the converter's full
scale, uncalibrated. Every browser gets the frames as Server-Sent Events
([the stream](operation:get-api-stream)), and the [waterfall](stage:waterfall) stacks them, newest on top.

![FM broadcast band](../figures/spectrum-fm.svg)

## The channel: NCO, decimation and the filter

To listen, the receiver takes one channel out of the wide slice. An [NCO](stage:nco) mixes the
station down to 0 Hz; [polyphase decimation](stage:decimation) brings the rate down in stages,
largest factor first, to {{dsp_rate_ks}} kS/s, each stage rejecting what would otherwise fold
into the channel; then the [channel filter](stage:channel-filter) keeps as much as the Width you
set. Why stages: a single-stage decimator folded a station 1.9 MHz away into the channel, as
[ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) measured. Each demodulator has its own range
of widths: [WFM](mode:wfm), [NFM](mode:nfm), [AM](mode:am), [USB](mode:usb) and [LSB](mode:lsb).

## FM: the phase step between samples

A frequency-modulated station moves its carrier with the audio: the deviation is how far, the
tone how often. In IQ that is a phasor turning faster and slower while its length stays the same,
which is why FM shrugs off a fading level. The [FM discriminator](stage:fm-discriminator) reads
the frequency back from the phase step between successive samples, and that is the audio again.

The figure below does exactly this to a synthetic signal at the receiver's channel rate. It opens
on [Sim FM 3](station:99-1-mhz), the stereo test station of the simulator
({{test_deviation_khz}} kHz deviation, an {{test_tone_hz}} Hz tone). Raise the deviation and the
spectrum widens as Carson's rule says, twice the sum of the deviation and the tone; lower the signal to
noise and the phasor's circle blurs and the recovered tone frays. A broadcaster's full deviation
is {{full_deviation_khz}} kHz, its audio band {{audio_band_khz}} kHz: the slider's ends.

<!-- spec:figure -->

## The stereo multiplex: pilot, L-R and RDS

A broadcast FM station sends one composite signal. A mono set hears L+R, the audio below
{{audio_band_khz}} kHz. A {{pilot_khz}} kHz pilot tells a stereo set to look for L-R, sent on two
sidebands around {{stereo_khz}} kHz, twice the pilot; RDS sits at {{rds_khz}} kHz, three times.
The [stereo pilot PLL](stage:pilot-pll) locks to the pilot and gives the receiver both carriers.
L-R carries more noise than mono, so the receiver mixes it in only as far as the audio's signal to
noise leaves room: a weak stereo station fades to clean mono instead of hiss. The
[RDS decoder](stage:rds) reads {{rds_bps}} bits a second (the pilot over 16), finds where each
block starts by its syndrome, and shows the station's name, its RadioText, the kind of programme and the
station's code (PI). All of it is on the
radio's [stereo and RDS](feature:stereo-rds) page.

![The FM multiplex of the simulated stereo test station](../figures/fm-multiplex.svg)

## De-emphasis and the high blend

Broadcasters boost the treble before they transmit, and [de-emphasis](stage:de-emphasis), a one-pole low-pass
of {{deemph}} µs, cuts it again, and with it the hiss an FM discriminator adds at high frequencies. For a weak
station that is not enough: the [high blend](stage:high-blend) measures the noise above the multiplex, where
no programme lives, and cuts the treble as far as that noise asks, but never below 3 kHz, so a very weak
station keeps its speech and some of its hiss. Both are on the [high blend](feature:high-blend) page, with the
readings the radio shows.

![De-emphasis response and the noise L-R adds over mono](../figures/deemphasis.svg)

## NFM, AM and SSB

[NFM](mode:nfm) is the same discriminator on a narrow channel, for two-way radio such as
[PMR446](band:pmr446) and the [2 m amateur band](band:2-m-amateur): no pilot, no stereo, no
de-emphasis. [AM](mode:am) carries the audio in the carrier's strength instead: the
[AM envelope detector](stage:am-envelope) takes the length of each IQ phasor, divided by the
carrier's, so the audio stays the same however strong the station; you hear it on the
[airband](band:airband).

A single sideband (SSB) is one half of an AM signal, sent without the carrier. The dial stands where the
carrier would be, and the [sideband detector](stage:sideband) keeps the voice above it ([USB](mode:usb)) or
below it ([LSB](mode:lsb)) and turns the other side away. With no carrier to measure, the voice is held at an
even level by its own strength.

Other receivers make no sound at all: the [symbol receiver](stage:symbols) shows the points of a data signal,
such as [QPSK](mode:qpsk), and whether its carrier is held.

## Audio

Last, the [rational resampler](stage:resampler) takes the channel's rate to the
{{audio_rate_khz}} kHz you hear. The page plays it through an AudioWorklet ring buffer, and a
script takes the same audio as PCM from [the audio stream](operation:get-api-audio). Where the
receiver runs, on the radio host or in your browser, is the subject of
[the topology guide](guide:topology); how the code is laid out, of
[the architecture guide](guide:architecture).

<!-- spec:stages -->
