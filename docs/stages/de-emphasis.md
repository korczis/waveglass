# De-emphasis

## Abstract

An FM transmitter sends the high tones louder than they are, and the receiver makes them quiet again. This sounds like a trouble for nothing, yet it takes nine tenths of the noise out of the sound. The stage in the receiver is the smallest of all: two multiplications and one addition for each sample. This article shows where the noise comes from that it removes, how the little filter works and what it does wrong if it is run too slowly, and what the transmitter pays for the louder treble. Three labs go with it. In the first you see what is left of the noise, in mono and in stereo. In the second the two curves do not match. In the third you work out whether the bargain is worth it for a given kind of music.

**The question of this article:** why is the treble bent twice, and by how much should it be?

- If a station sounds too bright or too dull, read "When the curves do not match".
- If you write the filter yourself, read "The filter" and "How fast it must run".
- If you wonder why Europe and America do it differently, read "What it costs".

## Noise that grows with the tone

In [the FM discriminator](stage:fm-discriminator) the sound is read from the steps of an angle. Noise shakes the angle, and the faster it shakes it, the larger the steps. [Crosby, 1937](#ref-crosby1937) measured this and computed it. The noise in the sound has a density of

$$
S(f) = k f^2
$$
<a id="eq-noise"></a>

At 10 kHz there is a hundred times as much of it as at 1 kHz. The sound of a voice or of an orchestra goes the other way. [Sivian et al., 1931](#ref-sivian1931) sat with microphones in front of an orchestra and measured how loud it is in each range. [Dunn and White, 1940](#ref-dunn1940) did the same with people talking. In both, most of the power lies below 1 kHz, and above that it falls quickly. So in FM the noise is strongest just where the programme is weakest.

The ear makes it worse. [Fletcher and Munson, 1933](#ref-fletcher1933) found that quiet sounds are heard best between about 2 and 5 kHz. That is well inside the range where the hiss lives.

## The trick

If the weak part of the programme is raised before the noise comes in, it can be lowered again afterwards, and the noise is lowered along with it. The transmitter raises the power of each tone by

$$
|P(f)|^2 = 1 + (2\pi f\tau)^2
$$
<a id="eq-raise"></a>

and the receiver lowers it by exactly as much:

$$
|H(f)|^2 = \frac{1}{1 + (2\pi f\tau)^2}
$$
<a id="eq-lower"></a>

One number, the time $\tau$, describes both. The border from which on something happens is

$$
f_\tau = \frac{1}{2\pi\tau}
$$
<a id="eq-corner"></a>

In Europe $\tau$ is 50 µs, so the border is at 3.2 kHz. In America it is 75 µs and 2.1 kHz. A tone of 1 kHz is changed by less than half a decibel. A tone of 10 kHz is raised by 10 dB in Europe and by 14 in America.

Why do they speak of a time and not of a frequency? Because the first ones to do it had a resistor and a capacitor in mind. The two multiplied give a time, and the whole stage in an old receiver was made of just these two parts.

Why this curve and no other? Above the border it falls with the square of the frequency, and the noise of equation [(1)](#eq-noise) grows with the square. The product is level. From the border on the noise no longer grows. [Cramer, 1966](#ref-cramer1966) asked which pair of filters would be the best of all for a given programme and a given noise. The best ones are a little better than the simple curve and a good deal more complicated, and every receiver in the world would have to know them.

The same trick is used wherever noise lies in the treble. A long-playing record is cut with the treble raised, and the amplifier lowers it again, along with the crackle of the groove. A cassette recorder does it as well. In each case the two sides had to agree on a curve, and in each case there were years in which they had not, so that old recordings sound wrong on a new device until somebody finds out which curve was used. FM was lucky. It had one curve for each continent from the beginning, and only the time differs.

## How much it takes away

The noise that is left up to the highest tone $W$ is the sum of equation [(1)](#eq-noise) times equation [(3)](#eq-lower). It can be written down:

$$
N(W) = \frac{k}{b^2}\left(W - \frac{\arctan bW}{b}\right), \qquad b = 2\pi\tau
$$
<a id="eq-left"></a>

Without the filter it would be $kW^3/3$. For $W$ of 15 kHz this gives:

- With 50 µs, 10.2 dB less noise. Nine tenths of it are gone.
- With 75 µs, 13.2 dB less.

Ten decibels are about half the loudness to the ear. If the noise is weighed the way the ear hears it, the gain with 50 µs is a little smaller, 8.7 dB, because the filter helps most at the very top, where the ear is less sharp already.

All this is for mono. The stereo part lies around 38 kHz, and its noise is nearly even over the band when it comes down. The filter still helps there, but less, as the lab shows.

<!-- lab:deemphasis -->

## The filter

In a program the resistor and the capacitor become one line:

$$
y_n = (1 - a)\,x_n + a\,y_{n-1}, \qquad a = e^{-1/(r\tau)}
$$
<a id="eq-line"></a>

What comes out is mostly what came out before, and a little of what comes in. At the rate $r$ of 400 kS/s and with 50 µs the number $a$ is 0.951, so each sample brings in a twentieth of the new. A fast movement goes to and fro many times before the filter has followed it even once, and so it is weakened. A slow one is followed almost at once.

This filter needs one stored number and no list of coefficients. The price is that it delays low tones and high tones differently, the low ones by 48 millionths of a second and the highest by 14. The transmitter's filter does it exactly the other way round, so that both together delay everything alike. This is one more reason to use the simple curve on both sides: with it, the two undo each other in every respect.

## What a sudden sound does

A filter can also be looked at in time. If the input jumps from nothing to one and stays there, the output after the time $t$ is

$$
y(t) = 1 - e^{-t/\tau}
$$
<a id="eq-jump"></a>

After 50 µs it has done 63 % of the way, after 150 µs 95 %. A drum stroke that begins within a few millionths of a second would be rounded off by this. But it does not arrive that way. The transmitter made its beginning much sharper than it was, with a peak far above the rest, and the receiver rounds off exactly this peak. What comes out is the stroke as it was played.

This also shows where the swing goes. It is not the loud, long tones that need more room after raising. It is the beginnings: drums, plucked strings, the T and the S of a speaker. In the studio they are what drives the transmitter to its limit.

## How fast it must run

The line copies the resistor and the capacitor only as long as the samples come much faster than the sound moves. What it really does is

$$
|H_r(f)|^2 = \frac{(1-a)^2}{1 - 2a\cos(2\pi f/r) + a^2}
$$
<a id="eq-real"></a>

At 400 kS/s the difference from equation [(3)](#eq-lower) at 15 kHz is two hundredths of a decibel. It seems sensible, though, to put the filter at the end, where the sound has only 48,000 samples a second, and to save most of the work. There the difference is 1.4 dB at 15 kHz and 0.6 at 10. That is not a catastrophe, but it can be heard as a slight sharpness, and it can be avoided for less than a million multiplications a second. That is why the stage stands where it does, before the rate is lowered.

There is one more reason. The filter takes away noise, and the stages after it then have less to hold back. The rate is lowered in two steps after this one, from 400 to 80 and then to 48 kS/s, and each step has its own filter that must keep out whatever would fold into the sound. Most of what could fold is noise from above 15 kHz, and exactly there this small filter has already taken away 14 dB and more.

It must not come any earlier, though. Before the discriminator there is no treble yet, only the station with its angle. And right behind it the pilot loop and the text still need the upper part as it was sent. So they read first, and the filter comes after them.

<!-- lab:treble -->

## When the curves do not match

If a station raises with 75 µs and the receiver lowers with 50, the treble stays too loud. From about 5 kHz on it is about 3 dB. This is what happens with a radio brought from another continent. The other way round everything is as much too dull. Neither is a fault that you notice at once, since 3 dB can be a matter of the loudspeaker or of taste. You notice it when you compare the same station in another receiver.

If the filter is missing altogether, it is another matter. At 10 kHz a European station is then 10 dB too loud, an American one nearly 14. It hisses, every S is a stab, and cymbals cover the singer.

In waveglass you set the time with the other settings of the sound. It cannot be read from the signal. Nothing in it says how the treble was raised.

There is a simple test. Listen to somebody speaking and pay attention to the S. If it is sharp and seems to come from the front of the loudspeaker while the rest of the voice stands behind it, the treble is too loud. If it is hard to tell an S from an F, it is too quiet. Then switch to the other time and compare. A speaker in a studio is better for this than music, because you know how a voice should sound.

## What it costs

It looks as if the noise disappeared for nothing. It does not. A tone that is raised needs more swing, and the swing of a transmitter is limited to 75 kHz. If the whole programme with the raised treble is to fit in, it has to be sent quieter. What is won in all is

$$
\Delta = 10\log_{10}\frac{\int f^2\,df}{\int f^2 |H|^2\,df} \qquad {} - 10\log_{10}\frac{\int V\,|P|^2\,df}{\int V\,df}
$$
<a id="eq-bargain"></a>

where $V(f)$ is the power of the programme at each frequency. The first part is the noise that was saved, the second the loudness that was lost.

Everything depends on $V$. For a programme that falls by 9 dB with each octave above 1 kHz, as an orchestra roughly does, 50 µs saves 10.2 dB and costs 0.8. That is as good as a gift. For a programme which is equally strong at all frequencies it saves the same and costs 9.2. Hardly anything is left, and one could have spared oneself the trouble.

When the 75 µs were fixed in America, the music on the air was closer to the first kind, and microphones and records had little treble. Since then the music has become brighter and denser. Broadcasters have to hold the loud treble down before they send it, with a device that watches only that. When Europe chose later, it took 50 µs, which gives a little less and costs a little less. How engineers of the time saw the whole system can be read in [Everitt, 1940](#ref-everitt1940).

<!-- lab:bargain -->

## Why not raise it at the receiver only

One might think of leaving the transmitter alone and only lowering the treble in the receiver. It takes away the same noise. But then the programme loses its treble as well, as if the listener had turned the tone control down. This is what [the high blend](stage:high-blend) does on purpose, when the noise is worse than the loss.

The other half alone would be just as useless. A raised treble that nobody lowers is louder against the noise, but it is also louder than the singer. Only the pair gives something: the programme goes through both, and the noise only through the second.

## An example in numbers

A station is received so that the noise in the sound without this stage would lie 50 dB under it.

- With 50 µs it lies 60 dB under. In a quiet room you hear a faint hiss at 50, and none at 60.
- A cymbal with its strongest part at 10 kHz is raised by 10.4 dB in the transmitter. If it were as loud as the singer, it would take more than three times the swing.
- The receiver lowers it by 10.4 dB, and it is as it was in the studio. The noise around it is lowered by the same.
- With the setting for America it would be lowered by 13.7 dB, so the cymbal would be 3.3 dB too quiet.
- If the noise is so strong that 60 dB cannot be had, this stage does not go further. [The high blend](stage:high-blend) then takes away more of the treble, and that does cost some of the music.

## In waveglass

The stage is the function `process` of the de-emphasis in the library algoglyph. It works at 400 kS/s on what the discriminator gives, in place, without a second list. The pilot, the stereo part and RDS have been taken out before it, because it would weaken them: a tone of 38 kHz by almost 22 dB. The stereo part has its own copy of the filter with the same time, and this has to be so. If the two were different, voices would move to the side with every S.

[Narrow FM](mode:nfm) does not go through this stage in waveglass.

## Limits

- Many hand radios raise the treble too, and more than broadcasters do. As waveglass does not lower it again, such a voice sounds thin and sharp.
- The programme in the lab is a straight line on paper. Real music changes from bar to bar, and what counts for the swing is the loudest moment and not the mean.
- The device which holds the treble down in the studio is not in any formula here. What it took away, no receiver can give back.
- Equation [(1)](#eq-noise) holds while the station is well above the noise. Near the limit the noise comes as clicks, which are as strong at low tones as at high ones, and then this filter helps much less.
- Some transmitters with other sound systems raise by yet other curves. waveglass knows only this one, with a time you can set.

## Conclusion

De-emphasis is an agreement between two people who never meet. One bends the sound, the other bends it back, and what crept in between is bent only once. It works because music has little treble and the noise of FM has much, and because the simplest filter there is happens to have the right shape. It costs the receiver nothing worth mentioning. The transmitter pays in swing, and it pays more the brighter the music gets. The one thing the two have to agree on is a single number, and it is not in the signal.

## References

<!-- references:begin -->
1. <a id="ref-crosby1937"></a>M. G. Crosby: [Frequency Modulation Noise Characteristics](https://doi.org/10.1109/JRPROC.1937.229050). *Proceedings of the IRE* 25(4), 472-514, 1937.
2. <a id="ref-sivian1931"></a>L. J. Sivian, H. K. Dunn, S. D. White: [Absolute amplitudes and spectra of certain musical instruments and orchestras](https://doi.org/10.1121/1.1915260). *The Journal of the Acoustical Society of America* 2(3), 330-371, 1931.
3. <a id="ref-dunn1940"></a>H. K. Dunn, S. D. White: [Statistical Measurements on Conversational Speech](https://doi.org/10.1121/1.1916034). *The Journal of the Acoustical Society of America* 11(3), 278-288, 1940.
4. <a id="ref-fletcher1933"></a>H. Fletcher, W. A. Munson: [Loudness, Its Definition, Measurement and Calculation](https://doi.org/10.1002/j.1538-7305.1933.tb00403.x). *Bell System Technical Journal* 12(4), 377-430, 1933.
5. <a id="ref-cramer1966"></a>B. G. Cramer: [Optimum linear filtering of analog signals in noisy channels](https://doi.org/10.1109/TAU.1966.1161840). *IEEE Transactions on Audio and Electroacoustics* 14(1), 3-15, 1966.
6. <a id="ref-everitt1940"></a>W. L. Everitt: [Frequency Modulation](https://doi.org/10.1109/T-AIEE.1940.5058020). *Transactions of the American Institute of Electrical Engineers* 59(11), 613-625, 1940.
<!-- references:end -->
