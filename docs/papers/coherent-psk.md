---
title: Coherent phase keying
description: One circle with two, four or eight places for BPSK, QPSK, 4-QAM and 8-PSK, what a bit costs on each, and why a receiver never knows which way is up.
members: mode:bpsk, mode:qpsk, mode:qam-4, mode:psk-8
---
## Abstract

Four of the modes of waveglass put their message into the angle of the carrier and nothing else. They differ in how many angles there are: two, four, or eight. This paper treats them together, since one picture explains them all: a circle cut into equal sectors, with a place in the middle of each. The size of the sector decides how strong the signal has to be and how exactly the receiver must know the phase. The names of the places decide what a mistake costs. And the symmetry of the circle leaves a question that no receiver can answer from the points alone. Each of the four modes then has a section of its own. Two labs go with it. In the first you take room from a sector. In the second you read the message some places further round and count the wrong bits.

**The question of this paper:** what does it cost to put one, two or three bits into an angle, and what remains unknown when every point stands where it should?

- If you want to receive one of the modes, go to its section, and from there to its page, where you can turn the carrier of a real message.
- If the points are sharp and the message is wrong, read "The turn nobody sees".
- How the receiver finds the points is told in the article on [the symbol receiver](stage:symbols). It is taken for granted here.

## One circle

The symbol is a point of length one. With $M$ places it carries $\log_2 M$ bits:

$$
a = e^{\,j\left(\theta_1 + 2\pi i/M\right)}, \qquad i = 0, 1, \dots, M-1
$$
<a id="eq-circle"></a>

The angle $\theta_1$ of the first place is a matter of drawing. Two modes that differ only in it are the same on the air, because the receiver does not know the angle of the carrier anyway.

"Coherent" means that the receiver has a carrier of its own that turns with the sender's, and compares each point with it. The other way needs no such carrier: each point is compared with the one before it. This is open to modes whose message stands in the steps, such as [DBPSK](mode:dbpsk), [DQPSK](mode:dqpsk) and [D8PSK](mode:d8psk). They can be read with a carrier as well, and the steps are then taken after the decision. They are not treated here.

All places have the same strength. This is why satellites and other senders with a small amplifier like these modes: the amplifier can be driven hard, and what it does to the strength matters little. It is not quite true for the way from one place to the next. There the pulses overlap, and the strength sinks, down to zero if the way leads through the middle.

## What noise does

Noise pushes the point aside. The receiver takes the nearest place, so the symbol is wrong when the point has left its sector. [Arthurs and Dym, 1962](#ref-arthurs1962) laid out how to see it so, as distances on a plane. From the point to the edge of its sector it is $\sqrt{E_s}\sin(\pi/M)$, and there are two edges:

$$
P_s \approx 2\,Q\!\left(\sqrt{\frac{2E_s}{N_0}}\,\sin\frac{\pi}{M}\right), \qquad Q(x) = \frac{1}{\sqrt{2\pi}}\int_x^\infty e^{-u^2/2}\,du
$$
<a id="eq-symbol"></a>

$E_s$ is the energy of a symbol, $N_0$ the noise in one hertz. [Cahn, 1959](#ref-cahn1959) computed how such systems perform when they were new. For two places there is only one edge. The factor of two falls away, and the formula is then exact. For larger $M$ it counts twice what lies beyond both edges, so it gives a little too much. Such a sum is called a union bound. The stronger the signal, the closer it comes. [Craig, 1991](#ref-craig1991) found a form that is exact and still one simple integral, and the first lab uses it.

What a listener wants to know is the price of a bit. A symbol with more bits may take more energy, so the energy is divided among them. For BPSK and QPSK the result is the same:

$$
P_b = Q\!\left(\sqrt{\frac{2E_b}{N_0}}\right)
$$
<a id="eq-bit"></a>

This is the pleasant surprise of the subject. QPSK carries twice as much in the same width, and a bit costs no more. The reason is that its two bits lie on two axes at a right angle, and the noise on one axis does not touch the other.

With eight places this is over. One bit in 100,000 is wrong when a bit has 9.6 dB over the noise with BPSK and QPSK. With 8-PSK it takes 13.0 dB. The third bit costs 3.4 dB on every bit, a little more than twice the power. This compares them at the same number of bits a second. If the number of symbols stays the same, and with it the width, a sender that goes from QPSK to 8-PSK needs 5.2 dB more, since each symbol then carries three bits and not two.

## How exact the phase must be

The edges are fixed to the receiver's carrier. If that is wrong by the angle $\varepsilon$, one edge comes nearer and the other goes away:

$$
P_s(\varepsilon) \approx Q\!\left(\sqrt{\tfrac{2E_s}{N_0}}\,\sin\!\left(\tfrac{\pi}{M} - \varepsilon\right)\right) + Q\!\left(\sqrt{\tfrac{2E_s}{N_0}}\,\sin\!\left(\tfrac{\pi}{M} + \varepsilon\right)\right)
$$
<a id="eq-wrong"></a>

The nearer edge decides. This again is a union bound, for more than two places. For BPSK both edges are one line, and the value is exactly $Q\left(\sqrt{2E_s/N_0}\,\cos\varepsilon\right)$. The following table says how much stronger the signal must be to make up for a wrong phase, so that again one symbol in a million is wrong:

| Phase wrong by | BPSK | QPSK | 8-PSK |
|---|---|---|---|
| 3° | 0.0 dB | 0.3 dB | 0.9 dB |
| 5° | 0.0 dB | 0.6 dB | 1.8 dB |
| 10° | 0.1 dB | 1.6 dB | 4.7 dB |

BPSK hardly notices. 8-PSK loses at 5 degrees what a listener would have to win back with a better antenna.

<!-- lab:sector -->

## Where the phase error comes from

The phase is wrong for two reasons. The first is noise in the loop that follows the carrier. If the loop has the width $b$, as a share of the symbol rate, its phase trembles by

$$
\sigma = \sqrt{b\,\frac{N_0}{E_s}}
$$
<a id="eq-shake"></a>

in radians. With the 10 ‰ waveglass begins with, and a symbol 10 dB over the noise, it is 1.8 degrees. That is nothing for QPSK. The second reason is a carrier that does not stand still: a cheap crystal that warms up, or a car that drives by. A narrow loop comes too late for it. [Lindsey, 1966](#ref-lindsey1966) worked out what a trembling reference costs. If the loop does not become calmer as the signal grows stronger, more power no longer helps from some point on, because the errors that are left come from the loop.

## What the places are called

The bits have to be given to the places somehow, and it matters how. Noise almost always carries a point into the sector next door. So neighbours should have names that differ in one bit only. This order is called a Gray code, and all four modes have it. Then a wrong symbol costs one bit of its $\log_2 M$:

$$
P_b \approx \frac{P_s}{\log_2 M}
$$
<a id="eq-gray"></a>

[Lee, 1986](#ref-lee1986) computed the value with the rare mistakes that go further. [Lassing et al., 2003](#ref-lassing2003) showed that his result is wrong from sixteen places on, since there not every symbol has the same share of wrong bits, and gave the exact one. [Agrell et al., 2004](#ref-agrell2004) proved that among all Gray codes the usual one, made by reflection, is the best when the signal is strong. If you numbered eight places simply in their order, a mistake would cost 1.75 bits on average.

These are the names waveglass has in its profiles, by the angle at which it draws the place:

| Angle | BPSK | QPSK | 4-QAM | 8-PSK |
|---|---|---|---|---|
| 0° | 0 | | | 000 |
| 45° | | 00 | 00 | 001 |
| 90° | | | | 011 |
| 135° | | 01 | 10 | 010 |
| 180° | 1 | | | 110 |
| 225° | | 11 | 11 | 111 |
| 270° | | | | 101 |
| 315° | | 10 | 01 | 100 |

Other systems use other names. A standard may turn the whole circle, count the other way round, or put the first bit last. If the points are right and the message is not, the table is the first thing to compare with the description of the system.

## The turn nobody sees

Turn the circle by one place, and it looks as before. So a receiver that has only the points can lock at $M$ different phases. All are equally good by every measure it has. Which one it takes depends on the phase at which it began:

$$
\hat a_k = a_k\, e^{\,j2\pi n/M}, \qquad n \in \{0, 1, \dots, M-1\}
$$
<a id="eq-turn"></a>

The number $n$ stays the same as long as the lock holds. To see this at work, one message was given to the receiver of waveglass twelve times, each time turned by 30 degrees more. The points stood on their places every time. BPSK came out in two ways, QPSK and 4-QAM in four, and 8-PSK in all eight.

What the turn does to the bits you can count in the lab. For BPSK every bit is wrong. For QPSK a quarter turn makes one bit in each symbol wrong, and half a turn makes both wrong. For 8-PSK one place in either direction costs one bit of three, and every other turn two of three on average.

<!-- lab:naming -->

## What is done against it

This is not noise, and no code that corrects single errors can repair it. There are two remedies:

- **A known word.** Most systems send a fixed row of symbols at the beginning of each frame. The receiver looks for it in all $M$ turns. The one in which it fits is the right one. If the loop slips by a place in the middle of a frame, the rest of that frame is lost.
- **Steps in place of places.** The sender puts the message into the difference between one symbol and the next. A steady turn then falls out. An offset in frequency does not: it adds the same angle to every step, so it has to be small or be followed. [Weber, 1978](#ref-weber1978) showed how to do it for tables of every kind that look the same after a turn. The price is that one wrong symbol spoils two steps.

waveglass does neither, since it reads no message. It shows the points, and leaves the question open where it belongs: with the system that sends.

## BPSK: one bit in a sign

[BPSK](mode:bpsk) has two places, at 0 and 180 degrees. The bit is the sign of the carrier, and the receiver needs only to look at which side of a line the point has fallen. The edge is a quarter of a circle away on both sides, as far as it can be. No other mode with one bit for each symbol stands more noise.

This room makes it the mode for bad conditions. It is used by space probes, by navigation satellites, and for the first part of many frames, which everybody must understand. The limit under which the receiver of waveglass calls it locked is reached at 7.6 dB, earlier than with any other table.

The phase has little to do here. An error of 10 degrees costs 0.1 dB. Only the part of the point that lies along the line counts, and that shrinks with the cosine of the error. At 60 degrees half of the level is still there.

Half the circle is wasted, though. The quadrature axis holds noise and nothing else, and yet the noise there reaches the loop. The whole width of the channel is taken for one bit, 4800 bits a second in 6480 Hz. The way from one place to the other leads straight through zero, so the strength of the signal breaks down at each change of the bit. An amplifier that is driven hard distorts that, and widens the spectrum again. [π/2-BPSK](mode:bpsk-pi2) turns the table by a quarter at each symbol, and so avoids it.

There are two possible turns, and the wrong one inverts the message. That is the mildest form of the ambiguity. If you see the bits of a known text upside down, invert them and all is well.

Take care when you try the modes one after another. A BPSK signal also locks as QPSK and as 8-PSK, because its two places are places of theirs. On the page two of the rings then hold all the dots.

## QPSK: two at once

[QPSK](mode:qpsk) has four places, at 45, 135, 225 and 315 degrees. It is two BPSK signals on carriers that are a quarter of a turn apart, sent together. waveglass gives the second bit to the $I$ axis and the first to the $Q$ axis: a bit is 1 where the coordinate is negative. So the receiver may decide on each bit alone, by a sign.

For the same strength of a symbol the point lies nearer to its edges than with BPSK, by a factor of $\sqrt 2$, or 3 dB. As the symbol carries two bits, each of them costs the same. You pay with power and get speed: 9600 bits a second in the 6480 Hz that BPSK fills with 4800. Whoever has a fixed width and enough power has no reason to take BPSK, and so QPSK became the usual mode of satellites and of many mobile networks.

What it needs in return is the phase. The sector reaches 45 degrees to each side. An error of 5 degrees costs 0.6 dB, which is acceptable, and 10 degrees cost 1.6 dB, which is not. The limit for the lock is reached at 10 dB. One symbol in 660 is wrong there. Whether that can be mended depends on the code the system has.

The four turns act on the bits in a regular way. After a quarter turn the two bits have changed their places and one of them is inverted. After half a turn both are inverted. A receiver that looks for a known word tries these four and is done.

From one place to the opposite one the way leads through zero, as with BPSK. There are two ways round it. One is to delay one of the two bits by half a symbol, so that they never change together. The receiver of waveglass does not take that signal. The other is [π/4-DQPSK](mode:dqpsk-pi4), which moves the table on between two symbols.

A signal that is QPSK does not lock as BPSK, but does as 8-PSK. If both lock, look at the rings: with eight, every second one stays empty.

## QAM-4: the same places, other names

[4-QAM](mode:qam-4) is QPSK. The places are the same, to the last digit of the table in the profile, and so are the width, the noise it stands and the turns it can be locked at. On the air nobody could tell which of the two a sender had in mind.

The name comes from the other family. There the two axes are thought of as separate scales, each with some steps, and the bits are dealt out axis by axis. With two steps on each axis there are four places in a square, and a square of four places is also a circle of four. From [16-QAM](mode:qam-16) on the two families part: the square gets places inside, and the circle does not.

One difference remains, and it stands in the names. In the profile of 4-QAM the first bit belongs to the $I$ axis and the second to the $Q$ axis. In that of QPSK it is the other way round. The places 00 and 11 are the same in both, and 01 and 10 have changed. If you read one with the names of the other, half of the symbols are right and in the other half both bits are wrong. Half of the bits is as bad as guessing, and yet nothing is lost: exchange the two bits of each symbol, and the message is there.

The same exchange happens when a spectrum arrives as in a mirror, with its low side up. Some converters do that. Then $Q$ has changed its sign. This differs from $I$ and $Q$ changing places only by a quarter of a turn, and the receiver does not know the turn. So QPSK is read as 4-QAM, at one of its four turns. No turn of the carrier brings it back, since a mirror image is not a turn.

So there are two reasons to have both profiles. A standard says which names it means, and you can choose that one. And a program that reads the bits can try the mirror by going from one profile to the other. For looking at the points it does not matter which you take. The receiver begins with the same values for both, and calls both locked at the same strength.

## PSK-8: a narrower sector

[8-PSK](mode:psk-8) has a place every 45 degrees, and the edges lie 22.5 degrees away. Three bits go into each symbol: 14,400 bits a second in 6480 Hz at 4800 Bd. It is taken where the width is fixed and the power can be had, for example on satellite links with a large dish.

Everything is tighter than before. At the same strength a symbol is 5.3 dB nearer to its edge than with QPSK. The limit for the lock is reached only at 16.0 dB. A phase that is wrong by 5 degrees costs 1.8 dB, one that is wrong by 10 costs 4.7. This is no longer something to overlook, and the loop matters. With 50 ‰ in place of 10 its phase trembles more than twice as much, which is 2 degrees at 16 dB. A wide loop is therefore only for finding the signal. Put the dial on the carrier before you narrow it, since the receiver then begins again.

It is harder to find, too. In runs of two seconds the loop caught it from 50 Hz at its usual width, and QPSK from 100. And at 4800 Bd a carrier 600 Hz off looks like the right one, because the table then moves by just one place from symbol to symbol. The receiver says locked and reports no offset. Every step of the message is then wrong by the same amount. If a lock with 8-PSK looks good and nothing makes sense, compare the middle of the signal in the spectrum with the dial.

The three bits are not alike. Going round the circle, the first bit changes twice, the second twice, and the third four times. So the third is wrong about twice as often as each of the others. A good code knows this and gives the more important part of the message to the first two.

There are eight turns, and after most of them two bits of three are wrong on average. That is worse than guessing, though it is as regular as the others. A receiver must try all eight against the known word.

A signal of 8-PSK locks with no smaller table. That is a strong hint: if QPSK does not hold and 8-PSK does, you have it, or another signal whose places all stand on these eight. [3π/8-8-PSK](mode:psk-8-3pi8) has the same places and turns on at each symbol.

## Which one?

For a sender the choice follows from what is scarce. The numbers are for 4800 Bd and a roll-off of 35 %, so all four take the same 6480 Hz.

| | Bits a second | A symbol over the noise for a lock | A bit over the noise for one error in 100,000 | Turns |
|---|---|---|---|---|
| BPSK | 4,800 | 7.6 dB | 9.6 dB | 2 |
| QPSK | 9,600 | 10.0 dB | 9.6 dB | 4 |
| 4-QAM | 9,600 | 10.0 dB | 9.6 dB | 4 |
| 8-PSK | 14,400 | 16.0 dB | 13.0 dB | 8 |

If the power is scarce, take QPSK, and give the speed you do not need to a code. BPSK is better only where the phase is hard to follow or the receiver must be simple. If the width is scarce, take 8-PSK. Beyond eight places the circle is no longer a good use of the plane, and the modes with places inside it, such as [16-QAM](mode:qam-16), do better.

For a listener the choice is made already. You take the mode of the sender, and if you do not know it, you try from the fewest places upwards. The first one that locks firmly is the best guess. It is no proof, since a lock says only that the points fit the table.

## An example in numbers

A station sends QPSK with 4800 Bd. At your place a symbol comes in 16 dB over the noise.

- A bit has 13 dB. By equation [(3)](#eq-bit) less than one bit in a billion is wrong.
- By equation [(5)](#eq-shake) the phase trembles by 0.9 degrees. You would not see it.
- The sender changes to 8-PSK with the same power. A bit now has 11.2 dB, and by equations [(2)](#eq-symbol) and [(6)](#eq-gray) about one bit in 4700 is wrong.
- The receiver says locked and not locked by turns, since 16 dB is just its limit. In a run of four seconds it said locked a little less than half of the time. With a decibel more it stayed locked, and with one less it never was.
- The carrier drifts, and the loop lags by 5 degrees. Now one bit in 800 is wrong. With QPSK the same lag would still have left less than one in a hundred million.

So the third bit took nearly everything the signal had to spare.

## In waveglass

The four modes are profiles: a table, a name and the same three settings. They run through the same receiver, [the symbol receiver](stage:symbols), which gets nothing else to know about them. The table is scaled so that the mean strength of its places is one.

On the page of each mode you find its places, a message followed symbol by symbol, and an exercise that turns the carrier of that message. The simulated radio has a station with QPSK at 1296.2 MHz, so you can look at real points without a radio.

## Limits

- The formulas and the first lab hold for one symbol in white noise, with the clock and the filters perfect. The receiver loses a little to each of them. An echo or an amplifier that distorts does more harm, and neither is counted here.
- The strength for a lock is computed from the rule of the receiver, and at that strength the lock comes and goes. In runs of four seconds BPSK stayed locked at 9 dB and was hardly ever locked at 6, QPSK stayed so at 11 and never was at 8, and 8-PSK stayed so at 17 and never was at 15.
- The first lab holds the phase error still. In a receiver it trembles, and the mean over it is a little worse than the value at the mean.
- The names in the table are those of the profiles in waveglass. They are common, but no standard is quoted here.
- Whether the modes are used in a given band is not said. The points alone do not name a system.

## Conclusion

One circle, cut into two, four or eight, gives four modes, two of which are the same. Up to four places a bit costs nothing extra, because there are two axes and each takes one bit. From then on every further bit is paid for in power, and in care for the phase. All of them share one weakness, which comes from what makes them good: a table that uses the circle evenly looks the same from several sides. The receiver can bring every point to its place and still not know which place it was. That last question is answered by the message, or not at all.

## References

<!-- references:begin -->
1. <a id="ref-arthurs1962"></a>E. Arthurs, H. Dym: [On the Optimum Detection of Digital Signals in the Presence of White Gaussian Noise-A Geometric Interpretation and a Study of Three Basic Data Transmission Systems](https://doi.org/10.1109/TCOM.1962.1088696). *IRE Transactions on Communications Systems* 10(4), 336-372, 1962.
2. <a id="ref-cahn1959"></a>C. Cahn: [Performance of Digital Phase-Modulation Communication Systems](https://doi.org/10.1109/TCOM.1959.1097537). *IRE Transactions on Communications Systems* 7(1), 3-6, 1959.
3. <a id="ref-craig1991"></a>J. W. Craig: [A new, simple and exact result for calculating the probability of error for two-dimensional signal constellations](https://doi.org/10.1109/MILCOM.1991.258319). *MILCOM 91 - Conference record* 571-575, 1991.
4. <a id="ref-lindsey1966"></a>W. C. Lindsey: [Phase-Shift-Keyed Signal Detection with Noisy Reference Signals](https://doi.org/10.1109/TAES.1966.4501788). *IEEE Transactions on Aerospace and Electronic Systems* AES-2(4), 393-401, 1966.
5. <a id="ref-lee1986"></a>P. Lee: [Computation of the Bit Error Rate of Coherent M-ary PSK with Gray Code Bit Mapping](https://doi.org/10.1109/TCOM.1986.1096558). *IEEE Transactions on Communications* 34(5), 488-491, 1986.
6. <a id="ref-lassing2003"></a>J. Lassing, E. G. Ström, E. Agrell, T. Ottosson: [Computation of the exact bit-error rate of coherent M-ary PSK with gray code bit mapping](https://doi.org/10.1109/TCOMM.2003.818102). *IEEE Transactions on Communications* 51(11), 1758-1760, 2003.
7. <a id="ref-agrell2004"></a>E. Agrell, J. Lassing, E. G. Ström, T. Ottosson: [On the Optimality of the Binary Reflected Gray Code](https://doi.org/10.1109/TIT.2004.838367). *IEEE Transactions on Information Theory* 50(12), 3170-3182, 2004.
8. <a id="ref-weber1978"></a>W. Weber: [Differential Encoding for Multiple Amplitude and Phase Shift Keying Systems](https://doi.org/10.1109/TCOM.1978.1094074). *IEEE Transactions on Communications* 26(3), 385-391, 1978.
<!-- references:end -->
