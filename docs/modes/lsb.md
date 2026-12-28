# LSB

## Abstract

The lower sideband is the mirror image of the upper one. The same voice is sent with its high tones at the bottom and its deep tones at the top. For the receiver this is a minus in place of a plus and nothing more. So this article is not about how the mode works, but about two questions that come up when one listens to it. The first is what a mirrored voice is, how it comes about, and why it cannot be understood although every tone of it is there. The second is why this mode is met on the low bands, and what these bands can do: whom one hears there by day, whom by night, and why a sender in the next town may be silent. Two labs go with it. In the first you receive a voice with the wrong side and the wrong dial. In the second you ask the sky which frequency it returns, and from where.

**The question of this article:** if both sides carry the same voice, why does it matter which one is sent?

- If you hear a voice and understand nothing, read "Upside down".
- If a band is empty that was full yesterday evening, read "What the sky returns".
- If you want to know where the custom comes from, read "Why down here?".

## The minus sign

A tone of the frequency $f_a$, spoken into a transmitter on the lower side, is sent as a single line at

$$
f = f_0 - f_a
$$
<a id="eq-line"></a>

where $f_0$ is the carrier that is not sent. The deep tones of a voice lie close below $f_0$ and the high ones further down. A voice from 300 Hz to 3 kHz on the dial 3700 kHz therefore fills the air from 3697 to 3699.7 kHz. The dial names the upper edge, not the middle.

[Carson, 1922](#ref-carson1922) had written down both sides of a modulated wave and found them alike in every respect but the direction. So all that is said about power and width in [the article on the upper sideband](mode:usb) holds here word for word: a width of 2.7 kHz, nine decibels gained over AM with the same peak, no power in the pauses. [The detector](stage:sideband) forms two sums, and the receiver for this mode plays the other one.

## Upside down

What happens if one listens on the wrong side? A receiver for the upper side, with its dial at $f_d$, turns a line at $f$ into a tone at $f - f_d$. With equation [(1)](#eq-line) this is

$$
f' = (f_0 - f_d) - f_a
$$
<a id="eq-mirror"></a>

If the dial is right, $f_0 = f_d$, every tone comes out negative. It lies on the side that this receiver shuts out, and one hears nothing at all. If the dial is moved down by 3 kHz, the bracket is 3000 Hz. A tone of 500 Hz is heard at 2500, one of 2500 at 500, and only the one at 1500 stays where it was.

All tones are there, at the right strength, at the right moment. And yet not one word is understood. A vowel is recognised by the places where it is strong, and these places have been exchanged. The melody of a sentence runs the other way: a question sinks at the end. Hissing sounds turn into a growl.

It was once used on purpose. Early radio telephones turned the voice upside down so that nobody could listen by chance. Everybody with a second oscillator could turn it back, and with a program it is one minus sign. It is a curtain, not a lock.

The lab shows the way from there to the right place. The wrong side with the right dial is silent. The right side with a dial that is 1 kHz too low has lost the deepest tone, and the rest comes too deep. Only one setting is right, and one has to know which side to look on.

With a little practice the ear tells the two faults apart. A voice on the right side with a wrong dial has the rhythm and the melody of a language, only in a strange pitch. A voice on the wrong side has the rhythm alone. If you can hear that somebody is asking a question, the side is right and only the dial is not.

<!-- lab:mirror -->

## How the side turns over

The side of a signal can change on its way through a radio, and nobody has to want it. A radio seldom works at the frequency of the antenna. It mixes the signal with an oscillator $f_{LO}$ and works on with the difference. There are two ways to form it:

$$
f_{IF} = f - f_{LO} \qquad \text{or} \qquad f_{IF} = f_{LO} - f
$$
<a id="eq-mix"></a>

In the first case what was above stays above. In the second, with the oscillator higher than the signal, up becomes down, and an upper sideband comes out as a lower one. [Weaver, 1956](#ref-weaver1956) and [Norgaard, 1956](#ref-norgaard1956) had to keep careful account of such signs, for one wrong sign gives the wrong side without any other fault being noticed.

waveglass does not turn anything over. It takes the samples of a radio as they are and mixes with a complex number, which has a direction. But a converter in front of the antenna socket, which lifts the shortwave into the range of a simple receiver, may do it. Then the whole spectrum is mirrored: a turn of the dial upwards leads downwards, and a lower sideband must be received as an upper one. If all stations of a band are on the wrong side, think of the converter first.

There is a simple test. Take a station whose two sides you know, or better, whose place you know: a broadcast station in [AM](mode:am) on 49 metres, say. Turn the dial up by one kilohertz. In an upright spectrum the station moves to the left of the dial, in a mirrored one to the right. If it moves to the right, take the other sideband for everything you hear through this converter, and read the dial with care, for it counts backwards as well.

## Why down here?

Radio amateurs use the lower side below 10 MHz and [the upper](mode:usb) above. It is a custom, and we have found no source that would make it a rule. [The record of this modulation](modulation:ssb) on this site keeps that open.

One often hears a story about it. The first amateur transmitters made their signal at 9 MHz and mixed it with an oscillator near 5 MHz. The sum gave 14 MHz and the difference 4 MHz, two bands with one oscillator, and the difference is said to have turned the side over. Equation [(3)](#eq-mix) shows that this cannot be right as it is told. The signal at 9 MHz is higher than the oscillator at 5, so its side is kept in the difference as well as in the sum. For it to turn over, the oscillator must be the higher one. We leave the story as a story.

What is certain is what the custom is good for today. Whoever keeps to it is found by others, and that is the whole purpose of a custom on the air. Elsewhere other ones apply: ships and aircraft use the upper side on all bands, the low ones included. So the frequency alone does not tell you the side. Ask who is speaking, and only then turn the switch.

## What the sky returns

The low bands have their own life, and it is decided 300 km above the ground. [Appleton and Barnett, 1925](#ref-appleton1925) showed that waves come back from up there. A little later [Breit and Tuve, 1926](#ref-breit1926) sent short pulses upwards and measured how long they took. A pulse that needs two thousandths of a second has been 300 km up.

$$
h = \frac{c\,t}{2}
$$
<a id="eq-echo"></a>

The layer is made of electrons which the sun has torn from the air. It returns a wave that goes straight up only if its frequency is not too high. The limit is called the critical frequency, $f_c$, and it follows from the number of electrons $N$ in a cubic metre:

$$
f_c \approx 9\sqrt{N}
$$
<a id="eq-critical"></a>

in hertz. At noon with an active sun it may be 12 MHz, at the end of a winter night 3. What goes up at a slant is returned more easily. With the angle $\varphi$ at which the wave meets the layer, the highest frequency that comes back is

$$
f_{\max} = \frac{f_c}{\cos\varphi}
$$
<a id="eq-slant"></a>

[Martyn, 1935](#ref-martyn1935) worked out how a wave at a slant compares with one that goes straight up, and that is the ground on which this simple rule stands.

## By day and by night

The rule explains the character of the bands. For a layer at 300 km the second lab gives:

- **At a critical frequency of 3 MHz, late at night,** 3.7 MHz comes back only from 450 km on, and 7.1 MHz only from 1500 km on. Whoever wants to talk to somebody nearer has no band at all.
- **At 5 MHz, in the evening,** 3.7 MHz comes back from everywhere, straight from above too. 7.1 MHz begins at 650 km.
- **At 8 MHz, by day,** 7.1 MHz comes back from everywhere, and 14.2 begins at 950 km.

Within these distances lies a silent ring. The wave along the ground no longer reaches it, and the one from the sky does not yet. On 14 MHz a station in the next town cannot be heard, while one two countries away is loud. This is why neighbours a few hundred kilometres apart, who want to talk every evening, meet at 3.7 MHz. And this is why the lower sideband sounds so much like a round of friends, and the upper one like a journey.

By day there is something else. Lower down, at 60 to 90 km, the sun makes a second layer, which does not return the waves but swallows them, the low ones most. So at noon 3.7 MHz is almost dead although the layer above would return it. As soon as the sun sets, this lower layer vanishes within minutes, and the band wakes up.

<!-- lab:skip -->

## The night has its price

When the way is open, it is open for everybody. In the evening the noise on the low bands rises, because every thunderstorm of a whole continent is now within reach. The noise there is not made in your receiver but on the air. A better receiver or an amplifier at the antenna does not help. What helps is an antenna that takes in less from the wrong direction, and a channel no wider than the voice.

Beside this the signals flutter. [Potter, 1930](#ref-potter1930) examined telephone calls over shortwave and found what every listener knows: the strength falls and rises, and not all tones at the same time. The wave comes by several paths, and the paths change. In single sideband a hole in the spectrum takes away some tones and not the carrier, for there is none. So the voice becomes thin for a moment and does not break up.

## How to listen

1. **Choose the time.** For voices from the neighbourhood tune to 3.6 to 3.8 MHz after sunset, or to 7.05 to 7.2 MHz by day.
2. **Look at the edge.** The block of a voice has a steep, bright edge on the side of the carrier. Here it is the right one. The dial belongs 300 Hz to the right of it. The channel is drawn to the left of the dial.
3. **Turn downwards from above.** If the dial is too high, the voice is too high. That is the reverse of the upper side.
4. **If the noise tires you, make the channel narrower.** From 2.8 to 2.1 kHz it falls by 1.2 dB, and that is less than one hopes. But a neighbour at the lower edge is gone.

If you choose a signal that waveglass has found, it sets the dial 500 Hz above the peak, as it sets it 500 Hz below on the upper side. It is a guess here as there.

## An example in numbers

It is eight in the evening. Straight up the sky returns 5 MHz. A friend 300 km away sends 100 W on the dial 3690 kHz.

- His voice lies between 3687 and 3689.7 kHz.
- By equation [(6)](#eq-slant) everything up to 5.6 MHz comes back from his place. 3.7 passes with a good margin, 7.1 does not. On 40 metres you would not hear him.
- The wave travels up and down, about 670 km. That takes 2.2 ms.
- You have the receiver on the upper side by mistake. With the dial at 3690 you hear nothing. You turn to 3687 and hear somebody speak, loudly and in no language.
- You change to the lower side and go back to 3690. He says that it is raining there.
- At two in the morning the critical frequency has fallen to 3 MHz. From 300 km nothing above 3.4 MHz returns. He goes silent in the middle of a sentence, and in his place you hear someone from 800 km away. Nothing has broken, neither with him nor with you. The ring has grown past his house.

## In waveglass

The mode is [a profile](file:profiles/receive/analog/ssb/lower/manifest.rhai) which differs from that of the upper side by one word in the name of its receiver. The step is 100 Hz, the width 2.8 kHz, to be set from 1.2 to 4. The channel lies below the dial.

- The receiver is tested on a tone on each side. The unwanted one is more than 40 dB under the wanted one, in both directions.
- The level that the page shows is that of the lower side alone. Somebody on the upper side of the same dial does not open the squelch.
- No band that comes with waveglass begins in this mode. On [the citizens' band](band:cb-radio), where both sides are used, you choose it by hand.
- Its stages have their own articles: [the mixer](stage:nco), [the resampler](stage:resampler), [the detector](stage:sideband).

## Limits

- The second lab knows one layer at one height. In truth there are several, their height changes with the hour, and the critical frequency differs between here and the other end. It gives the character of a band, not a forecast.
- It does not know the layer that swallows the low bands by day. It says when a wave comes back, not how strong it still is.
- The three tones of the first lab stand for a voice. A real one has some twenty tones at a time, all of which are mirrored in the same way.
- A simple receiver hears nothing below 24 MHz without help, and a short indoor antenna hears more of the house than of the world.
- That a voice is upside down is not noticed by the program. It has no notion of what a voice should sound like. You have to hear it, and in a language you do not know this is hard. Compare it then with a second voice on the same band.

## Conclusion

Both sides carry the same voice, and technically it is all the same which one is sent. It matters for one reason only: the listener has to know. Take the wrong one and you hear nothing, or a voice with every tone in it and no sense. The lower sideband has become the sign of the low bands, and what makes these bands special is not the side but the sky. It returns them from straight above when all others go through, and so they are the bands of the neighbours, open in the evening and gone before the morning.

## References

<!-- references:begin -->
1. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
2. <a id="ref-weaver1956"></a>D. K. Weaver: [A third method of generation and detection of single-sideband signals](https://doi.org/10.1109/JRPROC.1956.275061). *Proceedings of the IRE* 44(12), 1703-1705, 1956.
3. <a id="ref-norgaard1956"></a>D. E. Norgaard: [The Phase-Shift Method of Single-Sideband Signal Reception](https://doi.org/10.1109/JRPROC.1956.275065). *Proceedings of the IRE* 44(12), 1735-1743, 1956.
4. <a id="ref-appleton1925"></a>E. V. Appleton, M. A. F. Barnett: [Local Reflection of Wireless Waves from the Upper Atmosphere](https://doi.org/10.1038/115333a0). *Nature* 115(2888), 333-334, 1925.
5. <a id="ref-breit1926"></a>G. Breit, M. A. Tuve: [A Test of the Existence of the Conducting Layer](https://doi.org/10.1103/PhysRev.28.554). *Physical Review* 28(3), 554-575, 1926.
6. <a id="ref-martyn1935"></a>D. F. Martyn: [The propagation of medium radio waves in the ionosphere](https://doi.org/10.1088/0959-5309/47/2/311). *Proceedings of the Physical Society* 47(2), 323-339, 1935.
7. <a id="ref-potter1930"></a>R. K. Potter: [Transmission Characteristics of a Short-Wave Telephone Circuit](https://doi.org/10.1109/JRPROC.1930.222049). *Proceedings of the IRE* 18(4), 581-648, 1930.
<!-- references:end -->
