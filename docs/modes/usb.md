# USB

## Abstract

The upper sideband carries a voice with the least that is needed for it: 2.7 kHz of the air, no carrier, and no power while nobody speaks. Ships and aircraft far from any coast use it, and so do radio amateurs above 10 MHz. This article asks what is gained by sending so little and who pays for it. The gain can be computed, and it is large. The price is paid by the listener, who has to tune to within a few hertz by ear. The article shows what a wrong dial does to a voice, how to find the right one, and what waveglass does for you and what it leaves to you. Two labs go with it. In the first a transmitter in AM and one in single sideband compete over the same way. In the second you stand beside the carrier and look at what happens to the tones.

**The question of this article:** how much can be left out of a transmission before the receiver can no longer put it back?

- If the voice sounds like a duck, read "Beside the carrier" and "How to tune".
- If you want to know why ships and aircraft use this mode, read "Where the power goes".
- If you hear nothing where others hear a lot, read "Up or down?".

## What is left out

An AM signal is a carrier and two sides, and [Hartley, 1923](#ref-hartley1923) made clear that each side alone holds the whole voice. [Oswald, 1956](#ref-oswald1956) tells how this was used from the beginning of the 1920s, first on telephone lines and then on the radio link across the Atlantic. The point then was to save power and room on very long waves, where there was little of either. For the small transmitter on a ship or in a car it took much longer, because sending and receiving without a carrier needs a frequency that stays where it is.

For a voice $s(t)$ the transmitter on the upper side sends

$$
x(t) = A\,\bigl(s(t)\cos 2\pi f_0 t - \hat{s}(t)\sin 2\pi f_0 t\bigr)
$$
<a id="eq-sent"></a>

Here $\hat{s}$ is the same voice with every tone turned by a quarter. A tone of the frequency $f_a$ becomes a single line at $f_0 + f_a$. With a minus in place of the plus it is at $f_0 - f_a$, which is [the lower sideband](mode:lsb). There is no line at $f_0$ itself.

The width follows at once:

$$
B = f_2 - f_1
$$
<a id="eq-width"></a>

$f_1$ and $f_2$ are the lowest and the highest tone. With 300 Hz and 3 kHz this is 2.7 kHz, against 6 kHz in [AM](mode:am) and 11 to 16 in [narrow FM](mode:nfm). [The record of this modulation](modulation:ssb) on this site cites the rules that say the same.

Can one leave out still more? Not of the frequencies without harm to the words. [French and Steinberg, 1947](#ref-french1947) measured what each part of the range gives to the understanding of speech, and half of it lies above 1.9 kHz. A channel of 1.8 kHz still works for people who know what to expect. That is why the width in waveglass begins at 1.2 kHz, but starts at 2.8.

## Where the power goes

Three things are saved, and it is worth keeping them apart.

**The carrier.** In AM it takes at least two thirds of the power, and in ordinary speech much more.

**The second side.** It says the same thing again. It helps a little, since the receiver adds up both sides. But the channel is twice as wide and takes in twice the noise.

**The peak.** A transmitter has a last stage that can deliver so much and no more. In AM the wave becomes twice as high in the loudest moment, so that stage must be made for four times the carrier. [Heising, 1921](#ref-heising1921) had to deal with this already in the first transmitters for speech.

Now let two transmitters have the same peak power $P$. The noise is $N_0$ on each hertz, and $W$ is the highest tone. In AM the carrier is $P/4$. With a tone that drives it fully, the sound stands over the noise by

$$
\mathrm{SNR}_{\mathrm{AM}} = \frac{P/4}{2 N_0 W}
$$
<a id="eq-am"></a>

In single sideband all of $P$ is voice, and the channel is half as wide:

$$
\mathrm{SNR}_{\mathrm{SSB}} = \frac{P}{N_0 W}
$$
<a id="eq-ssb"></a>

The second is eight times the first, which is 9 dB. To make up for it, the transmitter in AM would need a last stage eight times as large.

On the citizens' band both ways are allowed, and the limits there are 4 W of carrier in AM and 12 W of peak in single sideband. The first lab computes what this means. On a way that takes 130 dB, AM gives 12 dB over the noise and single sideband 20. Ten decibels further out, AM is lost in the noise with 2 dB, while the other still has 10.

And there is what is not sent. In AM the carrier stands there the whole time, whether anybody speaks or not. In single sideband silence costs nothing. In a conversation each side is silent more than half of the time, and even a sentence consists largely of gaps. For a lifeboat with a battery this counts for more than all decibels.

<!-- lab:watts -->

## Filling the peaks

A voice has short, high peaks, and its mean lies far below them. Since only the peak power counts for the transmitter, most of its strength is unused most of the time. Transmitters therefore press the voice together. How far can one go? [Licklider and Pollack, 1948](#ref-licklider1948) went to the end. They cut off everything but the sign of the wave, so that a voice became a row of rectangles. If the high tones were raised beforehand, listeners still understood nearly every word.

So a hoarse, dense voice on shortwave is not a fault of your receiver. It is made that way so that it is heard over the sea.

## Beside the carrier

Nobody sends the frequency $f_0$. The receiver puts it in, and it puts it where your dial stands. If the dial is lower than the true place by $\Delta$, a tone that was spoken with the frequency $f$ is heard at

$$
f' = f + \Delta
$$
<a id="eq-shift"></a>

It is a sum, and that is the trouble. A record played too fast multiplies every tone by the same number, and then a voice is high but still a voice. Here the same number of hertz is added to every tone. A human voice is a deep tone and its multiples: 120, 240, 360, 480 Hz and so on. With 50 Hz added they are 170, 290, 410 and 530, and that is no longer a series of anything. The ear hears it at once. The voice sounds hollow, metallic, like a duck or a robot.

How much is too much? An octave, two tones at 500 and 1000 Hz, tells it plainly:

- With 10 Hz of error it is short by a fifth of a semitone. Nobody notices that in speech.
- With 50 Hz it is short by almost a whole semitone. Speech is understood without effort, and the voice is a stranger's.
- With 100 Hz it is one and a half semitones. One listens twice.
- With 200 Hz it is nearly three. Words are lost.

[Honey and Weaver, 1956](#ref-honey1956) name the accuracy of the frequency as the main demand of this mode. Music makes a far stricter judge than speech, and so nobody sends music this way.

A curious case is an error as large as the pitch of the voice. Every tone then falls exactly on the place of its neighbour, the series is whole again, and the voice sounds clean. It is still wrong. The formants, the places where a vowel is strong, have moved by as much, and the first tone is missing. The second lab lets you find it.

<!-- lab:offset -->

## How to tune

1. **Pick the signal in the spectrum.** It is a block about 2.7 kHz wide, which comes and goes with the words. It has no line in the middle and no mirror image.
2. **The dial belongs at its left edge**, 300 Hz further to the left, to be exact. The spectrum shows the channel on the right side of the dial.
3. **Turn slowly upwards until the voice is deep enough.** If the dial is too low, the voice is too high. If it is too high, the voice is too deep and loses its lower tones.
4. **Listen to a vowel.** On a long "aaa" the error is heard much better than on a sentence.

The step of the dial is 100 Hz in this mode, in place of 12.5 kHz in narrow FM. So the nearest step is never more than 50 Hz away from the right place, and that is enough to understand everything.

If you choose a signal that waveglass has found, it sets the dial for you, by a rule of thumb. The strongest point of a voice lies about 500 Hz above the missing carrier, so the dial is set 500 Hz below the peak and rounded to 100 Hz. This is a guess. The peak wanders with what is said, and with a deep voice or a sharp "s" the guess can be off by several hundred hertz. It brings you close enough to do the rest by ear.

## The crystal and the dial

A second error comes from the radio itself. Its beat is made by a crystal, which is off by some millionths:

$$
\delta = f_0 \cdot \varepsilon
$$
<a id="eq-crystal"></a>

With 20 millionths, as in a simple receiver, this is 280 Hz at 14 MHz. With one millionth it is 14 Hz. In FM nobody would notice either. Here the first is the difference between a voice and a duck. But the error is the same for all stations on a band, and it changes only slowly while the radio warms up. If every voice is wrong in the same direction, it is your crystal, and then you may turn away from the round frequency with a good conscience.

The stations themselves are off as well. Two amateurs who talk to each other are seldom on exactly the same frequency. If you set the dial for one, the other sounds a little wrong. waveglass does not follow by itself, because nothing in the signal says where it ought to be. [The article on the detector](stage:sideband) explains why.

## Up or down?

If you listen on the wrong side of a station, you hear either nothing or a voice upside down. Which side is used is a matter of agreement:

- **Ships use the upper side.** The rules of the United States for the maritime service, quoted in [the record](modulation:ssb), demand it.
- **Aircraft over the oceans use the upper side**, on shortwave, where no [airband](band:airband) reaches.
- **Amateurs use the upper side above 10 MHz** and [the lower](mode:lsb) below. This is a custom. We have found no source that would make it a rule, and the record of this site says so.
- **On the citizens' band** you find both, as [its page](band:cb-radio) says.

If a voice rises when it should fall, change the side. If you are unsure, look at the spectrum of a man's voice. Its strongest part lies close to the carrier, and the weak high tones lie far from it. So the steep, bright edge of the block shows you the place where the carrier would be.

## The way over the sky

Shortwave is where this mode is at home, and there a signal seldom comes by one path alone. The paths differ in length and cancel each other at some frequencies and not at others. [Watterson et al., 1970](#ref-watterson1970) measured this and made a model of it that is used to this day.

In AM such a hole can fall on the carrier. Then the voice beside it seems to be modulated far beyond 100 %, and the receiver tears it to pieces. This is the well-known sound of a distant station in the evening. In single sideband there is no carrier that could be lost. The hole takes away a few tones of the voice, wanders on, and one goes on understanding. This was a second reason to use it for long distances, beside the power.

What changes with the way is the strength, by 20 dB and more within seconds. The receiver evens this out by following the loudest sound and letting go of it with half a second.

## An example in numbers

A ship calls with 100 W of peak power on 8 MHz. You are 1500 km away, and the way over the sky takes 125 dB together with everything the antennas lose.

- 100 W are 50 dBm. So $-75$ dBm arrive.
- The least noise there can be is $-174$ dBm on each hertz. On shortwave the noise of the sky and of the people is about 30 dB higher, so it is $-144$.
- In a channel of 2.8 kHz that makes $-109.5$ dBm.
- The voice stands 34 dB over the noise in its peaks. It is heard as if it were in the next room.
- If the same ship had a transmitter in AM with the same last stage, its carrier would be 25 W, and the sound would be 9 dB worse.
- Your crystal is off by 10 millionths. At 8 MHz that is 80 Hz, and you turn the dial by one step.

## In waveglass

The mode is [a profile](file:profiles/receive/analog/ssb/upper/manifest.rhai), a few lines of data: which receiver it uses, a step of 100 Hz, and a width of 2.8 kHz that can be set from 1.2 to 4. The parts it consists of have their own articles: [the mixer](stage:nco), [the filter of the channel](stage:channel-filter) and [the detector](stage:sideband).

- No band that comes with waveglass begins in this mode. You choose it by hand.
- The channel lies on the upper side of the dial, in the spectrum as in the receiver.
- Whoever sends on the other side of the same dial is not heard: the server's tests ask for less than a hundredth of what the wanted side has.
- Close to the middle of the band the radio has a spike of its own. In this mode the page keeps 10 kHz away from it.
- An older radio program that does not know the mode says so, and stays as it was.

## Limits

- The comparison of the powers is made for a tone. For real voices it depends on how the transmitter treats them. The nine decibels are what the mode gives; what the transmitter does with its peaks comes on top.
- The noise in the first lab is one number. In truth it changes with the hour, the season and the neighbour's power supply, by more than all the modes differ.
- waveglass has no way to find the carrier by itself and no filter against whistles.
- Below 24 MHz a simple receiver may need an additional converter or a special way of working. The article assumes that yours goes down that far.
- waveglass receives. It does not send in this mode.

## Conclusion

The upper sideband leaves out everything a receiver can put back by itself. What stays is a voice and nothing else, in less than half of the room and with an eighth of the transmitter. The only thing that cannot be left out without a trace is the knowledge of where the voice belongs, and this is now found by the listener's ear, to within fifty hertz. For a ship far from the coast it is a good bargain: the one who is in need saves power, and the one who has a wall socket and time turns the dial.

## References

<!-- references:begin -->
1. <a id="ref-hartley1923"></a>R. V. L. Hartley: [Relations of Carrier and Side-Bands in Radio Transmission](https://doi.org/10.1109/JRPROC.1923.219862). *Proceedings of the IRE* 11(1), 34-56, 1923.
2. <a id="ref-oswald1956"></a>A. A. Oswald: [Early History of Single-Sideband Transmission](https://doi.org/10.1109/JRPROC.1956.275033). *Proceedings of the IRE* 44(12), 1676-1679, 1956.
3. <a id="ref-french1947"></a>N. R. French, J. C. Steinberg: [Factors Governing the Intelligibility of Speech Sounds](https://doi.org/10.1121/1.1916407). *The Journal of the Acoustical Society of America* 19(1), 90-119, 1947.
4. <a id="ref-heising1921"></a>R. A. Heising: [Modulation in Radio Telephony](https://doi.org/10.1109/JRPROC.1921.220132). *Proceedings of the IRE* 9(4), 305-352, 1921.
5. <a id="ref-licklider1948"></a>J. C. R. Licklider, I. Pollack: [Effects of Differentiation, Integration, and Infinite Peak Clipping upon the Intelligibility of Speech](https://doi.org/10.1121/1.1906346). *The Journal of the Acoustical Society of America* 20(1), 42-51, 1948.
6. <a id="ref-honey1956"></a>J. F. Honey, D. K. Weaver: [An Introduction to Single-Sideband Communications](https://doi.org/10.1109/JRPROC.1956.275032). *Proceedings of the IRE* 44(12), 1667-1675, 1956.
7. <a id="ref-watterson1970"></a>C. Watterson, J. Juroshek, W. Bensema: [Experimental Confirmation of an HF Channel Model](https://doi.org/10.1109/TCOM.1970.1090438). *IEEE Transactions on Communication Technology* 18(6), 792-803, 1970.
<!-- references:end -->
