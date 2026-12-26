# Waterfall

## Abstract

A spectrum shows one moment. The waterfall keeps the moments that passed: each spectrum becomes a row of coloured points, the newest on top, and the older ones sink. A signal then has a shape, and the shape tells what it is, long
before anything is decoded. This article explains what limits such a picture. A row cannot be sharp in time and in frequency at once, a radio that looks ten times a second misses what happens between two looks, and a colour can lie about
the strength of a signal. The last of these was a fault of waveglass itself, found while this article was written and corrected with it. In three labs you tell apart two tones and two pulses, catch a
burst between two looks, and find colours that mislead.

## The question, and how to read this

What can be read from the picture of a band, and what only seems to be in it?

- If you want to recognise signals, begin with "Reading the shapes".
- If you wonder why a pulse is smeared, or two carriers melt into one, read "Sharp in time or in frequency".
- If you look for short transmissions, read "Between two looks".
- If you draw pictures of data yourself, read "A colour is a claim".

The block of one spectrum has $N$ samples taken at the rate $f_s$, so it lasts $T = N/f_s$. A row is one line of the picture.

## From spectra to a picture

The spectrum of a block that begins at sample $m$ is made by [the window](stage:window) and [the FFT](stage:fft). The waterfall repeats that for later and later $m$:

$$
S(m, k) = \left|\sum_{n=0}^{N-1} w_n\, x_{m+n}\, e^{-2\pi i k n / N}\right|^2
$$
<a id="eq-stft"></a>

It is called a spectrogram. The idea is older than the computer. [Koenig et al., 1946](#ref-koenig1946) described a machine from the Bell laboratories that played a recording of two and a half seconds over and over, moved a filter a little further each time, and burned
the result into paper. People learned to read words from it. [Allen and Rabiner, 1977](#ref-rabiner1977) gave the theory of the digital form, and showed when the sound can be put together again from it.

In waveglass a row needs no paper. The picture is {{display_bins}} columns wide and {{fall_s}} seconds deep. There are {{rows_s}} rows to a second, whatever the pace of the radio, so the same height always means the same time. The radio sends {{frame_hz}} spectra a second, and each fills {{frame_rows}} rows.

## Reading the shapes

- **A thin vertical line** is a carrier: a transmitter that is on and says nothing, or a disturbance from a power supply.
- **A vertical band with a restless edge** is a broadcast station. It is wide while the programme is loud, and narrow when somebody takes a breath.
- **A line that breaks off and comes back** is a conversation, on [the airband](band:airband) for example. Each piece is one person speaking.
- **A row of short dashes** is data: a sensor that reports every minute, or [a remote control](band:433-mhz-ism) that repeats its code while the button is held.
- **A slanted or curved line** is something whose frequency changes. A cheap oscillator warms up. A satellite passes, and its signal sinks as it moves from coming near to going away.
- **A bright bar across the whole width** is a pulse: a switch, a spark, lightning. It has no frequency of its own, so it is at all of them.
- **A line exactly in the middle** that never moves in the picture, however you tune, belongs to the radio itself.

Another sign is what moves when you change the gain. Real stations and the noise rise together. Lines that rise three times as fast are made in the radio, by a stage that is overloaded.

## Sharp in time or in frequency

A row gathers everything that happens during $T$. What is shorter is not seen as shorter. And its bins are $f_s/N$ wide, so what is closer is not seen as two. The product of these two does not depend on any setting:

$$
T \cdot \frac{f_s}{N} = 1
$$
<a id="eq-cell"></a>

[Gabor, 1946](#ref-gabor1946) showed that this is not a weakness of the method. For any signal at all, the spread of its energy in time and the spread in frequency obey

$$
\sigma_t\, \sigma_f \ge \frac{1}{4\pi}
$$
<a id="eq-gabor"></a>

He took over the mathematics of the uncertainty of quantum physics, and drew a signal as an area divided into cells. A cell can be narrow and tall or wide and flat, but never smaller.

For this radio, with its window, it comes to two rules of thumb. Tones are told apart if they are about $2.7/T$ from each other, and pulses if they are about $T/2$ apart:

$$
\Delta f \approx \frac{2.7}{T} \qquad \Delta t \approx \frac{T}{2}
$$
<a id="eq-apart"></a>

With {{default_fft}} samples at {{default_rate_ms}} MS/s, $T$ is 0.5 ms. The tones must be 5 kHz apart and the pulses a quarter of a millisecond. For voices on the airband that suits well. For the pulses of a remote control, which last from 0.2 to 2 ms, it does too, except for one thing, and that is the subject of the next section.

<!-- lab:dwell -->

## Between two looks

The radio does not turn all of its samples into rows. It takes {{spectra}} blocks in a row, {{block_ms}} ms of signal, averages them, and then waits until a tenth of a second has passed. A burst of the length $\tau$ is caught with the chance

$$
p = \min\left(1, \frac{\tau + T_{\mathrm{look}}}{T_{\mathrm{frame}}}\right)
$$
<a id="eq-chance"></a>

where $T_{\mathrm{look}}$ is {{block_ms}} ms and $T_{\mathrm{frame}}$ is {{frame_ms}} ms. A burst of 20 ms is seen in 24 cases of 100. One of a millisecond in 5. If it falls into the look only in part, or is shorter than the look, its level is averaged with silence and it stands lower.

There are two consequences. An empty waterfall does not prove that nothing is on the air. And the height of a mark is not the length of the burst: it is at least three rows, a tenth of a second, even if the burst lasted a hundredth of that.

A sender that repeats itself gives you more chances, and waiting gives you more still. For signals that consist of short bursts waveglass has receivers that read every sample, and write down what they heard with its time.

<!-- lab:glimpse -->

## A colour is a claim

A level becomes a colour in two steps. First it is placed in a range that hangs on the noise. The floor $F$ is the median of the row, a level that half of the columns are under, and the step is

$$
k = \mathrm{round}\left(255 \cdot \frac{P - F + 3}{48}\right)
$$
<a id="eq-step"></a>

held between 0 and 255. The range is {{ramp_db}} dB and begins {{ramp_under_db}} dB under the floor. So the noise always has the same quiet colour, whether the gain is high or low, and a signal more than 45 dB over it has the last one. How much stronger it is, the waterfall does not say. The spectrum above it does.

Then each step has its colour. The eye does not see a colour as a number, but it does see order: lighter or darker. How light a colour looks was measured on people long ago, and is computed from the light $Y$ it sends out:

$$
L^* = 116\, Y^{1/3} - 16
$$
<a id="eq-lightness"></a>

Black is 0 and white is 100. If $L^*$ rises all the way with the level, a stronger signal looks stronger to anybody, on a grey print too, and to those who do not tell red from green. If it turns back somewhere, the picture lies there.

[Borland and Taylor, 2007](#ref-borland2007) showed how the rainbow, for decades the first choice of many programs, does just that. It is lightest in the middle. It draws edges where the data have none, at yellow and cyan, and hides others. [Crameri et al., 2020](#ref-crameri2020) found
it still common in science, and gave rules for something better.

waveglass made the same mistake. Its colours for the light page went from white over blue and green to yellow and then brown. Blue is darker than yellow. So from 16 to 35 dB over the noise a stronger signal looked lighter, which on a light page means weaker. On the dark page
blue, green and orange were almost equally light, and almost 20 dB between them could be seen only by their hue. When the numbers for this article were computed by equation [(7)](#eq-lightness), it came to light. The colours used now keep the same order of hues. Their lightness never turns
back, and 6 dB more change it by at least 5 at every level.

<!-- lab:shades -->

## What a row leaves out

Each row is made of levels alone. The angle of each bin, which the transform also gives, is dropped, as [the FFT](stage:fft) tells. So the sound cannot be made from the picture, and two transmitters on one frequency cannot be told apart by it. Then the bins are squeezed into {{display_bins}} columns, and each
column keeps its highest. And the three to four digits of a level become one of 256 colours, about a fifth of a decibel to a step, which is finer than anybody sees.

What is left is still enough to know a band by. It is also little. The rows of a whole band take some sixty kilobytes a second on the way to your browser. The samples they are made of would take sixteen megabytes, and most connections to a radio at home could not carry them.

## When you tune

If you move the radio by a little, the band in view changes, and a station would jump to another column. The rows drawn before would then no longer fit the scale over them. The waterfall therefore slides them. The number of columns is

$$
c = B\,\frac{f_{\mathrm{new}} - f_{\mathrm{old}}}{f_s}
$$
<a id="eq-slide"></a>

with $B$ = {{display_bins}} columns. It is seldom a whole number, so the rest is carried over to the next move. Otherwise a slow walk along the band would drift away from the truth by up to half a column at each step. What slides in from the side is empty, because nobody listened there.

A change of the sample rate changes the width of a column, and the old rows cannot be made to fit. The picture begins anew.

## Measuring with the picture

The scales on both sides make the waterfall a measuring instrument, if a rough one.

**How often.** Count the rows between two marks and divide by {{rows_s}}. A weather sensor that reports every 50 seconds leaves at most one mark in a picture {{fall_s}} seconds deep, so for such a rhythm you need the list of received devices, which keeps their times, and not the waterfall. [The guide to the bands](guide:bands) tells what sends in this way and where.

**How wide.** Read the width of a band at the edges where it goes over into the noise. A broadcast station comes out at about 200 kHz, a voice channel at 10 to 15 kHz, and a carrier at the few bins of the window.

**How fast.** A slanted line has a slope, in hertz a second. An oscillator that warms up moves by a few hundred hertz in a minute, and more and more slowly. For something that flies past, the frequency falls from above the true one to below it. The whole change is

$$
D = 2 f\,\frac{v}{c}
$$
<a id="eq-doppler"></a>

for a sender of the frequency $f$ that moves at the speed $v$, with $c$ the speed of light. The space station moves at 7.7 km/s. On 145.8 MHz, where it sends pictures and speech, that makes 7.5 kHz, most of it within the few minutes when it is high above you. With the default settings it is less than one column. Take a lower sample rate
and a longer block to see it bend.

## An example in numbers

A remote control sends its code five times. One code lasts 30 ms and there are 10 ms between them, so the whole takes 190 ms. The radio looks once in {{frame_ms}} ms, for {{block_ms}} ms.

- In 190 ms there are at least one and mostly two looks. Four fifths of the time is filled with the code, so most presses leave a mark.
- The mark is three or six rows high, however long the press really was.
- The pulses of the code last 0.4 ms. They cannot be seen: the average of {{spectra}} blocks covers ten of them.
- The mark shows the frequency to within a column, which at {{default_rate_ms}} MS/s is 7.8 kHz.
- If the signal stands 30 dB over the noise, it gets step 175 of 255 by equation [(6)](#eq-step), a green turning into gold on the dark page.

So the waterfall answers whether somebody pressed the button, when, and where in the band. What the button said is a question for the decoder.

## How it is made in waveglass

The page draws the rows into a picture that is not on the screen, {{display_bins}} points wide. For each new spectrum it moves the picture down by the height of the row and paints the new one at the top. The chart then shows a part of the picture as large as it needs. That is cheap enough for a phone,
since only one row is computed and the rest is moved.

How many rows a spectrum fills is decided by the clock of the radio and not by the count of spectra. If the network delivers two at once, the time scale stays right. After a pause the missing rows are left out, at most six are filled, and nothing is invented for the time when nobody looked.

The colours are in one small file with no other purpose, [src/ramp.js](file:src/ramp.js). If you want others, give it your own, any number of them.

## How the numbers here were checked

A test goes through all 256 steps of both sets of colours. It refuses them if the lightness turns back by more than a tenth, or if 6 dB more change it by less than 5. The same test holds the old colours up as an example of what it must refuse. The first lab measures the dip between two tones and two pulses
in the way of equation [(1)](#eq-stft), and the rules of equation [(4)](#eq-apart) are read from it: at a block of 512 samples tones 6 kHz apart have a dip of 5 dB between them, pulses 0.3 ms apart one of 10 dB. The second counts 4000 bursts and compares them with equation [(5)](#eq-chance).

## Limits

- The columns show the highest of several bins, so noise looks a little stronger than it is, by a decibel or two.
- The floor is computed for each row alone. If stations fill more than half of the band in view, the median is no longer noise. Then all the colours shift, and a weak station gets fainter only because strong ones came.
- The rules of equation [(4)](#eq-apart) hold for signals of equal strength. A weak one beside a strong one needs more distance.
- Lightness was computed for a screen that shows colours as the standard says. A badly set one, or sunlight on a phone, changes it.
- Whether the new colours help people find stations faster was not tried on anybody.

## Conclusion

The waterfall is the fastest way to know a band, because the eye finds a line or a rhythm sooner than any program. Three things have to be kept in mind while looking: a row is as wide in time as its bins are narrow in frequency, what falls between two looks is not there, and a colour is only as honest as its lightness.
The first is a law of nature, the second a choice that saves work, and the third was a mistake, which is now gone.

Next in the chain: [the NCO](stage:nco), where the way of the sound begins. How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-koenig1946"></a>W. Koenig, H. K. Dunn, L. Y. Lacy: [The sound spectrograph](https://doi.org/10.1121/1.1916342). *The Journal of the Acoustical Society of America* 18(1), 19-49, 1946.
2. <a id="ref-rabiner1977"></a>J. B. Allen, L. R. Rabiner: [A unified approach to short-time Fourier analysis and synthesis](https://doi.org/10.1109/PROC.1977.10770). *Proceedings of the IEEE* 65(11), 1558-1564, 1977.
3. <a id="ref-gabor1946"></a>D. Gabor: [Theory of communication. Part 1: The analysis of information](https://doi.org/10.1049/ji-3-2.1946.0074). *Journal of the Institution of Electrical Engineers - Part III* 93(26), 429-441, 1946.
4. <a id="ref-borland2007"></a>D. Borland, R. M. Taylor: [Rainbow color map (still) considered harmful](https://doi.org/10.1109/MCG.2007.323435). *IEEE Computer Graphics and Applications* 27(2), 14-17, 2007.
5. <a id="ref-crameri2020"></a>F. Crameri, G. E. Shephard, P. J. Heron: [The misuse of colour in science communication](https://doi.org/10.1038/s41467-020-19160-7). *Nature Communications* 11(1), 5444, 2020.
<!-- references:end -->
