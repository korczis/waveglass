# Channel filter

## Abstract

After the rate has been brought down, the station is still not alone. Its neighbours stand beside it, and noise lies between them. The channel filter cuts out exactly the width you set, and
it is the only stage of the receiver whose most important number is in your hands. This article explains how such a filter is made from a formula, why a filter cannot have a sharp edge, and what the width decides: how much of the station
is lost, how much of the neighbour comes in, and how much noise. Two labs go with it. In the first you shape the edge of a filter. In the second you listen, by numbers, to a station with a strong neighbour, and look for the width at which it is best.

## The question, and how to read this

How wide should a channel be, and why is there no width that is right for every station?

- If you only want to know how to set the width, read "Three things pull at the width" and "What to do with the slider".
- If you want to understand how a filter comes about, begin with "The ideal filter".
- If you wonder where the delay of a voice comes from, read "What a narrow edge costs".

Frequencies are counted from the middle of the station, where [the NCO](stage:nco) has put it. The filter passes everything up to $f_p$ and holds back everything from $f_e$ on. The rate of the samples is $r$, the width of the channel is $B = 2 f_p$, and
a filter has $L$ coefficients $h_k$, counted from the one in the middle.

## The ideal filter

The first filters for telephone lines were chains of coils and capacitors. [Campbell, 1922](#ref-campbell1922) described how they let through one range of frequencies and stop the rest, and so put many calls on one wire. A filter in a program is a list of numbers. Each sample
that comes out is a sum of the samples around it, each multiplied by its number.

Which numbers let through everything up to $f_c$ and nothing beyond? That can be computed exactly:

$$
h_k = \frac{\sin (2\pi k f_c/r)}{\pi k}
$$
<a id="eq-ideal"></a>

This wave dies away slowly on both sides and never ends. A filter has to end, so it must be cut off somewhere. What is cut off is missing in the result.

## The ripple that does not go away

If the wave is simply cut, the edge of the filter gets ripples on both sides. It seems that a longer piece would help. It does not. [Gibbs, 1898](#ref-gibbs1898) wrote a short letter to the journal Nature about it: a jump that is put together from waves overshoots by about nine per cent,
however many waves are taken. More of them only push the overshoot nearer to the jump.

For a filter this means that the highest ripple past the edge is 21 dB down, with 35 coefficients and with 201 as well. A neighbour as strong as the station would be heard through it.

The remedy is to let the wave fade out instead of cutting it. waveglass fades it with a curve that [Kaiser and Schafer, 1980](#ref-kaiser1980) wrote about, made from the Bessel function $I_0$:

$$
w_k = \frac{I_0\left(\beta \sqrt{1 - (2k/(L-1))^2}\right)}{I_0(\beta)}
$$
<a id="eq-kaiser"></a>

One number, $\beta$, says how strongly the ends are faded. The larger it is, the lower the ripples and the wider the edge. For ripples $a$ decibels down, above 50, one takes

$$
\beta = 0.1102 (a - 8.7)
$$
<a id="eq-beta"></a>

and the length follows from how wide the edge may be:

$$
L \approx \frac{a - 7.95}{14.36} \cdot \frac{r}{f_e - f_p} + 1
$$
<a id="eq-length"></a>

Both rules were found by trying many filters and drawing a line through the results. Try it yourself:

<!-- lab:cut -->

## The best filter and the quick one

There are filters that do the same with fewer coefficients. [Parks and McClellan, 1972](#ref-parks1972) showed how to find the best one of a given length, whose ripples are all equally high. It has to be searched for step by step. The formula gives a result at once, and with every movement of the slider a new
filter is needed. The few coefficients that could be saved are not worth the search.

The ripples on the inside of the edge are as high as those on the outside, only that there they lie on a full signal. With 78 dB they change the level of what passes by a thousandth of a decibel. No ear and hardly any instrument can find that.

One might also think of sending the signal through the same filter twice. That doubles the depth to 156 dB, far below the rounding of the numbers. It does not make the edge any sharper, since both fall in the same place. For the same work a single filter of twice the length has an edge half as wide, and that is nearly always the better use of it.

## Three filters for three kinds of radio

What is transmitted decides how wide the channel is, how wide its edge may be, and how much must be held back. By equation [(4)](#eq-length) this gives very different filters:

- [Broadcast FM](mode:wfm): 220 kHz wide, the edge 60 kHz, at 400 kS/s. This takes 35 coefficients.
- [Narrow FM](mode:nfm): 12 kHz wide, the edge 2 kHz, at 80 kS/s. This takes 175.
- [AM](mode:am): 10 kHz wide, the edge 3 kHz, at 80 kS/s. This takes 117.

For the narrow ones the rate is first lowered once more, by five. At 400 kS/s the same edge of 2 kHz would take five times as many coefficients and five times as many samples, so twenty-five times the work. The price of an edge depends on its width against the rate and not
on its width in kilohertz. This is why the steep filter always comes last.

## Three things pull at the width

**The station wants room.** The frequency of an FM transmitter swings to both sides, and how far its spectrum reaches was estimated by [Carson, 1922](#ref-carson1922):

$$
B \approx 2 (\Delta f + f_m)
$$
<a id="eq-carson"></a>

With a swing of 75 kHz and sound up to 15 kHz that is 180 kHz. The stereo part goes up to 53 kHz, and with it the rule gives 256 kHz. The outermost parts are weak, so 220 kHz is a fair choice. What is cut off returns as distortion, and more in the stereo than in the sound common to both sides.

**The neighbour wants to come in.** Stations stand on a grid of 100 kHz, and those meant for one place are kept further apart than that. When distant stations come in, a neighbour can stand at 200. Its own swings then reach to about 125 kHz from your station, into the edge of your channel. An FM receiver
does not mix the two. It follows the stronger one. The weaker is not heard faintly, it vanishes.

**The noise comes in evenly.** It is the same in every kilohertz, so the power of the noise in the channel grows with the width. From $B_1$ to $B_2$ it changes by

$$
G = 10 \log_{10} \frac{B_1}{B_2}
$$
<a id="eq-noise"></a>

decibels. From 220 to 140 kHz that is 2 dB. As long as the station is strong you do not hear these two decibels, because the noise which decides the sound of FM lies close to the station and is there at any width. Near the limit they are everything.
[Rice, 1948](#ref-rice1948) studied what happens when noise is added to a carrier: as soon as it is now and then stronger, the sum makes a whole turn too many, and each turn is a click. The clicks begin suddenly, at about ten decibels.

The second lab puts all three together. It makes a station with stereo and a neighbour, filters them as the receiver does, and measures what comes out.

<!-- lab:width -->

## A voice in AM

With AM the matter is simpler. The carrier stands still, and each tone of the voice lies beside it twice, as far to the left as to the right. The width is therefore twice the highest tone that is to be heard:

$$
B = 2 f_m
$$
<a id="eq-voice"></a>

A voice is understood well with tones up to 3 or 4 kHz, so 8 kHz would do. waveglass takes 10 kHz, which leaves room for a transmitter that is a little off its frequency. If you narrow the channel, nothing is torn as with FM. The voice only gets duller, bit by bit, and the noise falls with it. So on [the airband](band:airband) you can go
down step by step until the words begin to suffer, and then one step back.

A neighbour behaves differently too. It does not push the station out. Both are heard at once, and the difference between their carriers sounds as a whistle.

## Is it deep enough?

The broadcast filter holds back 78 dB. Is that much or little? What has to be weakened is a neighbour, at most as much stronger as the radio can bear at all. With {{adc_bits}} bits and the gain set for the stronger one, a station 40 dB weaker is about the limit. A neighbour 40 dB stronger comes out of the filter 38 dB under the station,
and an FM receiver needs only a few decibels of advantage to follow the right one. So the depth is more than enough, and it would be possible to give a little of it up for a sharper edge.

For the narrow filters 70 dB were asked for. There the channels lie close to one another and a hand radio in the next street may be on the next one, so every decibel counts, and the edge of 2 kHz still more.

## What to do with the slider

From the lab, and from the ear, a few simple rules follow:

- Leave the width as it is while the station sounds clean. It was chosen for that.
- If a strange programme breaks in, or the sound is torn, look at the spectrum. If a stronger station stands 200 kHz away, go down to 160 or 140 kHz.
- If a weak station crackles, go down as well, and listen to whether the crackle becomes rarer. The hiss will not change much.
- If the stereo sounds rough on loud passages, go up.
- If an AM voice is dull, go up. If a whistle sounds along with it, there is a second carrier in the channel, so go down until it is gone.

Narrow FM is the least forgiving. The next channel begins 12.5 kHz away, and the width of 12 kHz just fits. If the transmitter is off its frequency by two kilohertz, one side of it falls on the edge. In [the mode for handheld radios](mode:nfm) waveglass then moves the channel after the carrier, by up to 2.5 kHz ([carrier following](feature:voice-squelch)). Beyond that it helps to tune, and a wider channel only seems to.

## What a narrow edge costs

A filter waits for the samples after the middle one before it can give a result. The delay is half of its length:

$$
\tau = \frac{L - 1}{2 r}
$$
<a id="eq-delay"></a>

For broadcast it is 0.04 ms, for narrow FM 1.1 ms. If equation [(4)](#eq-length) is put in, the rate drops out, and what remains is a law of nature in disguise:

$$
\tau \approx \frac{a - 7.95}{28.7 (f_e - f_p)}
$$
<a id="eq-law"></a>

An edge that is twice as sharp needs twice the time, whatever the program does. To tell two frequencies apart one has to watch them until they differ, as in [the waterfall](stage:waterfall). A filter for Morse code with an edge of 50 Hz would delay by more than 40 ms.

All frequencies are delayed alike, because the coefficients are the same on both sides:

$$
h_{-k} = h_k
$$
<a id="eq-even"></a>

This keeps the shape of the wave. For FM it is more than a nicety, since everything it carries is in the shape. [Rabiner et al., 1974](#ref-rabiner1974) compared such filters with those that feed their result back into themselves. The latter get by with far fewer coefficients for the same edge, but
they delay different frequencies differently, most of all near the edge.

## An example in numbers

You listen to a station at 99.1 MHz with a width of 220 kHz. At 99.3 MHz a station 20 dB stronger comes in.

- The filter passes up to 110 kHz and stops from 170 kHz. The middle of the neighbour is at 200, but with its swings it reaches from about 125 to 275 kHz.
- Between 125 and 170 kHz the filter is still falling. At 140, in the middle of its edge, it weakens by 6 dB only. So part of the neighbour comes in stronger than the station.
- In the lab the sound falls from 60 dB over the rest to 4. That is no longer listening.
- At 160 kHz the filter stops from 140 kHz. The sound is back at 58 dB and the stereo at 36, one less than without the neighbour.
- At 100 kHz the neighbour is gone too, but the stereo has only 18 dB.

## How it is made in waveglass

The width you set goes to [the receiver](file:native/receiver.rs), which rounds it to the step of the mode and refuses what the mode does not allow. That the rounding never leaves the allowed range is proved, not just tested. The library algoglyph then computes the coefficients by equations [(1)](#eq-ideal) to [(4)](#eq-length)
and divides them by their sum, so that the middle of the channel passes unchanged.

If you move the slider while listening, only this filter and the ones before it are made anew. Everything behind keeps its state: the lock on the stereo pilot, the text of RDS, the level of an AM carrier. So the station does not have to be found again.

The level shown beside the station is measured behind this filter. It is the power of all that is in the channel, so it falls a little when you make an empty channel narrower, by equation [(6)](#eq-noise).

A test in the library measures a clean station through the whole chain and finds what does not belong to it more than 85 dB down. Another does the same with a neighbour 20 dB stronger, 900 kHz away.

## Limits

- Equation [(4)](#eq-length) promises 80 dB for the broadcast filter, and by the first lab it reaches 78. The filters before it hold back 88 dB or more, but only further out.
- The second lab knows one neighbour, one kind of programme and even noise. Real programmes swing less most of the time, so the harm is often smaller than shown, and it comes and goes.
- It measures all that is not the test tone. It does not say how unpleasant that sounds. Clicks disturb more than hiss of the same power.
- The filter cannot part what lies on the same frequency. Against a station in the very same channel only the antenna helps.
- The grid of stations and the distance between them are those of Europe. In America stations stand on odd tenths of a megahertz, 200 kHz apart.

## Conclusion

A channel filter is a wave that fades out, and three numbers describe it: how wide, how sharp and how deep. The depth and the sharpness are paid for with coefficients and with time. The width is paid for with the station itself. Too narrow, and its stereo gets rough. Too wide, and the neighbour takes over all at once, because an FM receiver follows the stronger one.
That is why the slider is there, and why its right place depends on who else is on the air.

What follows depends on the mode: [the FM discriminator](stage:fm-discriminator) or [the AM envelope detector](stage:am-envelope). How all the stages work together is told in [the principle](guide:principle).

## References

<!-- references:begin -->
1. <a id="ref-campbell1922"></a>G. A. Campbell: [Physical theory of the electric wave-filter](https://doi.org/10.1002/j.1538-7305.1922.tb00386.x). *Bell System Technical Journal* 1(2), 1-32, 1922.
2. <a id="ref-gibbs1898"></a>J. W. Gibbs: [Fourier's series](https://doi.org/10.1038/059200b0). *Nature* 59(1522), 200, 1898.
3. <a id="ref-kaiser1980"></a>J. Kaiser, R. Schafer: [On the use of the I0-sinh window for spectrum analysis](https://doi.org/10.1109/TASSP.1980.1163349). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 28(1), 105-107, 1980.
4. <a id="ref-parks1972"></a>T. W. Parks, J. H. McClellan: [Chebyshev approximation for nonrecursive digital filters with linear phase](https://doi.org/10.1109/TCT.1972.1083419). *IEEE Transactions on Circuit Theory* 19(2), 189-194, 1972.
5. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
6. <a id="ref-rice1948"></a>S. O. Rice: [Statistical Properties of a Sine Wave Plus Random Noise](https://doi.org/10.1002/j.1538-7305.1948.tb01334.x). *Bell System Technical Journal* 27(1), 109-157, 1948.
7. <a id="ref-rabiner1974"></a>L. R. Rabiner, J. F. Kaiser, O. Herrmann, M. T. Dolan: [Some comparisons between FIR and IIR digital filters](https://doi.org/10.1002/j.1538-7305.1974.tb02745.x). *Bell System Technical Journal* 53(2), 305-331, 1974.
<!-- references:end -->
