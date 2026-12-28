# Sideband detector

## Abstract

In single sideband only one half of an AM signal is sent, and the carrier not at all. The receiver has to put back what is missing and keep out whoever sends on the other half. This article shows how waveglass does both with two sums. One filter turns every tone by a quarter of a turn, and then one sum holds the upper side and the other the lower. It explains what the filter costs in time, why it fails close to the carrier, and why nothing is lost by that. The second half is about loudness: without a carrier there is nothing to measure it by, so the receiver follows the voice itself. Two labs go with it. In the first you look for the tones the detector cannot tell apart. In the second a loud voice, a pause and a faint voice pass through the follower, and you decide how fast it lets go.

**The question of this article:** how does a receiver tell what is above a frequency from what is below it, when both arrive in the same numbers?

- If you want to know how the two sides are separated, read "Two sums".
- If you wonder why the noise rises in every pause, read "A loudness without a carrier" and try the lab under it.
- If you only want to listen, the articles on [the upper sideband](mode:usb) and [the lower one](mode:lsb) are for you.

## What arrives

[Hartley, 1923](#ref-hartley1923) showed that in AM the whole voice is contained in either of the two sides, and that the carrier says nothing. A transmitter for single sideband sends one side and leaves out the rest. For a tone of the frequency $f_a$, sent on the upper side, this reaches the receiver:

$$
x(t) = A\,e^{\,i(2\pi f_a t + \theta)}
$$
<a id="eq-tone"></a>

It is a single line, $f_a$ above the place where the carrier would be. On the lower side the sign in front of $f_a$ is a minus. The strength $A$ is that of the voice, and $\theta$ is an angle nobody knows. If nobody speaks, nothing is sent.

After [the mixer](stage:nco) the missing carrier lies at 0 Hz, provided the dial is right. The upper side then holds the positive frequencies and the lower the negative ones. [The channel filter](stage:channel-filter) works as in all other modes: it lets through as much on the left as on the right. Its width, 2.8 kHz at the start, is counted from the dial to either side. So behind it both sides are still there, and with them whoever sends on the other one. To tell them apart is the task of this stage.

## Why the real part is not enough

Each sample is a number with two parts, $I$ and $Q$. The simplest receiver takes $I$ and plays it. For the tone of equation [(1)](#eq-tone) it gets $A\cos(2\pi f_a t + \theta)$, and that is the voice. But for a tone on the lower side it gets the same. The cosine does not know which way the number turned. This is the oldest receiver for single sideband there is, and with a free band beside the station it is a good one. With a second station there, both are heard on top of each other. Even with nobody there, the noise of the other side comes in and makes the sound worse by 3 dB.

What tells the sides apart is $Q$. On the upper side it runs a quarter of a turn behind $I$, on the lower side a quarter ahead.

## Two sums

If we could turn every tone in $Q$ by a quarter of a turn, it would come to lie exactly on $I$, or exactly against it. A sum would then double one side and wipe out the other. This is the phase method. [Norgaard, 1956](#ref-norgaard1956) described how to receive with it, in the same year in which [Weaver, 1956](#ref-weaver1956) added a third way, which needs no turning by a quarter at all and uses two more mixers instead.

Turning every tone by a quarter is what the Hilbert transform does. With it, written as $\mathcal{H}$, the two sums are

$$
u = \frac{I - \mathcal{H}\{Q\}}{2}, \qquad l = \frac{I + \mathcal{H}\{Q\}}{2}
$$
<a id="eq-sums"></a>

Here $u$ is the upper side and $l$ the lower. The receiver for USB plays the first, the one for LSB the second. There is no other difference between the two modes in the whole program. For a tone at the distance $f$ from the carrier the result is multiplied by

$$
G(\pm f) = \frac{1 \pm H(f)}{2}
$$
<a id="eq-gain"></a>

with the plus for the wanted side and the minus for the other one. $H$ is what the filter really does to a tone. If it is 1, the wanted side passes whole, and of the other nothing is left. If it is 0, both pass at half their height.

So everything depends on how close $H$ is to 1. An error of one hundredth lets the other side through at 46 dB below, one of a thousandth at 66 dB. In the time of coils and capacitors this was the weakness of the method. Parts age and warm up, and one did well to get 40 dB. Numbers do not age.

## The filter

A filter that turns every tone by a quarter has these taps:

$$
h_k = \frac{2}{\pi k}\,w_k \ \text{ for odd } k, \qquad h_k = 0 \ \text{ for even } k
$$
<a id="eq-taps"></a>

$k$ counts from the middle in both directions, and $w_k$ is a window that lets the series end softly. Every second tap is zero, and those left and right of the middle differ only in their sign. Without the window the series would have to be endless, because it falls off only as slowly as $1/k$.

The window is the one of [Kaiser and Schafer, 1980](#ref-kaiser1980), the same as in the channel filter. It has one knob, by which one trades the quality of the filter against its length. For a suppression of $a$ decibels and a lowest tone $f_e$ one needs about

$$
n \approx \frac{a - 8}{14.36 \cdot 2 f_e / f_s}
$$
<a id="eq-length"></a>

taps at the sample rate $f_s$. waveglass asks for 66 dB and a lowest tone of 300 Hz. At 48 kS/s this makes 325 taps. Only 162 of them are not zero.

Why 300 Hz and not 30? Because a filter must reverse its sign at 0 Hz, from a quarter forward to a quarter back, and cannot do it in a single step. The narrower the step, the longer the filter. For 100 Hz it would be 973 taps.

<!-- lab:sides -->

## Close to the carrier

Below its lowest tone the filter turns less than it should, and both sides mix. The lab shows by how much. What is left of the other side is

- 68 dB down at 300 Hz,
- 40 dB down at 250 Hz,
- 28 dB down at 200 Hz,
- 14 dB down at 100 Hz.

The wanted side loses little on the way down: a third of a decibel at 200 Hz, and 2 dB at 100. Does this harm anybody? A voice sent in this way begins at 300 Hz, on both sides of the carrier. Between them a strip of 600 Hz is left free. Only if the dial is wrong does somebody come to lie in it. Then a deep growl from the other side may be heard, and the cure is the dial.

## What it costs

A filter that looks at 325 samples can answer only when it has seen half of them after the one in question. So the sound comes later by

$$
\tau = \frac{n - 1}{2 f_s}
$$
<a id="eq-late"></a>

which is 3.4 ms here. The part $I$ is held back by the same time, or the sums would add what does not belong together. Sound takes as long to cross a little more than a metre of air. In a conversation it plays no role.

The work is small as well. The stage runs at the rate of the sound, and here it stands after [the resampler](stage:resampler) has brought the channel from 80 to 48 kS/s. The same filter in front of it would have to be longer by two thirds and run more often by two thirds.

## A loudness without a carrier

In AM the mean of the signal is the carrier, and [dividing by it](stage:am-envelope) gives every station the same loudness. Here there is no carrier. A strong station and a weak one differ a thousandfold, and there is nothing beside the voice itself to measure them by.

[Wheeler, 1928](#ref-wheeler1928) had the carrier in mind when he let a receiver set its own volume. For single sideband one needs another rule: follow the peak. waveglass keeps the power of the loudest moment and lets it sink slowly:

$$
p_n = \max\bigl(y_n^2,\; p_{n-1} + k\,(y_n^2 - p_{n-1})\bigr), \qquad k = 1 - e^{-1/(f_s T)}
$$
<a id="eq-peak"></a>

If a sound is louder than what is kept, it is followed at once. If it is fainter, the memory lets go with the time $T$ of half a second. Then the sound is divided by the root and set to half of the full range:

$$
z_n = \min\!\left(\frac{0.5}{\sqrt{p_n}},\; 3000\right) y_n
$$
<a id="eq-hold"></a>

Up at once and down slowly has a good reason. Were the receiver slow to follow a loud word, the beginning of every sentence would be torn. Because the peak is known before the division, no sample ever leaves the range, not even the first of a station that has just been tuned in. [Oliver, 1948](#ref-oliver1948) treated such devices as loops that may begin to swing. This one measures in front of the division and not behind it. The result never comes back to it, and so it cannot swing.

The bound of 3000, which is 70 dB, only matters if nothing at all arrives, as from a radio without an antenna. It keeps rounding errors from being made into thunder.

## How fast to let go

After a loud word the memory sinks by 8.7 dB in each second. What follows from it can be tried in the lab:

- **In a pause the noise comes up.** With a voice 30 dB over the noise, the noise is 21 dB under the former voice after one second, 13 dB after two, 5 dB after three. After five seconds it is as loud as the voice was.
- **After somebody loud, somebody faint is lost for a moment.** If the second is 10 dB fainter, the voice is whole again after 1.1 s, at 20 dB after 2.3 s.

A longer time would keep the noise down, and a shorter one would bring the faint voice back sooner. One cannot have both. Half a second is a middle course. It holds over the gaps between words and lets go between two people who talk in turn.

An empty channel therefore hisses as loudly as a voice. That is what the squelch is for: it looks at the level and shuts the sound if too little arrives.

<!-- lab:held -->

## The level that is shown

The level of a channel is measured in front of the division, or it would always be the same. And it is measured behind the two sums, on the wanted side alone. This matters: if somebody sends on the other side of the same dial, the bar does not move and the squelch stays shut. In a test two tones of the same strength are sent, one on each side. The level of either receiver differs by less than half a decibel, whether the other tone is there or not. If only the other one is sent, the level is more than 40 dB lower.

One more thing has to be known when reading it. A single tone in $I$ alone has only half of its power, for the other half was in $Q$. The program adds these 3 dB back, so that the level of a sideband can be compared with that of all other modes.

## What the dial does

The stage takes for granted that the carrier would be at 0 Hz. If the dial is off by some hertz, it does not notice. All tones are then too high or too low by this number, and the voice sounds like that of a cartoon. How to hear it and set it right is told in [the article on the upper sideband](mode:usb).

Could the receiver find the carrier by itself? In AM it can. [Costas, 1956](#ref-costas1956) showed that it is possible even where no carrier is sent, provided that both sides are: they are mirror images, and the middle of the mirror is the carrier. With one side alone there is no mirror. Nothing in the signal says where the carrier would be, except that human voices consist of a tone and its multiples. waveglass does not try to guess from that. It only sets the dial about right when you choose a signal, and leaves the rest to your ear.

## An example in numbers

Two amateurs use the same dial, one on the upper side and one on the lower. You listen to the upper one. The other is 20 dB stronger.

- Behind the channel filter both are there, together 20 dB over your station.
- A tone of the other at 1 kHz is weakened by 89 dB. It ends 69 dB under yours and is not heard.
- A tone at 300 Hz ends 48 dB under yours. You hear it only if yours is silent.
- If the other is off by 200 Hz towards you, his lowest tones lie at 100 Hz from the carrier. They are weakened by 14 dB only and are still 6 dB stronger than your voice. You hear a growl.
- Now the follower steps in as well. It takes the growl for the loudest sound and turns everything down, by 6 dB at least.

The last two points explain why a neighbour who is slightly off is so much worse than a strong one who is right.

## In waveglass

The stage is part of the library algoglyph, as one of its live receivers. In front of it are the mixer, two stages that bring the rate down to 80 kS/s, and a resampler that sets the channel and ends at 48 kS/s. The detector itself knows four cases: the upper side, the lower side, both with the same voice, and both with two different ones.

If you change the width, only the filter of the channel is replaced. The follower keeps what it knows, so the loudness does not jump. The width can be set from 1.2 to 4 kHz.

These properties are tested in the library, with two tones of 1000 and 1700 Hz, one on each side:

- The wanted tone is more than 40 dB above the other.
- A signal ten times fainter comes out as loud, to within 5 %.
- No sample is louder than the level it is held at, neither at the start nor when the width changes.
- A block too short to give any sound leaves the level as it was.

## Limits

- The labs know tones and even noise. A real voice has a peak far above its mean, and so its mean stands well under the level it is held at. This is why a voice in single sideband may seem quieter than one in FM.
- One strong crackle, from a switch or a thunderstorm, sets the memory. For a second or so the voice behind it is fainter.
- A whistle in the channel is held at full loudness and presses the voice down. waveglass has no filter for a single tone. Make the channel narrower or move the dial, if the whistle lies at its edge.
- Below 300 Hz the sides are not told apart, as said above.
- A station whose carrier is only weakened and not removed gives a tone as high as the error of the dial. It is heard as a hum.

## Conclusion

Single sideband looks like half of AM, but the receiver has to do twice as much. What is above and what is below the carrier is told apart by one filter, which turns every tone by a quarter, and by one sum. The filter needs 325 taps and 3.4 ms, and in return the other side is gone. The loudness is harder, because a silent station is not there at all, and a receiver that wants to be ready for the next voice must turn up the noise in the meantime. The first problem has a clean solution. The second has only a compromise, and half a second is ours.

## References

<!-- references:begin -->
1. <a id="ref-hartley1923"></a>R. V. L. Hartley: [Relations of Carrier and Side-Bands in Radio Transmission](https://doi.org/10.1109/JRPROC.1923.219862). *Proceedings of the IRE* 11(1), 34-56, 1923.
2. <a id="ref-norgaard1956"></a>D. E. Norgaard: [The Phase-Shift Method of Single-Sideband Signal Reception](https://doi.org/10.1109/JRPROC.1956.275065). *Proceedings of the IRE* 44(12), 1735-1743, 1956.
3. <a id="ref-weaver1956"></a>D. K. Weaver: [A third method of generation and detection of single-sideband signals](https://doi.org/10.1109/JRPROC.1956.275061). *Proceedings of the IRE* 44(12), 1703-1705, 1956.
4. <a id="ref-kaiser1980"></a>J. Kaiser, R. Schafer: [On the use of the I0-sinh window for spectrum analysis](https://doi.org/10.1109/TASSP.1980.1163349). *IEEE Transactions on Acoustics, Speech, and Signal Processing* 28(1), 105-107, 1980.
5. <a id="ref-wheeler1928"></a>H. A. Wheeler: [Automatic Volume Control for Radio Receiving Sets](https://doi.org/10.1109/JRPROC.1928.221286). *Proceedings of the IRE* 16(1), 30-34, 1928.
6. <a id="ref-oliver1948"></a>B. M. Oliver: [Automatic Volume Control as a Feedback Problem](https://doi.org/10.1109/JRPROC.1948.234600). *Proceedings of the IRE* 36(4), 466-473, 1948.
7. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
<!-- references:end -->
