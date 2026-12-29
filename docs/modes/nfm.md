# NFM

## Abstract

Narrow FM is the radio of people who talk to each other: on building sites and ships, at railways and fire brigades, among amateurs. A call takes 12.5 or 25 kHz of the air, a sixteenth or an eighth of what a broadcast station takes, and it is over after a few seconds. This article explains what is given up for this, why the swing of the transmitter and the width of the channel must fit together, how far a handheld radio really reaches, and when the old AM would do as well. The stages of the receiver are explained elsewhere. Here it is about the whole: from the mouth of the one to the ear of the other. Two labs go with it. In the first you fit the channel to a transmitter and keep a neighbour out. In the second the same transmitter speaks in three ways, and you see which of them is understood longest.

**The question of this article:** how little of the air is enough for a voice, and what does it cost to take so little?

- If a voice is rough or cut off at the loud words, read "The channel must fit" and try the lab under it.
- If you wonder why a radio with "10 km" on the box is silent after two, read "How far it reaches".
- If you want to know whether FM is worth it for a voice at all, read "FM or AM?".

## Who talks here

In the first radio cars one could only listen. Speaking and hearing in both directions became practical with FM, around 1940. [Noble, 1962](#ref-noble1962) told the story of these networks, in which he had a large part himself. The police came first, then taxis, power stations and railways. Each of them wanted a channel of its own, and the air became scarce.

So the channels were made narrower, several times. At the beginning a call had 120 kHz, later 60 and 30, then 25, and today 12.5. Each time the transmitters had to swing less. What you can hear today comes in two sizes:

- **2.5 kHz of swing, 12.5 kHz from channel to channel.** This is [PMR446](band:pmr446), the handheld radio for everybody, and [the amateurs on two metres](band:2-m-amateur) in Europe.
- **5 kHz of swing, 25 kHz from channel to channel.** This is [the marine radio](band:marine-vhf), which must work with every ship in the world and therefore changes slowly.

A voice does not need much. [French and Steinberg, 1947](#ref-french1947) measured how much each part of the range contributes to understanding. Half of it lies below about 1.9 kHz, and with everything up to 3.5 kHz nearly every sentence is understood. The rest makes a voice pleasant, not clear. Narrow FM therefore sends only what lies between about 300 Hz and 3 kHz. It is the range of the telephone.

## How the signal is made

The transmitter shifts its frequency with the voice, as a broadcast station does. For a single tone of the frequency $f_a$ the wave turns by

$$
\varphi(t) = \beta \sin(2\pi f_a t), \qquad \beta = \frac{\Delta f}{f_a}
$$
<a id="eq-angle"></a>

where $\Delta f$ is the largest swing. The number $\beta$ says how far the wave runs ahead and falls behind. For a broadcast station it is five at the highest tone and much more at the low ones. For a handheld radio at 3 kHz it is 0.8. So the wave leans forward and back by less than one radian. It hardly gets the chance to be real FM.

How wide this makes it is given by the rule of [Carson, 1922](#ref-carson1922):

$$
B \approx 2\,(\Delta f + f_a)
$$
<a id="eq-carson"></a>

With 2.5 kHz of swing and a voice up to 3 kHz this is 11 kHz. With 5 kHz it is 16. The first fits into a place of 12.5 kHz with little room to spare, the second into one of 25 with plenty.

Three things are done to the voice before it is sent. Its low tones are cut off. Its high tones are raised, by 6 dB each time the frequency doubles, for the same reason as in broadcasting: the noise of FM is strongest there. And the loudest moments are clipped, so that nobody swings into the next channel, however loudly he shouts.

Many radios send a very low steady tone along with the voice, between 67 and 254 Hz. A group agrees on one, and the radios of the group stay silent unless they hear it. It is not a secret and keeps nobody from listening. You hear it as a soft hum, and waveglass names it beside the level, so you see which group is speaking.

## The channel must fit

In [wide FM](mode:wfm) the width of the channel is a matter of taste. Here it is not. The filter of the receiver has to let a voice through that takes 11 to 16 kHz, and must keep out a neighbour who begins 7 kHz from the middle.

waveglass begins with 12 kHz. For a swing of 2.5 kHz that is right. In the lab the voice of a clear station stands at 43 dB over everything else, and neither more nor less width makes it better by more than a tenth of a decibel.

For a ship it is too narrow. With its 5 kHz the outermost swings run into the edge of the filter. What is cut off there returns as roughness, just at the loud syllables. With 16 kHz it gains more than 5 dB on a clear station, and more still if there is less noise to cover the roughness. On the marine channels there is room for it, because the next one is 25 kHz away.

And a strong neighbour? At 12.5 kHz of distance and 30 dB stronger, he leaves only 20 dB for the voice. If the channel is narrowed to 6 kHz, it is 32. The small swing hardly suffers from that.

There is a third reason to narrow the channel. The noise in it is

$$
N = N_0\,B
$$
<a id="eq-floor"></a>

where $N_0$ is what falls on each hertz. Near the limit of understanding, half of the width means 3 dB less noise, and in FM three decibels can be the difference between a crackle and a sentence.

<!-- lab:fit -->

## Off the frequency

No transmitter is exactly where it should be. Its beat comes from a crystal, and the error of a crystal grows with the frequency:

$$
\delta = f_0 \cdot \varepsilon
$$
<a id="eq-crystal"></a>

If $\varepsilon$ is 2.5 millionths, a handheld radio at 446 MHz may be 1.1 kHz off. A simple receiver for the computer has a crystal with 20 millionths, and at the same frequency that is 9 kHz, almost a whole channel. The error is the same for all stations. So if every voice is off to the same side, it is your receiver.

What does this do? The receiver of waveglass was run on a clear station that swings by 2.5 kHz, with a channel of 12 kHz, without going after it:

- Up to 1 kHz off, nothing changes. The sound stands at 44 dB.
- With 2 kHz it is 41.
- With 3 kHz it is 28, and the loud syllables are rough.
- With 4 kHz it is 20.

A constant error makes no tone in FM, as [the discriminator](stage:fm-discriminator) explains. It does harm in two ways: one side of the voice falls on the edge of the filter, and the constant takes room, so that loud words run past full scale and are clipped. A radio with a swing of 5 kHz feels it earlier: in 12 kHz of width it loses 6 dB already with 1 kHz.

So tune with your eye. The voice should stand in the middle of the shaded channel, with as much room on the left as on the right. For the rest waveglass goes after the carrier while somebody speaks, up to 2.5 kHz to either side. What is off by more than that takes room from the sound, and the loud words of a radio with a large swing can still clip. A voice in the next channel does not pull it over, but a steady interfering carrier inside your own channel can. A strong neighbour 10 kHz away can open the squelch of an empty channel, and it makes the following sway while it speaks over a call in yours. Then set the following to zero and tune by hand.

## The noise of a small swing

For the noise in the voice the same law holds as in broadcasting. With the voice up to the frequency $W$, and the carrier well above the noise, it is

$$
\mathrm{SNR} = \frac{3}{2}\left(\frac{\Delta f}{W}\right)^2 \frac{C}{N_0 W}
$$
<a id="eq-voice"></a>

The bracket is what FM gains from its width. In broadcasting it is 5, squared 25. Here, with 2.5 kHz of swing and a voice up to 3.5, it is 0.7, squared one half. It is no gain at all but a loss. Narrow FM lives without what made FM famous.

[Crosby, 1937](#ref-crosby1937) had seen this before anyone narrowed the channels. He compared FM with AM, by calculation and by measurement. A larger swing makes the sound quieter, but only while the carrier stands above a certain strength, and that strength grows with the width.

The clicks remain, too. If the noise is now and then stronger than the carrier, the wave makes a whole turn too many, and that is a click. A narrower channel holds less noise and so gets them later. Between 12 and 16 kHz, though, this is little more than one decibel. In the runs for this article the small swing was not better than the large one at any strength. What it gives is room for twice as many calls, not range.

## FM or AM?

If the gain is gone, why not take AM, which is simpler? The second lab puts them side by side: the same carrier, the same noise, each with the channel waveglass gives it. The strength is counted over the noise of 10 kHz, so that it means the same for all three. The voice drives each transmitter to 80 %.

- **At 30 dB** AM gives 30 dB, FM with 2.5 kHz gives 31, and FM with 5 kHz gives 38.
- **At 20 dB** it is 20, 21 and 28.
- **At 12 dB** it is 12, 13 and 20.
- **At 6 dB** it is 5, 3 and 4. Now all three are about equally bad.
- **At 2 dB** AM still has 0 dB and the two others $-9$ and $-6$.

So in quiet conditions the small swing is better than AM by little more than one decibel, which nobody hears. The large one is better by eight. And at the very edge AM holds out longer.

Why then does everybody use FM? For reasons that are not in this list. An AM transmitter of the same carrier must be able to send four times the power in its loudest moments, while FM always sends the same, and a small battery and a simple amplifier can do that. The strength does not matter to FM, so a radio in a moving car does not fade in and out with each metre. And the spark plugs of the same car act on the strength. The aircraft have stayed with [AM](mode:am), and they have a good reason of their own.

<!-- lab:rival -->

## How far it reaches

A transmitter on a tower and an antenna on a roof see each other. Two people with radios in their hands usually do not. [Egli, 1957](#ref-egli1957) collected many measurements over hilly country and found a simple formula for what arrives in the middle case:

$$
\frac{P_r}{P_t} = \left(\frac{h_t h_r}{d^2}\right)^2 \left(\frac{40}{f_{\mathrm{MHz}}}\right)^2
$$
<a id="eq-country"></a>

$P_t$ is sent and $P_r$ received, $h_t$ and $h_r$ are the heights of the two antennas, $d$ is the distance, and the last bracket says that a higher frequency gets into hollows and behind houses less well.

Let us put in a PMR radio: half a watt, 446 MHz, both antennas 1.5 m above the ground, and a receiver whose own noise and surroundings are 8 dB above the inevitable. Its voice stands over the noise of 12 kHz by

- 30 dB at half a kilometre,
- 18 dB at one kilometre,
- 6 dB at two kilometres,
- less than nothing at three.

FM needs about 10. So it is good for a kilometre and a half. The 10 km on the box are not a lie either. If one of the two stands on a hill 100 m above the other, the same formula gives 15 dB at ten kilometres. And from one mountain to another, where nothing is between, it can be a hundred.

[Hata, 1980](#ref-hata1980) later put measurements from the city of Tokyo into similar formulas, with terms for streets and suburbs. In a city everything is shorter still.

This shows how a network for a whole region is built. A station on a hill listens on one frequency and at once sends what it hears on another. Then everybody needs to reach only the hill. In [the band of the amateurs](band:2-m-amateur) you find such repeaters between 145.575 and 145.7875 MHz.

## A step to the side

A voice is there, you turn round, and it is gone. One step, and it is back. In streets and rooms the wave comes from many sides at once. In one place the parts add up, a little further they cancel. [Clarke, 1968](#ref-clarke1968) described this with statistics. If no direct wave is among them, the chance of finding less than the part $\rho$ of the mean power is

$$
P(\rho) = 1 - e^{-\rho}
$$
<a id="eq-fade"></a>

So in one place out of ten the station is weaker than its mean by 10 dB or more, and in one out of a hundred by 20 dB or more. Half a wavelength is 34 cm at 446 MHz and nearly a metre at 156. From a bad place a better one is seldom further away than that.

This is why it helps so much to move the antenna just a little. Someone who walks while speaking has a voice that flutters. In FM the loudness stays the same, but in every hollow there is a short burst of noise.

## The way through the receiver

- [The oscillator](stage:nco) brings the call to zero.
- [The decimation](stage:decimation) lowers the rate to 400,000 samples a second as in every mode with sound, and then by another five to 80,000.
- [The channel filter](stage:channel-filter) works at this lower rate. It passes half the width to each side and is closed 2 kHz further out. The next channel begins behind that.
- [The discriminator](stage:fm-discriminator) reads the frequency. A swing of 5 kHz gives the full height.
- [The resampler](stage:resampler) makes the 48,000 samples a second for the loudspeaker and takes away what lies above 3.5 kHz.

There is no stereo, no text and no de-emphasis. The scale is set for 5 kHz. A radio with half the swing therefore comes out half as loud, 6 dB below a ship.

And if nobody speaks? Then there is no carrier, the angle jumps about without rule, and the receiver roars. The run on pure noise gives twice the loudness of a voice with 2.5 kHz. Someone who listens to such a channel for an hour hears a few minutes of speech and a lot of noise. The squelch ends this. It listens above the voice. Without a carrier there is a lot of noise there, and a carrier quiets it, so the sound opens once this noise has fallen by as many decibels as you choose. The gain of the radio does not matter to it. In waveglass it stands at 4 dB from the start, and ten minutes of noise did not open it once. It stays open for a quarter of a second after the voice, so that a short fade does not cut a word. A voice is let through from about the strength where it begins to be understood. That was measured with synthetic voices in white noise. A hum or a neighbour's carrier may still open an empty channel. The reverse happens too: a steady carrier about 5 kHz beside a station can keep the sound closed, although you would understand the voice. Then open it by hand. If you listen for the very faintest calls, open the squelch and bear the noise. And the board of channels shows by its lights that somebody speaks, even while the sound is closed.

## How to listen well

- Set the band first. It brings the raster, the step and the names of the channels.
- For ships and other radios with a large swing set the width to 16 kHz.
- If the loud words are rough and the soft ones clear, the channel is too narrow or you are beside the middle. Look at the picture.
- If you hear pieces of a foreign voice, a neighbour is too strong. Go down to 8 or 6 kHz.
- If there is a crackle, move the antenna by the length of a hand before you try anything else.
- Use an antenna of the right length: 16 cm for 446 MHz, about half a metre for 145 and 156 MHz.
- If everything is off to the same side, your receiver is off. Then tune by the same amount each time.

What you may do with what you hear is not the same in every country. That one can receive a call does not mean that one may pass it on.

## An example in numbers

Somebody calls on channel 1 of PMR446, 446.00625 MHz, from 1 km away over fields.

- By equation [(6)](#eq-country) his half watt arrives with 107 dB below a milliwatt. Of what he sent, that is one part in 25 million million.
- The noise in 12 kHz with 8 dB on top is 125 dB below a milliwatt, so the call stands 18 dB over it.
- By equation [(5)](#eq-voice) his voice comes out 22 dB over the noise if he uses the full swing. It is well understood and hisses.
- In one place of ten it is 10 dB weaker. There it crackles.
- His radio may be 1.1 kHz off, which does no harm.
- On the next channel a radio stands 50 m from you. By the same formula it is 52 dB stronger. No width of the channel keeps that out completely, and as long as it speaks, the call is lost.

## In waveglass

The mode begins with a width of 12 kHz. You can set it from 4 to 16 in steps of 500 Hz. The step of tuning belongs to the band: 6.25 kHz for PMR446, 25 for ships.

**Settings** beside the receiver holds the rest: the squelch and how long it stays open after a voice, how far a carrier is followed, and whether the low tone is named. [A station you keep](feature:receiver-settings) comes back with all of them.

A test in the library algoglyph sends a tone with a swing of 2.5 kHz and checks that everything else stays at least 35 dB below it. A second one sets a transmitter 20 dB stronger into the next channel, 12.5 kHz away, and checks with a narrower filter that its voice stays at least 40 dB below the wanted one.

To try it without a radio, there is [an invented one](station:446-05625-mhz) on channel 5 of PMR446. It swings by 2.5 kHz and says a tone of 1 kHz.

## Limits

- waveglass does not lower the treble that the transmitter raised. A voice sounds a little thin and sharp, and more of the noise is left than there would have to be.
- The two tones of the first lab and the single one of the second are not a voice. Speech swings far only now and then, so the roughness comes and goes.
- The second lab gives all three the same carrier. If the largest power is the limit and not the mean, AM comes off worse by up to 6 dB.
- The formula of Egli is for the middle case over hills. In a single place it can be 10 dB more or less, and it does not know houses.
- Many networks have become digital. Such a call looks like narrow FM in the spectrum and sounds like an even rattle. waveglass does not decode it. Where a network sends by the phase, it can show [the points of the signal](feature:constellation), but not what is said.
- The hum of the low tone, if a radio sends one, is not filtered out.

## Conclusion

Narrow FM takes a tenth of the space of broadcasting and gives up its quiet in return. What remains is worth hardly more than AM in decibels, but it needs no strong amplifier, and it does not mind a fluttering strength. Because there is so little room, everything has to fit: the width to the swing, the receiver to the frequency, the antenna to the place. With 2.5 kHz the setting of waveglass is right from the start. With ships it has to be opened, with a strong neighbour closed. And if a voice cannot be understood, take a step to the side before you touch the settings.

## References

<!-- references:begin -->
1. <a id="ref-noble1962"></a>D. Noble: [The History of Land-Mobile Radio Communications](https://doi.org/10.1109/JRPROC.1962.288119). *Proceedings of the IRE* 50(5), 1405-1414, 1962.
2. <a id="ref-french1947"></a>N. R. French, J. C. Steinberg: [Factors Governing the Intelligibility of Speech Sounds](https://doi.org/10.1121/1.1916407). *The Journal of the Acoustical Society of America* 19(1), 90-119, 1947.
3. <a id="ref-carson1922"></a>J. R. Carson: [Notes on the Theory of Modulation](https://doi.org/10.1109/JRPROC.1922.219793). *Proceedings of the IRE* 10(1), 57-64, 1922.
4. <a id="ref-crosby1937"></a>M. G. Crosby: [Frequency Modulation Noise Characteristics](https://doi.org/10.1109/JRPROC.1937.229050). *Proceedings of the IRE* 25(4), 472-514, 1937.
5. <a id="ref-egli1957"></a>J. Egli: [Radio Propagation above 40 MC over Irregular Terrain](https://doi.org/10.1109/JRPROC.1957.278224). *Proceedings of the IRE* 45(10), 1383-1391, 1957.
6. <a id="ref-hata1980"></a>M. Hata: [Empirical formula for propagation loss in land mobile radio services](https://doi.org/10.1109/T-VT.1980.23859). *IEEE Transactions on Vehicular Technology* 29(3), 317-325, 1980.
7. <a id="ref-clarke1968"></a>R. H. Clarke: [A Statistical Theory of Mobile-Radio Reception](https://doi.org/10.1002/j.1538-7305.1968.tb00069.x). *Bell System Technical Journal* 47(6), 957-1000, 1968.
<!-- references:end -->
