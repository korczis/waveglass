# FM discriminator

## Abstract

An FM station keeps its strength and moves its frequency. The discriminator is the stage that reads this movement and so gets the sound back. In a program it is one line: how far has the number turned since the last sample? This article explains why that line is enough, how far the number may turn, and what the line does with the things that do not belong to the station: noise, a second station, and the station's own echo from a hill. Three labs go with it. In the first the number turns too far. In the second a station meets its echo. In the third noise is added until the sound begins to crackle.

**The question of this article:** how is a sound read from a frequency, and what can spoil the reading?

- If you want to know why a station crackles, read "Clicks" and try the lab under it.
- If your station sounds rough although it is strong, read "A station and its echo".
- If you write such a program yourself, begin with "One line of program" and read "The cheap way".

## The signal

A transmitter for FM sends a wave of constant height. Only its frequency changes, and it follows the sound: a loud place moves it far, a high tone moves it often. After [the NCO](stage:nco) and [the channel filter](stage:channel-filter) the station stands at zero, and what is left of it is a number that turns:

$$
x(t) = A\,e^{i\varphi(t)}, \qquad \varphi(t) = 2\pi\int_0^t f(u)\,du
$$
<a id="eq-turning"></a>

Here $A$ is the strength and $f$ the distance of the station from the middle of the channel at each moment. While $f$ is above zero the number turns one way, below zero the other way. If nobody speaks it stands still.

That a wave can have a frequency "at each moment" was not clear at all to the first who worked on this. A frequency was a count of waves in a second, so how could it be different within a thousandth of one? The idea was made exact by [van der Pol, 1930](#ref-vanderpol1930) and [Carson and Fry, 1937](#ref-carson1937). The frequency at a moment is the speed at which the angle grows. [Boashash, 1992](#ref-boashash1992) gathered what is known about it since, and also when it makes no sense: as soon as two stations are in the channel, there is one angle for both.

## One line of program

The speed of the angle is found from two neighbouring samples. Multiplying a number by the mirror image of the one before subtracts the angles, so what remains is the step between them:

$$
d_n = \frac{r}{2\pi}\arg\bigl(x_n\,\overline{x_{n-1}}\bigr)
$$
<a id="eq-step"></a>

The rate $r$ turns a step into hertz. Written with the two parts of each sample, $x = I + iQ$, it is four multiplications and one arc tangent:

$$
\theta_n = \operatorname{atan2}(q, p), \qquad q = Q_n I_{n-1} - I_n Q_{n-1}, \qquad p = I_n I_{n-1} + Q_n Q_{n-1}
$$
<a id="eq-parts"></a>

The strength $A$ stands in both parts and falls out of their ratio. A station that fades keeps its loudness, and a crackle from a lightning or a motor, which mostly changes the strength, does little harm. This was the reason for FM in the first place. The receivers with valves had to work for it. They first cut the wave to a constant height in a stage called a limiter. Then two tuned circuits, one of them the invention of [Foster and Seeley, 1937](#ref-foster1937), turned the frequency into a voltage. Their name for this part, the discriminator, has stayed.

The arc tangent is the costly part. [Volder, 1959](#ref-volder1959) showed how to get an angle with nothing but shifts and additions, and many radio chips still do it his way. A processor in a computer has enough speed for the plain function: for one station it is called 400,000 times a second.

## How far may it turn?

An angle has no memory of whole turns. A step of 190 degrees one way looks exactly like a step of 170 degrees the other way, and equation [(2)](#eq-step) always takes the shorter one. So the reading is right only while

$$
|f| < \frac{r}{2}
$$
<a id="eq-half"></a>

At 400 kS/s that is 200 kHz to each side. A broadcast station swings by 75 kHz, which is a step of 67 degrees, so there is a lot of room. It is needed when the station is not in the middle, because the distance and the swing add up.

<!-- lab:turn -->

## What tuning does to the reading

If the station stands beside the middle by $\Delta$, each step is larger by the same amount, and the reading is shifted as a whole:

$$
d_n = \Delta + f_n
$$
<a id="eq-shift"></a>

A constant makes no sound. This is why a station in FM sounds the same when you are a few kilohertz beside it, while with single-sideband voice each hertz can be heard. It is also a gift: the mean of the reading tells how far off the station is, and in which direction. A receiver can use it to follow a transmitter that drifts. For [narrow FM](mode:nfm) waveglass does: the channel moves after the carrier as far as you allow it, and only while somebody is heard. A broadcast station keeps its frequency, so there it is left out.

The room is still limited, but by another stage. Long before a step becomes half a turn, the swings on one side run into the edge of the channel filter, and what is cut off returns as distortion.

## What the step leaves out

The step does not give the frequency at one moment. It gives the mean over the time between two samples. For a slow movement that is the same. For a fast one a little is lost, and how much depends on the frequency $f_a$ of the tone:

$$
H(f_a) = \frac{\sin(\pi f_a/r)}{\pi f_a/r}
$$
<a id="eq-mean"></a>

At 15 kHz, the highest tone of the sound, this is 0.02 dB. At 53 kHz, where the stereo part ends, it is 0.25 dB, and at the 57 kHz of RDS 0.29. Nobody hears that. At a rate of 200 kS/s it would be a whole decibel at the end of the stereo part, and the two sides would no longer be parted as cleanly. The higher rate buys more than room for the swing.

## The cheap way

The arc tangent can be avoided. For small steps the angle and its sine are nearly equal, and the sine is just the part $q$ of equation [(3)](#eq-parts) divided by the strength:

$$
\sin\theta_n = \frac{Q_n I_{n-1} - I_n Q_{n-1}}{|x_n|\,|x_{n-1}|}
$$
<a id="eq-sine"></a>

Many small programs do it this way, and at a rate of several megahertz it is a good way. At 400 kS/s it is not. The full swing makes a step of 67 degrees, or 1.18 as an angle in radians, and its sine is only 0.92. Loud places are pressed together, and a pure tone at full swing gets a third harmonic of 6 %. That can be heard clearly. A program that sounds fine on a quiet voice and rough on loud music may well have this line in it.

## Noise on the angle

Noise adds a small random number to each sample. The part that lies along the station changes its strength and is ignored. The part that stands across it changes the angle. If the noise is even over the whole rate, and $C/N$ is how much stronger the station is, the reading is wrong by

$$
\sigma = \frac{r}{2\pi}\sqrt{\frac{N}{C}}
$$
<a id="eq-error"></a>

With the station 30 dB over the noise that is 2 kHz at each sample. Against a swing of 75 this seems a lot, and it would be a poor sound. But the errors of neighbouring samples are tied together. If one angle is read too large, the step to it is too long and the next step too short by the same amount. Slow movements hardly feel it, fast ones feel all of it, so the noise grows with the frequency:

$$
S(f) \propto f^2
$$
<a id="eq-square"></a>

The filter behind this stage keeps only what lies below 15 kHz, where there is little noise, and the sound comes out 60 dB above it, as [the principle](guide:principle) computes. [Armstrong, 1936](#ref-armstrong1936) built a station to show this to people who did not believe that a wider signal could be quieter.

The same law explains two things that follow later. The stereo part lies between 23 and 53 kHz, and equation [(9)](#eq-square) puts forty times as much noise there as under 15 kHz. So a weak station hisses in stereo first. And within the sound itself most of the noise is at the top, which is why [the de-emphasis](stage:de-emphasis) helps so much.

## Clicks

All this holds while the noise is small beside the station. If for a moment it is larger and points the other way, the sum goes around zero on the wrong side. The angle has then made a whole turn too many, and it never comes back. For the discriminator this is a short, violent movement of the frequency, and in the sound it is a click.

How often does it happen? Rice, whose earlier work on a sine in noise [Rice, 1948](#ref-rice1948) is the ground for it, gave a simple answer, which [Bar-David and Shamai, 1988](#ref-bardavid1988) later examined closely. For a silent station in a channel of the width $B$, the clicks in a second are

$$
\nu = \frac{B}{\sqrt{12}}\,\operatorname{erfc}\sqrt{\frac{C}{N}}
$$
<a id="eq-clicks"></a>

The function $\operatorname{erfc}$ falls extremely fast. For a channel of 220 kHz:

- With the station 12 dB over the noise, there is one click in a quarter of an hour.
- With 10 dB, one in two seconds.
- With 9 dB, four in a second.
- With 7 dB, a hundred in a second.
- With 5 dB, more than seven hundred. The clicks run together into a roar.

Between a station without a fault and one that is hard to follow lie three decibels. A hand near the antenna or a step to the window can change that much, and this is why moving the antenna a little often does wonders. While the station speaks, the clicks are even more frequent, since a swing towards the edge of the channel makes it easier for the noise to win.

If there is no station at all, the angle jumps without any rule, and the loudspeaker roars at full strength. The noise is not louder than before. There is just nothing left that would hold the angle.

<!-- lab:threshold -->

## Two stations at once

Let a second signal enter the channel, weaker by the factor $a$, and let $\psi$ be the angle between the two. The discriminator reads

$$
d = f_1 + (f_2 - f_1)\,\frac{a\,(a + \cos\psi)}{1 + 2a\cos\psi + a^2}
$$
<a id="eq-two"></a>

The fraction looks harmless, and it hides the most peculiar property of FM. While the angle $\psi$ goes once around, its mean is exactly zero for every $a$ below one. The weaker signal is gone from the mean, even if it is weaker by only a little. Receivers for FM therefore jump from one station to another when you drive between two cities, and do not mix them.

The mean is not everything, though. When the two point against each other, the fraction becomes

$$
-\frac{a}{1-a}
$$
<a id="eq-spike"></a>

For a second signal at half the strength this is one: the reading is off by the whole distance of the two frequencies. At nine tenths it is nine times the distance, for a very short time. The filter for the sound takes away most of such a spike, since it is short and the next swing goes the other way. Something remains, and the nearer the two are in strength, the more.

## A station and its echo

The second signal is often the same station, reflected by a hill or a large building. It comes later, by 3.3 millionths of a second for each kilometre of the longer way. Meanwhile the frequency of the direct wave has moved on, so the two differ, and equation [(11)](#eq-two) applies. [Corrington, 1945](#ref-corrington1945) worked out the distortion this makes, just when FM was about to spread into the valleys.

The lab shows both of its faces. An echo from far away is a matter of kilometres. An echo from near by is a matter of centimetres, because it decides whether the two waves arrive together or against each other, and the wave at 99.1 MHz is three metres long.

<!-- lab:echo -->

## What helps against an echo

- Move the antenna by half a metre, then by a metre. If the sound changes a lot, it was an echo.
- Use an antenna that hears mainly from one side, and turn it to the transmitter.
- Do not raise the gain. The echo grows with the station, and the ratio stays.
- Do not judge it by the level. In the spectrum such a station can look strong and healthy.

The stereo suffers first, as with noise. It is carried further from the middle, moves faster, and so the delay does more to it.

## An example in numbers

A station at 99.1 MHz sends a tone of 1 kHz at full swing.

- Its number turns by up to 67 degrees between two samples at 400 kS/s. That is a third of what would be too much.
- A reflection from a hill has a way longer by 3 km and comes 10 millionths of a second later. In this time the frequency moves by at most 4.7 kHz.
- If the echo is half as strong, the reading is off by up to 4 kHz, and the tone gets a distortion of 2.7 %.
- If the echo is only 1 dB weaker, the reading is off by 28 kHz at worst and the distortion is 7.3 %. The level falls by 25 dB in the worst moments, though the transmitter sends at constant strength.
- At 20 dB weaker, the distortion is half a per cent. An echo does no harm if it is weak enough.

## In waveglass

The stage is the function `process` of the discriminator in the library algoglyph. It keeps one thing between blocks, the last sample, so that the step from one block to the next is not lost. The reading is scaled so that the full swing gives one: 75 kHz for [broadcast](mode:wfm), and 5 kHz for [narrow FM](mode:nfm), where the samples come at 80 kS/s and the number may turn as fast as 40 kHz either way.

If the radio sends nothing, all samples are zero. The arc tangent of nothing is zero by agreement, so the sound is silent and not random.

What comes out is not yet the sound. For broadcast it holds the sound of both sides together, the pilot, the stereo part and RDS, one above the other. [The pilot loop](stage:pilot-pll), [RDS](stage:rds) and [the de-emphasis](stage:de-emphasis) each take their part of it.

## Limits

- The clicks of equation [(10)](#eq-clicks) hold for a silent station and for noise that fills the channel evenly. With speech there are more. The lab with noise measures them with a tone.
- The reading uses two samples and nothing else. Receivers that follow the angle with a loop, or that know how a click looks and take it out, hold on for a few decibels longer. waveglass does neither.
- The lab with the echo knows one reflection. In a city there are many, and they change as people and cars move.
- There is no repair of echoes in waveglass. Some car radios have one: it uses that the strength should be constant, and changes a filter until it is.
- The labs work with a tone. Music at full swing with stereo suffers more from an echo than the figures here say.

## Conclusion

The discriminator reads one thing, how far a number has turned, and forgets everything else. From this comes the good and the bad of FM. The strength does not matter, the noise is moved to where it is not heard, and the weaker of two stations disappears. But the reading has no doubt either. A step of more than half a turn, a moment in which the noise is larger, an echo nearly as strong as the station: each time it gives a definite answer, and a wrong one. All the stages before this one exist so that it does not happen.

## References

<!-- references:begin -->
1. <a id="ref-vanderpol1930"></a>B. van der Pol: [Frequency Modulation](https://doi.org/10.1109/JRPROC.1930.222124). *Proceedings of the IRE* 18(7), 1194-1205, 1930.
2. <a id="ref-carson1937"></a>J. R. Carson, T. C. Fry: [Variable Frequency Electric Circuit Theory with Application to the Theory of Frequency-Modulation](https://doi.org/10.1002/j.1538-7305.1937.tb00766.x). *Bell System Technical Journal* 16(4), 513-540, 1937.
3. <a id="ref-boashash1992"></a>B. Boashash: [Estimating and interpreting the instantaneous frequency of a signal. I. Fundamentals](https://doi.org/10.1109/5.135376). *Proceedings of the IEEE* 80(4), 520-538, 1992.
4. <a id="ref-foster1937"></a>D. E. Foster, S. W. Seeley: [Automatic Tuning, Simplified Circuits, and Design Practice](https://doi.org/10.1109/JRPROC.1937.228940). *Proceedings of the IRE* 25(3), 289-313, 1937.
5. <a id="ref-volder1959"></a>J. E. Volder: [The CORDIC trigonometric computing technique](https://doi.org/10.1109/TEC.1959.5222693). *IRE Transactions on Electronic Computers* EC-8(3), 330-334, 1959.
6. <a id="ref-armstrong1936"></a>E. H. Armstrong: [A Method of Reducing Disturbances in Radio Signaling by a System of Frequency Modulation](https://doi.org/10.1109/JRPROC.1936.227383). *Proceedings of the IRE* 24(5), 689-740, 1936.
7. <a id="ref-rice1948"></a>S. O. Rice: [Statistical Properties of a Sine Wave Plus Random Noise](https://doi.org/10.1002/j.1538-7305.1948.tb01334.x). *Bell System Technical Journal* 27(1), 109-157, 1948.
8. <a id="ref-bardavid1988"></a>I. Bar-David, S. Shamai: [On the Rice model of noise in FM receivers](https://doi.org/10.1109/18.21280). *IEEE Transactions on Information Theory* 34(6), 1406-1419, 1988.
9. <a id="ref-corrington1945"></a>M. S. Corrington: [Frequency-Modulation Distortion Caused by Multipath Transmission](https://doi.org/10.1109/JRPROC.1945.232568). *Proceedings of the IRE* 33(12), 878-891, 1945.
<!-- references:end -->
