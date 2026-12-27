# AM envelope detector

## Abstract

With AM the sound is written into the strength of the wave. To get it back, a receiver only has to ask how strong the wave is right now, and that is the oldest and simplest way of receiving speech there is. This article shows how it is done with samples, why it needs a carrier that carries nothing itself, how a station that fades is kept at one loudness, and where the simple way comes to its end. Two labs go with it. In the first you read a tone out of noise and drive the transmitter too far. In the second a station fades, and you decide how fast the receiver should follow it.

**The question of this article:** how is a voice read from the strength of a wave, and what is the price of doing it so simply?

- If you listen to aircraft, read "Two transmitters at once" and "When the station is weak".
- If you wonder why a far station keeps its loudness, read "Dividing by the carrier".
- If you want to know why AM needs so much power, read "Where the power goes".

## The signal

[Fessenden, 1908](#ref-fessenden1908) described how he sent speech without wires. He took a wave that never stops and let a microphone change its strength. What reaches the receiver, after [the channel filter](stage:channel-filter), is

$$
x(t) = A\,\bigl(1 + m\,s(t)\bigr)\,e^{i(2\pi\Delta t + \theta)}
$$
<a id="eq-am"></a>

Here $s$ is the sound, between $-1$ and $1$, and $A$ is the strength of the carrier. The number $m$ says how deep the sound cuts into it. At $m = 1$, which is called 100 %, the wave dies out completely in the quietest moment and is twice as strong in the loudest. The last part turns the number round: $\Delta$ is how far the station is from the middle of the channel, and $\theta$ is the angle at the start. Nobody knows either of them exactly.

## The length of the number

They do not have to be known. The length of a number stays the same however it is turned:

$$
e = |x| = \sqrt{I^2 + Q^2} = A\,\bigl|1 + m\,s\bigr|
$$
<a id="eq-length"></a>

This is the whole detector. In a crystal set a diode and a capacitor did the same: the diode let through one half of the wave, and the capacitor held its peak until the next one came. It needed no battery, and it did not need to be tuned to the last hertz. Nor does this one. As long as the station fits into the channel, it sounds the same whether you stand on it exactly or a kilohertz beside it.

The bars in equation [(2)](#eq-length) are not there for decoration. A length is never negative. If the sound cuts deeper than 100 %, then $1 + ms$ goes below zero, and the length folds it back up. The voice becomes hoarse and shrill, and nothing in the receiver can mend it as long as it reads only the length.

## Where the power goes

The carrier alone says nothing. It is only there so that the length has something to be measured from. For a steady tone it takes this part of all the power:

$$
\eta = \frac{1}{1 + m^2/2}
$$
<a id="eq-power"></a>

At 100 % that is two thirds, and at 30 %, which is common for speech, it is 96 %. [Heising, 1921](#ref-heising1921) described how to drive a transmitter so that the sound gets as much as possible. [Hartley, 1923](#ref-hartley1923) went further and asked what of all this has to be sent at all. The voice stands on both sides of the carrier, twice the same. One of the two would do, and the carrier could be made anew in the receiver. That is single sideband, which is used on short wave to this day, but the receiver for it must know the frequency to within a few hertz.

Broadcasting took the other way. One strong transmitter and a million cheap receivers was the better bargain.

## Noise

Noise adds a small number to each sample. The part of it that lies along the carrier changes the length, and the part across it hardly does. So half of the noise is ignored, and for a tone the sound comes out over the noise by

$$
\mathrm{SNR} = m^2\,\frac{C}{N}
$$
<a id="eq-snr"></a>

where $C/N$ is how much stronger the carrier is than all the noise in the channel. With 100 % you get the same number of decibels back, with 50 % it is 6 dB less, with 25 % 12 dB. Compare this with [FM](stage:fm-discriminator), where the sound of a broadcast station comes out 30 dB better than the signal went in. AM gives nothing for free. In return it does not break down so suddenly.

<!-- lab:voice -->

## When the station is weak

What if the noise is stronger than the carrier? Then it is the noise that has a length, and the carrier only changes it a little:

$$
e \approx |n| + A\,(1 + m\,s)\cos\psi
$$
<a id="eq-weak"></a>

Here $n$ is the noise and $\psi$ the angle between the noise and the carrier. This angle changes all the time and without a rule. The voice is multiplied by its cosine, once added and once subtracted, and so it is torn to pieces. [Middleton, 1948](#ref-middleton1948) and, in the same issue, [Fubini and Johnson, 1948](#ref-fubini1948) computed what remains. When the station gets weaker by one decibel, the sound gets worse by up to two.

A receiver that knew the angle of the carrier could avoid this. It would take only the part of the number along the carrier and add up the voice correctly, however strong the noise. [Costas, 1956](#ref-costas1956) showed how a loop can find that angle even if no carrier is sent. In the lab the second figure is such a receiver.

How much would it bring? Not much until it is too late. With 6 dB of carrier over the noise, the two are a few tenths of a decibel apart. At $-6$ dB it is about four, but there the sound lies under the noise already and nobody understands a word. What such a receiver does better is something else: a voice modulated beyond 100 %, and the fading that follows below.

## Dividing by the carrier

The length holds the voice, but also the strength $A$. A station from the next hill and one from across the sea would differ in loudness a thousandfold. The old receivers had a knob for it, and one hand was always on it. [Wheeler, 1928](#ref-wheeler1928) let the receiver turn it by itself. The mean of the length is the carrier, and it does not depend on what is said. So it can be measured and used.

waveglass keeps a slow mean of the length:

$$
c_n = c_{n-1} + k\,(e_n - c_{n-1}), \qquad k = 1 - e^{-1/(r\tau)}
$$
<a id="eq-carrier"></a>

With the rate $r$ of 80 kS/s and a time $\tau$ of 50 ms, each sample moves it by a four-thousandth of the difference. The sound is what sticks out of this mean, measured by it:

$$
y_n = \frac{e_n - c_n}{2\,c_n} \approx \frac{m\,s_n}{2}
$$
<a id="eq-divide"></a>

The strength $A$ is gone. Two things are done at once: the carrier is taken away, and the loudness is set. The half is there so that a voice at 100 % does not fill the whole range and leaves some room.

Why the mean and not the peak, as in many old sets? A peak follows the loudest moment of the voice, so a loud word would press down the next quiet one, and a single click would silence the station for a while. The mean of the length does not change when the sound goes up as often as down, and every sound does. A quiet pilot stays quiet and a loud one loud, only their distance no longer matters.

## How fast should it follow?

A station from afar does not keep still. It comes over several ways, and they add up differently every moment. An aircraft turns its antenna away, a propeller cuts through the wave. If the mean follows slowly, such changes are heard. If it follows fast, it follows the voice as well and takes away its low tones. Which of the two it is depends on a single number:

$$
|H(f)| = \frac{1}{\sqrt{1 + \bigl(1/(2\pi f\tau)\bigr)^2}}
$$
<a id="eq-corner"></a>

This is what is left of a change with the frequency $f$. For 50 ms the border lies at 3.2 Hz. Whatever is slower is held back, whatever is faster passes as sound. A deep voice begins at about 80 Hz, far above, so it loses nothing.

A second effect matters more. If the mean moves along with a low tone even slightly, the tone is divided by something that moves in step with it, and that makes distortion. With 50 ms a tone of 100 Hz gets 1 %. With 5 ms it would be 9 %.

[Oliver, 1948](#ref-oliver1948) treated such devices as what they are, a loop that steers by its own result, and showed when they begin to swing. The one here cannot. It measures before it divides, so the result never comes back to it.

<!-- lab:carrier -->

## Two transmitters at once

In FM the stronger station pushes the weaker one out. In AM both are heard, and something more. If the second carrier is weaker by the factor $a$ and stands $\delta$ hertz away, the length is

$$
e = A\sqrt{1 + a^2 + 2a\cos(2\pi\delta t)}, \qquad e \approx A\,\bigl(1 + a\cos(2\pi\delta t)\bigr)
$$
<a id="eq-beat"></a>

This looks exactly like a carrier with a tone. The receiver cannot tell the difference, and you hear a whistle at the distance of the two. A carrier 20 dB weaker whistles as loud as a tone at 10 % of modulation.

On [the airband](band:airband) this is a good thing. If two pilots speak at once, the tower hears the whistle and knows that something was missed. With FM it would hear one of them and never learn of the other. This is one of the reasons why aircraft still use AM. For large regions the ground transmits from several places at once, and there the frequencies are set apart on purpose, by so much that the whistle falls outside the voice.

If you hear a whistle that moves as you tune, it is made in your receiver or your radio. If its height stays the same, both carriers are really on the air.

## When one side is cut off

The detector does not mind where in the channel the station stands. The channel filter does. If the station is so far from the middle that one of its two sides falls on the edge, or if you cut it off on purpose because a neighbour lies there, the length becomes

$$
e = A\sqrt{1 + m\cos\omega t + \frac{m^2}{4}}
$$
<a id="eq-side"></a>

for a tone with the angular frequency $\omega$. The voice is still there, at half its loudness. But the root bends it, and a tone at 80 % of modulation gets a distortion of 10 %. At 30 % it is less than 4 %, which hardly anybody notices in speech. So on a crowded band it can be worth it to tune a little to the free side. You lose some of the purity and are rid of the neighbour. On a free band it is better to stand in the middle.

## An empty channel

What does the detector do if nobody is transmitting? The mean settles on the noise, and the noise is divided by itself. A length of pure noise varies by half of its mean, so the result is as loud as a station with a tone at 74 % of modulation. The noise of an empty channel is as loud as a voice, however weak it is in truth.

That is not a fault but the other side of dividing. It cannot be mended in this stage, because the length alone does not tell the two apart. This is what the squelch is for. It listens above the voice, where nobody speaks: a carrier makes the noise there quieter, however weak or strong the radio's gain leaves both. If the noise is not quieted by as much as you ask, the sound stays closed. An AM carrier quiets it slowly, so waveglass asks for only 2 dB here, less than with FM. In ten minutes of synthetic white noise that never opened it, though the noise came close.

## What to do when you listen

- If the voice is hoarse only in loud words, the transmitter is driven too far. Nothing you turn will help.
- If it hisses, narrow the channel. The noise falls with the width, and the voice stays until you cut into it.
- If it whistles, narrow the channel or tune a little to the other side, so that the second carrier falls out.
- If it comes and goes, wait. A station that fades in the evening is often back within a minute.
- If the empty channel is too loud, close the squelch just far enough for silence.

## An example in numbers

An aircraft is heard with its carrier 20 dB over the noise of a channel 10 kHz wide. It speaks at 80 % of modulation.

- By equation [(4)](#eq-snr) a tone comes out 18 dB over the noise. The lab gives 18.1. That is easily understood, though it hisses.
- The channel is narrowed to 6 kHz. The noise falls by 2.2 dB, and the voice comes out 20 dB over it.
- The aircraft flies on, and the carrier falls to 6 dB. The sound is 4 dB over the noise, and you need to know what to expect to understand it.
- At 0 dB the sound lies 3 dB below the noise. A receiver that knew the carrier would have it 1.6 dB below, and that would not help either.
- If the strength changes once a second by 12 dB, waveglass lets 3.6 dB of it through. You hear it, but you do not reach for the knob.

## In waveglass

The stage is part of the function `process` of the AM receiver in the library algoglyph. It works at 80 kS/s on the filtered channel. The first sample sets the mean at once, so a new station does not begin with a bang or with silence. If you change the width, the mean is kept, and the loudness does not jump.

After it the sound goes to [the resampler](stage:resampler), which also cuts away what lies above half the width of the channel, at most above 4.5 kHz. A voice has little there, and the noise would only disturb.

A test in the library sends a tone of 700 Hz and checks that it comes back at the right height, at half the modulation, and with everything else at least 35 dB below it.

## Limits

- The first lab knows one tone and even noise. Speech has pauses, and in them the noise is heard more than the figures say.
- If the carrier fades while the voice beside it stays, the modulation seems deeper than it was, and beyond 100 % the sound is torn. This is common on short wave in the evening. waveglass has nothing against it.
- A strong click, say from a switch, lifts the mean for the 50 ms, and the voice is quieter for as long.
- The hum of a transmitter at 100 Hz is not removed, because it cannot be told from a voice.
- A carrier in the middle of an empty channel is silent. You only notice that the noise is gone. To hear a carrier in Morse code, a receiver needs a second oscillator, which waveglass does not have.

## Conclusion

The envelope detector asks one question, how long is the number, and gets the voice for an answer. It needs neither the frequency nor the angle. For this the transmitter pays with a carrier that takes most of the power, and the listener with noise that comes through undiminished. Dividing by the carrier gives every station the same loudness, the far one and the near one, and also the noise when there is none. More than a century after the first voice on the air, this is still how a pilot talks to a tower, and one of the reasons is that no voice can vanish in it unnoticed.

## References

<!-- references:begin -->
1. <a id="ref-fessenden1908"></a>R. A. Fessenden: [Wireless Telephony](https://doi.org/10.1109/T-AIEE.1908.4768074). *Transactions of the American Institute of Electrical Engineers* 27(1), 553-629, 1908.
2. <a id="ref-heising1921"></a>R. A. Heising: [Modulation in Radio Telephony](https://doi.org/10.1109/JRPROC.1921.220132). *Proceedings of the IRE* 9(4), 305-352, 1921.
3. <a id="ref-hartley1923"></a>R. V. L. Hartley: [Relations of Carrier and Side-Bands in Radio Transmission](https://doi.org/10.1109/JRPROC.1923.219862). *Proceedings of the IRE* 11(1), 34-56, 1923.
4. <a id="ref-middleton1948"></a>D. Middleton: [Rectification of a Sinusoidally Modulated Carrier in the Presence of Noise](https://doi.org/10.1109/JRPROC.1948.232628). *Proceedings of the IRE* 36(12), 1467-1477, 1948.
5. <a id="ref-fubini1948"></a>E. G. Fubini, D. C. Johnson: [Signal-to-Noise Ratio in AM Receivers](https://doi.org/10.1109/JRPROC.1948.232627). *Proceedings of the IRE* 36(12), 1461-1466, 1948.
6. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
7. <a id="ref-wheeler1928"></a>H. A. Wheeler: [Automatic Volume Control for Radio Receiving Sets](https://doi.org/10.1109/JRPROC.1928.221286). *Proceedings of the IRE* 16(1), 30-34, 1928.
8. <a id="ref-oliver1948"></a>B. M. Oliver: [Automatic Volume Control as a Feedback Problem](https://doi.org/10.1109/JRPROC.1948.234600). *Proceedings of the IRE* 36(4), 466-473, 1948.
<!-- references:end -->
