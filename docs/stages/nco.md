# NCO

## Abstract

To listen to one station, the receiver first moves it to the middle of the band, to the frequency zero. It does so by multiplying every sample by a number
that turns at the frequency of the station, the other way. What makes that number is called a numerically controlled oscillator, NCO for short. This article shows why the number must be complex and what a plain cosine
would do, how an oscillator is made from a counter, and how its small errors come back as stations that are not there. It then
measures four ways of making one. The one waveglass uses is wrong by less than a part in a thousand million. In two labs you bring a station to zero, and find out how
far an oscillator strays.

## The question, and how to read this

The radio hears {{default_rate_ms}} MHz at once. How does a program pick out one station from it, without touching the radio?

- If you want to know what the oscillator does to the band, read "Turning the band" and try the first lab.
- If you heard of mirror images in receivers, read "Why a cosine is not enough".
- If you program one yourself, read from "A counter that goes round" on.

The samples $x_n$ are pairs of numbers I and Q, taken together as one complex number, at the rate $f_s$. The station lies $f_0$ from the
middle of the band, to the right if $f_0$ is positive. A turn is one whole circle, and the share of a turn made in one sample is $\nu = f_0/f_s$.

## Turning the band

A carrier in complex samples is a hand of a clock that goes round evenly. How fast it turns is its frequency, and which way it turns says whether it lies above the middle or below. If you look at the hand from
a table that turns with it, it stands still. That is all the oscillator does:

$$
y_n = x_n e^{-2\pi i \nu n}
$$
<a id="eq-mix"></a>

Every other signal is turned by the same amount. So the whole spectrum moves, and its shape does not change:

$$
Y(f) = X(f + f_0)
$$
<a id="eq-shift"></a>

Sampled frequencies lie on a circle, since a hand that makes one whole turn more between two looks gives the same samples. What is pushed out on the left
therefore comes in on the right. Nothing is lost. For the station in the middle it does not matter what happens at the edges, because
[the decimation](stage:decimation) removes it next.

In a radio with coils and valves the same job is done by an oscillator and a mixer, and you turn a knob to change it. Here it is a multiplication. It can be changed from one sample to the next, it does not warm up, and
two receivers can listen to two stations in the same band without knowing of each other.

## Why a cosine is not enough

A simple mixer has one input for the oscillator, and multiplies by a cosine. But a cosine is made of two hands that turn in opposite ways:

$$
\cos 2\pi\nu n = \frac{1}{2} e^{2\pi i \nu n} + \frac{1}{2} e^{-2\pi i \nu n}
$$
<a id="eq-cosine"></a>

One half moves the band to the left and the other to the right. The station from $f_0$ arrives at zero, and so does whatever lies at $-f_0$. That
second one is called the image. When both lie on one place, no filter can part them. The wanted station has also lost half of its height, which is 6 dB.

<!-- lab:mixer -->

## What radios do about the image

Radio builders fought the image from the beginning, with filters before the mixer. [Weaver, 1956](#ref-weaver1956) found a way to do without the sharp ones: use two mixers, a quarter of a turn apart, and join their
results so that the image cancels. The pair of results is what we call I and Q today, and together they are the complex product of equation [(1)](#eq-mix).

Receivers on a chip took it up. [Abidi, 1995](#ref-abidi1995) described how one can bring a station straight to zero without any stage between, and what goes wrong then. The two
branches are never quite alike, so a weak image stays. And the oscillator leaks into its own input, which shows as a line exactly in the middle of the band.

You can see both in waveglass. The first is a faint twin of a strong station, on the other side of the middle and as far from it. The second is the reason why the page never puts your station in the middle: if it lay too close to the line,
the page moves the radio a little to the side, and the oscillator described here makes up for it. In the numbers themselves the two branches are exactly alike. The NCO adds no image and no line of its own.

## A counter that goes round

An oscillator needs the angle of each sample. The angle grows by the same step each time, and whole turns do not matter. So it is enough to keep the rest:

$$
\varphi_{n+1} = (\varphi_n + \nu) \bmod 1
$$
<a id="eq-phase"></a>

[Tierney et al., 1971](#ref-tierney1971) built it from a binary counter that overflows by itself, and a table of sines. A counter of $B$ bits to which $M$ is added
at every sample gives the frequency

$$
f_0 = \frac{M}{2^B} f_s
$$
<a id="eq-counter"></a>

With 32 bits at 8 MS/s one step of $M$ is two thousandths of a hertz. Such circuits are in signal generators, telephones and most radios with a display.

The table is the weak point. It cannot have a row for each of four thousand million angles, so only the first $P$ bits of the counter choose the row and the rest is dropped. The angle is then wrong in a way
that repeats, and what repeats makes lines in the spectrum. [Nicholas and Samueli, 1987](#ref-nicholas1987) worked out where they lie and how high. The highest one is about

$$
S \approx -6.02 P
$$
<a id="eq-spur"></a>

decibels against the oscillator. A table of 1,024 rows has $P = 10$ and lines at -60 dB.

There is another way. [Volder, 1959](#ref-volder1959) found how to turn a number by any angle with additions and shifts alone, for a computer in an aircraft. His method still makes oscillators in chips today.
A processor that multiplies as fast as it adds does not need it.

## A false line is a false station

Why should a line at -60 dB matter? Because the oscillator multiplies the whole band, and every line of it brings its own part of the band to zero. A line at the distance $d$ from the
oscillator brings what lies $d$ from your station, lowered by $S$. In your channel stands

$$
L = L_d + S
$$
<a id="eq-reciprocal"></a>

where $L_d$ is the level of the strong station there. Take a distant station at -90 dBFS and a near one at -20 dBFS. With $S = -60$ dB the near one appears in the channel of the distant one at -80 dBFS, ten decibels above it. You would hear
the wrong station, at a frequency where it does not transmit.

It follows how good the oscillator must be: its errors have to lie further down than the difference between the strongest and the weakest signal. With samples of {{adc_bits}} bits and a narrow channel that can be about a hundred decibels. A small table is not enough.

## A number that is turned

A program has no need to compute a sine for each sample. It can keep the last value and turn it by one step:

$$
z_{n+1} = z_n e^{-2\pi i \nu} \qquad z_0 = e^{-2\pi i \varphi_0}
$$
<a id="eq-turn"></a>

That is four multiplications and two additions. The sine and the cosine are computed only once, for the step. But each result is rounded, and the next one is made from the rounded one. The errors add up. [Goldberg, 1991](#ref-goldberg1991) explains how such errors come about, and
gives the size of a single one: half of the last digit, $u$ in proportion. After $n$ samples the error of the oscillator is at most about

$$
|e_n| \lesssim 2 n u
$$
<a id="eq-error"></a>

With numbers of 32 bits $u$ is six hundredths of a millionth. That sounds like little. But at {{default_rate_ms}} million samples a second it can reach a tenth of the oscillator within a second.
With 64 bits $u$ is a tenth of a thousandth of a millionth of a millionth, and the same would take more than a year.

The second lab makes the same frequency in four ways, and compares each with the exact one. Watch which of the lines are flat and which climb.

<!-- lab:drift -->

## What the lab shows

The table has the largest error at the beginning and it never changes. A number of 32 bits begins far better. At most frequencies its error then doubles with each doubling of the time, and at an unlucky one it is worse than the table after a million samples. A frequency that divides
the rate evenly may show no error at all, which makes it a poor choice for a test.

With 64 bits both of the last two ways are good enough for any radio. They differ in what they let grow. If the number is set anew at every block, the errors of its turning end with the block. There remains the rounding of $\nu$ itself. It is no false line. It is a frequency
that misses the one you asked for by less than a billionth of a hertz, while the crystal in the radio misses it by hundreds or thousands.

## Joining the blocks

The samples come in blocks, and the angle must go on from one to the next. If the oscillator began each block at zero, there would be a jump at each seam, by the rest of the turns made in the block:

$$
\Delta\varphi = (N \nu) \bmod 1
$$
<a id="eq-seam"></a>

A receiver for [FM](stage:fm-discriminator) reads how fast the angle changes, so it would take the jump for a very loud and very short sound. You would hear a crackle with the rhythm of the blocks. So the oscillator remembers one number between blocks, its angle.
Then it does not matter how the samples are divided. A test in the library receives the same signal in blocks of four different sizes and compares the sound.

## An example in numbers

The radio stands at 100 MHz with {{default_rate_ms}} MS/s and you listen to a station at 99.1 MHz.

- The station is 0.9 MHz below the middle, so $\nu = -0.1125$. The oscillator turns by 40.5 degrees at each sample, forwards, because the station turns backwards.
- A block has {{block_samples}} samples and lasts {{block_ms}} ms. In it the oscillator makes 3,686.4 turns.
- The rest is 0.4 of a turn, 144 degrees. By equation [(10)](#eq-seam) that would be the jump at each seam, 244 times a second, if the angle were not kept.
- For a block one sine and one cosine are computed for its beginning, and for the step. All the rest are multiplications.
- For one sample there are eight of them and four additions, half to turn the oscillator and half to use it. At {{default_rate_ms}} MS/s this makes 96 million operations a second. It is the only stage besides the first filter that has to see every sample.
- The station may lie up to {{listen_pct}} % of the rate from the middle, which is 3.6 MHz. Beyond that the radio's own filter weakens it, and the radio has to be tuned.

If you now go to another station in view, only $\nu$ changes. The radio stays where it is and the picture above goes on without a break. When the radio itself has to move, waveglass throws away {{settle_ms}} ms of samples until it settles.

## How to tell a false station

The oscillator in the program can be trusted, the one in the radio less so. There is a simple test for a signal you doubt, and it follows from what was said about the image. If the middle of the band is at $c$ and a strong station at $s$, its image lies as far on the other side:

$$
m = 2c - s
$$
<a id="eq-image"></a>

Move the middle by 100 kHz, by dragging the picture a little to the side, and watch the scale of frequencies:

- A real station keeps its frequency. Only its place in the picture changes.
- The line of the radio itself goes with the middle, by 100 kHz.
- An image goes twice as far, by 200 kHz, as equation [(11)](#eq-image) says.
- What moves in some other way, or comes and goes with the gain, was made by an overloaded stage.

The test takes a few seconds and needs no instrument. It is worth doing before you write down a station that nobody else has heard. It also shows how the two oscillators share the work. While you drag, the one in the radio moves, and the one in the program moves against it by as much. Once the radio has settled you hear the same station again, although in the samples it now lies somewhere else, and its frequency on the scale has not changed at all.

## How it is made in waveglass

The oscillator is a few lines of Rust in the library algoglyph. The same code runs in the server and, translated for browsers, in the page. It keeps the angle and the step as numbers of 64 bits, in turns and not in radians, so that taking the rest is exact.
At the start of a block it computes the number from the angle, turns it sample by sample, and at the end moves the angle by the whole block at once. The samples themselves have 32 bits. Their rounding, about 150 dB down, is the largest error of the whole stage.

A test in the library sends in a carrier at 123,456 Hz, in blocks of 4,097 samples so that no seam falls on a round number, and demands that every one of a hundred thousand results stands still to within a ten-thousandth.

The [receiver](file:native/receiver.rs) makes one oscillator for the channel you listen to. There are two more kinds further down the chain, in [the stereo decoder](stage:pilot-pll) and in [RDS](stage:rds). Those do not run at a set frequency. They follow a signal that the station sends.

## Limits

- The NCO corrects no error of the radio. If the crystal is off by a kilohertz, the station lies a kilohertz beside zero, and nothing in this stage notices.
- The image that arises in the radio, from branches that are not alike, passes through unchanged. waveglass does not remove it.
- Equation [(6)](#eq-spur) is a rule for tables whose rows are chosen by dropping bits. The lab rounds to the nearest row, which halves the largest error of the angle.
- Equation [(9)](#eq-error) is an upper bound found by adding the worst cases. The lab shows that some frequencies stay far below it.
- The counts of operations are for the plain way. A compiler may join or reorder them, and how long they take has to be measured.

## Conclusion

Moving a station to zero is one multiplication by a turning number. Two things about it are worth remembering. The number must be complex, or the station from the other side comes along. And its errors are no harmless noise, since each regular one brings a strange station
into the channel. waveglass turns a number of 64 bits, sets it anew at every block and carries the angle over. That costs next to nothing, and puts the errors far below everything a radio can hear.

Next in the chain: [the decimation](stage:decimation), which throws away the samples the station does not need. How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-weaver1956"></a>D. K. Weaver: [A third method of generation and detection of single-sideband signals](https://doi.org/10.1109/JRPROC.1956.275061). *Proceedings of the IRE* 44(12), 1703-1705, 1956.
2. <a id="ref-abidi1995"></a>A. A. Abidi: [Direct-conversion radio transceivers for digital communications](https://doi.org/10.1109/4.482187). *IEEE Journal of Solid-State Circuits* 30(12), 1399-1410, 1995.
3. <a id="ref-tierney1971"></a>J. Tierney, C. M. Rader, B. Gold: [A digital frequency synthesizer](https://doi.org/10.1109/TAU.1971.1162151). *IEEE Transactions on Audio and Electroacoustics* 19(1), 48-57, 1971.
4. <a id="ref-nicholas1987"></a>H. T. Nicholas, H. Samueli: [An analysis of the output spectrum of direct digital frequency synthesizers in the presence of phase-accumulator truncation](https://doi.org/10.1109/FREQ.1987.201068). *41st Annual Symposium on Frequency Control* pp. 495-502, 1987.
5. <a id="ref-volder1959"></a>J. E. Volder: [The CORDIC trigonometric computing technique](https://doi.org/10.1109/TEC.1959.5222693). *IRE Transactions on Electronic Computers* EC-8(3), 330-334, 1959.
6. <a id="ref-goldberg1991"></a>D. Goldberg: [What every computer scientist should know about floating-point arithmetic](https://doi.org/10.1145/103162.103163). *ACM Computing Surveys* 23(1), 5-48, 1991.
<!-- references:end -->
