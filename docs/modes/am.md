# AM

## Abstract

AM is the oldest way to send a voice, and it is still at work where it matters most: every aircraft talks to the ground in it. On short wave it carries stations over whole continents. This article looks at the whole of a reception in this mode. Who still uses it and for what reason, how wide a channel it needs, what the way through the air does to it, and how you get the most out of a weak voice. It shows with measurements why two pilots who speak at once do not drown each other out, and why a strong station from far away sometimes sounds as if it were torn. The detector itself has an article of its own. Two labs go with this one. In the first two calls meet, once in AM and once in FM. In the second a station arrives over two ways, and you find out what they do to its carrier.

**The question of this article:** why is the simplest way of sending a voice still in use, and where does it reach its limits?

- If you listen to aircraft, read "Two calls at once" and try its lab.
- If your short-wave station swells and tears, read "Over two ways".
- If you only want to know how to set the receiver, read "How to listen well".

## Who still uses it

**Aircraft.** Between 118 and 137 MHz pilots and controllers speak in AM, everywhere in the world. [The airband](band:airband) has a view of its own in waveglass, because the calls are short and spread over many channels. The system dates from the 1940s. It has been kept because every aircraft must be able to talk to every tower. Nobody can change it alone, and a change of all at once would be a huge effort. [Strohmeier et al., 2016](#ref-strohmeier2016) asked pilots and controllers what they think of the radio systems they use, and showed how little protection there is in them: anyone with a transmitter can speak, and nothing proves who it is.

**Stations on short, medium and long wave.** There are fewer every year. But a single short-wave transmitter reaches countries in which it has no mast and no cable and needs no permission. To hear them you need a receiver that goes down that far, and a long wire as an antenna.

**Amateurs and citizens' band.** A few still use AM, mostly for the pleasure of its sound.

All of them share the wish for something that works with the simplest means and fails in a way one can hear.

## The signal in three lines

A transmitter for AM changes the strength of its wave with the voice. For a tone of the frequency $f_a$, at the depth $m$, it sends

$$
x(t) = A\,\bigl(1 + m\cos 2\pi f_a t\bigr)\,\cos 2\pi f_0 t
$$
<a id="eq-sent"></a>

If you multiply this out, it is the sum of three waves that never change:

$$
\begin{aligned} x(t) = {} & A\cos 2\pi f_0 t \\ &+ (mA/2)\cos 2\pi(f_0 + f_a)t \\ &+ (mA/2)\cos 2\pi(f_0 - f_a)t \end{aligned}
$$
<a id="eq-three"></a>

This is what you see in the spectrum: a line in the middle, which is the carrier, and on both sides the voice, once as it is and once mirrored. [Hartley, 1923](#ref-hartley1923) drew the conclusion that all of the voice is in one of the two sides. The carrier says nothing, and yet it takes at least two thirds of the power. It is there for the receiver. Thanks to it one need not know the frequency exactly, and [the envelope detector](stage:am-envelope) can be so simple.

The three lines are also the key to everything that follows. They belong together, and the voice is right only as long as they arrive as they were sent. Whatever weakens one of them and not the others changes the sound.

## How wide a channel

The width follows directly from equation [(2)](#eq-three). It is twice the highest tone of the voice:

$$
B = 2 f_{\max}
$$
<a id="eq-width"></a>

- For a voice from an aircraft, which ends near 3 kHz, 6 kHz are enough.
- waveglass begins with 10. That leaves two kilohertz to each side for a transmitter that is off its frequency.
- A station with music on short wave uses 9 or 10 kHz. With 16 you hear more of its treble only on a free band. The receiver cuts the sound at 4.5 kHz in any case.

The channels of the airband once stood 100 kHz apart, then 50, then 25. In Europe most of them are now divided in three, and the raster is 8.33 kHz. An aircraft there must keep its voice within 2.5 kHz to each side.

The noise falls with the width, by 2.2 dB from 10 to 6 kHz. In AM this can be had without danger. A narrower channel makes the voice duller and nothing worse, while in [narrow FM](mode:nfm) it becomes rough.

## The way from an aircraft

An aircraft has what every other radio wishes for: height. The horizon lies at

$$
d_h = 4.12\,\bigl(\sqrt{h_1} + \sqrt{h_2}\bigr)
$$
<a id="eq-horizon"></a>

kilometres, with both heights in metres. At 10 km above the ground, and with your antenna on a roof 10 m high, that is 425 km. [Bullington, 1947](#ref-bullington1947) explains where the number comes from: the air bends the wave a little, so the earth seems a third larger. A small aeroplane at 300 m is heard up to 77 km from a balcony. The tower itself, 25 m high, is hidden behind the first hill. That is why you usually hear only one side of the conversation, the pilots.

On the way there is nothing but air, and the law of [Friis, 1946](#ref-friis1946) holds almost exactly. In decibels, with $d$ in kilometres and $f$ in megahertz, the loss is

$$
L = 32.45 + 20\log_{10} f + 20\log_{10} d
$$
<a id="eq-loss"></a>

At 125 MHz and 200 km it is 120 dB. If the aircraft sends 10 W, 76 dB below a milliwatt arrive with a simple antenna at each end. In a channel of 10 kHz the noise of a small town is at 120 dB below. So the carrier stands 44 dB over it, and with a depth of 80 % the voice comes out at 42. An aircraft over the next country can be understood as well as one over the city, with ten watts.

## Two calls at once

On one channel a controller has ten or twenty aircraft. Nobody assigns the time to speak. Now and then two begin at the same moment, and this is the moment for which AM has been kept.

For the measurement two calls were sent through the receivers of waveglass, once in AM and once in FM with a swing of 2.5 kHz. The first voice is a tone of 700 Hz, the second one of 1100. In AM the sum of the two waves has the length

$$
e \approx A_1\bigl(1 + m s_1\bigr) + A_2\bigl(1 + m s_2\bigr)\cos 2\pi\delta t
$$
<a id="eq-both"></a>

as long as the second is clearly weaker. $A_1$ and $A_2$ are the two carriers, $s_1$ and $s_2$ the voices, and $\delta$ is the distance between the carriers. [Aiken, 1931](#ref-aiken1931) worked out what a detector makes of two such waves which differ slightly in frequency. The first voice is there undisturbed. Beside it there is a whistle with the pitch $\delta$, and around the whistle the second voice.

What was measured, with the second call 6 dB weaker and its carrier 300 Hz away:

- In AM the second voice is 8 dB below the first, and the whistle 4 dB below.
- In FM the second voice is 21 dB below the first. There is no whistle.
- All that disturbs the first voice is 3 dB below it in AM and 9 in FM.

FM does better if you want to understand the first call. But the controller does not hear a second one. He hears a rough sound such as any bad call has. In AM he hears a whistle, which no single aircraft can make, and says that two were speaking at once. This is worth more to him than a clean voice.

With equal strength FM fails as well. Then both are destroyed, and nothing of either is left to understand.

Over large regions the ground sends the same voice from several hills. The carriers are then set apart on purpose, by several kilohertz, so that the whistle falls above the voice. In waveglass a whistle above 6 kHz is not heard at all. If you do hear one, make the channel narrower.

<!-- lab:pair -->

## Beyond the horizon

The short waves do not stop at the horizon. High above the ground the sun splits the air into charged particles, and these layers bend the waves back. [Appleton and Barnett, 1925](#ref-appleton1925) proved it by letting the wave along the ground and the one from above fall upon each other, and watching how they strengthened and weakened one another.

What arrives in this way depends on the time of day, the season and the sun:

- By day the upper frequencies carry, from about 12 MHz.
- At night they go silent, and the lower ones reach over a thousand kilometres and more.
- At dawn and dusk both are possible for a short time, and you hear stations that are never there otherwise.

waveglass has no band of its own for it. You set the frequency by hand, choose AM and a step of 5 kHz, on which the short-wave stations stand.

## Over two ways

The path through the upper air is seldom only one. The wave comes back from two heights, or once after one jump and once after two. The second way is longer by a few hundred kilometres, so the wave arrives a millisecond or two later. For the frequency $f$ beside the carrier the two together let through

$$
H(f) = 1 + a\,e^{\,i(\theta - 2\pi f\tau)}
$$
<a id="eq-ways"></a>

Here $a$ is the strength of the second way, $\tau$ its delay, and $\theta$ the angle at which it meets the first at the carrier. If the bracket makes half a turn, the two are against each other. This happens again and again along the frequency, at distances of

$$
\Delta f = \frac{1}{\tau}
$$
<a id="eq-hollows"></a>

With one millisecond that is 1 kHz. So in one channel of 10 kHz there are ten hollows, and since the layers rise and sink, they wander through it. [Potter, 1930](#ref-potter1930) measured this on the first telephone link over the Atlantic by sending many tones at once and watching how they came and went one after another. [Watterson et al., 1970](#ref-watterson1970) made a model of it that is used to this day to test receivers. In it each way swells and sinks by itself.

What does it do to a voice?

**A hollow falls on the voice.** Then a small part of the pitches is missing for a moment. With a way 1 dB weaker and a millisecond later, a tone of 500 Hz is 25 dB softer, while the carrier is even stronger than usual. The meter shows a fine station. You hear a hollow voice, as if from a pipe.

**A hollow falls on the carrier.** This is worse. The two sides of the voice arrive in full, and what they are measured against is gone. In equation [(1)](#eq-sent) this is as if $m$ had grown far beyond one. The length of the wave no longer follows the voice, it folds. With a second way 6 dB weaker the carrier loses 6 dB, and nearly four tenths of what you hear is no longer the tone. With one that is 1 dB weaker the tone is practically gone, and only its distortion is left.

So a station can be strong and torn. More power does not help it, and neither does a better antenna. After some seconds the hollow has moved on, and the voice is whole again.

With aircraft you never hear this. Between the direct wave and the one from the ground there are a few millionths of a second. The hollows are then hundreds of kilohertz apart, and the whole channel sinks and rises together. This the receiver can mend, since it divides by the carrier.

<!-- lab:hollow -->

## The way through the receiver

In waveglass a station in AM meets five stages on its way to the ear:

- [The oscillator](stage:nco) brings its carrier to zero, or near it. A few hundred hertz do not matter.
- [The decimation](stage:decimation) goes down to 80,000 samples a second.
- [The channel filter](stage:channel-filter) passes half the width to each side, 5 kHz, and is closed 3 kHz further out.
- [The envelope detector](stage:am-envelope) takes the length and divides it by its mean over 50 ms.
- [The resampler](stage:resampler) makes the sound for the loudspeaker and cuts it at half the width, at most at 4.5 kHz.

No mode with sound has a shorter chain. The picture above it comes from [the FFT](stage:fft), and in the airband it is as useful as the sound: a call shows as a short line with two soft edges long before you have found its channel.

Dividing by the carrier has a side that surprises at first. An empty channel is loud. In the measurement pure noise came out only 3 dB softer than a tone at 80 %. So waveglass keeps the squelch shut while no carrier quiets the noise above the voice. For AM 2 dB is enough. A steady carrier about 5 kHz beside a station can keep it shut too, although you would understand the voice; then open it by hand. If you open it to hear the very faintest calls, turn the volume down before you go from a station to a free channel.

## A weak voice

How weak may it be? For a voice at the depth $m$ the detector gives

$$
\mathrm{SNR} = m^2\,\frac{C}{N}
$$
<a id="eq-weak"></a>

The receiver was run on a tone at 80 % in a channel of 10 kHz with more and more noise, and the sound was measured between 0.3 and 3.5 kHz. Since this is narrower than the channel, two decibels come back:

- 24 dB of carrier over the noise give a voice of 24 dB. It hisses softly.
- 16 dB give 16. It takes attention.
- 10 dB give 10. You understand what you expect to hear: a call sign, a number, a runway.
- 6 dB give a little less than 6. Single words remain.

There is no edge as in FM, where everything is lost within three decibels. A voice in AM goes under slowly, and a practised ear follows it far down. [French and Steinberg, 1947](#ref-french1947) found why this works at all: each part of the range adds its share to understanding, and the parts that still stand out of the noise go on counting when the others are lost.

## How to listen well

- For aircraft put the antenna outside, with a free view of the sky. Height above the roofs is worth more than its length. For a rod take 60 cm.
- If a voice hisses, narrow the channel to 6 kHz. If it then sounds dull, go back one step at a time.
- If a second voice is under the first and a whistle over both, nothing is broken. Two are speaking.
- If a whistle stays the same all day, it comes from a carrier. Go down in width until it is gone, or tune half a kilohertz to the other side.
- On short wave wait for a minute before you judge a station. In a minute the hollows have passed over it.
- If a station on short wave is torn each time it swells, tune so that the carrier stays inside the channel and one of the two sides falls out. The free side is often clearer.
- Lower the gain on short wave. The strong stations there come together to a sum that fills the converter, and then all of them get rough.

## An example in numbers

It is evening. You hear a station on 6 MHz from 1500 km away.

- Its wave comes once by one jump and once by two. The second way is 300 km longer, so it is one millisecond late.
- By equation [(8)](#eq-hollows) the hollows are 1 kHz apart. In the 10 kHz of the channel there are ten.
- The second way is 3 dB weaker. In a hollow $1 - 0.71 = 0.29$ of the strength is left, which is 11 dB less.
- While a hollow lies on a side of the voice, a small part of the pitches is missing. You hardly notice.
- When it lies on the carrier and the voice is at 60 %, more than two thirds of a tone of 500 Hz turn into distortion. The word is lost.
- If the hollow wanders by 1 kHz in ten seconds, it crosses the carrier once in this time and stays for about a second.

## In waveglass

The mode begins with 10 kHz. The width goes from 2 to 16 in steps of 500 Hz. The strength shown is that of the whole channel, carrier and voice together. The carrier alone cannot be read there.

You can try it without a radio at [an invented station](station:124-45-mhz) in the airband. It sends a tone of 700 Hz at a depth of 60 %, 40 dB below full scale. Move away from its frequency by one kilohertz, and you hear no difference. Move by six, and it gets a little softer, because one side is cut off.

A test in the library algoglyph sends such a station with noise through the whole receiver and asks for the right pitch, the right loudness and at least 35 dB of distance to everything else.

## Limits

- waveglass has no second detector that finds the carrier by itself, as [Costas, 1956](#ref-costas1956) proposed. It would keep the voice whole when a hollow falls on the carrier.
- It cannot receive the voices without a carrier that amateurs and ships use on short wave. In this mode they sound like a duck. [The upper](mode:usb) and [the lower sideband](mode:lsb) have modes of their own.
- The first lab filters with a simple curve and not with the filter of waveglass. The measured values of the text come from the real receiver, and the two agree to within two decibels.
- The second lab stands still. On a real path the angle and both strengths change all the time, and there are often more than two ways.
- The noise of 14 dB above the inevitable, used for the aircraft, is that of a small town at 125 MHz. On short wave it is far higher, and there it is the noise and not the receiver that decides.
- Whether you may listen to aircraft is a matter of the law of your country, and it is not allowed everywhere.

## Conclusion

AM is a voice laid upon a carrier, and it needs nothing more than a receiver that asks for the strength. For this it pays with power and with noise. What it has that others lack is its honesty. A weak voice becomes weak and does not break off. Two voices at once are heard as two. A transmitter that is off its frequency is understood all the same. Its real enemy is not the noise but a second way through the air, which takes the carrier and leaves the voice. Against that this receiver can do nothing but wait. For a pilot, whose wave takes the straight way, it never comes to that, and so the oldest mode is still the one that is used above the clouds.

## References

<!-- references:begin -->
1. <a id="ref-strohmeier2016"></a>M. Strohmeier, M. Schäfer, R. Pinheiro, V. Lenders, I. Martinovic: [On Perception and Reality in Wireless Air Traffic Communication Security](https://doi.org/10.1109/TITS.2016.2612584). *IEEE Transactions on Intelligent Transportation Systems* 1-20, 2016.
2. <a id="ref-hartley1923"></a>R. V. L. Hartley: [Relations of Carrier and Side-Bands in Radio Transmission](https://doi.org/10.1109/JRPROC.1923.219862). *Proceedings of the IRE* 11(1), 34-56, 1923.
3. <a id="ref-bullington1947"></a>K. Bullington: [Radio Propagation at Frequencies above 30 Megacycles](https://doi.org/10.1109/JRPROC.1947.232600). *Proceedings of the IRE* 35(10), 1122-1136, 1947.
4. <a id="ref-friis1946"></a>H. T. Friis: [A Note on a Simple Transmission Formula](https://doi.org/10.1109/JRPROC.1946.234568). *Proceedings of the IRE* 34(5), 254-256, 1946.
5. <a id="ref-aiken1931"></a>C. B. Aiken: [The Detection of Two Modulated Waves Which Differ Slightly in Carrier Frequency](https://doi.org/10.1109/JRPROC.1931.222209). *Proceedings of the IRE* 19(1), 120-137, 1931.
6. <a id="ref-appleton1925"></a>E. V. Appleton, M. A. F. Barnett: [Local Reflection of Wireless Waves from the Upper Atmosphere](https://doi.org/10.1038/115333a0). *Nature* 115(2888), 333-334, 1925.
7. <a id="ref-potter1930"></a>R. K. Potter: [Transmission Characteristics of a Short-Wave Telephone Circuit](https://doi.org/10.1109/JRPROC.1930.222049). *Proceedings of the IRE* 18(4), 581-648, 1930.
8. <a id="ref-watterson1970"></a>C. Watterson, J. Juroshek, W. Bensema: [Experimental Confirmation of an HF Channel Model](https://doi.org/10.1109/TCOM.1970.1090438). *IEEE Transactions on Communication Technology* 18(6), 792-803, 1970.
9. <a id="ref-french1947"></a>N. R. French, J. C. Steinberg: [Factors Governing the Intelligibility of Speech Sounds](https://doi.org/10.1121/1.1916407). *The Journal of the Acoustical Society of America* 19(1), 90-119, 1947.
10. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
<!-- references:end -->
