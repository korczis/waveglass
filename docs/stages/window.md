# Blackman-Harris window

## Abstract

A spectrum is computed from a short piece of the signal, and the cut at both ends of that piece leaves marks in the
result. A strong station then spreads over the whole picture and buries the weak ones beside it. A window, a curve that fades the
piece in and out, moves that fault to where it does no harm. This article derives what a window of a few cosines does to a carrier,
explains why waveglass uses the one with four terms named after Blackman and Harris, and counts what it costs: sharpness, some noise and
some of the samples. Three labs let you build a window of your own, read a carrier that lies between two bins, and look for a weak station beside
a strong one.

## The question, and how to read this

How can a spectrum show a station a thousand million times weaker than its neighbour, if all it has is {{default_fft}} samples?

- If you want to know why the peaks in the picture are as wide as they are, read "What it costs".
- If you compare levels or frequencies, read "Between two bins".
- If you choose a window for a program of your own, read all of it and begin with the first lab.

A block has $N$ samples taken at the rate $f_s$. A bin is one point of the spectrum, $f_s/N$ wide, and $x$ is a distance in bins. Levels are in
decibels, and a carrier at full scale reads 0 dBFS.

## What a cut does

The [FFT](stage:fft) takes the block as if it repeated for ever. If a carrier makes a whole number of turns in the block, its end fits its beginning and the spectrum has one line.
Otherwise there is a jump at the seam, and a jump contains every frequency. [Schuster, 1898](#ref-schuster1898) met this
when he looked for hidden periods in the weather: a period that does not fit the span of the records raises false ones beside it.

Without a window the level at a distance of $x$ bins from a carrier is

$$
S(x) = \left|\frac{\sin \pi x}{\pi x}\right|
$$
<a id="eq-plain"></a>

It is zero at every whole $x$, and between them it falls only as $1/x$. The highest skirt is 13 dB under the carrier. A hundred bins away there are still
-50 dB. A broadcast transmitter near you can be 70 dB stronger than a distant one, so without a window it would cover the whole
span.

## A constant and three cosines

A window multiplies each sample by a weight that is large in the middle and nearly zero at the ends. The one used here is a constant and three cosines:

$$
w_n = a_0 - a_1\cos\frac{2\pi n}{N} + a_2\cos\frac{4\pi n}{N} - a_3\cos\frac{6\pi n}{N}
$$
<a id="eq-window"></a>

$$
a_0 = 0.35875 \qquad a_1 = 0.48829 \qquad a_2 = 0.14128 \qquad a_3 = 0.01168
$$
<a id="eq-terms"></a>

The idea of building a window from cosines is old. [Blackman and Tukey, 1958](#ref-blackman1958) used a constant and two of them. Its charm lies in the spectrum:
a cosine that turns $k$ times in the block only shifts the shape of equation [(1)](#eq-plain) by $k$ bins to each side. The spectrum of the whole
window is therefore a sum of a few shifted copies, and for a long block it can be put together:

$$
W(x) = \frac{x \sin \pi x}{\pi} \sum_{k} \frac{(-1)^k a_k}{x^2 - k^2}
$$
<a id="eq-shape"></a>

The skirts of the copies have opposite signs. With the right weights they cancel each other. One cosine takes the highest skirt from 13 dB to 43 dB under the
carrier, two to 70 dB, and three to 92 dB. [Harris, 1978](#ref-harris1978) compared
the windows known in his time by one set of measures, and gave the four numbers above. [Nuttall, 1981](#ref-nuttall1981) corrected some of his figures and showed how to trade the
nearest skirt for a faster fall of the far ones.

<!-- lab:taper -->

## The skirts far away

Two things decide how a window behaves: how high its nearest skirts are, and how fast the far ones fall. The second depends on the ends of the block.
If the window ends at zero, the seam has no jump. If its slope is zero there too, it has no corner. Each such smoothness makes the skirts fall
faster. The window with one cosine ends at zero, and its skirts fall as $1/x^3$. The one used here ends very near zero, but not at it:

$$
w_0 = a_0 - a_1 + a_2 - a_3 = 0.00006
$$
<a id="eq-ends"></a>

Far from the carrier that small jump is all that remains, and the level comes to

$$
S(x) \approx \frac{w_0}{a_0\,\pi x}
$$
<a id="eq-far"></a>

At 100 bins that is -125 dB. The skirts fall slowly there, but from so low a start that nobody can see it. A window that ended at zero exactly would fall faster and stand higher near the
carrier. For a picture of a band it is the near neighbours that matter, so this is the better bargain.

## Four windows side by side

The measures of this article, for the windows of the labs:

- **None.** Nearest skirt -13 dB, noise of 1 bin, two carriers told apart at 1.21 bins, up to 3.9 dB lost between bins. The sharpest, and useless beside anything strong.
- **Hann**, one cosine at 0.5. Nearest skirt -31 dB, 1.5 bins, 2.00 bins, up to 1.4 dB. A good choice when nothing in the picture is more than 30 dB stronger than what you look for.
- **Hamming**, one cosine at 0.46. Nearest skirt -43 dB, 1.36 bins. It ends well above zero, so its far skirts stay near -60 dB for a long way.
- **Blackman-Harris**, three cosines. Nearest skirt -92 dB, 2.00 bins, 2.67 bins, up to 0.8 dB.

From top to bottom the skirts sink and the peak grows wider. No window is best in both, which is why programs for measuring let you choose. waveglass does not.
A radio's picture always has something strong in it, and a choice that is wrong for most stations would only be one more thing to get wrong.

## Why 92 decibels are enough

More terms would press the skirts lower still. It would not show anything more, because a second limit comes first. A radio with $b$ bits makes
noise by rounding ([the hardware guide](guide:hardware) derives it). Spread over $N$ bins, each of which gathers the noise of $\beta$ bins, it stands at

$$
P_{\mathrm{bin}} = -6.02\,b - 1.76 - 10\log_{10} N + 10\log_{10}\beta
$$
<a id="eq-limit"></a>

For {{adc_bits}} bits, $N$ = {{default_fft}} and $\beta$ = 2 that is -83 dBFS. The skirt of a carrier at full scale stands at {{window_db}} dBFS, 9 dB lower. So the strongest carrier the radio
can take without clipping hides nothing beside itself that its converter would not hide anyway. With a window of one cosine
the skirts would stand 40 dB over that noise, close to the carrier.

A radio with 12 or 14 bits and a long block goes under -92 dBFS. There the skirts of a very strong station could be seen. waveglass uses
the same window for all of them, and this is where it would first need another.

<!-- lab:leakage -->

## What it costs

**Sharpness.** The main lobe of a window with $K$ cosines reaches $K + 1$ bins to each side. For this one it is 4, against 1 without a window. Two equally strong
carriers are seen as two if they are farther apart than the width of the lobe 6 dB down:

$$
\Delta f = 2.67\,\frac{f_s}{N}
$$
<a id="eq-resolve"></a>

At {{default_rate_ms}} MS/s and {{default_fft}} samples a bin is {{default_rbw_khz}} kHz wide, and $\Delta f$ is 5.2 kHz. Two channels of the airband 8.33 kHz apart can be told from each other, two carriers
3 kHz apart cannot. A longer block helps, and it is the only thing that does.

A longer block takes longer to fill, though. It lasts $N/f_s$, which is 0.5 ms at the default settings and 8 ms for one sixteen times as long. Whatever happens within that time is
smeared into one line of the picture: the pulses of a [remote control](band:433-mhz-ism), the two tones of a data signal, the start of a call. What is gained in frequency is
lost in time, and no window changes the product of the two. That is why the size of the block is a setting of the radio and the window is not.

**Noise.** A bin sees through the whole main lobe, so it also gathers more noise than its own width. How much is the noise bandwidth:

$$
\beta = \frac{\sum_k c_k a_k^2}{a_0^2} \qquad c_0 = 1 \qquad c_{k>0} = \tfrac{1}{2}
$$
<a id="eq-noise"></a>

It is 2.00 bins, which is 3 dB. A carrier therefore stands 3 dB less over the noise than it would without a window, if it lay exactly on a bin. What you gain in return
is that it does so beside any neighbour.

**Samples.** The ends of the block have hardly any weight. About half of the information in the noise is given up with them. [Welch, 1967](#ref-welch1967) lets the blocks
overlap by half, so that what one block fades out the next one sees whole. waveglass does not overlap them. It takes {{spectra}} blocks in a row for one picture and
{{frame_hz}} pictures a second, and leaves most of the samples out anyway. Overlapping would make the picture a little calmer and the work twice as large.

## Between two bins

A carrier seldom lies on a bin. If it lies $\delta$ aside, the nearest bin reads it lower by

$$
L(\delta) = 20\log_{10}\frac{W(\delta)}{W(0)}
$$
<a id="eq-loss"></a>

Halfway between two bins that is 3.9 dB without a window, 1.4 dB with one cosine and 0.8 dB with this one. The wide main lobe is flat on top, and that is its
hidden merit: the level you read is right to within a decibel, wherever the station lies.

The place between the bins can be found too. In decibels the top of this lobe is almost a parabola. From the strongest bin $b$ and its neighbours $a$ and $c$ comes

$$
\delta \approx \frac{1}{2}\cdot\frac{a - c}{a - 2b + c}
$$
<a id="eq-parabola"></a>

The library the radio is built from ([algoglyph](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md)) computes just that beside every peak it finds. waveglass does not use it yet: it names a peak by the middle
of its column, and the station plan or the receiver says the rest. For a carrier without noise the error of this window is under 0.005 of a bin, which at the default settings is under 10 Hz. Without a window
it can be a sixth of a bin. With noise the error grows, and averaging makes it smaller again.

<!-- lab:between -->

## An example in numbers

A local transmitter reads -10 dBFS. On a channel 400 kHz away there is a distant one at -75 dBFS, 65 dB weaker. The sample rate is {{default_rate_ms}} MS/s and
the block has {{default_fft}} samples, so the two are 205 bins apart.

- Without a window the skirt of the strong one falls as $1/(\pi x)$. At 205 bins it is 56 dB under the carrier, at -66 dBFS. The distant station, 9 dB lower, is not in the picture.
- With one cosine, the window named after Hann, the far skirts fall as $1/x^3$. At this distance they are far under everything else, and the station is seen.
- With the window used here the skirt is at least 92 dB under the carrier, so under -102 dBFS. The noise of the converter, at -83 dBFS, is higher. The station stands 8 dB over it.

So with a wide gap a simpler window would do as well. The difference shows near the carrier. A station 10 bins away from the strong one, 20 kHz, would stand beside a skirt of about -68 dB with one cosine. With three
it is again at least -92 dB. Narrow channels beside a strong neighbour are what this window is for.

## What to look for in the picture

You can see the window at work in [the radio](site:app/?f=98.000&sr=8&m=wfm), beside every station.

- A lone carrier is a peak with a round top and steep sides, a few bins wide where it comes out of the noise. That is the main lobe, not the
  transmitter. A narrower one does not exist in this picture.
- Make the block longer. The peak of a carrier gets narrower and stands higher over the noise, by 3 dB for each doubling. A broadcast station stays as wide as it was, because it really is that wide.
- A skirt that falls smoothly on both sides of a strong station and reaches far is not the window's. It is the noise of an oscillator, in the transmitter or in the radio.
- A forest of thin lines around a strong station, all as wide as a carrier, is not the window's either. The converter is overloaded, and [less gain](guide:hardware) helps.

## How it is made in waveglass

The window is computed once, when the radio starts or when you change the size of the block. Its weights are divided by their mean $a_0$, so that a carrier on a bin reads its own level,
and each sample is multiplied by one of them. That is {{default_fft}} multiplications for I and as many for Q in each block, far less than the FFT after it needs.

The code is in algoglyph, the library the receiver is built from ([ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md)). The server and the
page run the same source, the one natively, the other as WebAssembly. A block with a sample that is not a number is thrown away whole, because after the transform a
single one would stand in every bin.

The result goes into the [waterfall](stage:waterfall) and into the search for stations. If the block has more bins than the picture has columns, each column shows the highest of its bins, so a narrow carrier is
not averaged away.

## How the numbers here were checked

The equations of this article are not only quoted. A test computes the spectrum of a sampled window of 4096 weights by its definition, a sum over all of them, and compares it with
equation [(4)](#eq-shape) for three windows at seven distances. They agree to five decimal places. Another reads a carrier between two bins in the way the last lab does and holds the loss to equation [(10)](#eq-loss). The highest skirts of the windows named after Hann and Hamming come out as the literature gives them. The tests run
with every change of the program, so a lab that no longer tells the truth cannot be published.

## Limits

- Equation [(4)](#eq-shape) holds for a long block. With {{default_fft}} samples the difference is far under anything that can be drawn.
- The labs compute without noise, and without the rounding of the weights to 32 bits. What that rounding adds has not been measured here.
- The window acts on the picture only. The sound goes another way, through the [channel filter](stage:channel-filter), and hears nothing of it.
- A strong station also makes signals that no window removes: harmonics of the converter, its mirror image, and the noise of the oscillator that tunes the radio. They were there before the window.
- A burst shorter than the block is weighed by the place it falls on. Near an end of the block it is seen much weaker than it is.
- Which window would be best for a radio with more bits has not been tried here. Neither has any window been compared by ear or by eye, by people who look for weak stations every day.

## Conclusion

A window does not remove the fault of a finite block, it chooses its shape. The one with three cosines keeps the carrier within four bins and leaves no other bin more than a part in a thousand million of its power. For a radio with {{adc_bits}} bits that is under its own noise, so what stands in the picture beside a strong station is really there. The price is a peak
2.67 bins wide, and it is paid with longer blocks.

Next in the chain: [the FFT](stage:fft), which turns the weighed block into a spectrum. How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-schuster1898"></a>A. Schuster: [On the investigation of hidden periodicities with application to a supposed 26 day period of meteorological phenomena](https://doi.org/10.1029/TM003i001p00013). *Terrestrial Magnetism* 3(1), 13-41, 1898.
2. <a id="ref-blackman1958"></a>R. B. Blackman, J. W. Tukey: [The measurement of power spectra from the point of view of communications engineering — Part I](https://doi.org/10.1002/j.1538-7305.1958.tb03874.x). *Bell System Technical Journal* 37(1), 185-282, 1958.
3. <a id="ref-harris1978"></a>F. J. Harris: [On the use of windows for harmonic analysis with the discrete Fourier transform](https://doi.org/10.1109/PROC.1978.10837). *Proceedings of the IEEE* 66(1), 51-83, 1978.
4. <a id="ref-nuttall1981"></a>A. Nuttall: [Some windows with very good sidelobe behavior](https://doi.org/10.1109/TASSP.1981.1163506). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 29(1), 84-91, 1981.
5. <a id="ref-welch1967"></a>P. Welch: [The use of fast Fourier transform for the estimation of power spectra: A method based on time averaging over short, modified periodograms](https://doi.org/10.1109/TAU.1967.1161901). *IEEE Transactions on Audio and Electroacoustics* 15(2), 70-73, 1967.
<!-- references:end -->
