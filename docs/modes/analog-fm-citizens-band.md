# CB FM

## Abstract

The citizens' band is the oldest radio for everybody: 27 MHz, no licence, no names, a truck and a voice. It is also a hard place for FM. The channels are only 10 kHz apart, so a transmitter may swing its frequency by no more than 2 kHz, less than any other voice in this program. This article explains why such a voice needs settings of its own, how a neighbour who is much stronger is kept out, how far a car reaches along the ground, and why on some days one hears people from another country and not the one round the corner. Two labs go with it. In the first you set up the receiver for the small swing and the near neighbour. In the second you shorten the antenna until it stops being one.

**The question of this article:** what is left of FM when it gets only ten kilohertz, on a wave eleven metres long?

- If a voice is too quiet or another one talks over it, read "Ten kilohertz to the next" and try its lab.
- If you wonder which antenna is worth it, read "An antenna that is too short".
- If the band is suddenly full of foreign voices, read "When the sky opens".

## The band

[The band](band:cb-radio) lies between 26.56 and 27.41 MHz and has eighty channels. They are 10 kHz apart, and their numbers do not follow the frequency. Channel 1 is at 26.965 MHz and channel 40 at 27.405. Channels 41 to 80 lie below channel 1. Number 23 stands above 24 and 25. Five places in the lower half have no number at all, which is why the count jumps there. The list in this program follows the licence of the Czech regulator, and [the record of the service](signal:cb-radio) cites the European decision and standard behind it.

Nobody owns a channel. Everybody hears everybody, and one speaks in turn. Channel 9 is kept for emergencies, 10 and 19 for the road, 1 for calling. That is a custom that works as long as one keeps to it. [Noble, 1962](#ref-noble1962), who wrote the history of the two-way radio in cars, tells above all of closed networks with a dispatcher. This is the other way: no dispatcher and no network.

Three ways to send a voice are allowed. On all eighty channels it is FM. On channels 1 to 40 it may also be [AM](mode:am), or single sideband, [upper](mode:usb) or [lower](mode:lsb). FM and AM may use 4 W, single sideband 12 W in its peaks.

## The smallest swing

In FM the voice moves the frequency. How far it may move is set by the distance to the next channel. For the width that a voice takes there is the rule of [Carson, 1922](#ref-carson1922):

$$
B \approx 2\,(\Delta f + f_a)
$$
<a id="eq-carson"></a>

The European standard for this band allows a swing $\Delta f$ of 2 kHz. With a voice up to 3 kHz the rule gives 10 kHz, exactly the distance of the channels. Nothing is left over.

Compare this with the others. A broadcast station swings by 75 kHz, a ship by 5, [a handheld radio](mode:nfm) by 2.5. The number that tells how much FM there is in an FM signal is the ratio of the swing to the tone:

$$
\beta = \frac{\Delta f}{f_a}
$$
<a id="eq-index"></a>

At 3 kHz it is 0.67. The wave leans forward and back by two thirds of a radian and never makes even an eighth of a turn. In its spectrum there is a strong line in the middle and one on each side. The next pair is 24 dB weaker than the middle. It looks almost like AM, and the only difference one could see is that its strength stays constant.

What does such FM still give? With the carrier well above the noise, the voice stands over it by

$$
\mathrm{SNR} = \frac{3}{2}\left(\frac{\Delta f}{W}\right)^2 \frac{C}{N_0 W}
$$
<a id="eq-snr"></a>

$C$ is the carrier, $N_0$ the noise on each hertz and $W$ the highest tone. With $\Delta f = 2$ and $W = 3$ kHz the factor in front is 0.67. It is a loss of almost two decibels and no gain. [Crosby, 1937](#ref-crosby1937) had shown that FM owes its quiet to the wide swing. Take that away, and only its other merits are left: the strength of the signal does not matter, ignition sparks do less harm, and the transmitter is simple.

## Loud enough

The receiver measures the swing, and somebody has to tell it which swing is full loudness. The loudness of a voice is

$$
v = \frac{\Delta f}{\Delta f_0}
$$
<a id="eq-loud"></a>

with the scale $\Delta f_0$. The mode for handheld radios in waveglass has its scale at 5 kHz, so that a ship fits in as well. A voice from the citizens' band would reach two fifths of the full height with it. That is 8 dB less, and one would reach for the volume and put it back in a fright with the next station.

This mode has the scale at 2.5 kHz. The loudest voice then reaches four fifths, 2 dB under the full height, and leaves some room for those who shout. The sound is cut at 3 kHz, since nothing of the voice lies above, but noise does. In FM the noise is strongest at the high tones, so this is worth more than it seems.

## Ten kilohertz to the next

A strong neighbour is the everyday problem of this band. The car in the next lane is 10 m away and the one you listen to 5 km. What lies between them can be 60 dB and more.

The filter of the channel has to divide them. In waveglass it lets everything through up to half its width and stops 2 kHz further out, by 70 dB. At 10 kHz this means: it passes up to 5 kHz from the middle and stops at 7. But the neighbour, whose middle is 10 kHz away, has lines at 8, 7 and 6 kHz. Some of him comes in. The lab computes how much, for a neighbour as strong as the station:

- With a channel of 10 kHz he is 35 dB down.
- With 8 kHz, 49 dB.
- With 6 kHz, 64 dB.

So with a neighbour who is 40 dB stronger, 10 kHz let him be 5 dB stronger than your station inside the channel. In FM the stronger wins. [Leentvaar and Flint, 1976](#ref-leentvaar1976) examined how sharp the change is from one to the other: a few decibels decide whom one hears, and the loser is not faint but gone. So you would hear the neighbour, on a channel that is not his.

With 8 kHz he is 9 dB under the station. The station wins, though not cleanly. With 6 kHz it is 24 dB, and he is no longer noticed. What is lost of the station itself? With its swing of 2 kHz it is 0.2 % of its power. The small swing that gives so little has this one advantage: it can be fenced in tightly.

This is why the mode begins with 8 kHz and goes no wider than 10. If a neighbour breaks through, 6 is the first thing to try.

One thing no filter can do anything about. A cheap transmitter does not stop at the edge of its channel. What it spreads into yours is on your frequency, and it arrives through the middle of the door.

<!-- lab:tenth -->

## A wave eleven metres long

At 27.2 MHz a wave is 11 m long. This decides everything about the antenna and most things about the reach.

A good simple antenna is a rod of a quarter of the wave, on a large sheet of metal. Here that would be 2.76 m. On the roof of a truck this is just possible, on a car it is a nuisance, and in the hand it is out of the question. So nearly every antenna on this band is too short.

## An antenna that is too short

What does a short rod do worse? It takes up the power less willingly. What it sends is described by a resistance: the power that leaves the antenna is as large as if it were used up in it. For a rod of the length $h$ over metal, up to a quarter of the wave $\lambda$, it is about

$$
R_r = 40\,\tan^2\!\left(\frac{\pi h}{\lambda}\right)
$$
<a id="eq-rod"></a>

in ohms. For a whole quarter this is 40, for 1 m 3.4, for 30 cm 0.3. The same current also flows through the ground, the sheet metal of the car, and through the coil that a short rod needs at its foot to be in tune. Their resistances $R_g$ and $R_c$ turn power into heat. What leaves the antenna is the part

$$
\eta = \frac{R_r}{R_r + R_g + R_c}
$$
<a id="eq-part"></a>

[Wheeler, 1947](#ref-wheeler1947) showed that this is not a matter of skill. An antenna that is small against the wave can be good only in a narrow band or with losses, and the smaller, the narrower. No clever shape gets round it, although new ones are sold every year.

The lab begins with 20 Ω in the ground, a middling value for a car. A whip of 1 m then sends 13 % of the power, one of 1.5 m 28 %, a whole one about two thirds. A handheld radio with 30 cm sends one part in a hundred. Of its 4 W, about 40 milliwatts reach the air.

That sounds worse than it is. It has to be seen what the way does with it.

<!-- lab:whip -->

## Along the ground

Two cars do not see each other over a long distance, and between them the ground is always near. The direct wave and the one from the ground arrive almost against each other, and what is left falls with the fourth power of the distance. [Bullington, 1947](#ref-bullington1947) put it into a form that can be used:

$$
\frac{P_r}{P_t} = \left(\frac{h_1 h_2}{d^2}\right)^2, \qquad h_i^2 = a_i^2 + h_0^2
$$
<a id="eq-ground"></a>

$a_i$ are the true heights of the antennas. The $h_0$ beside them says that on long waves the ground helps: it carries the wave along with it, as if the antenna stood higher. For upright antennas at 27 MHz over ordinary soil this height is about 7 m. Whether the whip stands on a car at 2 m or on a truck at 4 makes little difference. Only a mast well over 7 m does.

Now for the fourth power. If the antenna sends only a third of the power, the reach falls only to the fourth root of a third, and that is 76 %. This is why short whips are bearable. The one of 1 m has a fifth of what a whole one sends, and two thirds of its reach. The other way round, an illegal amplifier with ten times the power brings not even twice the distance, and disturbs the whole neighbourhood.

Two cars with 4 W and 1.5 m of whip each come out like this. The noise on 27 MHz is mostly made by people and is about 30 dB above what cannot be avoided. In 8 kHz that makes $-105$ dBm. By equation [(7)](#eq-ground), with a loss of 5.5 dB in the sending whip, the station stands over the noise by

- 22 dB at 5 km,
- 10 dB at 10 km,
- 3 dB at 15 km.

FM needs about 10. So one hears each other over some ten kilometres in open country, and in a city much less.

## When the sky opens

Then there are days on which the rules above do not hold. The band is full of voices, Italian, Spanish, English, all at once, and the friend in the next village cannot be heard.

27 MHz is just at the edge of shortwave. High above, the sun splits the air into charged particles, and [Appleton and Barnett, 1925](#ref-appleton1925) proved that the layer they form throws waves back. Usually 27 MHz is too high for it. In years with an active sun, around noon, it is not. Then the wave comes down again beyond 1400 km, but not before. Everything between is skipped. [The article on the lower sideband](mode:lsb) has a lab that shows for which frequency and distance this happens.

In early summer there is a second way. For some hours thin, dense clouds form at about 100 km, much lower, and throw back even much higher frequencies. [Whitehead, 1989](#ref-whitehead1989) sums up what is known about them, and why it is still hard to say when they form. They bring stations from 500 to 2000 km.

For FM this is a bad time. On each channel there are ten stations at once, and in FM they do not add up to a murmur. The strongest wins, and a moment later another one is strongest. One hears scraps of sentences in turn. In AM and single sideband one hears them all together and can at least pick one out. The old hands therefore change to the sideband when the sky opens.

## How to listen

1. Open [the band](band:cb-radio). It begins on channel 1 in this mode, with a step of one channel.
2. Look at the whole picture first. Two or three channels are usually in use, and the bright line on them shows which.
3. If you hear a voice hoarsely and somebody shouts on the next channel, narrow the width from 8 to 6 kHz.
4. If the voice is loud and yet cannot be understood, it is not FM. A steady line with a mirror image on both sides is AM. A block on one side without a line is single sideband.
5. If the channel hisses loudly, close the squelch. An empty FM channel makes more noise than one with a voice.
6. If you hear nothing at all the whole day, look at the antenna. The small one that came with your receiver is as long as your hand. On this band it is nearly deaf.

## An example in numbers

A truck drives past you and calls on channel 19, at 27.185 MHz. You sit at home with a wire of 1.5 m on the balcony.

- With 2 kHz of swing its loudness is 80 % of the full height, by equation [(4)](#eq-loud).
- At 5 km you have it 22 dB over the noise. Every word is clear.
- A second truck in front of the house speaks on channel 18, 10 kHz lower and 45 dB stronger. With a width of 10 kHz you hear only this one, for it is 10 dB stronger in your channel.
- With 8 kHz it is 4 dB weaker than the first. The two tear each other to pieces.
- With 6 kHz it is 19 dB weaker, and you hear the first alone.
- At 15 km the first is at 3 dB, and it is gone in the crackling. In AM you would still hear that somebody is there.

## In waveglass

The mode is [a profile](file:profiles/receive/analog/fm/citizens-band/manifest.rhai), a few lines of data. It uses the same receiver as [the mode for handheld radios](mode:nfm) and gives it other numbers: 8 kHz of width between 4 and 10, a scale of 2.5 kHz, the sound cut at 3 kHz, a step of 10 kHz. It also begins with the squelch open and does not follow a carrier. Both can be set, as every setting of a receiver can, and [a station you keep](feature:receiver-settings) comes back with them. No line of the program had to be written for it, and this was the point: another service with other numbers is another such file.

The stages have their own articles: [the mixer](stage:nco), [the filter](stage:channel-filter), [the discriminator](stage:fm-discriminator) and [the resampler](stage:resampler).

## Limits

- The first lab counts the power of the neighbour in the channel. How much of it one hears depends on where in the channel it lies, and at its edge it disturbs less than the number says.
- The second lab knows one coil and one kind of rod. A long coil wound up the whole rod does somewhat better.
- The formula for the reach assumes flat, open land. Houses and hills take away more, a mountain gives more.
- The height of 7 m holds for ordinary, slightly damp soil. Over the sea it is much higher and the reach longer.
- waveglass does not decode the selective call that some radios send as a row of tones. You hear it as a short melody.
- The mode does not notice by itself that a voice is in AM or in single sideband. You have to choose, and there is a mode for each: [AM](mode:am), [USB](mode:usb) and [LSB](mode:lsb).

## Conclusion

FM on the citizens' band is FM with nothing left over. The swing is just large enough for a voice, and the channel is just wide enough for the swing. It is no quieter than AM and reaches no further. What makes it usable is the right setting: a scale that knows how small the swing is, and a filter that ends where the neighbour begins. Everything else is decided by a wave eleven metres long, by the antenna, which is always too short, and now and then by the sun, which has no regard for channels.

## References

<!-- references:begin -->
1. <a id="ref-noble1962"></a>D. Noble: [The History of Land-Mobile Radio Communications](https://doi.org/10.1109/JRPROC.1962.288119). *Proceedings of the IRE* 50(5), 1405-1414, 1962.
2. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
3. <a id="ref-crosby1937"></a>M. G. Crosby: [Frequency Modulation Noise Characteristics](https://doi.org/10.1109/JRPROC.1937.229050). *Proceedings of the IRE* 25(4), 472-514, 1937.
4. <a id="ref-leentvaar1976"></a>K. Leentvaar, J. Flint: [The Capture Effect in FM Receivers](https://doi.org/10.1109/TCOM.1976.1093327). *IEEE Transactions on Communications* 24(5), 531-539, 1976.
5. <a id="ref-wheeler1947"></a>H. A. Wheeler: [Fundamental Limitations of Small Antennas](https://doi.org/10.1109/JRPROC.1947.226199). *Proceedings of the IRE* 35(12), 1479-1484, 1947.
6. <a id="ref-bullington1947"></a>K. Bullington: [Radio Propagation at Frequencies above 30 Megacycles](https://doi.org/10.1109/JRPROC.1947.232600). *Proceedings of the IRE* 35(10), 1122-1136, 1947.
7. <a id="ref-appleton1925"></a>E. V. Appleton, M. A. F. Barnett: [Local Reflection of Wireless Waves from the Upper Atmosphere](https://doi.org/10.1038/115333a0). *Nature* 115(2888), 333-334, 1925.
8. <a id="ref-whitehead1989"></a>J. D. Whitehead: [Recent work on mid-latitude and equatorial sporadic-E](https://doi.org/10.1016/0021-9169(89)90122-0). *Journal of Atmospheric and Terrestrial Physics* 51(5), 401-424, 1989.
<!-- references:end -->
