# Polyphase decimation

## Abstract

The radio delivers eight million samples a second, and one station needs a twentieth of them. Throwing the rest away is called decimation, and it is the most dangerous step in the whole receiver: whatever is not removed before
it falls on the station for ever. This article explains what falls where, how long a filter has to be to prevent it, and why several short filters one after another do the same work as a long one for little
more than half the price. It shows a trick that saves the computing of samples nobody will need, and what the thrown away samples leave behind: less noise. In two labs you
let a neighbour into the channel and keep it out, and look for the cheapest way from {{default_rate_ms}} MS/s to {{dsp_rate_ks}} kS/s.

## The question, and how to read this

How can nineteen samples of twenty be thrown away without damage to what you want to hear?

- If you want to know where false stations come from, read "What falls on the station".
- If you design filters, read from "How long a filter" to "Several stages".
- If you wonder what a radio with few bits can hear, read "What the lost samples leave behind".

The rate coming in is $f_s$ and every $D$-th sample is kept. The station already lies at zero, where [the NCO](stage:nco) has put it. It needs all up to $f_p$ on both sides,
and the filter that follows this stage lets nothing through from $f_c$ on. For a broadcast station $f_p$ is 110 kHz and $f_c$ is 170 kHz.

## Filter, then keep

Decimation is two things in one: a filter $h$ with $L$ coefficients, and leaving out.

$$
y_m = \sum_{k=0}^{L-1} h_k x_{mD-k}
$$
<a id="eq-keep"></a>

The leaving out alone would be easy, and wrong. [Shannon, 1949](#ref-shannon1949) showed that samples hold everything about a signal if there are enough of them for its width. If there are fewer, different signals give the same samples. [Unser, 2000](#ref-unser2000) looks back at half a
century of what grew from that sentence. For us one consequence matters: after the rate is lowered, a stranger may look exactly like the station.

## What falls on the station

In the spectrum, lowering the rate cuts the band into $D$ strips and lays them on one another:

$$
Y(f) = \frac{1}{D} \sum_{k=0}^{D-1} V\left(f + k\frac{f_s}{D}\right)
$$
<a id="eq-folds"></a>

Here $V$ is the spectrum after the filter. The strip with $k = 0$ is the station. From {{default_rate_ms}} MS/s to {{dsp_rate_ks}} kS/s there are nineteen others, one at each multiple of {{dsp_rate_ks}} kHz. A transmitter 1.9 MHz away is a hundred kilohertz from such a multiple.
So it lands a hundred kilohertz from the middle of your station, and no later filter can tell it from the station's own signal.

The first receiver of waveglass did that. It added up twenty samples and called it a filter, which weakens a neighbour at 1.9 MHz by only about 25 dB. With a strong station there, the sound fell to a signal to noise of {{adr_old_db}} dB. [The decision](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md) to use proper stages
brought {{adr_new_db}} dB, with the neighbour and without it.

In the lab the shaded strips are the dangerous ones. What lies between them may stay, as it lands beside the channel and [the channel filter](stage:channel-filter) takes it out later.

<!-- lab:folding -->

## How long a filter

The filter must pass all up to $f_p$. And it must hold back everything that would land below $f_c$. The nearest such thing lies at

$$
f_e = \frac{f_s}{D} - f_c
$$
<a id="eq-edge"></a>

Between $f_p$ and $f_e$ it may do what it likes. That stretch is the room it has to fall, and as a part of the sample rate it is

$$
\delta = \frac{f_e - f_p}{f_s} = \frac{1}{D} - \frac{f_c + f_p}{f_s}
$$
<a id="eq-room"></a>

A steep filter is long. For a filter with the window of [Kaiser and Schafer, 1980](#ref-kaiser1980) that is to weaken by $a$ decibels, there is a rule found by trials:

$$
L \approx \frac{a - 7.95}{14.36\,\delta} + 1
$$
<a id="eq-length"></a>

Straight from {{default_rate_ms}} MS/s to {{dsp_rate_ks}} kS/s the room is 1.5 % of the rate. At {{stage_db}} dB this takes 383 coefficients.

## What it costs

A sample that is thrown away need not be computed. The filter therefore runs only once for each sample that is kept, and since I and Q each need it, the number of multiplications in a second is

$$
R = 2 L \frac{f_s}{D}
$$
<a id="eq-work"></a>

If the length from equations [(4)](#eq-room) and [(5)](#eq-length) is put in, something worth knowing comes out:

$$
R \approx \frac{a - 7.95}{7.18} \cdot \frac{f_s}{1 - D (f_c + f_p)/f_s}
$$
<a id="eq-whole"></a>

The first part says that every sample that comes in costs about eleven multiplications at {{stage_db}} dB, however few are kept. The second says when it costs more: as $D$ comes near to $f_s/(f_c+f_p)$, which is about 29 here, the room closes and the price grows
without end. A step by five uses 18 % of the way there. A step by twenty uses 70 %, and costs more than three times the least possible.

## Several stages

So the way down is divided. The first stage takes a large step while there is still much room. The next ones have less room, but far fewer samples to work on. With the rates $f_1, f_2, \dots$ after each stage it costs

$$
R = 2 \sum_i L_i f_i
$$
<a id="eq-sum"></a>

[Crochiere and Rabiner, 1975](#ref-crochiere1975) worked out how to choose the steps, and found that for large factors stages save a great deal, and that two or three of them are mostly enough.

waveglass takes the prime factors of the whole step, the largest first. For twenty they are 5, 2 and 2:

- From 8 to 1.6 MS/s with 37 coefficients, 118 million multiplications a second.
- From 1.6 MS/s to 800 kS/s with 19 coefficients, 30 million.
- From 800 to 400 kS/s with 41 coefficients, 33 million.

Together that is 182 million, against 306 million for the single stage. Look for a better order in the lab.

<!-- lab:stages -->

## Why this rate and no other

The new rate must be large enough for the widest thing that is to be received, and that is a broadcast station with stereo and RDS. How wide it is follows from a rule by [Carson, 1922](#ref-carson1922), from how far the frequency swings and from the highest frequency it carries:

$$
B = 2 (\Delta f + f_m)
$$
<a id="eq-carson"></a>

With a swing of 75 kHz and RDS at 57 kHz it comes to 264 kHz. The channel filter needs some room beside that, to fall. At 400 kS/s there are 200 kHz on each side of the station, and the filter ends at 170. At 300 kS/s there would be too little left, and at 800 every later stage would work twice as hard for nothing.

The number is also a whole part of all the rates the page offers, so every step on the way is a whole one. The step to the rate of the sound is not. That is why there is [a resampler](stage:resampler) at the end of the chain.

## Why the oscillator comes first

The NCO sees every sample, and that is work too. Could it not wait until there are fewer? It could. A filter for a station that lies elsewhere than at zero is the same filter, turned by the frequency of the station:

$$
g_k = h_k e^{2\pi i \nu k}
$$
<a id="eq-turned"></a>

After such a filter the rate may be lowered, and the oscillator runs only then, on a fifth of the samples. But the coefficients are now complex, so each of them costs twice as many multiplications, and they have to be computed again with every station you tune to. With 37 coefficients and a step by five this takes away more than it brings.

If the station is at zero, the filter has plain numbers for coefficients and they are the same wherever you listen. Those of the first half also repeat in the second, in the opposite order. A program may use that to halve the multiplications. The library does not. Reading from two ends at once would cost a processor a part of what it saves.

## Computing only what is kept

The name of the stage speaks of many phases. [Bellanger et al., 1976](#ref-bellanger1976) divided the filter into $D$ short ones, each with every $D$-th coefficient, and fed them in turn:

$$
y_m = \sum_{p=0}^{D-1} \sum_{q} h_{qD+p} x_{(m-q)D-p}
$$
<a id="eq-phases"></a>

It is equation [(1)](#eq-keep) with the sum in another order. Each short filter sees only every $D$-th sample, so it runs at the low rate. In a circuit this is worth a lot, because all of its parts can be slow. In a program the plain sum taken at every $D$-th place comes to
the same number of multiplications, and reads the memory in order, which processors like. So that is what the library does.

There is a cheaper way still. [Hogenauer, 1981](#ref-hogenauer1981) made filters that only add and subtract. Many radios on a chip have them in the first stage. They bend the edge of the channel, though, and hold back well only close to the multiples of the new rate. With numbers of 32 bits and a processor
that multiplies as fast as it adds there is little to gain by them here.

## What the lost samples leave behind

The samples thrown away were not in vain. The noise of the converter is spread over the whole band, and the filter lets through only the part of it that lies in the channel. The station passes whole. So it stands higher over the noise, by

$$
G = 10 \log_{10} D
$$
<a id="eq-gain"></a>

decibels. For a step by twenty that is 13 dB, as much as two more bits of the converter. This is how a radio with {{adc_bits}} bits plays a station cleanly although one step of its converter is coarse. Each kept sample is a mean of many, and a mean knows more than any of them. It even brings out a station weaker than one step of the converter, as long as something stronger or some noise keeps the converter moving. A signal that never crosses a step leaves no trace at all, and this is one more reason to turn up the gain until the noise of the antenna is seen.

It holds only as long as the noise is even. A disturbance made of single lines gains nothing by it: either it is in the channel or it is not.

## Whose fault is a false station

A strong station that is faintly heard where it does not transmit can come from several places in the receiver. How far it lies from its true place tells which one it was:

- A multiple of {{dsp_rate_ks}} kHz points to this stage. In waveglass it should not happen, and if you find it, it is a fault worth reporting.
- As far on the other side of the middle of the band means an image, made in the radio. [The article about the NCO](stage:nco) tells how to make sure.
- A multiple of the sample rate means that the radio's own filter let it through before the samples were made. It goes away or moves when you choose another rate.
- If it is gone when you lower the gain, a stage of the radio was overloaded.

The first and the third are the same thing in two places. Each time a rate is lowered or chosen, something has to stand guard before it.

## The delay

A filter that treats all frequencies alike delays them all by half of its length. With several stages the delays add up:

$$
\tau = \sum_i \frac{L_i - 1}{2 f_{i-1}}
$$
<a id="eq-delay"></a>

Here $f_{i-1}$ is the rate at which the stage reads. For the three stages above it comes to 2, 6 and 25 millionths of a second. Compared with the {{block_ms}} ms of a block, and with the supply of sound in the page, it cannot be noticed.

## An example in numbers

A station at 99.1 MHz is weak, and at 101.0 MHz stands a transmitter 40 dB stronger. The rate is {{default_rate_ms}} MS/s.

- After the NCO the strong one lies at 1.9 MHz. The nearest multiple of 400 kHz is 2 MHz, so it would land at -100 kHz, inside the channel.
- After the first stage the rate is 1.6 MS/s, and 1.9 MHz falls on 300 kHz. The filter of the first stage has to hold back only what lies above 1.43 MHz, and this does, so it is weakened by {{stage_db}} dB there.
- What is left of it stands 50 dB under your station, at 300 kHz. The second stage lets it through, since it does no harm there. The third would fold it to -100 kHz, so it holds back everything above 230 kHz and weakens it by {{stage_db}} dB once more.
- Of 8 million samples 400 thousand are left. Each is a pair of numbers of 32 bits, 3.2 MB a second.
- The noise of the converter in the channel has fallen by 13 dB.

## How it is made in waveglass

The library algoglyph gets the rate, the width of the channel and where it has to end, and makes the plan: the factors, the edges by equation [(3)](#eq-edge) and the filters. The rate must be a whole multiple of {{dsp_rate_ks}} kS/s, otherwise it refuses. This is why the page offers {{server_rates}} MS/s
and nothing between.

Each stage keeps the last $L-1$ samples from one block to the next, so no seam can be heard. A test cuts the same signal into blocks of several sizes and demands exactly the same numbers. Another puts a strong neighbour beside a station at 1.9 MHz and measures the sound.

If you change the width of the channel, the filters of the stages are made anew and their memory is emptied, while the NCO keeps its angle. It makes a gap of a few hundred samples, far too short to hear as silence.

The same rate comes out for every mode with sound, for a broadcast and for a voice on the airband. A narrower channel leaves more room by equation [(4)](#eq-room), so its filters are shorter.

## Limits

- Equation [(5)](#eq-length) is a rule of thumb. It was measured on every filter of the lab. The three that waveglass uses at {{default_rate_ms}} MS/s hold back 88 dB or more where {{stage_db}} were asked for. The shortest one in the lab, with 15 coefficients, reaches only 85, since the rule was made for long ones.
- The count of multiplications is not time. A processor does several at once, and waiting for memory can cost more than they do.
- Better filters of the same length exist. They would have to be searched for, while these come out of a formula in an instant, whatever width you set.
- What the radio itself folds, before the samples are made, cannot be removed here. That is the task of its own filter.
- A transmitter so strong that it overloads the converter does harm that no filter can undo.

## Conclusion

Samples may be thrown away once nothing is left in the band that could fall on the station. How long the filter must be is decided by the room between the station and the nearest strip that folds. While the rate is high there is plenty, so the large step comes first with a short filter, and the steep filter last, where
there are few samples. waveglass gets by with 60 % of the work of a single stage, holds strangers back by {{stage_db}} dB, and gains 13 dB over the noise of the converter as a gift.

Next in the chain: [the channel filter](stage:channel-filter), which cuts out exactly the width you set. How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-shannon1949"></a>C. E. Shannon: [Communication in the Presence of Noise](https://doi.org/10.1109/JRPROC.1949.232969). *Proceedings of the IRE* 37(1), 10-21, 1949.
2. <a id="ref-unser2000"></a>M. Unser: [Sampling: 50 years after Shannon](https://doi.org/10.1109/5.843002). *Proceedings of the IEEE* 88(4), 569-587, 2000.
3. <a id="ref-kaiser1980"></a>J. Kaiser, R. Schafer: [On the use of the I0-sinh window for spectrum analysis](https://doi.org/10.1109/TASSP.1980.1163349). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 28(1), 105-107, 1980.
4. <a id="ref-crochiere1975"></a>R. E. Crochiere, L. R. Rabiner: [Optimum FIR digital filter implementations for decimation, interpolation, and narrow-band filtering](https://doi.org/10.1109/TASSP.1975.1162719). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 23(5), 444-456, 1975.
5. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
6. <a id="ref-bellanger1976"></a>M. Bellanger, G. Bonnerot, M. Coudreuse: [Digital filtering by polyphase network: application to sample-rate alteration and filter banks](https://doi.org/10.1109/TASSP.1976.1162788). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 24(2), 109-114, 1976.
7. <a id="ref-hogenauer1981"></a>E. B. Hogenauer: [An economical class of digital filters for decimation and interpolation](https://doi.org/10.1109/TASSP.1981.1163535). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 29(2), 155-162, 1981.
<!-- references:end -->
