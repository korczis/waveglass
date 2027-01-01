---
title: Tables that turn
description: π/2-BPSK and 3π/8-8-PSK turn their table of places on with every symbol. What the turn does to the strength of the signal, how the receiver takes it back, and what you see when it takes back the wrong one.
members: mode:bpsk-pi2, mode:psk-8-3pi8
---
## Abstract

Two modes of waveglass carry their message in the angle, as any phase keying does, but the whole table of angles moves on by a fixed amount at each symbol. The message does not become faster by this, and noise does it the same harm. What changes is the way from one symbol to the next. With two places and a quarter turn the signal never comes near zero, and the strongest moment falls by two decibels. Behind an amplifier that puts out one strength only, the neighbouring channel then gets nine decibels less. With eight places and a turn of 67.5 degrees none of this was found in our measurements: that turn has other reasons. The paper shows both in a lab and on the signal of the simulated station. Then it asks what a receiver sees that turns the table back wrongly. Often it sees nothing wrong at all, since a turn at each symbol and a carrier beside the dial are the same thing.

**The question of this paper:** what is a turn that carries no message good for, and how do you notice that you have taken back the wrong one?

- If you want to know why a sender bothers, read on from here.
- If your receiver does not lock, or locks and gives nonsense, go to "The turn and the carrier are one".
- The places themselves, their names and their noise are told in the paper on [coherent phase keying](paper:coherent-psk).

## A table that moves on

The sender takes the place $c_k$ that belongs to the next bits, and turns it by $k$ times a fixed angle $\theta$:

$$
a_k = c_k\, e^{\,jk\theta}, \qquad c_k \in \left\{ e^{\,j2\pi i/M} \right\}
$$
<a id="eq-turn"></a>

For π/2-BPSK there are $M = 2$ places and $\theta$ is 90 degrees. For 3π/8-8-PSK there are eight, and it is 67.5 degrees. The receiver knows $\theta$. It turns each point back by the same angle and has the old table again. Noise looks the same from every side, so the turn costs nothing and gains nothing there. Each place needs the same strength as in [BPSK](mode:bpsk) or [8-PSK](mode:psk-8).

Do not confuse this with [π/4-DQPSK](mode:dqpsk-pi4), whose turn is part of each step. There the message stands in the change between two symbols. Here it stands in the place, and the turn is known beforehand.

## Why the way matters

A symbol is a pulse, and the pulses of neighbours overlap. Between two symbols the signal is the sum of several of them:

$$
s(t) = \sum_k a_k\, h(t - kT)
$$
<a id="eq-sum"></a>

with $h$ the pulse, here a root raised cosine, and $T$ the time of a symbol. All places are equally strong, and yet the sum is not. When the next symbol lies opposite, the signal passes through zero. When several neighbours point the same way, it swells over the mean.

In the middle between two symbols the two nearest pulses are equally large. If nothing else counted, the strength there would depend on the angle $\Delta$ between the two symbols alone:

$$
\left| s\!\left(\tfrac{T}{2}\right) \right| \;\propto\; \left| 1 + e^{\,j\Delta} \right| = 2\cos\frac{\Delta}{2}
$$
<a id="eq-middle"></a>

With 180 degrees it is zero. With 90 it is 71 % of the largest value there. So a sender that wants an even signal avoids large angles. It cannot choose its message, but it can choose $\theta$. With two places the step is always 0 or 180 degrees, and a quarter turn added makes of it −90 or 90. The large one is gone.

Why would a sender want that? Because an amplifier works best near its limit, and there it no longer follows the strength. [Saleh, 1981](#ref-saleh1981) gave short formulas for how the tubes used in satellites press down the strong parts and turn their phase. An uneven signal is bent by this, its spectrum grows broader, and it reaches into the next channel. How uneven it is can be told by one number, its largest power over the mean:

$$
\mathrm{PAPR} = 10\log_{10} \frac{\max |s(t)|^2}{\overline{|s(t)|^2}} \ \mathrm{dB}
$$
<a id="eq-peak"></a>

## What the turn really changes

The simulated station of each mode sent its message of 1,024 symbols, with a roll-off of 35 %. The signal was measured as it leaves the sender. Then it went through an amplifier that keeps the phase and puts out one strength at all times. That is a hard case and not the worst one. An amplifier after [Saleh, 1981](#ref-saleh1981), which also turns the phase, left the neighbour −21.9 dB of π/2-BPSK with the mean power at its limit, and −18.1 when driven 6 dB beyond it. Of BPSK it left −15.6 and −10.5. So how much the turn gains depends on the amplifier, and in these three cases it gained between six and nine decibels. The last column says, for the amplifier of one strength, how much power lies in a channel as wide as the signal, one width to the side.

| Mode | Weakest, of the mean level | Strongest, over the mean power | Next door, after that amplifier |
|---|---|---|---|
| BPSK | 0 % | 3.8 dB | −13.6 dB |
| π/2-BPSK | 62 % | 1.8 dB | −22.3 dB |
| 8-PSK | 1 % | 3.3 dB | −16.6 dB |
| 3π/8-8-PSK | 2 % | 3.5 dB | −16.7 dB |

Before the amplifier the neighbour had −41 dB or less in all four cases.

With two places the turn does what it promises. With eight it does nothing of the kind. Eight places that turn by 67.5 degrees have steps of 22.5, 67.5, 112.5 and 157.5 degrees to either side. Half a turn no longer occurs, and a step of 157.5 comes close to it. By the formula [(3)](#eq-middle) a fifth of the strength would be left in the middle. The further neighbours take that away at times, and the peak is no lower at all. So with this pulse the turn of 3π/8 does not make the signal more even.

<!-- lab:passage -->

## The turn and the carrier are one

A carrier that lies $\Delta f$ beside the dial also turns each symbol by a fixed angle more than the last. From the points at its symbols the receiver cannot tell the two apart. What it has to work with is the sum of both, less the turn it takes back itself:

$$
\rho = \theta + 2\pi\,\Delta f\,T - \theta', \qquad z_k = c_k\, e^{\,j\left(k\rho + \psi\right)}
$$
<a id="eq-left"></a>

$\theta'$ is what the receiver takes for the turn, and $\psi$ the angle that nobody knows. The points stand still if $\rho$ is zero. They also seem to stand still if $\rho$ is a whole number of places, so a multiple of $360/M$ degrees. The table then moves onto itself, the loop holds it, and the receiver says locked. Only the message is wrong: each symbol is read one or more places further than the one before.

<!-- lab:untwist -->

## The spectrum in a mirror

A turn taken back in the wrong direction is the other case. Some converters deliver the spectrum as in a mirror, its low side up. Then every angle changes its sign: that of the turn, and that of the message too. What a receiver sees that is otherwise right is

$$
z_k = c_k^{*}\, e^{\,j\left(-2k\theta + \psi\right)}
$$
<a id="eq-mirror"></a>

The first factor counts the places backwards: a symbol at place $i$ is found at $-i$. The second lets the whole run on. For π/2-BPSK $2\theta$ is half a circle and so one place. Its two places stay where they are when counted backwards, so only the running on is left. For 3π/8-8-PSK it is 135 degrees and so three places back at each symbol, which is the same as five forward. Numbered round the circle, the symbol $i_k$ is read as

$$
\hat\imath_k = \left(-i_k + 5k + n\right) \bmod 8
$$
<a id="eq-backwards"></a>

with an unknown $n$ that stays the same. Both turns come to whole numbers of places, by bad luck, and both modes lock in the mirror. This was tried for all fifteen modes of symbols with the receiver of waveglass, and each of them said locked. A lock therefore says nothing about the side of the spectrum.

What remains is a pattern that can be recognised. If the message is known in one place, say at the start of a frame, compare. An error that grows by the same number of places with each symbol does not come from noise. It is a turn or a carrier, and the number does not tell which: a carrier 600 Hz off at 4800 Bd and a turn that is wrong by 45 degrees give the very same points in the lab above. The spectrum tells. A turn leaves the middle of the signal where it is, since it only changes the symbols the pulses carry. A carrier moves it. In the receiver the points say something too, for with a carrier that far off the filter stands beside the signal: at 30 dB the error was 7 % and not 3.

If no such number is found, count the known places backwards and compare again. If it is found then, the spectrum is mirrored.

## BPSK-PI2: two places, one always at a right angle

[π/2-BPSK](mode:bpsk-pi2) sends one bit in each symbol. The even symbols lie on one axis, the odd ones on the other. The decision axis alternates, and the receiver turns it back before it looks at the sign. On the page you see only the result, two rings as with BPSK.

Two symbols in a row always stand at a right angle. The phase moves a quarter of a turn forward or back, and never stays. So the signal is always under way, which also helps the clock: in BPSK a long row of equal bits gives it nothing to hold on to.

A sender with a small amplifier wins most by this. The peak lies 1.8 dB over the mean and not 3.8, so the amplifier can put out more mean power before it begins to clip. When it clips everything that is more than 1 dB over the mean, the neighbouring channel gets −38 dB from π/2-BPSK and −26 from BPSK. The newest mobile networks let a phone at the edge of a cell send so; [Khan et al., 2020](#ref-khan2020) describe the reason as exactly this, more power without driving the amplifier into its limit. They also shape the spectrum further, which waveglass does not.

Push the idea to its end and you get a signal of constant strength. Minimum shift keying, MSK, changes its frequency between two values so that the phase moves a quarter of a turn in each bit, evenly. [Gronemeyer and McBride, 1976](#ref-gronemeyer1976) treated it beside QPSK with one axis delayed, and [Amoroso and Kivett, 1977](#ref-amoroso1977) reduced sending and receiving it to plain two-phase keying. [Laurent, 1986](#ref-laurent1986) showed that any such signal is a sum of pulses, of which the first does nearly all the work.

Can the receiver of π/2-BPSK read MSK, then? We tried it, for two seconds at 25 dB and 4800 Bd. It says locked, with an error of 26 % because the pulse is another one. The message can be read from the changes between the places, and it comes out inverted. In MSK a 1 turns the phase a quarter forward and a 0 a quarter back. The receiver takes a quarter forward off each symbol. So a 1 leaves the place as it is, and a 0 moves it to the other side. Write a 1 where the place stays and a 0 where it changes, and 6,000 of 6,000 bits were right. Read the other way, all 6,000 were wrong.

GMSK with a bandwidth-time product of 0.5 locks too, with an error of 34 %. With 0.3, the value of GSM, the error is 45 % and over the limit of this mode, 42 %. So it says no for more than nine tenths of the time. And still all 6,000 bits were right, in the same inverted reading. This is a case where the points are better than the word beside them.

GSM itself codes its bits before it keys them, by [the specification of its modulation](https://www.etsi.org/deliver/etsi_ts/145000_145099/145004/05.01.00_60/ts_145004v050100p.pdf): two equal bits in a row turn the phase forward, two unequal ones back. Coded so, the message stands in the places and no longer in the changes, as it is or inverted throughout. This was tried with the sender of the test, not on a real signal.

If you take the signal for plain BPSK, the receiver does not lock in the middle of the dial. It does when the carrier lies 1200 Hz off, a quarter of 4800 Bd. On the lower side the message is then right, on the upper side every second bit is inverted. The error gives it away. It was 26 to 29 %, where noise alone would have given 3, since the filter stands beside the signal.

The mirror has the same effect as the upper side: one place more at each symbol, and so every second bit inverted. If you see 0101 where a long row of zeros should be, invert every second bit and try again.

The strength for a lock is that of BPSK, 7.6 dB for a symbol, and the carrier is caught from 200 Hz in two seconds with the loop at 10 ‰.

## PSK-8-3PI8: eight places, sixteen angles

[3π/8-8-PSK](mode:psk-8-3pi8) turns by one and a half places at each symbol. So the even symbols stand on the eight places and the odd ones halfway between. On the air there are sixteen angles. After sixteen symbols the table is back where it began.

The mode is known from EDGE, the faster data service of GSM. [Furuskar et al., 1999](#ref-furuskar1999) describe how it was made to fit into the channels, the networks and the phones that were there already. In GSM itself the phase moves by a quarter of a turn in each symbol at most; the Gaussian filter makes it less where the direction changes. A turn of 3π/8 is another mark than one of π/2. A receiver that has both on the same channel can turn the burst back both ways and see which of the two gives points that stand still. The turn also sees to it that no step is exactly half a circle. The table above shows how little that does for the evenness of the signal.

A word of caution. EDGE gives its symbols a pulse of its own, by [the same specification](https://www.etsi.org/deliver/etsi_ts/145000_145099/145004/05.01.00_60/ts_145004v050100p.pdf) the main part of GMSK written as a sum of pulses, and five symbols long. The station and the receiver here have a root raised cosine of eight. Nor does the rate fit. A base station sends 270,833 symbols a second, and the setting of this mode ends at 40,000. So EDGE cannot be received here. What is shown is its table and its turn.

Taking back the wrong turn is easier here than with two places, since one place is only 45 degrees. A receiver of 8-PSK does not lock to this signal on its own frequency, for what is left is half a place more than a whole number. Move the carrier by 300 Hz at 4800 Bd, either way, and it locks. At −900 Hz the turn is taken back entirely, and the message is right. But so little of the signal is left in the filter that the receiver said locked for only a fifth of the time. At −300 Hz it held the lock, and each symbol stood one place further than the last. Apart from that there was no error.

It works the other way as well. Plain 8-PSK, read with this mode, locks at ±300 Hz. And the true mode, with its carrier 600 Hz off, locks with an offset of 0 Hz on the page, one place more at each symbol. So with these two modes there is a chain of false carriers every 300 Hz, each of them belonging to one or the other. Compare the middle of the signal in the spectrum with the dial. That decides it.

The mirror does two things at once, as [(7)](#eq-backwards) says. It counts the places backwards, and it adds five at each symbol. Compared with the message as it was sent, more than two symbols in three are wrong whatever you add. Compared with the message counted backwards, all 4,000 were right once five were taken off at each. Noise makes none of these patterns.

The rest is as for 8-PSK: 16.0 dB for a lock, and a carrier caught from 50 Hz at 10 ‰. With the loop at 50 ‰ it was caught from 200 Hz and not from 300.

## What to check, in this order

| What you see | What it may be | What to do |
|---|---|---|
| Not locked, the signal strong and its rate known | the turn is wrong by part of a place | try the mode with the turn, or without |
| Locked, an error far over that of the noise | the filter stands beside the signal | look for the middle in the spectrum and tune to it |
| Locked, sharp, the message drifts by a place per symbol | a false carrier, or with two places the mirror | move the dial by a place per symbol, or mirror |
| Locked, sharp, the message drifts once it is counted backwards | the mirror, with eight places | mirror the spectrum |
| Locked, sharp, the message off by the same number of places | the unknown turn of any phase keying | compare with a known word |

A move of one place per symbol is the symbol rate divided by $M$: 2400 Hz for two places at 4800 Bd, 600 Hz for eight.

## An example in numbers

A signal of 12,500 Bd that should have two places does not lock as BPSK, though it stands 20 dB over the noise.

- You choose π/2-BPSK, and it locks. The error is about 10 %, as it should be at 20 dB.
- The bits begin with 0101 0101, and the description of the system says zeros. So each symbol is one place further than the last.
- One place per symbol would be a carrier 6,250 Hz off. In the spectrum the signal stands in the middle. So it is not that.
- The converter in front of your receiver delivers a mirror image. You mirror the spectrum, and the zeros are there, or ones throughout.
- If they are ones, it is the unknown half turn. Invert, and you are done.

## In waveglass

The turn belongs to the mode and is not among its settings. Those are the symbol rate, the roll-off and the carrier loop. To take another turn you choose another mode. The [symbol receiver](stage:symbols) adds the turn up from symbol to symbol and turns each point back before its loop decides. The page of each mode shows the message with the turn and after it. The mirror is not handled there. If your source delivers one, it has to be turned round before the receiver.

## Limits

- The evenness was measured for one message of 1,024 symbols and the pulse of waveglass. A longer message of 49,800 random symbols gave the same peaks to within a tenth of a decibel for two places, 3.8 and 1.8 dB. A rarer row of symbols may go higher.
- The amplifier of constant strength is not a model of a real one, nor is it a bound: one that also turns the phase was worse, as told above. Real ones have a memory too.
- Other roll-offs give other numbers. At 20 % the peak of π/2-BPSK is 2.4 dB and the weakest moment 45 %. At 50 % they are 2.0 dB and 68 %.
- MSK and GMSK were made by a sender written for the test, with 2 seconds each, one strength and the right symbol rate. Nothing was received from a real network.
- "Not locked" is said of runs of two seconds at 30 dB.
- The second lab leaves out noise, the pulse and the loop. It shows which turns remain, and not how sharp the points are.

## Conclusion

A turn that is the same at each symbol carries no message and costs nothing, and the receiver needs only to know it. For two places it is worth having: a quarter turn keeps the signal away from zero, and an amplifier can be driven harder for the same peace next door. In the limit it leads to MSK, which this receiver can in fact read, with every bit inverted. For eight places the gain in evenness was not there, and the turn serves as a mark. The price is a new way of being wrong. A turn and a carrier are the same thing to a receiver, so it locks to a false sum of the two as readily as to the right one. The pattern of the errors shows that something turns. Whether it is the table or the carrier, only the spectrum shows.

## References

<!-- references:begin -->
1. <a id="ref-saleh1981"></a>A. A. M. Saleh: [Frequency-Independent and Frequency-Dependent Nonlinear Models of TWT Amplifiers](https://doi.org/10.1109/TCOM.1981.1094911). *IEEE Transactions on Communications* 29(11), 1715-1720, 1981.
2. <a id="ref-khan2020"></a>M. S. A. Khan, K. Rao, S. Amuru, K. Kuchi: [Low PAPR reference signal transceiver design for 3GPP 5G NR uplink](https://doi.org/10.1186/s13638-020-01787-1). *EURASIP Journal on Wireless Communications and Networking* 2020(1), 182, 2020.
3. <a id="ref-gronemeyer1976"></a>S. Gronemeyer, A. McBride: [MSK and Offset QPSK Modulation](https://doi.org/10.1109/TCOM.1976.1093392). *IEEE Transactions on Communications* 24(8), 809-820, 1976.
4. <a id="ref-amoroso1977"></a>F. Amoroso, J. Kivett: [Simplified MSK Signaling Technique](https://doi.org/10.1109/TCOM.1977.1093835). *IEEE Transactions on Communications* 25(4), 433-441, 1977.
5. <a id="ref-laurent1986"></a>P. Laurent: [Exact and Approximate Construction of Digital Phase Modulations by Superposition of Amplitude Modulated Pulses (AMP)](https://doi.org/10.1109/TCOM.1986.1096504). *IEEE Transactions on Communications* 34(2), 150-160, 1986.
6. <a id="ref-furuskar1999"></a>A. Furuskar, S. Mazur, F. Muller, H. Olofsson: [EDGE: enhanced data rates for GSM and TDMA/136 evolution](https://doi.org/10.1109/98.772978). *IEEE Personal Communications* 6(3), 56-66, 1999.
<!-- references:end -->
