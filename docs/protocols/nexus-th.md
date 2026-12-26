# Nexus-TH

## Abstract

A thermometer on the balcony tells the display in the kitchen how warm it is, about once a minute, and with each reading it says the same thing twelve times. This article follows one such reading. It shows how a temperature becomes 36 bits, why the gap and not the pulse carries them, and what a single wrong bit does to the number on the screen. Then it asks the question that such devices raise more than any other: what happens if there are thirty of them in one house, and none listens before it speaks? There is a formula for it, short enough to compute by hand. The last part measures how weak the signal may be and turns this into metres and walls. Three labs go with it.

**The question of this article:** how does a reading arrive although nobody confirms it, nobody waits for a turn, and nothing in it can be checked?

- If your thermometer is not shown, read "How strong a signal must be" and "How far does it reach?".
- If a value on the screen seems impossible, read "What one bit does".
- If you have many of these devices, read "Nobody waits for a turn".

## Who sends this, and why

Outdoor thermometers with a small display indoors are sold under dozens of names. Inside many of them speak the same way, and people who recorded the signals call it Nexus. There is no official description. What is known was read from the air, and the [record](file:protocols/nexus-th.rhai) names the source it follows. Such a sensor costs little and runs for a year or more from two small batteries. It can do so because it is nearly always asleep. It wakes, measures, says what it has measured, and sleeps again.

It cannot listen. A receiver would need more current than everything else in it. So it never learns if the display has heard it, and if another sensor is speaking just now. It can only say everything often enough. This is the opposite of a telephone, and it works surprisingly well as long as there are few of them.

In Europe these sensors send at 433.92 MHz, in the [433 MHz](band:433-mhz-ism) band, beside remotes such as [the EV1527](protocol:ev1527).

## The gap carries the bit

The sender can only be on or off. A pulse always lasts half a millisecond, and the length of the gap after it says what is meant:

$$
\text{zero} = (0.5,\; 1)\ \text{ms} \qquad \text{one} = (0.5,\; 2)\ \text{ms} \qquad \text{start} = (0.5,\; 4)\ \text{ms}
$$
<a id="eq-shapes"></a>

The first number is the pulse, the second the gap. This saves the battery: the sender is on for the same short time with each bit, whatever it means. A word is the start and 36 bits. If $k$ of them are ones, it lasts

$$
T = 4.5 + 1.5 \cdot 36 + k = 58.5 + k\ \text{ms}
$$
<a id="eq-word"></a>

So the length of a word depends on the weather. At 21.5 °C and 45 % there are 20 ones, and the word takes 78.5 ms.

Is that a good use of the time? [Shannon, 1948](#ref-shannon1948) treated signs of unequal length as the first example of his theory. The most that can be said with signs of 1.5 and 2.5 ms is $C$ bits in a millisecond, where

$$
2^{-1.5\,C} + 2^{-2.5\,C} = 1, \qquad C = 0.51
$$
<a id="eq-shannon"></a>

In the 74 ms of the 36 bits that would be 38 bits. The simple way reaches 36. Nobody who built this thermometer will have computed it, but there is almost nothing left to gain in this place.

The times are fixed. Unlike the chips of cheap remotes, this one has a clock that can be trusted, and the receiver need not measure it. It takes a length for right if it lies within 25 % of what the record says.

## What the bits say

The word has seven parts. The names are those of the record, and the lab further down shows them in colour.

- 8 bits are the number of the device. In some makes it is drawn anew when the battery is changed, in others it stays for ever.
- 1 bit says that the battery is good.
- 1 bit is always zero.
- 2 bits are the channel, which is set with a small switch. The air has 0 to 2, the switch says 1 to 3.
- 12 bits are the temperature in tenths of a degree.
- 4 bits are always one.
- 8 bits are the humidity in per cent.

A temperature can be below zero. For this the highest of the twelve bits counts negatively:

$$
t = \frac{1}{10}\left(-2^{11}\,b_{11} + \sum_{i=0}^{10} 2^i\,b_i\right)\ °\text{C}
$$
<a id="eq-temperature"></a>

So −1.2 degrees are the number −12, and this is written as 4096 − 12 = 4084, in bits 1111 1111 0100. The twelve bits reach from −204.8 to 204.7, more than any garden needs. The steps are a tenth of a degree. The sensor behind them is seldom that good. It is a grain of oxide whose resistance falls as it gets warmer, and turning the resistance into a temperature takes the formula of [Steinhart and Hart, 1968](#ref-steinhart1968) or a table made from it. A cheap one is right to about half a degree or a degree. The last digit shows changes well and the truth less well.

With both values one can compute the dew point, the temperature at which water begins to settle on a wall. For air that is not too dry [Lawrence, 2005](#ref-lawrence2005) gives a rule for the head: from 100 % down, each five per cent of humidity take one degree away. At 21.5 degrees and 60 % that makes about 13.5. If a corner of the room is colder than that, it gets wet.

## What one bit does

The air can turn a bit over: a gap is cut short by something, or two gaps become one. Of the 36 bits only five are guarded, the zero and the four ones, which must be what they always are. And the value must be possible: waveglass takes temperatures from −50 to 80 degrees and humidities up to 100 %. Everything else is believed as it stands.

How much does this keep out? If 36 bits were thrown at random, the share that passes would be

$$
\frac{1}{2^5} \cdot \frac{1301}{4096} \cdot \frac{101}{256} \approx \frac{1}{255}
$$
<a id="eq-random"></a>

One in 255 is not much of a guard, for a word with a single wrong bit is far from random. It is nearly right. In the lab you can turn each bit over and see what comes of it.

<!-- lab:nexusword -->

## Twelve times the same

What the word cannot do, the repetition must. waveglass shows a reading only when at least three words of a burst are equal in all 36 bits. A fault that happens by chance does not happen three times in the same place. If a bit is wrong with the chance $p$, three words are wrong in one and the same bit with $36\,p^3$ at most, and with one wrong bit in a hundred that is four in a hundred thousand.

Doing a thing three times and comparing is a classic of building sure things from unsure parts, and [Lyons and Vanderkulk, 1962](#ref-lyons1962) showed what it gains and where it stops: it helps only against faults that come independently. If something is wrong with the sensor itself, it says the wrong thing twelve times.

Three of twelve is a mild demand. Nine words may be lost. This is what makes these thermometers so robust, much more than the remotes that say everything only four times.

## Nobody waits for a turn

Now think of a large house. Each sensor speaks once a minute for almost a second. Each has a clock of its own, so the moments drift past each other. Now and then two speak at once, and what comes then is neither one nor the other.

This is an old problem with a good name. In 1970 the University of Hawaii joined its islands by radio, and the stations sent whenever they had something to say. [Abramson, 1970](#ref-abramson1970) computed what gets through. If the others begin $\lambda$ bursts a second, by chance, then a burst of length $L$ stays free of all of them with

$$
P_0 = e^{-2\lambda L}
$$
<a id="eq-aloha"></a>

The two is there because it is disturbed by those that began before it and still speak, and also by those that begin while it speaks. Abramson went on to show that the most that such a channel can carry is 18 % of its time. Beyond that more talking means less being understood.

But a thermometer needs only three of its twelve words. It may lose the beginning to one neighbour and the end to another. What counts is how much of it is left in the middle. The lost piece at the beginning and the one at the end are both as long as chance wants, and if together they are not longer than $m$, the burst is saved. Adding up all cases gives

$$
P = e^{-2\lambda L + \lambda m}\,(1 + \lambda m), \qquad m = L - 3T
$$
<a id="eq-spare"></a>

With $m = 0$ this is the formula of Abramson again. For 30 thermometers that send once a minute, $\lambda$ is 29 in 60 seconds, $L$ is 0.94 s and $m$ is 0.71 s. All twelve words get through in 40 % of the cases, three of them in 76 %. A reading then comes every 80 seconds instead of every 60, and nobody notices.

[Roberts, 1975](#ref-roberts1975) added what the formula leaves out. If one of two is much stronger, it is often understood all the same. And two that lie more than 75 kHz apart are followed separately by waveglass and do not disturb each other at all. The formula takes all as equally strong and on the same frequency.

<!-- lab:nexusair -->

## What the receiver does with two at once

The formula speaks of free words. Does the receiver really find them? This was tried with the steps of the receiver: two sensors somewhere within 9 kHz of each other, the second beginning while the first still speaks. The receiver takes both for one long burst. Each case was tried 24 times.

- With both equally strong, or the second 6 dB weaker, the first was read every time as long as at most three quarters of it were covered. Three free words were left then, just what the formula asks for.
- With nine tenths covered, one word was left. With equal strength neither of the two was read, and against the weaker one the first came through in one case of four.
- If at most four tenths were covered, both were read, whatever their strength. The long burst is cut after 1.25 s, and each part is read on its own.
- With the second 6 dB stronger, half of the first covered and more, it was no longer certain which of them would be read. With six tenths covered it was the first in 58 cases of a hundred and the second in the other 42.

So the formula and the receiver agree for equal strength. This is not a matter of course. Where two waves lie on each other they add up or cancel, and the height goes up and down with the difference of their frequencies. The two levels of the burst are then taken from a mixture. A much stronger neighbour moves the cut, and free words of the weaker one can then be lost too.

There is one more limit. Within one part of a burst waveglass reports only one word, the one that came most often. So even if three words of each are left, one of the two can be lost. A minute later, when both speak again, they have drifted a little, and the other one has its chance.

## How strong a signal must be

The same steps were used with noise alone: the example of the record, twelve words, read from the air as the receiver does it.

- With the pulses 9 dB over the noise behind the filter, 13 bursts of a hundred give a reading.
- With 10 dB it is 98, and from 11 dB on it is every one.
- At 10 dB only five or six of the twelve words are whole on average. At 12 dB it is more than eleven.

That is about two decibels better than the remotes. There the clock has to be taken from the message itself, and one splinter of noise makes it wrong for all words at once. Here the clock is known. A splinter spoils the word it falls into and no other, and three of twelve are found even when most are lost. For once repeating helps against noise as well. The list of devices on the page shows how far the pulses of each sensor stand over the gaps. The number there is about 1 dB larger than the one used here, because the noise in a gap has a mean height too. A sensor that shows 12 dB or less will soon be missed.

## How far does it reach?

The strength behind the filter can be turned into power. The filter lets through 34.4 kHz of noise, which is 45.4 dB more than one hertz. So a signal of 10 dB over it is 55.4 dB over the noise in one hertz. The noise of heat in one hertz is −174 dBm. A real receiver and the noise of the surroundings add $F$ to it, and [Friis, 1944](#ref-friis1944) made this one number the measure of a receiver. The weakest signal that is still read is then

$$
P_{\min} = -174 + F + 55.4\ \text{dBm}
$$
<a id="eq-least"></a>

What arrives of the power $P_s$ at a distance of $d$ metres was given by [Friis, 1946](#ref-friis1946) for free space. Houses and gardens take more, and it is usual to describe that with an exponent $n$ larger than 2 and a loss $W$ for the walls:

$$
P = P_s - 25.2 - 10\,n \log_{10} d - W
$$
<a id="eq-loss"></a>

The 25.2 dB are the loss over the first metre at 433.92 MHz. In free space, with one milliwatt and a good receiver, the sensor would be heard at more than twenty kilometres. With walls of 20 dB, an exponent of 2.8 and the noise of a town it is about a hundred metres. The lab shows both.

<!-- lab:nexusrange -->

## A worked example

The example of the record is an invented device: number 90, battery good, channel 2, −1.2 °C, 63 %.

- As bits it is 0101 1010 1001 1111 1111 0100 1111 0011 1111, and in short 5a9ff4f3f.
- There are 25 ones. By equation [(2)](#eq-word) the word lasts 83.5 ms and the twelve of them one second. A burst is followed for 1.25 s at most, so it fits. The longest one possible, with values that a room can have, does so too.
- The sender is on for $12 \cdot 37$ pulses of half a millisecond, which is 0.22 s in a minute, 0.4 % of the time.
- 25 ms after the last pulse the burst is over and the reading appears, a good second after the sensor began.
- If the bit after the four ones were read as a one, the humidity would be 191 % and the word would be refused. If it were the last bit, the humidity would be 62 %, and only the other words could object.

## Where this lives in waveglass

The record [`protocols/nexus-th.rhai`](file:protocols/nexus-th.rhai) has the three shapes, the number of words and the seven fields. The ranges of temperature and humidity are in [`server/kinds.json`](file:server/kinds.json), so that they hold for every thermometer that will ever be added. The burst receiver is described with [the EV1527](protocol:ev1527), and the page of [device protocols](feature:device-protocols) tells what else is read.

A device appears in the list with a number of its own, 1 for the first one heard, and with its trend. The number it sends itself is not shown. A neighbour's thermometer is heard as well as yours, and it is nobody's business to name it.

## Limits

- There is no official description. Makers may use the same shapes and mean something else with the bits. The battery and the channel are the parts that differ most.
- The formula for many sensors takes their moments as independent. Two whose clocks run almost alike can disturb each other for an hour.
- The simulation of two at once had 24 tries for each case and three ratios of strength. It is no measurement of a full house.
- The exponent and the loss in walls are guesses for your house. The formula says how they work together and not how large they are.
- A thermometer in the sun shows the sun. No protocol helps against that.

## Conclusion

A sensor that cannot listen gets its message through by saying it far too often. Twelve words where three are enough carry it through noise, through a neighbour and through a lost beginning, and the same three words take the place of the check that the message does not have. The system fails slowly when there are too many, and it fails for all of them together. Until then it needs no agreement, no base station and hardly any current. For a number that may be a minute old there is little to improve.

## References

<!-- references:begin -->
1. <a id="ref-shannon1948"></a>C. E. Shannon: [A Mathematical Theory of Communication](https://doi.org/10.1002/j.1538-7305.1948.tb01338.x). *Bell System Technical Journal* 27(3), 379-423, 1948.
2. <a id="ref-steinhart1968"></a>J. S. Steinhart, S. R. Hart: [Calibration curves for thermistors](https://doi.org/10.1016/0011-7471(68)90057-0). *Deep Sea Research and Oceanographic Abstracts* 15(4), 497-503, 1968.
3. <a id="ref-lawrence2005"></a>M. G. Lawrence: [The Relationship between Relative Humidity and the Dewpoint Temperature in Moist Air: A Simple Conversion and Applications](https://doi.org/10.1175/BAMS-86-2-225). *Bulletin of the American Meteorological Society* 86(2), 225-234, 2005.
4. <a id="ref-lyons1962"></a>R. E. Lyons, W. Vanderkulk: [The Use of Triple-Modular Redundancy to Improve Computer Reliability](https://doi.org/10.1147/rd.62.0200). *IBM Journal of Research and Development* 6(2), 200-209, 1962.
5. <a id="ref-abramson1970"></a>N. Abramson: [The ALOHA System](https://doi.org/10.1145/1478462.1478502). *Proceedings of the AFIPS Fall Joint Computer Conference* 281, 1970.
6. <a id="ref-roberts1975"></a>L. G. Roberts: [ALOHA packet system with and without slots and capture](https://doi.org/10.1145/1024916.1024920). *ACM SIGCOMM Computer Communication Review* 5(2), 28-42, 1975.
7. <a id="ref-friis1944"></a>H. T. Friis: [Noise Figures of Radio Receivers](https://doi.org/10.1109/JRPROC.1944.232049). *Proceedings of the IRE* 32(7), 419-422, 1944.
8. <a id="ref-friis1946"></a>H. T. Friis: [A Note on a Simple Transmission Formula](https://doi.org/10.1109/JRPROC.1946.234568). *Proceedings of the IRE* 34(5), 254-256, 1946.
<!-- references:end -->
