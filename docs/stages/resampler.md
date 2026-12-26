# Rational resampler

## Abstract

At the end of the receiver there are 80,000 samples of sound a second, and the sound card wants 48,000. For two of three new samples there is no old one at the same moment. It has to be made up, and it must be made up so that nobody can hear it. This article explains what "between two samples" means, why the nearest sample or a straight line will not do, how the change is made with whole numbers, and how most of the work turns out to be unnecessary. Two labs go with it. In the first you send a tone through three ways of filling the gaps and look at what else comes out. In the second you work out what the change costs for other rates.

**The question of this article:** how do you get samples that were never taken?

- If you hear a whistle that rises when the music falls, read "What the nearest sample does".
- If you write such a stage yourself, read from "Up, filter, down".
- If you only want to know why the numbers are 3 and 5, read "Whole numbers".

## Between two samples

A row of samples looks like a row of points with nothing in between. But if the sound had no tones above half the rate, there is only one curve through the points. [Whittaker, 1915](#ref-whittaker1915) found it as a mathematician who was looking for the curve through given values that has no sudden bends, long before anybody sampled sound. [Shannon, 1949](#ref-shannon1949) made it the foundation of a theory. The curve is

$$
y(t) = \sum_{n} x_n\, \text{sinc}(r t - n), \qquad \text{sinc}(u) = \frac{\sin \pi u}{\pi u}
$$
<a id="eq-curve"></a>

where $r$ is the number of samples in a second. Each sample contributes a wave that is one at its own place and zero at all the others. Between the places all of them take part, the near ones more, the far ones less.

So nothing has to be invented. The value between two samples is fixed. The only question is how exactly it is to be computed. The sum has no end, and the waves die away slowly. [Schafer and Rabiner, 1973](#ref-schafer1973) looked at filling gaps as the work of a filter, and from then on everything known about filters could be used for it.

## Whole numbers

The sound comes at 80 kS/s, because this is a fifth of the rate [behind the discriminator](stage:fm-discriminator). The browser wants 48. The ratio is

$$
\frac{48{,}000}{80{,}000} = \frac{L}{M} = \frac{3}{5}
$$
<a id="eq-ratio"></a>

Three new samples take as long as five old ones. Then all begins anew. Among the new samples there are only three kinds: one that falls on an old sample, one that lies a third of the way behind it, and one at two thirds. So three recipes are enough for ever.

It is not always so simple. A compact disc has 44,100 samples a second. The ratio to 48,000 is 160 to 147, and 160 recipes are needed. This is one reason why the rates in waveglass are chosen the way they are.

## Up, filter, down

It is easiest to understand if it is done in a roundabout way. First two zeros are put after each sample. There are now 240,000 a second. In the spectrum nothing has been added except mirror images: a tone at $f$ is now also at

$$
80 - f, \qquad 80 + f, \qquad 160 - f, \qquad \dots \quad \text{kHz}
$$
<a id="eq-mirrors"></a>

A filter takes them away, and with them goes everything that has no place at the new rate. What comes out is the smooth curve at 240,000 points a second. Finally, only every fifth one of them is kept.

Both dangers are met by the same filter. If it left the mirror images, they would fold into the sound when the points are thrown away. A tone of 10 kHz has images at 70 and 90 kHz. At 48 kS/s they would be heard at 22 and 6 kHz. The one at 6 is unpleasant: it is loud to the ear and does not fit the music at all.

## What the nearest sample does

Many programs take the easy way and use the sample they have for the moment they need. This is a filter as well, only a poor one. It takes the sample three times in a row, and its effect is

$$
|G(f)|^2 = \left(\frac{\sin(3\pi f/240)}{3 \sin(\pi f/240)}\right)^2, \qquad f\ \text{in kHz}
$$
<a id="eq-hold"></a>

A tone of 10 kHz then has a false one beside it that is only 16 dB weaker. With a straight line between the samples it is the square of this, and 32 dB. For speech from a small loudspeaker that may pass. For music it does not. And the false tones move against the true ones: if the music goes up, one of them goes down. The ear notices such a thing at once.

With low tones it looks better. At 1 kHz the line reaches 73 dB. This is why a test with a low tone proves nothing.

<!-- lab:images -->

## How steep, and how long

Up to 15 kHz the filter must leave the sound alone, since that is where a station ends. From where on must it hold back everything? To prevent folding it would have until 33 kHz, because only what lies there falls below 15 when the rate becomes 48.

waveglass is much stricter and stops at 18.5 kHz. The reason is not folding but [the pilot](stage:pilot-pll). It is still in the signal, at 19 kHz, with a tenth of the full swing. Young people may hear it, dogs do, and a recorder that compresses the sound wastes bits on it. No stage before this one takes it out.

How long the filter gets follows from the rule of [Kaiser and Schafer, 1980](#ref-kaiser1980). With an attenuation of $a$ decibels, at the rate $Lr$,

$$
N \approx \frac{a - 7.95}{14.36} \cdot \frac{L r}{f_s - f_p} + 1
$$
<a id="eq-length"></a>

For 72 dB, 15 and 18.5 kHz this is 307 coefficients. If only folding mattered, 61 would do.

## Do not compute what nobody needs

Done as described, there would be 307 multiplications at each of 240,000 points, or 74 million a second. That is far too much for so small a thing. But two thirds of what goes into the filter are zeros, which we have put there ourselves. And four of five points that come out are thrown away. Nobody needs to compute with the ones or for the others.

What is left is this: for the output number $m$, take the old sample at which it lies, and the recipe for how far behind it is:

$$
y_m = \sum_{j} h_{p + jL}\, x_{n - j}, \qquad n = \left\lfloor \frac{mM}{L} \right\rfloor, \qquad p = mM \bmod L
$$
<a id="eq-phases"></a>

The long list $h$ falls into $L$ short ones. Each contains every third coefficient, and each output uses only one of them. [Bellanger et al., 1976](#ref-bellanger1976) described this way of dividing a filter, and it has been called polyphase ever since. [Crochiere and Rabiner, 1981](#ref-crochiere1981) and later [Vaidyanathan, 1990](#ref-vaidyanathan1990) made a whole theory of it. The work is now

$$
W = \left\lceil \frac{N}{L} \right\rceil \cdot r_{\text{out}}
$$
<a id="eq-work"></a>

which is 103 multiplications for each new sample and 4.9 million a second. That is a fifteenth, and the result is the same to the last bit but for rounding. It is no approximation. Only what is superfluous has been left out.

One more thing follows from equations [(5)](#eq-length) and [(7)](#eq-work). If $L$ gets larger, $N$ gets larger with it, but the work for each sample remains the same. A difficult ratio costs memory and not time. In the lab you can see it with the rate of the compact disc.

<!-- lab:ratio -->

## How good is good enough?

What the filter leaves of the mirror images is an error in the sound. How small must it be? A station with the best reception has a noise 60 dB or so under the music. An error at 72 dB is then only a sixteenth of the power of that noise, and it is spread over tones that are mostly covered by the music. Most stations are far from 60 dB.

More would be easy. By equation [(5)](#eq-length) each further 14 dB cost another 69 coefficients at this width. For 96 dB, as a compact disc has it, there would be 422 instead of 307, and 6.8 million multiplications instead of 4.9. Nobody would hear it on FM. It would only be warmth from the processor.

It is worth seeing where the effort goes. Twice the attenuation costs a little more than twice the work. And half the room between 15 and 18.5 kHz would double it again. The room is what is really expensive in a filter, and here the pilot has taken most of it.

## Without a seam

The sound does not come in one piece but in blocks of a few thousandths of a second. At the edge of a block the filter needs samples from the one before. So the stage keeps the last 102 and puts them in front of the next block. It also remembers at which of the three kinds it stopped, because a block hardly ever ends just where the three and the five meet.

If one of these is forgotten, there is a tiny break at each edge. A single one is not to be heard. A hundred in a second are a buzz, with a tone that depends on the length of the blocks and not on the music. A test in the library therefore cuts the same sound into blocks of 1, 3, 17, 640 and 4,999 samples and demands the same result each time, bit for bit.

## Why not a simpler rate?

One could avoid the stage altogether if the sound came out of the earlier ones at 48 kS/s. But then the radio itself would have to run at a whole multiple of 48,000. It works at round numbers such as 2, 4, 8 or 10 million samples a second. From these one gets to 400,000 and to 80,000 by whole steps, and never to 48,000. Somewhere the three has to come in.

The best place for it is here, at the end. The rate is lowest, so the work is smallest, and only a single row of numbers is left where there were two before the discriminator. At the front the same step would cost about a hundred times as much. All the stages before this one divide by whole numbers, which is simpler, and the odd one is kept for last.

## How to test such a stage

It is easy to write a resampler that seems to work. The mistakes are of a kind that one does not see in a picture of the wave and does not hear with a low tone. These four tests find nearly all of them:

- Send in a tone of 1 kHz and measure frequency and strength of what comes out. If the ratio is upside down, the frequency tells.
- Send in a tone that must not get through, such as 21 kHz here, and look for it. If the filter is missing or too short, it comes out.
- Count the samples. For 80,000 there must be 48,000 and not one more or less. An error of one in a block makes the sound drift away within minutes.
- Cut the input at odd places and compare.

All four are among the tests of the library. The first lab does the second one before your eyes: go to 21 kHz with each of the three ways.

There is a fifth that needs no measuring at all. Take a tone that rises slowly from the lowest to the highest and listen. Everything that is right goes up. Whatever goes down is a mistake.

## If the numbers are not whole

Two clocks are never quite equal. The radio has one and the sound card another, and if they differ by 50 millionths, one of them is ahead by more than two samples each second. The ratio is then not 3 to 5 but something with many digits.

[Ramstad, 1984](#ref-ramstad1984) showed what can be done in this case: one makes a number of recipes in advance, fine enough, and takes the nearest or a mean of two. In waveglass this stage does not do it. It keeps to 3 and 5, and the difference of the clocks is dealt with where the sound is played. [How it is put together](guide:architecture) tells how a small store of sound takes care of it.

## A worked example

The new sample number 7 is wanted.

- By equation [(6)](#eq-phases) it lies at 7 times 5, that is at point 35 of the 240,000 a second.
- 35 divided by 3 is 11, and 2 is left. So it lies two thirds of the way behind the old sample number 11.
- Take the third recipe, which contains the coefficients 2, 5, 8 and so on up to the end.
- Multiply them by the samples 11, 10, 9 and so on, 103 in all, and add up.

In the time of equation [(1)](#eq-curve) the point lies at 146 millionths of a second. The value is late by half the length of the filter, which is 0.64 thousandths of a second. All tones are late by the same, so nothing in the sound is moved against anything else. You could reach this delay by moving your head 22 cm away from the loudspeaker.

A tone of 15 kHz passes this stage without a loss that could be measured. The pilot at 19 kHz comes out more than 72 dB weaker.

## Where this lives in waveglass

The stage is in the library algoglyph, in the module `resample`, and it is the last one that touches every sample before [the high blend](stage:high-blend). In stereo there are two of them, one for the sum and one for the difference, with the same coefficients. Then both are late by the same, and left and right come out clean.

In [narrow FM](mode:nfm) and AM the same stage runs with another filter. Its border depends on how wide the channel is, for a voice needs only a few kilohertz, and what lies above them is noise. There it holds back 70 dB.

The recipes are computed once, when you choose a station or a mode. After that the stage only multiplies and adds.

## Limits

- The stage can do one ratio, chosen when it is made. It cannot follow a clock.
- Tones between 15 and 18.5 kHz are weakened more and more. A station sends nothing there, but a different source would lose something.
- If the sound card runs at another rate than 48,000, the browser or the system converts once more, by its own rules. waveglass has no influence on that.
- The lab with the three ways takes a pure tone. With music there are as many false tones as true ones, and they become a kind of roughness.
- The coefficients are stored with 24 bits. This limits what can be held back to far more than 72 dB, so here it plays no part.

## Conclusion

Between two samples there is not nothing. There is exactly one value, and the only question is how much work one is ready to spend on it. The nearest sample costs nothing and adds tones that nobody played. A hundred multiplications make the error smaller than the noise of any station. That it is a hundred and not fifteen hundred comes from two simple observations: a zero need not be multiplied, and what is thrown away need not be computed. Most of the art in processing signals is of this kind.

## References

<!-- references:begin -->
1. <a id="ref-whittaker1915"></a>E. T. Whittaker: [On the Functions which are represented by the Expansions of the Interpolation-Theory](https://doi.org/10.1017/S0370164600017806). *Proceedings of the Royal Society of Edinburgh* 35, 181-194, 1915.
2. <a id="ref-shannon1949"></a>C. E. Shannon: [Communication in the Presence of Noise](https://doi.org/10.1109/JRPROC.1949.232969). *Proceedings of the IRE* 37(1), 10-21, 1949.
3. <a id="ref-schafer1973"></a>R. W. Schafer, L. R. Rabiner: [A digital signal processing approach to interpolation](https://doi.org/10.1109/PROC.1973.9150). *Proceedings of the IEEE* 61(6), 692-702, 1973.
4. <a id="ref-kaiser1980"></a>J. Kaiser, R. Schafer: [On the use of the I0-sinh window for spectrum analysis](https://doi.org/10.1109/TASSP.1980.1163349). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 28(1), 105-107, 1980.
5. <a id="ref-bellanger1976"></a>M. Bellanger, G. Bonnerot, M. Coudreuse: [Digital filtering by polyphase network: application to sample-rate alteration and filter banks](https://doi.org/10.1109/TASSP.1976.1162788). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 24(2), 109-114, 1976.
6. <a id="ref-crochiere1981"></a>R. E. Crochiere, L. R. Rabiner: [Interpolation and decimation of digital signals: A tutorial review](https://doi.org/10.1109/PROC.1981.11969). *Proceedings of the IEEE* 69(3), 300-331, 1981.
7. <a id="ref-vaidyanathan1990"></a>P. P. Vaidyanathan: [Multirate digital filters, filter banks, polyphase networks, and applications: a tutorial](https://doi.org/10.1109/5.52200). *Proceedings of the IEEE* 78(1), 56-93, 1990.
8. <a id="ref-ramstad1984"></a>T. Ramstad: [Digital methods for conversion between arbitrary sampling frequencies](https://doi.org/10.1109/TASSP.1984.1164362). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 32(3), 577-591, 1984.
<!-- references:end -->
