# FFT

## Abstract

The FFT turns a block of samples into a spectrum: how strong the signal is at each frequency. Computed by its definition that would take a hundred and thirty million operations for one block.
The fast way takes under two hundred thousand and gives the same numbers. This article shows where the saving comes from, what the transform of waveglass does in each pass, how large its
rounding error is and how a longer block and an average of more blocks bring a weak station out of the noise. In one lab you watch the energy of a tone gather, pass by pass, in one place of
memory. In the other you dig a carrier out of the noise with as little signal as you can.

## The question, and how to read this

How can a radio, or a page in a browser, compute spectra of millions of samples a second beside everything else it does?

- If you want to know what a point of the spectrum means, read "What it computes".
- If you wonder why it is fast, read "Halving the work" and try the first lab.
- If you look for weak stations, go to "Longer or more".

The block has $N$ samples $x_n$, each a pair of numbers I and Q taken together as one complex number. The sample rate is $f_s$. An operation is one addition or one multiplication of two real numbers.

## What it computes

For every frequency the transform asks one question: how much does the block look like a tone that turns $k$ times in it? It turns the block back by that tone and adds up what remains:

$$
X_k = \sum_{n=0}^{N-1} x_n W^{kn} \qquad W = e^{-2\pi i / N}
$$
<a id="eq-definition"></a>

If the block holds just that tone, all the turned samples point the same way and the sum is large. Any other tone keeps turning, and its samples cancel. The points of the spectrum, called bins, lie

$$
\Delta = \frac{f_s}{N}
$$
<a id="eq-bin"></a>

apart. At {{default_rate_ms}} MS/s and {{default_fft}} samples that is {{default_rbw_khz}} kHz. Because the samples are complex, the spectrum tells frequencies above the tuned one from those below it: bins over $N/2$ are the negative
ones. The picture puts them to the left, so the tuned frequency stands in the middle.

A tone between two bins looks a little like all of them. What to do about that is the subject of [the window](stage:window), which comes before this stage.

## Halving the work

Equation [(1)](#eq-definition) needs $N$ complex multiplications and additions for each of $N$ bins. That is eight operations each time, so

$$
C_{\mathrm{def}} = 8N^2
$$
<a id="eq-slow"></a>

For {{default_fft}} samples it is 134 million. But most of them repeat. Take the even bins alone, $k = 2r$. The tone of an even bin makes a whole number of turns in half of the block, so it treats the first half and
the second in the same way, and the two can be added before anything is turned. For an odd bin the second half comes with the opposite sign:

$$
X_{2r} = \sum_{n=0}^{N/2-1} (x_n + x_{n+N/2})\, W^{2rn}
$$
<a id="eq-even"></a>

$$
X_{2r+1} = \sum_{n=0}^{N/2-1} (x_n - x_{n+N/2})\, W^n\, W^{2rn}
$$
<a id="eq-odd"></a>

Each of these is again a transform, half as long. One of $N$ samples has become two of $N/2$, for the price of one pass over the block. The same is then done to the halves, to their halves, and so on, until one sample
is left. That takes $\log_2 N$ passes, twelve for {{default_fft}} samples. A pass costs $5N$ operations: for each of $N/2$ pairs there is a complex sum, a complex difference and a complex multiplication, ten in all.

$$
C_2 = 5N \log_2 N
$$
<a id="eq-fast"></a>

That is 246 thousand, 546 times less than by the definition. For a block four times as long the saving would be almost four times larger again.

## Four samples by hand

The whole method fits into four samples. Let them be 1, i, -1 and -i, a tone that turns once in the block. Here $W = -i$, a turn by a quarter of a circle back.

- **First pass, sums.** The first sample with the third, 1 - 1 = 0, and the second with the fourth, i - i = 0. The even bins get nothing.
- **First pass, differences.** 1 + 1 = 2, and i + i = 2i. The second is turned by $W$ and becomes 2 too.
- **Second pass, upper half.** From 0 and 0 come bins 0 and 2, both empty.
- **Second pass, lower half.** 2 + 2 = 4 is bin 1, and 2 - 2 = 0 is bin 3.

All the energy is in bin 1, as it should be: the tone turned once. Four samples of strength 1 have become one value of strength 4. That took 40 operations by equation [(6)](#eq-fast) against 128 by the definition. The lab does the same with sixteen samples.

<!-- lab:butterfly -->

## An old idea

The method is known by the names of [Cooley and Tukey, 1965](#ref-cooley1965). Their paper has five pages, and it came at the moment when computers could use it. The idea was older. [Danielson and Lanczos, 1942](#ref-danielson1942) had
used the halving for sums by hand, to evaluate how X-rays scatter from liquids. And [Heideman et al., 1984](#ref-heideman1984) traced it to Gauss, who wrote it down about 1805 when he computed the orbits of asteroids, two years
before Fourier presented his series.

For a radio it means that a spectrum is cheap. Before it, whoever wanted to see a band built a receiver that swept across it, one frequency after another, and missed what happened elsewhere. With it all the frequencies are
seen at the same moment.

## Four at a time

A processor spends much of its time fetching numbers from memory. If two passes are joined into one, each number is fetched half as often. The multiplications shrink too: of four values that come out of such a double step, one needs
none, and turning by a quarter of a circle only swaps I and Q. The transform used here works so, by fours, and its cost comes to

$$
C_4 = N\left(\tfrac{17}{2}\log_4 N - \tfrac{9}{2}\right)
$$
<a id="eq-four"></a>

For {{default_fft}} samples, six double passes, it is 190 thousand operations, or 47 for each sample. The last pass turns nothing, which is where the subtracted part comes from. If the length is not a power of four, one single pass is left for the end.

There are ways that take fewer operations still. [Frigo and Johnson, 2005](#ref-frigo2005) describe a program which measures many of them on the machine it runs on and takes the fastest, and show that the count of operations
says little about the winner. waveglass does not go so far. It needs few lengths ({{fft_sizes}}), one piece of code that is the same in the server and in the page, and an answer that is
the same on both.

## Where the bins lie

The transform writes its results over its input, so it needs no second block of memory. The price is their order. The first pass puts even bins into the upper half and odd ones into the lower, the second sorts each half by the next binary digit,
and in the end bin $k$ lies where its binary digits read backwards say. The lab above shows it: a tone that turns 3 times, 0011, ends in place 12, 1100.

The radio does not put them in order after each block. It adds up the powers where they lie, and looks up the right place only once, when the picture is made. The table of places is computed when the size of the block is chosen,
as are the values of $W$. Each of those is computed on its own from the sine and the cosine. Computing one from the last would be quicker, and would let the error grow with every step.

## What is thrown away

Each bin is a complex number. It has a strength and an angle, and the angle says at which point of its turn the tone was when the block began. The spectrum of the radio keeps the power alone:

$$
P_k = \frac{|X_k|^2}{(\sum_n w_n)^2}
$$
<a id="eq-power"></a>

The divisor is the sum of the weights of the window, so a carrier at full scale reads 0 dBFS whatever the length of the block. The angle depends on the moment when the block started, which has no meaning for a picture. And only powers may be averaged: the angles of
two blocks differ, so the mean of the complex values of a steady tone could be anything down to zero.

With the angles the block could be put together again from its bins, exactly. From the powers it cannot. Somebody who is sent the picture from this radio can see that a station is on the air, but cannot hear from it what it says.

## How exact it is

The numbers have 24 bits of precision, about seven decimal digits. Each operation rounds. [Schatzman, 1996](#ref-schatzman1996) examined how the errors add up. If the values of $W$ are exact, the error grows only as the square root of the number of passes:

$$
\varepsilon \sim u \sqrt{\log_2 N} \qquad u = 2^{-24}
$$
<a id="eq-rounding"></a>

A test of this article measures it on a transform that works by twos in the same precision, fed with noise: the error is 143 dB under the signal for 64 samples, 141 dB for 4096 and 140 dB for 65536. A thousand times more samples cost less than
4 dB. The skirts of the window stand at {{window_db}} dB and the noise of a radio with {{adc_bits}} bits higher still, so nobody will ever see this error in the picture.

## Longer or more

A carrier with the power $C$ and noise with the power $P$ over the whole width are given. How far does the carrier stand over the noise in the spectrum? The carrier falls into one bin. The noise is shared by all of them, and each gathers that of
$\beta$ bins, 2.00 for the window used here:

$$
R = \frac{N}{\beta}\cdot\frac{C}{P}
$$
<a id="eq-over"></a>

Each doubling of the block brings 3 dB. With {{default_fft}} samples a carrier 20 dB weaker than all the noise together stands 13 dB over it, clearly visible. That is not a trick. The spectrum looks at a small piece of the band at a time, and there is
little noise in a small piece.

The noise itself is restless, though. In a single spectrum the level of a bin scatters by 5.6 dB, and among thousands of bins some always stand 8 or 9 dB over the mean. A weak carrier is lost among them. The mean of $M$ blocks is
calmer:

$$
s \approx \frac{4.34}{\sqrt{M}}\ \mathrm{dB}
$$
<a id="eq-scatter"></a>

The radio averages {{spectra}} blocks for a picture, so $s$ is about 1.5 dB. Averaging does not raise the carrier by anything. It makes the noise so flat that a small rise can be seen.

With a given amount of signal, $NM$ samples, one can have longer blocks or more of them. For a carrier that does not change, longer is better. For a station with speech, whose signal is a few kilohertz wide, a bin narrower than that gains nothing. And for a pulse
the best block is as long as the pulse.

<!-- lab:patience -->

## An example in numbers

The radio runs at {{default_rate_ms}} MS/s with blocks of {{default_fft}} samples.

- One picture takes {{spectra}} blocks, which is {{block_samples}} samples or {{block_ms}} ms of signal.
- There are {{frame_hz}} pictures a second, so {{ffts_s}} transforms a second. By equation [(7)](#eq-four) that is 15 million operations a second. By the definition it would be 11 thousand million.
- The pictures look at {{seen_pct}} percent of the signal. The rest goes by unseen, though not unheard: the sound is made from every sample.
- To look at all of it would take 1953 transforms a second, 372 million operations. A computer of today can do that. A line of the picture for each of them could not be seen by anybody.
- The {{default_fft}} bins are then shown as {{display_bins}} columns, each with the highest of its four.

The pictures therefore miss a pulse shorter than a tenth of a second more often than they catch it. Where pulses matter, as with [remote controls](band:433-mhz-ism), the receiver made for them reads all the samples itself.

## What to look for in the picture

Open [the radio](site:app/?f=98.000&sr=8&m=wfm) and change the size of the block.

- The noise between stations sinks by 3 dB with each doubling. It is the noise of a bin, and the bin got narrower. The radio did not get better.
- The level of a carrier stays where it was, because all its power still falls into one bin.
- A broadcast station sinks with the noise. Its power is spread over many bins, and each now holds less of it.
- The line at the very centre does not come from the air. It is a constant that the converter of the radio adds, and a constant is a tone that turns zero times.

So compare levels only between pictures with the same block. A figure like "-80 dBFS of noise" says nothing without the width of the bin.

## How the numbers here were checked

The counts of operations follow from the code: a double pass has 16 additions and three complex multiplications for four values, and the last one has only the additions. The first lab runs the pass of equations [(4)](#eq-even)
and [(5)](#eq-odd), and a test holds four of its passes to equation [(1)](#eq-definition) on sixteen random samples, each bin in the place its digits say. The second lab is held to equation [(10)](#eq-over): with 64 blocks of
1024 and of 4096 samples the carrier stands where it should to within 0.8 dB. The error of rounding is measured anew with every change, and must stay 135 dB under the signal.

## How it is made in waveglass

The transform is in algoglyph, in one file of plain Rust ([ADR 0002](file:.ai/repo/adrs/0002-dsp-in-algoglyph.md)). The server runs it natively, the page as WebAssembly. It is planned once for a length and then works without asking for memory. Its
tests hold it to equation [(1)](#eq-definition), computed the slow way in double precision.

The powers are added in double precision, because the sum of many blocks would lose the small ones otherwise. A frame is made of whole blocks only. A block is never put together from two moments, since the join would look like a pulse.

What comes out goes to [the waterfall](stage:waterfall), to the measure of the noise floor and to the search for peaks.

## Limits

- The count of operations is not time. How long a transform takes depends on the processor and its memory, and has to be measured on it.
- The rounding error was measured on the lab's transform by twos, not on the library's by fours. The library's makes fewer operations, so it is expected to be no worse.
- The lab with the carrier draws its noise from one fixed seed. With another the figures would differ by a decibel or so.
- Equation [(11)](#eq-scatter) is good for eight blocks and more. For a single one the levels in decibels do not scatter evenly: they fall far down more often than they jump up.
- All of this takes the signal to be the same through the block. What changes meanwhile is smeared: a carrier that drifts by three bins during one block is spread over three bins, and stands lower in each of them.

## Conclusion

The FFT computes nothing new. It leaves out what the definition computes over and over, and that turns 134 million operations into 190 thousand. This is why a page in a browser can show a band live. The length of the block then decides what is seen: longer ones find weaker and
closer carriers, shorter ones follow what changes, and the average of several calms the noise in between.

Next in the chain: [the waterfall](stage:waterfall), which lays the spectra one under another. How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-cooley1965"></a>J. W. Cooley, J. W. Tukey: [An algorithm for the machine calculation of complex Fourier series](https://doi.org/10.1090/S0025-5718-1965-0178586-1). *Mathematics of Computation* 19(90), 297-301, 1965.
2. <a id="ref-danielson1942"></a>G. C. Danielson, C. Lanczos: [Some improvements in practical Fourier analysis and their application to X-ray scattering from liquids](https://doi.org/10.1016/S0016-0032(42)90767-1). *Journal of the Franklin Institute* 233(4), 365-380, 1942.
3. <a id="ref-heideman1984"></a>M. T. Heideman, D. H. Johnson, C. S. Burrus: [Gauss and the history of the fast Fourier transform](https://doi.org/10.1109/MASSP.1984.1162257). *IEEE ASSP Magazine* 1(4), 14-21, 1984.
4. <a id="ref-frigo2005"></a>M. Frigo, S. G. Johnson: [The design and implementation of FFTW3](https://doi.org/10.1109/JPROC.2004.840301). *Proceedings of the IEEE* 93(2), 216-231, 2005.
5. <a id="ref-schatzman1996"></a>J. C. Schatzman: [Accuracy of the discrete Fourier transform and the fast Fourier transform](https://doi.org/10.1137/S1064827593247023). *SIAM Journal on Scientific Computing* 17(5), 1150-1166, 1996.
<!-- references:end -->
