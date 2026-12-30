# High blend

## Abstract

A weak FM station hisses, and nearly all of the hiss lies in the treble. If the treble is turned down, the hiss goes, and some of the music with it. The high blend does this by itself: it measures how strong the noise is, works out how much of the treble has to go, and takes no more than that. This article explains how a receiver can measure the noise while the music plays, how the border is found, and why it moves quickly in one direction and slowly in the other. Two labs go with it. In the first you set the strength of the station and see what the rule takes away. In the second you make the hiss breathe with the music, and then stop it.

**The question of this article:** how much treble is a quiet background worth, and who decides it?

- If a station sounds dull and you want to know why, read "How to tell what it does".
- If you wonder how noise can be measured under music, read "Listening where nobody speaks".
- If you build such a thing yourself, read "Not too fast" before you choose the times.

## A trade

[The de-emphasis](stage:de-emphasis) has already taken away nine tenths of the noise, and it cost nothing, because the transmitter had prepared for it. If the station is still noisy after that, nothing more is to be had for free. Every further decibel has to be paid for with something of the music.

The highest tones are what one would give first. [Snow, 1931](#ref-snow1931) let people listen to instruments, voices and noises through filters, and asked from where on they noticed a difference. Many instruments need the highest range only for their beginnings and for the sound of the bow or the breath. A voice remains well understood with much less.

The ear itself makes the choice easy as well. [Zwicker, 1961](#ref-zwicker1961) divided its range into 24 steps which count about equally in hearing. Eighteen of them lie below 4.4 kHz. All that is above, two thirds of the range up to 15 kHz, has to share the remaining six.

And the noise? After the de-emphasis it is spread out evenly over just this upper part. So here a small part of the music stands against a large part of the noise.

## How much noise lies below a border

The noise in the sound has the density $k f^2$ from [the discriminator](stage:fm-discriminator), lowered by the de-emphasis. If it is added up to the frequency $f$, this gives

$$
F(f) = \int_0^f \frac{u^2}{1 + a^2u^2}\,du = \frac{f}{a^2} - \frac{\arctan(af)}{a^3}, \qquad a = 2\pi\tau
$$
<a id="eq-below"></a>

Of all the noise in the sound, the part that lies below a border $f_g$ is

$$
\eta(f_g) = \frac{F(f_g) - F(30\ \text{Hz})}{F(15\ \text{kHz}) - F(30\ \text{Hz})}
$$
<a id="eq-part"></a>

With 50 µs this comes to:

- 73 % below 12 kHz.
- 39 % below 8 kHz.
- 17 % below 5 kHz.
- 6 % below 3 kHz.
- One in three hundred below 1 kHz.

Half of the hiss is gone when the border is between 9 and 10 kHz, and many people do not even notice that. The next halves cost more and more.

## Listening where nobody speaks

To know how much has to go, the receiver must know the noise. But noise and music come in one signal. A pause would help, and in telephony it is done like that. [Boll, 1979](#ref-boll1979) measured the noise between the words and subtracted it from the words. Radio has no pauses that one could rely on.

It has something better. The signal of a station reaches up to about 60 kHz: the sound, the pilot, the stereo part and the text. Above that nothing is sent. What is there is noise. And from [Crosby, 1937](#ref-crosby1937) it is known how the noise at one frequency depends on that at another: it grows with the square. If you know it in one place, you know it everywhere. waveglass measures the power $P$ between 64 and 96 kHz and takes from it

$$
k = \frac{3P}{f_2^3 - f_1^3}, \qquad f_1 = 64\ \text{kHz}, \qquad f_2 = 96\ \text{kHz}
$$
<a id="eq-density"></a>

This is an unusually good place to measure. Since the noise grows, there is about two thousand times as much of it as in the sound that you hear. So the measurement is precise even if nothing at all is to be heard of the noise in the sound.

What the noise in the sound must be follows from $k$ and $F$. The power of the sound $A$ is measured as well, and it contains both. So the ratio is

$$
\text{SNR} = \frac{A - kF(15\ \text{kHz})}{kF(15\ \text{kHz})}
$$
<a id="eq-ratio"></a>

You see this number in the receiver. It says more about a station than the strength of its signal, for a strong station in the wrong place can hiss, too.

## The rule

waveglass wants the sound to stay 38 dB over the noise. If it does already, nothing is changed. If it does not, the border moves down until the noise left below it is small enough:

$$
\eta(f_g) = 10^{(\text{SNR} - 38)/10}
$$
<a id="eq-rule"></a>

There is no formula for $f_g$, but the receiver finds it quickly by halving. It tries the middle, sees whether too much or too little noise is left, and takes the half in which the answer must be. After forty steps it is exact to far less than a hertz.

Below 3 kHz the border never goes. A telephone reaches a little further than that, and everybody knows how it sounds. If a station is so weak that even this is not enough, hiss is the smaller evil.

In the lab you set the ratio and look at what the rule makes of it.

<!-- lab:hush -->

## The filter

The rule reckons as if everything above the border were cut off and everything below it untouched. A filter like that would be long, and it would ring. waveglass takes the simplest one that has no hump, a Butterworth filter with two stored numbers:

$$
|B(f)|^2 = \frac{1}{1 + (f/f_g)^4}
$$
<a id="eq-slope"></a>

At the border it takes away 3 dB, and one octave higher 12. It lets a little more noise through than the rule thinks, since it falls slowly. At 30 dB the rule wants to save 8 dB, and the filter saves 6.8. waveglass accepts this. A slope that you do not notice is worth more here than one decibel.

It has five coefficients, and they can be computed anew at any time. This matters, because the border moves all the time. A long filter would have to be designed again each time, or there would have to be a whole shelf of them.

## Not too fast

The ratio of equation [(4)](#eq-ratio) changes with the music. In a loud bar the sound stands high above the noise, in a quiet one it does not. The noise itself is the same in both. If the border followed at once, the treble would open with each loud bar and close with each quiet one, and the hiss with it. It would sound as if somebody breathed. You can get used to an even hiss after a minute. To one that moves nobody gets used.

So everything goes slowly. The powers are means over 0.3 s. The border then approaches its goal $f^*$ from step to step:

$$
\ln f \leftarrow \ln f + \left(1 - e^{-\Delta/T}\right)\left(\ln f^* - \ln f\right)
$$
<a id="eq-glide"></a>

Here $\Delta$ is five thousandths of a second, and $T$ depends on the direction. Downwards it is half a second, upwards two. When a station suddenly gets worse, the hiss should go soon. When it gets better, the treble may take its time. No one misses it at once, and if the next quiet bar comes in between, the border has hardly moved.

The logarithm is there for the ear. From 12 to 6 kHz is one octave, and from 6 to 3 is another. Both should take equally long. Without the logarithm the border would rush through the lower octave.

Try in the lab how the times and the bars of the music play together.

<!-- lab:breath -->

## Why not something cleverer?

There are ways to take noise out of a signal that spare the treble. The subtraction of [Boll, 1979](#ref-boll1979) divides the sound into many narrow bands and lowers each one by as much noise as it contains. Where the music is strong it stays, and where there is only noise it becomes quiet. That sounds much better than turning down everything above a border.

It has a fault that is hard to get rid of. Noise is never even for a short moment. In each band it is now stronger and now weaker than its mean, and what is left after the subtraction is little islands that come and go. They sound like bells or like running water. On speech over a poor line this is accepted, because the words matter. On music it is worse than the hiss was.

It also needs a spectrum of the sound every few milliseconds, there and back again, and it delays the sound by the length of a piece. The filter here takes five multiplications a sample. It makes only one kind of mistake, everybody knows it from the tone control, and you can switch it off.

A second way is simply to turn the sound down when the station gets weak. Hand radios do this with speech, where nobody listens to the pauses. With a broadcast station it would be the worst choice of all. A distant station with a hiss is still a station, and often it is the very one you were looking for. A listener forgives a dull sound sooner than none.

waveglass is open to other ideas, though. Whoever has a better one can put it in the place of this stage.

## In stereo

[The pilot](stage:pilot-pll) brings the difference between left and right along, and with it far more noise. For this the receiver has another remedy: it takes in only part of the difference. Which comes first?

Both are reckoned from the same number, the ratio in mono. From 59 dB down to 38 the stereo gets narrower, and the treble is left alone. At 38 dB you hear mono. Only then does the high blend begin, and it takes the treble. So first the width is given up and then the brightness. This order is deliberate. Nobody has ever failed to understand a singer because they stood in the middle.

The sum and the difference have a filter each, and both always have the same border. If only one of them were filtered, the high tones of a violin on the left would move to the middle or out of the room.

## Why 38 decibels?

The target is not a law of nature. [Fletcher and Munson, 1933](#ref-fletcher1933) measured how loud a sound must be to be heard at all, and for a hiss in the upper range it is very little. In a quiet room, with music as loud as somebody speaking, a noise 60 dB below would hardly be found. At 38 it can be heard in the pauses, and while something is playing it is mostly covered.

If the target were 50, the treble of nearly every distant station would be cut, also of those that most people find good. If it were 30, the stage would hardly ever do anything. With 38 it begins about where one starts to be annoyed. The stereo uses the same number, so that both work together and do not pull in different directions.

## How to tell what it does

A dull sound has several causes, and only one of them is this stage:

- Look at the number for the sound. If it says 38 dB or more, the high blend does nothing, and the station or the loudspeaker is dull.
- If it says less, look at where the treble ends. It stands beside it.
- Switch the high blend off. It goes on measuring but leaves the sound alone. What you hear in addition is what it had taken away: mostly hiss.
- If much music comes back with it, leave it off. The rule does not know what is playing. You do.

A better antenna helps more than any rule. Each decibel that it brings is one that nobody has to take from the music.

## A worked example

A station far away is received with 30 dB over the noise in mono, after the de-emphasis.

- 8 dB are missing. By equation [(5)](#eq-rule) only 16 % of the noise may remain.
- By equation [(2)](#eq-part) this is so with a border at 4.8 kHz.
- The filter lets a little more through. The sound ends up 36.8 dB over the noise.
- A tone of 3 kHz, where the S begins, loses 0.6 dB. One of 10 kHz loses 13.
- The way down from 15 kHz takes about a second and a half until it is nearly done.

Somebody opens a window, and the station comes in at 40 dB. The treble returns within a few seconds. You will hardly be able to say when it happened.

At 22 dB the rule would want to go lower than it may. It stops at 3 kHz, 10.7 dB are saved, and the station is 33 dB over the noise. That is good enough for the news.

## Where this lives in waveglass

The stage is in the library algoglyph, in the module `blend`. It listens in two places and works in a third: it measures the noise at 400 kS/s behind the discriminator, the sound at 80 kS/s behind the de-emphasis, and it filters the finished sound at 48 kS/s. The border is set anew 200 times a second, each time in a step so small that no click is to be heard.

It is on when you open the radio. The switch is with the other settings of the sound, and what it reads is described under [the feature](feature:high-blend). In [narrow FM](mode:nfm) and AM it does nothing, for there is no empty place where it could measure.

While it is switched off, the filter runs along silently. When you switch it on again it is already where it has to be.

## Limits

- If you make [the channel](stage:channel-filter) narrow, less of the noise reaches the place where it is measured. The receiver then takes the station for better than it is.
- A neighbour that reaches into the channel puts something where there should be silence. The receiver takes it for noise and cuts too much.
- With a very weak station the noise no longer grows with the square, because there are clicks. The measurement then says less about the sound.
- The rule assumes that the music lies below the border. For a cymbal alone this is wrong, and it is lost with the noise.
- A pause in the programme looks like a bad station. The border then begins to go down, and it needs a moment to return.
- 38 dB is a choice. It suits a quiet room and a loudspeaker. With headphones you may want more, and in a car less.

## Conclusion

The high blend is a listener with one hand on the tone control. It hears the noise where nothing else is, reckons from there what it must be like in the music, and turns down just as far as is needed. None of this is difficult. The art is in what it leaves alone: it does nothing on a good station, it stops where the words would suffer, and it moves so slowly that you forget it. It cannot bring back anything. It can only choose what is lost, and it chooses what you would miss the least.

## References

<!-- references:begin -->
1. <a id="ref-snow1931"></a>W. B. Snow: [Audible Frequency Ranges of Music, Speech and Noise](https://doi.org/10.1002/j.1538-7305.1931.tb02334.x). *Bell System Technical Journal* 10(4), 616-627, 1931.
2. <a id="ref-zwicker1961"></a>E. Zwicker: [Subdivision of the Audible Frequency Range into Critical Bands (Frequenzgruppen)](https://doi.org/10.1121/1.1908630). *The Journal of the Acoustical Society of America* 33(2), 248, 1961.
3. <a id="ref-boll1979"></a>S. Boll: [Suppression of acoustic noise in speech using spectral subtraction](https://doi.org/10.1109/TASSP.1979.1163209). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 27(2), 113-120, 1979.
4. <a id="ref-crosby1937"></a>M. G. Crosby: [Frequency Modulation Noise Characteristics](https://doi.org/10.1109/JRPROC.1937.229050). *Proceedings of the IRE* 25(4), 472-514, 1937.
5. <a id="ref-fletcher1933"></a>H. Fletcher, W. A. Munson: [Loudness, Its Definition, Measurement and Calculation](https://doi.org/10.1002/j.1538-7305.1933.tb00403.x). *Bell System Technical Journal* 12(4), 377-430, 1933.
<!-- references:end -->
