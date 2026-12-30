---
title: The principle: from radio waves to sound
description: What a software-defined radio samples and what waveglass does with the samples, with the equations, the measurements and labs you drive: IQ, the spectrum, the channel, FM and its noise, stereo, de-emphasis, AM, SSB and RDS.
---

## Abstract

This article follows a radio signal from the antenna to the loudspeaker through every stage
waveglass runs, and says for each stage what it computes, why it is there and what it costs. The
signal is a stream of complex samples. Four ideas carry it to the sound: a block of samples and its
spectrum are two views of one thing; a sample rate may be reduced only after what would fold has
been filtered out; the frequency of an FM station is the phase step between two samples; and the
noise of an FM receiver grows with the square of the audio frequency. Each idea is stated as an
equation, tried in a lab that computes in your browser, and followed into the receiver, whose
quality on a synthetic broadcast is measured at every change. The last sections say how it was
measured and where the model stops.

## The question, and how to read this

A classic receiver is a chain of parts, each tuned to its one task. In a software radio, as
[Mitola, 1995](#ref-mitola1995) described it, the converter moves as close to the antenna as it can
and the rest is a program. That moves the question from parts to numbers: which arithmetic, at
which rate and in which order, turns the samples of a wide slice of spectrum into the sound of one
station, and what is lost on the way?

The article answers it for one receiver whose code you can read. It gives three things: the
equations of the stages in one notation; labs in which each equation can be broken as well as used;
and the measured quality of the receiver beside the theory. Every number about waveglass is read
from its code when this page is built, so the text cannot fall behind the program.

- To hear it first, open the radio and come back with a question.
- To understand it, read in order: each section uses the ones before it.
- To check yourself, do the labs. Each sets tasks, and tells you when you have found the answer. The
  settings live in the address, so a finding can be sent as a link.

In the equations $x[n]$ is the complex sample number $n$, $f_s$ the sample rate, $N$ the length of
a block, $\Delta f$ the deviation of an FM signal and $f_m$ the frequency of a tone in it.

## IQ: the radio as numbers

A software-defined radio does in software what a classic receiver does with coils and crystals.
Its front end, such as a HackRF's, takes a slice of the spectrum around the
frequency you tune, brings it down to 0 Hz and samples it as pairs of numbers: I (in phase) and Q
(in quadrature, a quarter of a period later). Each pair is one complex number, a phasor whose
angle is the signal's phase and whose length is its amplitude, so the slice is seen whole, above
and below the centre alike: as wide as the sample rate.

$$
s(t) = A(t)\cos\bigl(2\pi f_c t + \varphi(t)\bigr) \qquad x[n] = I[n] + jQ[n] = A(n/f_s)\,e^{j\varphi(n/f_s)}
$$
<a id="eq-iq"></a>

Equation [(1)](#eq-iq) says why two numbers are enough. Everything a transmitter can do to a
carrier of frequency $f_c$ is to change its strength $A$ or its phase $\varphi$, and the pair holds
both. AM is in the length of the phasor, FM in how fast it turns.

With a HackRF, waveglass tunes from {{freq_min_mhz}} MHz to {{freq_max_ghz}} GHz and samples at
{{server_rates}} MS/s ({{default_rate_ms}} by default), so at the default the spectrum spans
{{default_rate_ms}} MHz around the centre. Another radio has its own limits, written in its record. This article is about
receiving; what may be transmitted, and by which device, is a decision of its own
([ADR 0016](file:.ai/repo/adrs/0016-the-radio-is-bidirectional.md)). How to choose the rate and the gains is in [the hardware guide](guide:hardware).

### What sampling cannot tell apart

Two tones whose frequencies differ by a whole number of sample rates have the same samples. A tone
of frequency $f$ therefore appears at the one alias that lies in the band the samples span:

$$
f_{\text{seen}} = f - f_s\,\operatorname{round}\!\left(\frac{f}{f_s}\right), \qquad -\frac{f_s}{2} \le f_{\text{seen}} < \frac{f_s}{2}
$$
<a id="eq-alias"></a>

With real samples it is worse. A cosine is the sum of two phasors turning opposite ways, so $f$ and
$-f$ look alike too, and only the band from 0 Hz to $f_s/2$ can be told apart. That is the sampling
theorem in the form [Shannon, 1949](#ref-shannon1949) gave it: real samples describe a signal
without loss when their rate is more than twice its highest frequency. Pairs carry twice the numbers
and buy twice the band, with a direction: a station below the centre is not mistaken for one above.
That equation [(2)](#eq-alias) always lands in its band, and leaves alone what is there already, is
proven in Lean for whole numbers of hertz, and the lab below runs the same function.

What lies outside the band has to be removed before the converter, by an analogue filter, since
afterwards it cannot be recognised. The filter is not a wall, which is why the outer edges of the
slice are not to be trusted: waveglass lets you listen within ±{{listen_pct}} % of the rate around the
centre.

### How finely the levels are measured

A converter of $b$ bits rounds, and the rounding is a noise. For a sine that fills the converter
the signal to this noise, over the whole band, is

$$
\mathrm{SNR}_b = 6.02\,b + 1.76\ \text{dB}, \qquad \mathrm{SNR}_{\text{channel}} = \mathrm{SNR}_b + 10\log_{10}\frac{f_s}{B}
$$
<a id="eq-bits"></a>

An eight-bit converter such as the HackRF's gives about 50 dB. The second half of
equation [(3)](#eq-bits) is what makes that enough: the rounding noise spreads over the whole
sampled band, and a channel of width $B$ keeps only its share of it. A 200 kHz channel out of 8 MHz gains
16 dB. The gain in front of the converter decides whether the station reaches these bits at all: too
little and it drowns in the rounding, too much and the strongest station of the slice clips and
appears everywhere.

<!-- lab:sampling -->

## The spectrum: window, FFT, bins and resolution

About {{frame_hz}} times a second the radio host (over WebUSB, the page) takes some of the samples, cuts them
into blocks of the FFT size ({{fft_sizes}}; {{default_fft}} by default), tapers each with a
[Blackman-Harris window](stage:window) so a strong carrier leaks nothing into its neighbours, and turns it
into power per frequency bin with an [FFT](stage:fft). A bin is as wide as the sample rate divided by the FFT
size: the resolution bandwidth (RBW), {{default_rbw_khz}} kHz at the defaults. A larger FFT tells two close
carriers apart. The public demo has no samples of the whole band to cut: the page draws its spectrum from the
invented stations' levels and noise, and only the stations near the dial are really sent and demodulated.

$$
P[k] = \frac{\left|\sum_{n=0}^{N-1} w[n]\,x[n]\,e^{-j2\pi kn/N}\right|^2}{\left(\sum_{n=0}^{N-1} w[n]\right)^2}, \qquad \mathrm{RBW} = \frac{f_s}{N}
$$
<a id="eq-spectrum"></a>

The sum in equation [(4)](#eq-spectrum) asks how much of the block turns at the rate of bin $k$. The
division makes a tone that lies on a bin read its own power, whatever the window. Computed as
written, it needs $N^2$ multiplications; the algorithm of
[Cooley and Tukey, 1965](#ref-cooley1965) needs about $\tfrac{N}{2}\log_2 N$, and that is the
difference between a spectrum many times a second and none.

### Why a window

The block ends abruptly. To the transform, a tone cut out of time is a tone multiplied by a
rectangle, and the rectangle has a spectrum of its own: a main lobe and skirts that fall slowly. A
tone between two bins therefore leaks into all of them, and its skirt hides a weak neighbour. A
window that starts and ends near zero trades one fault for another, as
[Harris, 1978](#ref-harris1978) tabulated: lower skirts for a wider main lobe. The window used here
is a sum of four cosines:

$$
\begin{aligned} w[n] = 0.35875 &- 0.48829\cos\frac{2\pi n}{N} \\ &+ 0.14128\cos\frac{4\pi n}{N} - 0.01168\cos\frac{6\pi n}{N} \end{aligned}
$$
<a id="eq-window"></a>

Its skirts stay below {{window_db}} dB, under anything an eight-bit receiver can show, so what you see
beside a strong station is really on the air. The price is a main lobe four bins to either side and
a noise bandwidth of two bins: each bin gathers twice the noise it would without a window, and the
floor of the spectrum stands 3 dB higher.

### Averages, peaks and the screen

The blocks of a frame are averaged, and the bins are reduced to {{display_bins}} for the screen
by keeping the strongest of each group, so a narrow carrier never falls between two pixels. A look is a short part of the
time between two frames, so a very short burst can fall between two looks. Each
frame says its RBW, how many blocks it averaged and the gains it was taken with; its levels are
dBFS, relative to the converter's full scale, uncalibrated. Every browser gets the frames as
Server-Sent Events ([the stream](operation:get-api-stream)), and the
[waterfall](stage:waterfall) stacks them, newest on top.

A single block is a poor estimate of noise: its power in a bin varies by as much as its mean, and a
longer block does not help, it only gives more bins that vary as much. Averaging $K$ blocks does, as
[Welch, 1967](#ref-welch1967) showed; for independent blocks

$$
\frac{\sigma_P}{\mathbb{E}[P]} = \frac{1}{\sqrt{K}}
$$
<a id="eq-welch"></a>

So there is a trade with two sides. In a given time you may have many blocks and a calm floor, or
long blocks and fine resolution, not both. Keeping the strongest bin of a group has a price of its
own: the strongest of several noisy readings is higher than their mean, so the floor you see is
a little above the true one, the less so the more blocks are averaged. The waterfall adds time as
the second axis. It is the short-time transform of [Allen, 1977](#ref-allen1977), with the same trade:
a fine row cannot also be a short one.

![FM broadcast band](../figures/spectrum-fm.svg)

<!-- lab:leakage -->

## The channel: NCO, decimation and the filter

To listen, the receiver takes one channel out of the wide slice. An [NCO](stage:nco) mixes the
station down to 0 Hz; [polyphase decimation](stage:decimation) brings the rate down in stages,
largest factor first, to {{dsp_rate_ks}} kS/s, each stage rejecting what would otherwise fold
into the channel; then the [channel filter](stage:channel-filter) keeps as much as the Width you
set. Why stages: a single-stage decimator folded a station 1.9 MHz away into the channel, as
[ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) measured. Each demodulator has its own range
of widths: [WFM](mode:wfm), [NFM](mode:nfm), [AM](mode:am), [USB](mode:usb) and [LSB](mode:lsb).

$$
y[m] = \sum_{k} h[k]\; x[mD-k]\,e^{-j2\pi f_0 (mD-k)/f_s}
$$
<a id="eq-channel"></a>

Equation [(7)](#eq-channel) is all three at once: the exponential turns the spectrum until the
station at $f_0$ stands at 0 Hz, $h$ is a low-pass filter, and only every $D$-th output is kept.
Since the others are never used, they need not be computed. That is the whole trick of a polyphase
decimator: the filter runs at the low rate although its input arrives at the high one
([Crochiere and Rabiner, 1981](#ref-crochiere1981); [Vaidyanathan, 1990](#ref-vaidyanathan1990)).

### What folds, and why once is for ever

Keeping every $D$-th sample is sampling again, at a lower rate, so equation [(2)](#eq-alias)
applies again. In the spectrum, $D$ slices of the old band are laid on top of each other:

$$
Y(f) = \frac{1}{D}\sum_{k=0}^{D-1} H\!\left(f + k\frac{f_s}{D}\right) X\!\left(f_0 + f + k\frac{f_s}{D}\right)
$$
<a id="eq-folding"></a>

The slice with $k = 0$ is the station. All the others are strangers, and after the sum nothing can
separate them, however good the next filter is. The filter $H$ must be small exactly where they come
from, and only there; what lies between the folding bands is removed later. This is why a
stage may have a gentle filter while the rate is still high, and why the largest factor comes first.
A Kaiser window ([Kaiser and Schafer, 1980](#ref-kaiser1980)) turns the wish into a length. To
reject by $a$ decibels across a transition $\delta f$, a filter needs about

$$
L \approx \frac{a - 7.95}{14.36\;\delta f / f_s} + 1
$$
<a id="eq-kaiser"></a>

coefficients. The transition stands in the denominator relative to the rate, so the same sharp
edge costs twenty times fewer coefficients at a rate twenty times lower. waveglass asks {{stage_db}} dB
of each stage, which puts what folds below everything else in this chain.

<!-- lab:folding -->

## FM: the phase step between samples

A frequency-modulated station moves its carrier with the audio: the deviation is how far, the
tone how often. In IQ that is a phasor turning faster and slower while its length stays the same,
which is why FM shrugs off a fading level. The [FM discriminator](stage:fm-discriminator) reads
the frequency back from the phase step between successive samples, and that is the audio again.

$$
x[n] = A\,e^{j\varphi[n]}, \qquad d[n] = \frac{f_s}{2\pi}\arg\bigl(x[n]\,\overline{x[n-1]}\bigr)
$$
<a id="eq-discriminator"></a>

Multiplying by the conjugate of the sample before subtracts its angle, so $d[n]$ is the frequency in
hertz, averaged over one sample. Three things follow from equation [(10)](#eq-discriminator). The
amplitude $A$ does not appear in the angle: a fading station keeps its loudness. A step of more than
half a turn is read as a step the other way, so the frequency must stay within $\pm f_s/2$, and at
{{dsp_rate_ks}} kS/s a deviation of {{full_deviation_khz}} kHz does with room to spare. And the
average over a sample takes a little off the high frequencies: a quarter of a decibel at the top of
the stereo signal, nothing you could hear in mono.

How wide is the signal? The spectrum of an FM signal has no end, but its power does not go far. The
useful answer carries the name of [Carson, 1922](#ref-carson1922), whose paper showed
that frequency modulation does not save bandwidth:

$$
B \approx 2\,(\Delta f + f_m), \qquad \beta = \frac{\Delta f}{f_m}
$$
<a id="eq-carson"></a>

The figure below does exactly this to a synthetic signal at the receiver's channel rate. It opens
on [Sim FM 3](station:99-1-mhz), the stereo test station of the simulator
({{test_deviation_khz}} kHz deviation, an {{test_tone_hz}} Hz tone). Raise the deviation and the
spectrum widens as Carson's rule says, twice the sum of the deviation and the tone; lower the signal to
noise and the phasor's circle blurs and the recovered tone frays. A broadcaster's full deviation
is {{full_deviation_khz}} kHz, its audio band {{audio_band_khz}} kHz: the slider's ends.

<!-- spec:figure -->

## The noise of FM, and the threshold

Why spend 200 kHz on 15 kHz of audio? [Armstrong, 1936](#ref-armstrong1936) gave the answer
by demonstration: the wide signal is quieter. Take a carrier much stronger than the noise. The noise
then only shakes the angle of the phasor, by the part that stands across it. The
discriminator differentiates the angle, and a derivative multiplies by the frequency, so an even noise in
the channel leaves it with a density that grows as the square:

$$
S_d(f) = \frac{N_0}{2A^2}\,f^2, \qquad \int_{-W}^{W} S_d(f)\,df = \frac{N_0 W^3}{3A^2}
$$
<a id="eq-noise"></a>

Here $N_0$ is the noise density in the channel and $W$ the audio bandwidth. A tone of deviation
$\Delta f$ has the power $\Delta f^2/2$. Dividing gives the signal to noise of the audio, with the
carrier to noise ratio $C/N$ measured in the bandwidth $B$ of the channel:

$$
\mathrm{SNR}_{\text{audio}} = \frac{3}{2}\left(\frac{\Delta f}{W}\right)^2 \frac{B}{W}\cdot\frac{C}{N}
$$
<a id="eq-fmsnr"></a>

The audio improves with the square of the deviation. That is the bargain of FM: bandwidth
bought quiet, at the same transmitter power. AM has no such term.

The bargain ends at the threshold. Equation [(13)](#eq-fmsnr) assumed that the noise is short beside
the carrier. When it is sometimes longer, the phasor is carried around the origin, and the angle
gains a whole turn that no audio put there. The discriminator turns each such slip into a click with
energy at all audio frequencies, where the $f^2$ law had promised silence. The statistics of a sine
in noise that [Rice, 1948](#ref-rice1948) worked out are the ground this stands on. In the lab the
clicks take over at a carrier to noise ratio of about 10 dB, sooner for a large deviation. That is
why a weak FM station does not fade gently as an AM one does: it crackles, then drowns.

<!-- lab:threshold -->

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

$$
\begin{aligned} d(t) = {} &\underbrace{\tfrac{L+R}{2}}_{M} + p\sin\theta \\ &+ \underbrace{\tfrac{L-R}{2}}_{S}\sin 2\theta + r(t)\cos 3\theta, \end{aligned} \qquad \theta = 2\pi\cdot 19\,000\,t
$$
<a id="eq-multiplex"></a>

The carrier of L-R is not sent, since it would cost deviation and tell nothing. The pilot
stands in for it in a gap where there is no programme, and one phase $\theta$ in
equation [(14)](#eq-multiplex) governs everything above it. Getting that phase right is the
whole task.

### What a wrong phase costs

The loop compares the pilot with its own oscillator and steers by the difference. Suppose it stands
off by an angle $\varepsilon$. Doubling the pilot doubles the error, L-R comes out multiplied by
$\cos 2\varepsilon$, and part of each side is heard on the other:

$$
\text{separation} = 20\log_{10}\frac{1+\cos 2\varepsilon}{1-\cos 2\varepsilon} \qquad = 40\log_{10}\cot\varepsilon
$$
<a id="eq-separation"></a>

One degree still leaves 70 dB, ten degrees 30 dB. What the loop must not do is wander, so it is narrow: it
follows the pilot slowly and averages the noise away. RDS uses the same phase three times over, and
its data then steers the last of the error away in a loop that decides on each bit, a relative of
the one [Costas, 1956](#ref-costas1956) described for signals whose carrier is suppressed.

![The FM multiplex of the simulated stereo test station](../figures/fm-multiplex.svg)

<!-- lab:stereo -->

## De-emphasis and the high blend

Broadcasters boost the treble before they transmit, and [de-emphasis](stage:de-emphasis), a one-pole low-pass
of {{deemph}} µs, cuts it again, and with it the hiss an FM discriminator adds at high frequencies. For a weak
station that is not enough: the [high blend](stage:high-blend) measures the noise above the multiplex, where
no programme lives, and cuts the treble as far as that noise asks, but never below 3 kHz, so a very weak
station keeps its speech and some of its hiss. Both are on the [high blend](feature:high-blend) page, with the
readings the radio shows.

$$
\left|H(f)\right|^2 = \frac{1}{1+(2\pi f\tau)^2}
$$
<a id="eq-deemphasis"></a>

With $\tau = 50$ µs the cut starts at about 3.2 kHz. The two shapes fit each other: noise that grows as
$f^2$ times a filter that falls as $1/f^2$ is flat, so above the corner the hiss stops growing. In mono
this is worth 10 dB at 50 µs and 13 dB at 75 µs, and it costs the programme nothing, since the
broadcaster raised it by the same curve before the noise came in.

### Why stereo hisses

L-R travels around 38 kHz, where equation [(12)](#eq-noise) is at its worst, and it is brought down
from both sidebands. The noise it adds, relative to that of mono, is

$$
\rho = \frac{\displaystyle\int_0^W \left[(f_p - f)^2 + (f_p + f)^2\right]\left|H(f)\right|^2 df}{\displaystyle\int_0^W f^2 \left|H(f)\right|^2 df}, \qquad f_p = 38\ \text{kHz}
$$
<a id="eq-side"></a>

For 50 µs that is a factor of about 117, or 21 dB. A station that is quiet in mono may hiss in stereo,
and no filter that keeps the programme can help. What helps is to take less of L-R. Mixing in the
share $g$ adds $g^2\rho$ of noise, so the receiver takes the largest share that keeps the audio at its
target $T$ of {{target_snr_db}} dB:

$$
g = \min\!\left(1, \sqrt{\frac{10^{(\mathrm{SNR}-T)/10} - 1}{\rho}}\right)
$$
<a id="eq-share"></a>

Below the target nothing of L-R is left, and the high blend begins: its low-pass moves down until the
noise that remains under it meets the same target.

![De-emphasis response and the noise L-R adds over mono](../figures/deemphasis.svg)

<!-- lab:deemphasis -->

## NFM, AM and SSB

[NFM](mode:nfm) is the same discriminator on a narrow channel, for two-way radio such as
[PMR446](band:pmr446) and the [2 m amateur band](band:2-m-amateur): no pilot, no stereo, no
de-emphasis. [AM](mode:am) carries the audio in the carrier's strength instead: the
[AM envelope detector](stage:am-envelope) takes the length of each IQ phasor, divided by the
carrier's, so the audio stays the same however strong the station; you hear it on the
[airband](band:airband).

$$
x[n] = A\,(1 + m[n])\,e^{j\varphi_0}, \qquad m[n] = \frac{|x[n]|}{A} - 1
$$
<a id="eq-am"></a>

The angle in equation [(19)](#eq-am) drops out, so a receiver that is slightly off frequency still
hears AM correctly; with FM the same error appears as a constant in the audio. In exchange, everything
that changes the strength is heard, from fading to a lightning stroke. Aviation keeps AM all the
same: when two stations speak at once, both are heard, while FM gives only the stronger.

By equation [(13)](#eq-fmsnr) a narrow FM channel has little to gain from its deviation: 2.5 kHz of deviation for
3 kHz of speech gives a factor near one. NFM is chosen for its steady loudness, not for its quiet.

An empty voice channel would roar all day. So NFM and AM stay silent until a signal quiets the noise above
the voice, and NFM follows a transmitter that is a little off its frequency
([squelch and carrier following](feature:voice-squelch)).

A single sideband (SSB) is one half of an AM signal, sent without the carrier. The dial stands where the
carrier would be, and the [sideband detector](stage:sideband) keeps the voice above it ([USB](mode:usb)) or
below it ([LSB](mode:lsb)) and turns the other side away. With no carrier to measure, the voice is held at an
even level by its own strength.

Other receivers make no sound at all. The [symbol receiver](stage:symbols) is told the rate of the symbols
of a data signal such as [QPSK](mode:qpsk), follows them and the carrier, and gives one point for each symbol.
[The drawing of the points](feature:constellation) shows whether it holds the signal. What the symbols say it does not read.

## Audio

Last, the [rational resampler](stage:resampler) takes the channel's rate to the
{{audio_rate_khz}} kHz you hear. The page plays it through an AudioWorklet ring buffer, and a
script takes the same audio as PCM from [the audio stream](operation:get-api-audio). Where the
receiver runs, on the radio host or in your browser, is the subject of
[the topology guide](guide:topology); how the code is laid out, of
[the architecture guide](guide:architecture).

The two rates stand in the ratio of small whole numbers, $48/400 = 3/25$. The resampler could put two zeros
after every sample, filter, and keep every 25th result. It computes only the results it keeps, and
skips the zeros, which is the polyphase decimator of equation [(7)](#eq-channel) once more.

## How it was measured

The receiver is judged on a signal whose contents are known. A program makes a stereo broadcast from
eight tones, four on each side, with pre-emphasis, the pilot and full deviation, adds even noise,
and hands it to the receiver as samples at {{default_rate_ms}} MS/s. Every tone completes a whole
number of periods in the measured time, so its power falls into one bin and all the rest is error:
noise, distortion, and whatever folded. The ratio of the two is the measure:

$$
\mathrm{SINAD} = 10\log_{10}\frac{\sum_{i} P_{\text{tone},i}}{P_{\text{all}} - \sum_{i} P_{\text{tone},i}}
$$
<a id="eq-sinad"></a>

It is run twice: with the station alone, and beside a neighbour {{neighbour_db}} dB stronger, 1.9 MHz away.
[The program](file:native/bench_receiver.rs) runs in the checks of every change, and a result under its floor stops
the change.

| What is measured | Result |
|---|---|
| The first receiver, with a one-stage decimator, beside the neighbour | {{adr_old_db}} dB |
| The receiver in stages, with and without the neighbour, when it was introduced | {{adr_new_db}} dB |
| Floor in the checks today, the station alone | {{bench_alone_db}} dB |
| Floor in the checks today, beside the neighbour | {{bench_beside_db}} dB |

The first two rows are recorded in [ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md). Between them lies
nothing but equation [(8)](#eq-folding): the same station and the same discriminator, and a decimator that
let the neighbour fold or did not. On the air the limit is elsewhere. A real station received at the time
reached about 34 dB, set by the noise at the antenna. The receiver's own faults lie far below what
an ordinary reception brings with it, and that is their right place.

The labs are a second, independent account. They are written apart from the receiver, from the
equations of this page, and tests hold them to those equations: the threshold lab demodulates noisy
samples and has to agree with equation [(13)](#eq-fmsnr) within one decibel above the
threshold.

## Limits

- **The levels are not calibrated.** dBFS says how full the converter is, not how strong the field at
  the antenna is. Two radios cannot be compared by it.
- **The front end is taken as ideal.** Images from unequal I and Q, the spike at the centre, phase
  noise of the oscillator and intermodulation in the amplifier are real, and none is in the
  equations.
- **The noise is taken as even and random.** A switching supply or a neighbour's transmitter is
  neither, and the formulas for FM noise then promise too much.
- **The path is taken as single.** In a city the signal arrives several times over, by
  reflections. That bends the phase, and distorts FM in a way that no larger signal to noise
  mends.
- **The labs explain, they do not measure your radio.** They use short blocks and simple filters. The
  receiver's own filters are longer and come in stages.
- **The quality is measured on a synthetic station.** It shows what the receiver adds to a perfect
  signal. It does not show how it sounds on a poor one.

## Conclusion

A station's way to the loudspeaker is a short list of operations: turn, filter, thin out, take the
angle, separate, filter again. None is difficult. The quality lies in the order and in the places
where something is lost for good: at the converter, where the gain must be right, and at each
reduction of the rate, where what folds cannot be taken back. After that the physics of FM sets the
terms, a noise that rises with frequency, and de-emphasis, blend and the share of stereo are ways of
living with it. Each stage below has a page with its own explanation, and the radio's explain view
shows the same chain at work on what you are listening to.

<!-- spec:stages -->

## References

<!-- references:begin -->
1. <a id="ref-mitola1995"></a>J. Mitola: [The software radio architecture](https://doi.org/10.1109/35.393001). *IEEE Communications Magazine* 33(5), 26-38, 1995.
2. <a id="ref-shannon1949"></a>C. E. Shannon: [Communication in the Presence of Noise](https://doi.org/10.1109/JRPROC.1949.232969). *Proceedings of the IRE* 37(1), 10-21, 1949.
3. <a id="ref-cooley1965"></a>J. W. Cooley, J. W. Tukey: [An algorithm for the machine calculation of complex Fourier series](https://doi.org/10.1090/S0025-5718-1965-0178586-1). *Mathematics of Computation* 19(90), 297-301, 1965.
4. <a id="ref-harris1978"></a>F. J. Harris: [On the use of windows for harmonic analysis with the discrete Fourier transform](https://doi.org/10.1109/PROC.1978.10837). *Proceedings of the IEEE* 66(1), 51-83, 1978.
5. <a id="ref-welch1967"></a>P. Welch: [The use of fast Fourier transform for the estimation of power spectra: A method based on time averaging over short, modified periodograms](https://doi.org/10.1109/TAU.1967.1161901). *IEEE Transactions on Audio and Electroacoustics* 15(2), 70-73, 1967.
6. <a id="ref-allen1977"></a>J. Allen: [Short term spectral analysis, synthesis, and modification by discrete Fourier transform](https://doi.org/10.1109/TASSP.1977.1162950). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 25(3), 235-238, 1977.
7. <a id="ref-crochiere1981"></a>R. E. Crochiere, L. R. Rabiner: [Interpolation and decimation of digital signals: A tutorial review](https://doi.org/10.1109/PROC.1981.11969). *Proceedings of the IEEE* 69(3), 300-331, 1981.
8. <a id="ref-vaidyanathan1990"></a>P. P. Vaidyanathan: [Multirate digital filters, filter banks, polyphase networks, and applications: a tutorial](https://doi.org/10.1109/5.52200). *Proceedings of the IEEE* 78(1), 56-93, 1990.
9. <a id="ref-kaiser1980"></a>J. Kaiser, R. Schafer: [On the use of the I0-sinh window for spectrum analysis](https://doi.org/10.1109/TASSP.1980.1163349). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 28(1), 105-107, 1980.
10. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
11. <a id="ref-armstrong1936"></a>E. H. Armstrong: [A Method of Reducing Disturbances in Radio Signaling by a System of Frequency Modulation](https://doi.org/10.1109/JRPROC.1936.227383). *Proceedings of the IRE* 24(5), 689-740, 1936.
12. <a id="ref-rice1948"></a>S. O. Rice: [Statistical Properties of a Sine Wave Plus Random Noise](https://doi.org/10.1002/j.1538-7305.1948.tb01334.x). *Bell System Technical Journal* 27(1), 109-157, 1948.
13. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
<!-- references:end -->
