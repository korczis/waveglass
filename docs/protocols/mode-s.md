# Mode S

## Abstract

An airliner says several times a second who it is, how high it flies, how fast and where. It says this in the clear, to nobody in particular, and with a small antenna on the balcony you can hear it from hundreds of kilometres away. This article takes such a message apart. It shows how a bit is sent in a millionth of a second, how a radio reads it with only two samples for each bit, how 24 further bits find an error and mend it, and why an aircraft gives its place in two halves of which neither is enough. It also says what the message does not have: a proof of who sent it. Three labs go with it. In them you move the samples, break the message and place the aircraft.

**The question of this article:** how does a message of 112 bits get from an aircraft to the map, and how far may the map be trusted?

- If you see fewer aircraft than you expect, read "How strong a signal must be" and "How far one can hear".
- If an aircraft appears without a place, read "A place in two halves".
- If you want to know what the data proves, read "Anyone could say it".

## Who sends this, and why

Radar on the ground sees that something flies there, and not who it is. So aircraft carry a transponder, a transmitter that answers when it is asked. Mode S is the kind in which each aircraft has an address of its own and can be asked alone. The S stands for selective. The address has 24 bits, and it is given to the aircraft for as long as it is registered.

Later somebody had a simple thought. An airliner knows from its satellite receiver where it is, far better than any radar does. Why wait to be asked? So the transponder now also speaks by itself. This is called ADS-B, and the messages are called squitters. The place is sent twice a second, the speed twice as well, and the name of the flight every five seconds. Controllers use them, other aircraft use them, and so do thousands of people with a small receiver. [Schäfer et al., 2014](#ref-schafer2014) joined such receivers to a network for research, and much of what is known about the real traffic on this channel comes from there.

All of them share one frequency, 1090 MHz. The band has a [page of its own](band:ads-b), and what its panels show is told in [the guide to the bands](guide:bands).

## A bit in a millionth of a second

The transmitter is on or off, and one unit is half a microsecond. A bit takes two of them, and it always has exactly one pulse. If the pulse is in the first half it is a one, in the second half a zero:

$$
s_1(t) = \begin{cases} 1 & 0 \le t < \tfrac12\ \mu\text{s} \\ 0 & \text{otherwise} \end{cases} \qquad s_0(t) = s_1\left(t - \tfrac12\ \mu\text{s}\right)
$$
<a id="eq-bits"></a>

It is not length that carries the bit here, as with [remotes](protocol:ev1527) and [thermometers](protocol:nexus-th), but place. This has a great advantage. A receiver need not know how strong the aircraft is. It compares the two halves, and the stronger one wins. An aircraft overhead and one at the horizon are read by the same rule, although one is a million times as strong as the other.

A message begins with four pulses at 0, 1, 3.5 and 4.5 microseconds. Then nothing comes until 8 microseconds are over. After that follow 112 bits:

$$
T = 8 + 112 \cdot 1 = 120\ \mu\text{s}
$$
<a id="eq-frame"></a>

The four pulses cannot be mistaken for bits, because no row of bits has pulses at these distances with nothing between them. They tell the receiver three things at once: that a message begins, when exactly, and how high a pulse of this aircraft is.

## Finding the beginning

waveglass takes the height of the wave, averaged over a quarter of a microsecond, and tries every place. At the four places of the pulses it must be higher than at the twelve places between them, by a factor of 1.8 on average, and the weakest of the four must still stand over the mean of the rest. In pure noise that happens by chance several thousand times a second. This does no harm. The next steps throw all of them away.

If a place looks good, the shape of the four pulses is laid over it more finely. An aircraft does not care for the clock of your radio, so its message begins somewhere between two samples. The receiver tries shifts of a fraction of a sample, takes the four that fit best, and reads the message with each until one is right.

## Two samples for a bit

A cheap radio gives two to three million samples a second. That is two for each bit, one for each half. If the message begins just with a sample, this is enough. If it begins half a sample later, each sample holds half of one half and half of the next. Within a bit the two samples are then equal, whatever the bit says, and comparing the halves gives nothing at all.

But the information is not gone. It has moved to the neighbours. A one followed by a zero has a longer gap between its pulses than a zero followed by a one, whose pulses touch. So the samples must be read together. If $y_i$ are the samples, and $x_i(b)$ what they would be for the bits $b$ without noise, one looks for the bits with the smallest distance:

$$
\hat b = \arg\min_{b} \sum_i \bigl(y_i - x_i(b)\bigr)^2
$$
<a id="eq-nearest"></a>

There are $2^{112}$ rows of bits, so nobody can try them all. But a sample is touched by two neighbouring bits at most. So it is enough to keep, for each bit, the best way that ends in a one and the best way that ends in a zero, and to forget all others. After 112 steps the better of the two is the answer, and it is the best of all rows. [Viterbi, 1967](#ref-viterbi1967) found this for codes, and [Forney, 1973](#ref-forney1973) showed that it is the shortest way through a net and fits every case where the past reaches only a little way into the present. This is such a case, with a memory of a single bit.

The same steps say for each bit how sure it is: by how much the best row with this bit turned over would be worse. This will be needed at once.

<!-- lab:modeswave -->

## 24 bits against errors

Of the 112 bits the last 24 are computed from the 88 before them. The message is taken as a long row of coefficients and divided by

$$
\begin{aligned} g(x) = {} & x^{24} + x^{23} + \dots + x^{12} \\ & + x^{10} + x^3 + 1 \end{aligned}
$$
<a id="eq-divisor"></a>

where one and one make zero. All powers from 12 to 24 are in it. The 24 bits are chosen so that the division comes out even. [Peterson and Brown, 1961](#ref-peterson1961) explained what such a check finds and how little hardware it takes, and the divisor comes from a search by [Kasami and Matoba, 1964](#ref-kasami1964) for those that mend short rows of errors. The same kind of check, with other numbers, guards [the text of radio stations](stage:rds).

If bits were turned over on the way, the remainder depends on their places alone:

$$
r = \sum_{i\,\in\,\text{errors}} x^{\,111-i} \bmod g(x)
$$
<a id="eq-rest"></a>

For a single wrong bit there are 112 possible remainders, and all are different. So the remainder tells which bit it was. For two wrong bits there are 6216, all different too, and none of them is the same as one of the 112. With this one could mend two errors.

waveglass mends only one, and only under two conditions. It must have come from the kind of message that aircraft send unasked. And the bit must be among the six most doubtful ones, as the last section measured them. Why so careful? Because a remainder that can be mended is also found in noise. If $M$ remainders are taken for something known, a row of 112 random bits passes with

$$
P = \frac{M}{2^{24}}
$$
<a id="eq-believed"></a>

With no mending that is one in 17 million, with one bit one in 148,000, and with two one in 2651. As noise looks like a beginning thousands of times a second, the last would put aircraft on the map again and again that nobody ever sent. The condition on the doubtful bits takes off most of what is left. The library listened to two minutes of pure noise at 8 million samples a second: 647,214 places looked like a beginning, and not one message came of them.

<!-- lab:modesparity -->

## What a message says

The first five bits say what kind it is. waveglass reads the kinds 11, 17 and 18. Then come the address with 24 bits and 56 bits of content. The first five of these say what the content is:

- The name of the flight, eight letters of six bits each, and the class of the aircraft.
- The height and the place. The height comes from the pressure of the air, in steps of 25 feet, and has nothing to do with the satellites. The place is explained below.
- The speed to the east and to the north, from which speed and direction are computed, and how fast it climbs.

No message says everything. waveglass keeps a line for each address and puts in what arrives. This is why an aircraft often appears first with a height and a little later with its name. If nothing is heard of it for a minute, its old values are thrown away. Kind 11 is short, 56 bits, and is mostly an answer to a radar. It carries the address and nothing else. [Sun et al., 2020](#ref-sun2020) describe a free decoder made for research, and the first of them also wrote the open book that the record names as its source.

waveglass shows the name of the flight and the place, because they are sent to be read. It does not show the address of 24 bits.

## A place in two halves

A place on the Earth to within five metres takes about 23 bits for the latitude and 23 for the longitude. The message has only 17 for each. So the aircraft leaves out what everybody nearby knows anyhow. The Earth is cut into zones of 6 degrees, and the aircraft says only where in its zone it is:

$$
Y = \left\lfloor 2^{17}\,\frac{\varphi \bmod D}{D} + \tfrac12 \right\rfloor, \qquad D = 6^\circ
$$
<a id="eq-zone"></a>

A step is then 6 degrees divided by 131,072, which is 5.1 metres. But which zone is it? Every second message uses zones that are a little wider, 59 around the Earth instead of 60. The first kind is called even, the second odd. Each of them allows 60 or 59 latitudes, and only one latitude is in both lists. With $y_0$ and $y_1$ for the two fractions, its number is

$$
j = \left\lfloor 59\,y_0 - 60\,y_1 + \tfrac12 \right\rfloor
$$
<a id="eq-index"></a>

It is an old trick with new clothes. If you know what is left of a number after dividing by 59 and what is left after dividing by 60, you know the number up to 3540, since the two have no common divisor. [Garner, 1959](#ref-garner1959) proposed to build computers that count in this way.

For the longitude the same is done along the circle of latitude. As these circles get smaller to the north, fewer zones are used there: 59 at the equator, 38 or so at Prague, and one at the pole. With this the zones stay about equally wide everywhere.

The trick needs two messages, and between them the aircraft has flown on. If it has crossed into another zone meanwhile, the two do not belong together. waveglass therefore takes only pairs that are at most ten seconds apart. If the two latitudes lie in rings with a different number of zones, it takes none and waits for the next. This is why an aircraft sometimes has a height and a speed, but no place yet.

<!-- lab:modesplace -->

## How strong a signal must be

The library measures its receiver with a thousand simulated messages of three kinds at each strength. Each begins at a chance fraction of a sample and lies up to 1 MHz beside its frequency, and noise is added. The strength is given over the noise in a band of 2 MHz, so that the rates can be compared.

- With 2 million samples a second, 26 messages of a hundred are read at 10 dB, 51 at 12 dB, 77 at 14 dB and 92 at 16 dB.
- With 2.4 million it is 32 at 10.8 dB, 86 at 12.8 dB and 96 at 14.8 dB.
- With 8 million it is 58 at 10 dB, 99 at 12 dB and every one at 14 dB.

Two things stand out. More samples help, and by more than noise alone explains. The reason is the place between the samples: with eight million a second it no longer matters. And the edge is not as sharp as with remotes, because every message stands for itself. If one in four gets through, the aircraft is still on the map, for it speaks four times a second.

The view of the band therefore sets 8 million samples a second and puts the middle of the radio two megahertz beside 1090, away from the spike that every radio has in the middle of its span.

## How far one can hear

A transponder sends some hundred watts. For 250 W, or 54 dBm, the loss on the way in free space is the formula of [Friis, 1946](#ref-friis1946):

$$
P = 54 - 33.2 - 20\,\log_{10} d\ \text{dBm}
$$
<a id="eq-loss"></a>

with $d$ in metres and 33.2 dB for the first of them. At 300 km that leaves −89 dBm. Noise in 2 MHz is −111 dBm by heat alone, and about −105 with a good receiver. So the signal stands 16 dB over it, and with 8 million samples a second nearly everything is read. At 425 km it would still be 13 dB.

But there the Earth is in the way. From an antenna at 10 metres an aircraft at 10 kilometres is seen up to about 425 km, as computed in [the guide to the bands](guide:bands). So it is not the power that ends the view. It is the horizon, and before it the house across the street. A cable of poor quality takes several decibels at this frequency, and an antenna behind glass with a metal coating may take twenty. If you hear only aircraft within 50 km, look there.

## When too many speak

No aircraft waits for another. With $N$ in reach, each sending about 4.2 of these messages a second, one of them stays free of all the others with

$$
P_0 = e^{-2 \cdot 4.2\,N\,T}
$$
<a id="eq-free"></a>

which is 90 % for a hundred aircraft and $T$ = 120 µs. The answers to radars use the same frequency and come on top. [Strohmeier et al., 2014](#ref-strohmeier2014) looked at how the system does on the real, crowded channel, and lost messages are among their first concerns. A message that is covered by a weaker one is often read all the same. A lost one hurts little, since the next comes soon. But it is no accident that nothing more is put on this channel.

## Anyone could say it

The parity says that a message arrived as it was sent. It does not say that an aircraft sent it. There is no signature, no secret and no mark of who speaks. When the format was designed, hardly anybody could build a transmitter for it, and that seemed to be enough.

[Schäfer et al., 2013](#ref-schafer2013) tested in a laboratory what this means, and [Strohmeier et al., 2015](#ref-strohmeier2015) gathered what has been written about it, on both sides: which false messages are possible, and what could be done. A signature would be the clean answer. But it needs more bits than a whole message has, keys for all aircraft of the world, and a channel that is not full already. So the proposals that could be used soon take another way. They check if a message can be true. If several receivers note the exact time, the differences must fit the place that is claimed. The strength and the shift of the frequency must fit the distance and the speed. An aircraft must not jump. Radar is still there, too.

For you this means: the map shows what was said. In nearly all cases that is what is there. waveglass has one receiver and cannot check it, and nothing on the page should ever be used to steer by.

## A worked example

One of the invented aircraft of the record sends 8df0000158b9821112f40ec44d0f.

- The first byte is 8d, in bits 10001 101. The first five make 17: a message of the aircraft's own accord.
- f00001 is the address. It lies in a range that belongs to no country.
- 58 begins with 01011, which is 11: a height and a place.
- The next twelve bits are b98. Without the bit that gives the size of the steps they make 1480, and $1480 \cdot 25 - 1000$ = 36,000 feet.
- What follows is one half of a place. The other half is in the message 8df0000158b98590c91f01046182. Together they give 45.1 degrees north and 30.2 west, over the Atlantic.
- The last six digits are the parity. If you divide all 112 bits, nothing is left.

If a single bit of it were wrong, its remainder would name it. If it were among the most doubtful, it would be turned back, and you would never know.

## Where this lives in waveglass

Finding and reading the bits is done by the library algoglyph in the module `mode_s`, and the meaning of the bits by its module `squitter`. The record [`protocols/mode-s.rhai`](file:protocols/mode-s.rhai) is short, since the timing is the standard's: it names the fields and gives twelve messages as an example. The build sends them through the receiver of the page and compares. What was heard of each aircraft is put together in [`native/devices.rs`](file:native/devices.rs) and shown by the panels of [the band](band:ads-b): the Sky tab draws the aircraft around their own middle, and the Map tab puts them on a real map. The ground of that map comes over the internet, the aircraft do not. The feature is described under [device protocols](feature:device-protocols).

## Limits

- Not read are places on the ground, the older code for heights in steps of 100 feet, and the answers in which the address is hidden in the parity. Military and small aircraft are often missing for such reasons.
- The messages were simulated with even noise. On the real channel other messages are the larger trouble, and near an airport more is lost than the table says.
- The first lab takes the beginning of the message as known. The receiver has to find it, and below about 10 dB it sometimes does not.
- The labs work with one invented message each. For another one the places of the errors differ, and not the rules.
- waveglass keeps the 64 devices heard last. Under a very busy sky the oldest are dropped.

## Conclusion

Each part of the message has one clear thought. The place of a pulse carries the bit, so strength does not matter. Two bits share a sample, so they are read together. The parity finds the errors and mends the simplest. The place is cut in two, because one half is known to everybody nearby. All this was made for a channel with few speakers and honest ones. The first has already changed, and the second is what the map takes on trust.

## References

<!-- references:begin -->
1. <a id="ref-schafer2014"></a>M. Schäfer, M. Strohmeier, V. Lenders, I. Martinovic, M. Wilhelm: [Bringing up OpenSky: A large-scale ADS-B sensor network for research](https://doi.org/10.1109/IPSN.2014.6846743). *Proceedings of the 13th International Symposium on Information Processing in Sensor Networks* 83-94, 2014.
2. <a id="ref-viterbi1967"></a>A. Viterbi: [Error bounds for convolutional codes and an asymptotically optimum decoding algorithm](https://doi.org/10.1109/TIT.1967.1054010). *IEEE Transactions on Information Theory* 13(2), 260-269, 1967.
3. <a id="ref-forney1973"></a>G. D. Forney: [The viterbi algorithm](https://doi.org/10.1109/PROC.1973.9030). *Proceedings of the IEEE* 61(3), 268-278, 1973.
4. <a id="ref-peterson1961"></a>W. Peterson, D. Brown: [Cyclic Codes for Error Detection](https://doi.org/10.1109/JRPROC.1961.287814). *Proceedings of the IRE* 49(1), 228-235, 1961.
5. <a id="ref-kasami1964"></a>T. Kasami, S. Matoba: [Some efficient shortened cyclic codes for burst-error correction](https://doi.org/10.1109/TIT.1964.1053665). *IEEE Transactions on Information Theory* 10(3), 252-253, 1964.
6. <a id="ref-sun2020"></a>J. Sun, H. Vu, J. Ellerbroek, J. M. Hoekstra: [pyModeS: Decoding Mode-S Surveillance Data for Open Air Transportation Research](https://doi.org/10.1109/TITS.2019.2914770). *IEEE Transactions on Intelligent Transportation Systems* 21(7), 2777-2786, 2020.
7. <a id="ref-garner1959"></a>H. L. Garner: [The Residue Number System](https://doi.org/10.1109/TEC.1959.5219515). *IEEE Transactions on Electronic Computers* EC-8(2), 140-147, 1959.
8. <a id="ref-friis1946"></a>H. T. Friis: [A Note on a Simple Transmission Formula](https://doi.org/10.1109/JRPROC.1946.234568). *Proceedings of the IRE* 34(5), 254-256, 1946.
9. <a id="ref-strohmeier2014"></a>M. Strohmeier, M. Schafer, V. Lenders, I. Martinovic: [Realities and challenges of nextgen air traffic management: the case of ADS-B](https://doi.org/10.1109/MCOM.2014.6815901). *IEEE Communications Magazine* 52(5), 111-118, 2014.
10. <a id="ref-schafer2013"></a>M. Schäfer, V. Lenders, I. Martinovic: [Experimental Analysis of Attacks on Next Generation Air Traffic Communication](https://doi.org/10.1007/978-3-642-38980-1_16). *Applied Cryptography and Network Security* 253-271, 2013.
11. <a id="ref-strohmeier2015"></a>M. Strohmeier, V. Lenders, I. Martinovic: [On the Security of the Automatic Dependent Surveillance-Broadcast Protocol](https://doi.org/10.1109/COMST.2014.2365951). *IEEE Communications Surveys & Tutorials* 17(2), 1066-1087, 2015.
<!-- references:end -->
