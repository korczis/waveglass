# WFM

## Abstract

Wide FM is the way music has been broadcast on the metre waves since the middle of the last century. A station takes 200 kHz of the air to carry 15 kHz of sound, and what it buys with that is quiet. This article follows one programme all the way: how the station shares out its swing between sound, stereo and text, how wide that makes it, how its power thins out on the way to you, and what the receiver does as less and less of it arrives. The stages of the receiver have articles of their own. Here they are put together, and it is measured at what strength each part of the programme is lost. Two labs go with it. In the first you are the engineer of the station and share out 75 kHz. In the second you choose a transmitter, a mast and an antenna and see how far it reaches.

**The question of this article:** what does a broadcast station need so that you hear it as it was sent, and what goes first when it is not enough?

- If a station hisses or loses its stereo, read "What goes first".
- If you want to know why a station is not heard behind the hill, read "The horizon".
- If you want to understand the picture in the spectrum, begin with "One swing for everything" and its lab.

## Who sends this way

Between 87.5 and 108 MHz almost every country has its FM stations. The band is 20.5 MHz wide, and the stations stand on a raster of 100 kHz, which makes 205 places. A single city can use only a small part of them, because two strong stations need several places between them, and because the same place cannot be given out again until far beyond the horizon. [The band](band:fm-broadcast) has a view of its own in waveglass, with the stations it finds and their names.

The idea came from [Armstrong, 1936](#ref-armstrong1936). Everybody before him had tried to make a signal narrower, so that less noise got in with it. He made it five times as wide as it had to be, and it became quieter. For this the receiver must follow the frequency of the wave and ignore its strength, and lightning, motors and fading act mostly on the strength.

The bargain has a condition: one sends and many listen. The station has a strong transmitter on a high mast and pays for the width once. Every listener gets a sound without hiss from a cheap radio. Where everybody sends and everybody listens, as with handheld radios, the width is not to be had, and [narrow FM](mode:nfm) is used.

## One swing for everything

The transmitter knows only one movement: it shifts its frequency up and down. Everything the station wants to say must go into this one movement. It is a sum of four parts:

$$
f(t) = m(t) + s(t) + p(t) + r(t)
$$
<a id="eq-parts"></a>

The first is the sound of both sides together, up to 15 kHz. A radio with one loudspeaker needs only this. The second is the difference between left and right. It is moved up to between 23 and 53 kHz, where the ear and a simple radio do not notice it. The third is the pilot, a steady tone of 19 kHz, which tells the receiver exactly where the difference was put. [Eilers, 1961](#ref-eilers1961) described this system when it was introduced in America, and it is still the one in use. The fourth is RDS, the name and the text, at 57 kHz. [Kopitz, 1984](#ref-kopitz1984) reported how it was developed in Europe.

All four share one allowance. The frequency may move by at most 75 kHz to each side, so that the neighbours are left in peace:

$$
|m| + |s| + p + r \le 75\ \text{kHz}
$$
<a id="eq-sum"></a>

The pilot takes 6.75 kHz of it, the text about 2. What is left, some 66 kHz, belongs to the sound. If both sides carry the same, the difference is nothing and the sum gets it all. If they carry something different, they must share.

This is why stations sound equally loud and quiet stations are rare. A programme that swings by half as much is 6 dB softer for the listener and also has 6 dB less distance to the noise. So every station presses its music against the limit, and pays for it with the difference between loud and soft.

## How wide it becomes

You might think that a frequency which moves by 75 kHz to each side takes 150 kHz. [Carson, 1922](#ref-carson1922) showed that this is too simple: the speed of the movement counts as well. His rule for the width is

$$
B \approx 2\,(\Delta f + f_m)
$$
<a id="eq-carson"></a>

Here $\Delta f$ is the largest swing and $f_m$ the highest frequency in what is sent. With 75 kHz and a difference that ends at 53 kHz this comes to 256 kHz. With the text it would be 268.

In truth a station takes less. The rule asks for the largest swing and the highest frequency at the same moment, but the highest frequencies carry only a small part of the swing. [Medhurst, 1956](#ref-medhurst1956) asked the same question for relay links with many telephone calls in one FM signal, and there too it mattered how the swing is spread. For our station the lab measures it. With 40 kHz of sound, 25 kHz of difference, pilot and text, all at a tone of 1 kHz, the swing reaches 74 kHz. The rule says 264 kHz, and 99 % of the power lies within 154.

That is why the 220 kHz of the channel in waveglass are enough. Less than a hundredth of the power stands outside, and as [the channel filter](stage:channel-filter) explains, a wider channel would bring in more of the neighbour than of the station.

<!-- lab:parcel -->

## What the picture shows

Once you know this, you can read a station in the spectrum and in [the waterfall](stage:waterfall).

- A narrow line in the middle: nobody speaks and no music plays. The carrier stands still.
- A narrow line with two finer ones 19 kHz to each side: the pilot is there. The station sends in stereo even while it is silent.
- A broad hill that breathes with the music: its width is the loudness. Speech makes it jump.
- A hill with an even roof, always equally wide: the station presses its programme hard against the limit.
- Two steep blocks at 100 to 200 kHz beside the middle: that is digital radio, which some countries send together with FM. waveglass does not decode it.

You can also see whether the station is in the middle of its channel. If one side of the hill is steeper than the other, tune by one step.

## The way to you

From the mast the power spreads out. In free space only the distance counts, and [Friis, 1946](#ref-friis1946) put it into a form that every engineer still uses:

$$
\frac{P_r}{P_t} = G_t G_r \left(\frac{\lambda}{4\pi d}\right)^2
$$
<a id="eq-free"></a>

Here $P_t$ is what is sent and $P_r$ what is received, $G_t$ and $G_r$ are the gains of the two antennas, $\lambda$ is the wavelength, three metres here, and $d$ the distance.

But radio is not in free space. The wave also strikes the ground, is thrown back, and arrives a little later than the direct one. Over flat ground, far enough away, the two nearly cancel. What remains no longer depends on the wavelength, but on how high the two antennas stand:

$$
\frac{P_r}{P_t} = G_t G_r \left(\frac{h_t h_r}{d^2}\right)^2
$$
<a id="eq-ground"></a>

[Bullington, 1947](#ref-bullington1947) gathered this, and what hills and the curve of the earth add to it, into charts one could work with. Two things follow, and both surprise. At twice the distance not a quarter but a sixteenth of the power is left, 12 dB less. And an antenna twice as high brings 6 dB, whether it is that of the station or your own. From the floor of a room to the roof, from one and a half metres to ten, it is 16 dB, and the walls are not even counted.

## The horizon

The metre waves go almost straight. They bend a little towards the ground, because the air gets thinner with height. [Schelleng et al., 1933](#ref-schelleng1933) showed that this can be taken into account very simply: one reckons as if the earth were a third larger than it is. Then a mast of the height $h_t$ and an antenna of the height $h_r$ see each other up to

$$
d_h = 4.12\,\bigl(\sqrt{h_t} + \sqrt{h_r}\bigr)
$$
<a id="eq-horizon"></a>

with the heights in metres and the distance in kilometres. For a mast of 200 m and a window 4 m above the ground that is 67 km. A person standing on the ground loses 3 km of it. For a mast on a mountain that stands 1000 m over the country it is 138 km.

Beyond the horizon it does not become dark at once, but the strength falls much faster than before. On some summer mornings the air lies in layers and carries the waves much further. Then stations from other countries appear, stay for an hour and vanish.

## How much is enough

A strong station would be of no use if the noise were strong as well. The power of the noise in a channel of the width $B$ is

$$
N = k\,T\,B\,F
$$
<a id="eq-floor"></a>

The first three are the noise that every warm thing gives off, 174 dB below a milliwatt in each hertz. [Nyquist, 1928](#ref-nyquist1928) derived it. $F$ says how much more there is in fact. At 100 MHz it is not the receiver that decides but the surroundings: motors, power supplies, lamps. A small town gives about 17 dB. In a channel of 220 kHz this comes to 104 dB below a milliwatt.

The station over this noise is the number everything else depends on, $C/N$. And the sound stands over its own noise by

$$
\mathrm{SNR} = \frac{C}{N} + 37.6\ \text{dB} + 20\log_{10}\frac{\Delta f_a}{75\ \text{kHz}}
$$
<a id="eq-sound"></a>

where $\Delta f_a$ is the swing of the sound. In the 37.6 dB lies the whole gain of wide FM, of which [the de-emphasis](stage:de-emphasis) gives ten and the width the rest. With a swing of 20 kHz, a rather quiet passage, 26 dB remain. A station 30 dB over the noise gives a sound of 56.

<!-- lab:horizon -->

## The way through the receiver

In waveglass a station in this mode goes through twelve stages. The first three, [the window](stage:window), [the FFT](stage:fft) and the waterfall, only make the picture. The other nine make the sound:

- [The oscillator](stage:nco) brings the station to zero.
- [The decimation](stage:decimation) takes the rate down to 400,000 samples a second. That is enough for the whole signal with its text.
- [The channel filter](stage:channel-filter) keeps 220 kHz, or the width you set.
- [The discriminator](stage:fm-discriminator) reads the frequency. From here on the four parts of equation [(1)](#eq-parts) lie one above the other.
- [The pilot loop](stage:pilot-pll) finds the 19 kHz and gives the beat for the difference and the text.
- [RDS](stage:rds) reads the name and the text.
- [The de-emphasis](stage:de-emphasis) takes back the raised treble, and with it most of the noise.
- [The high blend](stage:high-blend) takes away more treble if the station is weak.
- [The resampler](stage:resampler) makes the 48,000 samples a second for the loudspeaker, and removes the pilot from them.

The order is no accident. The filter must stand before the discriminator, because a foreign station cannot be taken out again afterwards. The pilot loop must come before the de-emphasis, which would weaken the pilot to a sixth.

## What goes first

What happens when a station gets weaker? For this article the receiver of waveglass was run on a made station with stereo and text, with noise added step by step. The channel was 220 kHz wide, and the sound a tone that swings by 20 kHz. This is what came out:

- **40 dB over the noise.** The sound stands at 66 dB. Everything is there.
- **30 dB.** The sound is at 56 dB. The stereo is already drawn in to four fifths. Nobody notices.
- **25 dB.** 51 dB, and a little less than half of the stereo.
- **20 dB.** 46 dB, and a quarter of the stereo. With headphones you hear that the sides move together.
- **14 dB.** 40 dB, and next to no stereo. The name still comes in less than a second.
- **12 dB.** 38 dB, in mono. The name takes a good second.
- **10 dB.** 36 dB. The name no longer comes together, and the treble is cut at 12 kHz.
- **8 dB.** 27 dB, with clicks. The text is gone, and the treble ends below 9 kHz.
- **6 dB.** 18 dB. Speech can be followed, music is no pleasure.

So first the stereo goes, then the text, then the treble, and last the sound. From 40 down to 12 dB the listener loses hardly anything but the two sides. That is because the receiver gives up what costs most: the difference carries more than a hundred times the noise of the sum. Below 10 dB equation [(8)](#eq-sound) no longer holds. The clicks begin, and with each decibel less the sound loses four or five.

The stage articles explain each of these limits. The order in which they come is the reason why a wide FM station sounds good almost everywhere it can be heard at all.

## Two stations in one place

What if the same channel is used twice, by a near station and one from beyond the horizon? In AM you would hear both. In FM the stronger one wins, as soon as it is stronger by a few decibels. [Leentvaar and Flint, 1976](#ref-leentvaar1976) examined how well receivers do this and what in them decides it. This is called capture.

For planning a network it is a gift. For the listener between two transmitters it is a nuisance: a step to the side, and the other station is there. In a car this can happen many times in a minute. If it happens to you at home, no setting of the receiver helps, only an antenna that hears better from one side.

## How to listen well

- Look at the level first. If the meter shows the station less than 15 dB over the noise, something can still be gained with the antenna and nothing with the settings.
- Put the antenna at a window or higher. By equation [(5)](#eq-ground) height is worth more than anything else.
- Make the antenna three quarters of a metre long. This is a quarter of the wavelength, and such a rod works well with [a radio on a computer](guide:hardware).
- If a strong station stands close by, do not raise the gain. Lower it, and see whether the weak one becomes clearer.
- If the neighbour breaks in, set the width to 160 or 140 kHz.
- If a station sounds shrill, look at the de-emphasis: 50 µs in most of the world, 75 in America and Korea.
- To see whether a hiss comes from the stereo, switch to mono. If it goes, the station is weak and not bad.

## An example in numbers

A station radiates 1 kW from a mast of 200 m. You are 40 km away with an antenna at a window, 4 m over the street.

- The horizon is at 67 km, so the station is within sight.
- Over flat ground equation [(5)](#eq-ground) gives 126 dB between the two, and the glass and the wall take 6 more. With two simple antennas the station arrives at 68 dB below a milliwatt.
- The noise in the channel is at 104 dB below, so the station stands 36 dB over it.
- A rather quiet passage comes out at 62 dB by equation [(8)](#eq-sound). That is as good as the station itself, with full stereo.
- In a room without a window to that side it is 20 dB less, 16 dB over the noise. The sound is still at 42 dB, but nearly in mono.
- At 47 km the full stereo ends at the window. Without crackling it reaches to the horizon.

The same with 100 W: the window still has 26 dB, and half of the stereo. A tenth of the power costs less than the way from the window into the room.

## In waveglass

The mode begins with 220 kHz, and you can set the width from 100 to 260 in steps of 10. One step of tuning is 100 kHz in this band. The discriminator is set so that the full swing of 75 kHz gives the full height of the sound. The transmitters press their programmes against this limit, so they all come out about equally loud.

The receiver shows you what it knows of the station: the level in the channel, the sound over the noise, how much of the stereo it lets in and where it cuts the treble. With these four numbers and the list above you can tell what a station lacks. How they are shown is described with [stereo and RDS](feature:stereo-rds).

To try it without a radio, there is [an invented station](station:99-1-mhz) with a tone on the left side only, a pilot and a text. It goes through the same receiver as a real one.

## Limits

- The figures of "What goes first" come from a made station with one tone and even noise. Music swings more and less from moment to moment, and the values move with it by a few decibels.
- The station over the noise is counted in 220 kHz throughout. The filter falls gently and lets in a little more noise than that, so the clicks begin about one decibel earlier than for a filter with a sharp edge.
- The second lab knows flat ground and nothing else. A hill in the way costs 10 to 30 dB, and a valley may hear a station only by its echo. It stops at the horizon because beyond it the simple law no longer holds.
- The noise of 17 dB is a common value for a small town. In a flat with many power supplies it can be 20 dB more, and then the antenna belongs outside.
- The first lab sends one tone. With real music the width changes all the time, and the 99 % are a value for the loudest moment.
- waveglass does not decode the digital radio beside some stations.

## Conclusion

Wide FM is a bargain with space. It takes ten times the width of its sound and gives back a distance to the noise that no other simple way reaches. What a station has to say must share 75 kHz of swing, and what it can reach is decided less by its power than by the height of its mast and of your antenna. When it becomes too little, the receiver gives up one part after the other, the most expensive first: the stereo, the text, the treble. The voice itself holds out until ten decibels, and then it is over within a few steps. If a station does not sound as it should, do not begin with the settings. Begin with the antenna.

## References

<!-- references:begin -->
1. <a id="ref-armstrong1936"></a>E. H. Armstrong: [A Method of Reducing Disturbances in Radio Signaling by a System of Frequency Modulation](https://doi.org/10.1109/JRPROC.1936.227383). *Proceedings of the IRE* 24(5), 689-740, 1936.
2. <a id="ref-eilers1961"></a>C. G. Eilers: [Stereophonic FM Broadcasting](https://doi.org/10.1109/TBTR2.1961.4503160). *IRE Transactions on Broadcast and Television Receivers* BTR-7(2), 73-80, 1961.
3. <a id="ref-kopitz1984"></a>D. Kopitz: [Development of the European VHF/FM Radio-Data System “RDS” for VHF/FM Broadcasting and Car Reception](https://doi.org/10.4271/840090). *SAE Technical Paper Series* 840090, 1984.
4. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
5. <a id="ref-medhurst1956"></a>R. Medhurst: [RF Bandwidth of Frequency-Division Multiplex Systems Using Frequency Modulation](https://doi.org/10.1109/JRPROC.1956.274905). *Proceedings of the IRE* 44(2), 189-199, 1956.
6. <a id="ref-friis1946"></a>H. T. Friis: [A Note on a Simple Transmission Formula](https://doi.org/10.1109/JRPROC.1946.234568). *Proceedings of the IRE* 34(5), 254-256, 1946.
7. <a id="ref-bullington1947"></a>K. Bullington: [Radio Propagation at Frequencies above 30 Megacycles](https://doi.org/10.1109/JRPROC.1947.232600). *Proceedings of the IRE* 35(10), 1122-1136, 1947.
8. <a id="ref-schelleng1933"></a>J. C. Schelleng, C. R. Burrows, E. B. Ferrell: [Ultra-Short-Wave Propagation](https://doi.org/10.1109/JRPROC.1933.227639). *Proceedings of the IRE* 21(3), 427-463, 1933.
9. <a id="ref-nyquist1928"></a>H. Nyquist: [Thermal Agitation of Electric Charge in Conductors](https://doi.org/10.1103/PhysRev.32.110). *Physical Review* 32(1), 110-113, 1928.
10. <a id="ref-leentvaar1976"></a>K. Leentvaar, J. Flint: [The Capture Effect in FM Receivers](https://doi.org/10.1109/TCOM.1976.1093327). *IEEE Transactions on Communications* 24(5), 531-539, 1976.
<!-- references:end -->
