---
title: Quadrature amplitude modulation
description: 16-, 32- and 64-QAM put places inside the circle and not only on it. More bits fit into the same width, and the receiver must now know the level as well as the phase, and both exactly.
members: mode:qam-16, mode:qam-32, mode:qam-64
---
## Abstract

Phase keying uses only the rim of the circle. Three modes of waveglass fill the inside too: they set the strengths of two carriers at a right angle, each on its own, and the places form a grid. With 16, 32 and 64 places a symbol carries four, five or six bits. This paper explains what that costs. Each further bit asks for about three decibels more, and the errors are not spread evenly over the places nor over the bits. Above all there is a new thing to know. A receiver of phase keying may be wrong about the level as much as it likes. Here a level that is off by a seventh, or a phase that is off by eight degrees, puts places of 64-QAM on the edge of their neighbours. How near the receiver of waveglass comes was measured, with the cases in which it finds the carrier only from very close, and those in which it says locked to another signal. Two labs let you turn the phase, change the level, and see which places and which bits give in first.

**The question of this paper:** what does a receiver have to know more exactly when the places fill the square, and which part of the message suffers first when it does not?

- If you want to receive one of the three, tune well before all else, and read its section.
- If the picture is sharp in the middle and smeared at the corners, read "Two errors that grow outwards".
- [4-QAM](mode:qam-4) has no place inside. It is QPSK, and the paper on [coherent phase keying](paper:coherent-psk) treats it.

## Two scales at a right angle

The sender has two carriers of the same frequency, a quarter of a turn apart. It gives each of them one of a few levels, evenly spaced and the same on both sides of zero:

$$
a = \frac{i + jq}{\sqrt{\overline{i^2 + q^2}}}, \qquad i, q \in \{\pm 1, \pm 3, \dots\}
$$
<a id="eq-grid"></a>

With four levels on each axis there are 16 places, with eight there are 64. [Campopiano and Glazer, 1962](#ref-campopiano1962) described this scheme, two amplitudes set independently on carriers in quadrature. [Hancock and Lucky, 1960](#ref-hancock1960) had looked at amplitude and phase together before.

Why not go on with the circle? Sixteen places on a rim stand close together, while the whole inside is empty. What counts for noise is the least distance between two places at the same mean power. For a square of $M$ places it is

$$
d = \sqrt{\frac{6}{M - 1}}
$$
<a id="eq-distance"></a>

in roots of the mean energy of a symbol. For 16 places that is 0.63, and on a circle it would be 0.39, which is over four decibels worse. [Foschini et al., 1974](#ref-foschini1974) searched for the best places that noise allows. Their best sixteen gain only half a decibel over the square. The square stays, because each axis can be read by itself.

## How often a place is missed

Each axis is a row of levels. A point is read wrong when noise has carried it over the middle between two of them. For one axis of a square table the share is

$$
P_1 = 2\left(1 - \frac{1}{\sqrt{M}}\right) Q\!\left(\sqrt{\frac{3}{M-1}\,\frac{E_s}{N_0}}\right)
$$
<a id="eq-axis"></a>

where $Q(x)$ is the chance that a normal number of spread 1 lies over $x$, $E_s$ the energy of a mean symbol and $N_0$ the noise in one hertz. A symbol is right when both axes are:

$$
P_s = 1 - \left(1 - P_1\right)^2
$$
<a id="eq-symbol"></a>

The factor in front of $Q$ hides something. A place inside has neighbours on four sides and is missed twice as often as one in a corner, which has them on two. At 18 dB that is once in 1,300 for the inside of 16-QAM and once in 2,600 for its corners.

<!-- lab:lattice -->

## The receiver against the formula

The points of waveglass at 40,000 Bd were compared with what had been sent, over five seconds each and with the loop at 10 ‰. The computed shares are those of [(4)](#eq-symbol), for 32-QAM by a sum over the regions of its table.

| Mode, a symbol over the noise | Wrong, computed | Wrong, measured |
|---|---|---|
| 16-QAM, 16 dB | 0.71 % | 0.89 % |
| 16-QAM, 18 dB | 0.057 % | 0.077 % |
| 32-QAM, 20 dB | 0.25 % | 0.39 % |
| 64-QAM, 22 dB | 1.05 % | 1.77 % |
| 64-QAM, 24 dB | 0.10 % | 0.29 % |

So the receiver is not perfect, and the more places there are, the more it matters. For 64-QAM at 24 dB it makes three times the errors. There the corners were read wrong more often than the places inside, 0.54 % against 0.22. By noise alone it would be the other way round. That points to the phase and the level, for both of these errors grow outwards.

## Two errors that grow outwards

Let the receiver have the phase wrong by $\varphi$ and the level by the factor $g$. Then the whole grid is turned and stretched, and each place moves by its own distance from the middle:

$$
\left| g\,e^{\,j\varphi} a - a \right| = |a|\,\sqrt{(g-1)^2 + 4g\sin^2(\varphi/2)}
$$
<a id="eq-moved"></a>

The corner of a square table lies furthest out and is the first to cross an edge when the phase is wrong. Without any noise this happens at

$$
\varphi_{\max} = \arccos\frac{\sqrt{M} - 2}{\sqrt{2}\,(\sqrt{M} - 1)} - 45^{\circ}
$$
<a id="eq-turned"></a>

which is 16.9 degrees for 16-QAM and 7.7 for 64-QAM. For the cross of 32-QAM it is 10.9. A level that is too low brings the outermost row of 64-QAM to its edge when a seventh is missing, and that of 16-QAM at a third. With noise far less is enough.

Where does waveglass get its level from? It takes the mean strength of about the last hundred symbols. With places of unequal strength this mean depends on which symbols just came. By computation it wavers by about 2 %, even without noise. Together with the cut pulse this leaves an error that no signal strength takes away. At 30 dB noise alone would give 3.2 % of the level. The receiver showed 4 to 4.5 % for all three modes.

The phase is followed by decisions: the loop compares each point with the nearest place and turns until they agree. [Leclert and Vandamme, 1983](#ref-leclert1983) presented a loop of this kind for grids and circles alike. [Godard, 1980](#ref-godard1980) showed how a receiver can set itself up from the strengths alone, before it has the carrier, and go over to decisions afterwards. waveglass does not do that, so it depends on beginning close.

## The bits are not alike

The bits are shared out by axis, in waveglass as in 3GPP, the makers of the mobile telephone standards: the first, third and fifth belong to the one, the others to the other. In each axis the first bit is the sign. The next says whether the level is near the middle or far, and the third, in 64-QAM, divides each half again. Two neighbours always differ in one bit, so a wrong symbol mostly costs one. [Cho and Yoon, 2002](#ref-cho2002) gave exact formulas for the bits of any such table.

A bit is at stake only where it changes. On an axis of eight levels the sign changes at one edge, the second bit at two and the third at four. At a good strength the errors stand nearly in this proportion, 1 to 2 to 4. Codes make use of it and put what they need most into the signs. When the level is wrong, the difference becomes huge, as the sign does not depend on the level at all.

<!-- lab:weakbit -->

## QAM-16: four levels, and the first place inside

[16-QAM](mode:qam-16) carries four bits in a symbol, 19,200 a second at 4800 Bd. It has three strengths. Four places lie inside at 45 % of the level, eight at its edges exactly at the mean level, and four in the corners at 134 %. The corners lie 2.6 dB over the mean. The signal between the symbols goes higher still: that of the simulated station peaked at 5.5 dB, where QPSK has 3.7.

Of the three it is the one this receiver handles well. The limit of its lock is 16.3 dB for a symbol. That is a computed strength: there noise alone makes as much error as the rule allows, so the word comes and goes. In a run of four seconds it stood for 42 % of the second half, and one decibel higher for nearly all of it.

With the loop at 10 ‰ it caught the carrier from 25 Hz in two seconds, and in four from 35. With 50 ‰ it was 200 Hz. So begin wide if you are not sure of the dial. When it holds, move the dial by the offset the page shows, and only then make the loop narrow. The order matters, for a new width makes the receiver begin again and forget the carrier it had. In a run with the signal 200 Hz off, the wide loop held it. Made narrow at once, it never locked in two seconds. Made narrow after the dial had been moved, it was locked for 89 % of them.

The eight places at the mean level have a strange effect. Give the receiver a bare carrier that carries nothing at all. One would think it settles on one of these eight places and says locked, as [QPSK](mode:qpsk) does. It does not. At the beginning the level is not yet known, and the point is drawn towards a diagonal. It comes to rest at 45 degrees, between an inner and a corner place. The error there is 34 %, and the lock is refused. This came out the same for each of six phases at the start, without noise and for two seconds each.

Simpler signals are another matter. BPSK and QPSK at 30 dB were called locked, with 3.6 % error, since four places of the grid form their square. 8-PSK was as well, with 8 %. The rings on the page do not tell you, since all sixteen are always drawn, whatever arrives. Count those in which dots gather before you believe the word. In these runs BPSK filled two, QPSK four and 8-PSK eight, and 16-QAM itself all sixteen.

## QAM-32: a cross, since 32 is no square

[32-QAM](mode:qam-32) sends five bits. Five cannot be shared evenly between two axes. A rectangle of four by eight would work and waste power on its far ends. So one takes the square of six by six and leaves out the four corners, where a symbol would cost most. 32 places remain, in the shape of a cross. [Smith, 1975](#ref-smith1975) showed this for all odd numbers of bits and found it better than the rectangle.

The cross has two consequences. First, the strongest place is only 2.3 dB over the mean, less than with 16-QAM. Second, the two axes are no longer independent. How many levels the one has depends on where the other stands. So the receiver has to look for the nearest of all 32 places.

Nor is there a perfect order of names. In a square table two neighbours can always differ in one bit. Here a few pairs differ in more, whatever one does. In the run at 18 dB a wrong symbol cost 1.16 bits. [Vitthaladevuni et al., 2005](#ref-vitthaladevuni2005) worked out the share of wrong bits for crosses exactly.

The limit of the lock is 19.5 dB. The carrier has to be closer than with 16-QAM: 25 Hz were too many for two seconds at 10 ‰. In runs of four seconds it was caught in time from 15 Hz in all of four, from 20 in two of four, and from 25 in none, though all four were locked in the end. With 50 ‰ it was caught from 100 Hz. At 4800 Bd 15 Hz is a third of a per cent of the symbol rate and at 440 MHz less than a tenth of a millionth. No cheap crystal holds that. You need the wider loop first, or the spectrum, and then the dial moved onto the signal before the loop is made narrow.

One warning is special to this table. The receiver of 32-QAM says locked to a bare carrier, with an error of 5 %. The mean level lies close to one of its places, and a single point there is enough. All points in one spot are no message.

## QAM-64: eight levels, and no room for error

[64-QAM](mode:qam-64) has six bits in each symbol, 28,800 a second in the 6480 Hz in which BPSK sends 4,800. Cable television and wireless networks use it over short or quiet ways.

Everything is small here. Two neighbours lie 0.31 apart, half of what they have in 16-QAM. That is 6.2 dB for two bits more. The corners stand 3.7 dB over the mean. An amplifier must keep this distance from its limit and more, or the corners are pressed inwards. A receiver sees that at once, as a square with round shoulders.

The limit of the lock is 22.6 dB. Do not take that for the strength at which you can work. In a run of four seconds at 4800 Bd exactly at the limit, which is 22.55 dB before it is rounded, the lock stood for 6 % of the second half. One decibel more made it 69 %, and two made it 98. At 40,000 Bd and 24 dB it was held for 91 % of five seconds. With 0, 5 and 10 Hz the carrier was caught in time in each of four runs of four seconds at 10 ‰. At 15 Hz it was not caught in time in any: two locked only near the end, and two not at all. Wider loops reach further, though not reliably: with 50 ‰ a run with 50 Hz failed in two seconds, and one with 75 succeeded. In four seconds and with no offset at all, one run of four was locked for only 81 % of the second half. A wide loop follows the noise of its own decisions, and with 64 places many of them are wrong at the beginning.

So 64-QAM is a mode for a signal you know. Measure its middle in the spectrum, set the dial to it, take a loop of 10 or 25 ‰, and give it time.

It is harder to please than the others. No bare carrier was called locked, and neither was BPSK, QPSK, 8-PSK, 16- or 32-QAM nor one of the two APSK, in runs of two seconds at 30 dB. So a lock speaks against these eight. It does not prove that the signal is 64-QAM. It says that the points lie near places of this grid, and nothing of a signal that was not tried. Nor does it say which of the four turns you have, or by which names the sender reads its places. Look whether all 64 places fill, and then whether the bits make sense.

## How many places can you afford?

For 4800 Bd and a roll-off of 35 %, so 6480 Hz. All strengths are those of a symbol, $E_s/N_0$.

| | Bits a second | Distance of neighbours | One symbol in 1,000 wrong | Limit of the lock | Phase, at most off by |
|---|---|---|---|---|---|
| 16-QAM | 19,200 | 0.63 | 17.6 dB | 16.3 dB | 16.9° |
| 32-QAM | 24,000 | 0.45 | 20.7 dB | 19.5 dB | 10.9° |
| 64-QAM | 28,800 | 0.31 | 24.0 dB | 22.6 dB | 7.7° |

The limit of the lock is computed from the rule, for noise alone. To hold the lock the receiver needed one to two decibels more in the runs above. Each bit more costs about three decibels. In a narrow channel that is a good price, as the width stays. Where width is free, it is a bad one: for one wrong bit in 100,000 16-QAM needs 13.4 dB for each bit and 64-QAM 17.8, while QPSK does with 9.6.

## An example in numbers

A data link sends 64-QAM at 4800 Bd. A symbol arrives 26 dB over the noise.

- The strength is enough. By noise alone fewer than one symbol in 10,000 would be wrong.
- The dial is 60 Hz off, and nothing locks. In the spectrum you find the middle and correct it to within 5 Hz. Now it does.
- The points are sharp inside and smeared at the corners, along the circle. That is the phase. You move the dial by the offset the page still shows and make the loop narrower, and the corners draw together.
- On another day the corners are sharp and lie too far in. That is an amplifier, at the sender or in front of your converter. You turn down the gain. If that helps, it was yours.

## In waveglass

The three modes are tables in their profiles and nothing more. The [symbol receiver](stage:symbols) is the same as for phase keying, with its level, its loop and its rule for the lock. The rule is stricter for more places: the squared error must stay below 0.35 divided by one less than their number. On the page of each mode you can turn a real message and see which symbols fail first.

## Limits

- The formulas and the labs take white noise, and a phase and a level that are wrong but stand still. In the receiver both waver, and its errors come in groups.
- The shares were measured in one run for each row, about 190,000 symbols. At 0.077 % that is some 150 wrong symbols, so the last digit means little.
- waveglass has no equaliser. An echo, which every real cable and every street has, smears all places alike and closes 64-QAM long before the noise does. This was not measured.
- The ranges of the carrier hold for 30 dB and for runs of two or four seconds, as told beside them. "Not caught" means not in that time. Four runs are four draws of noise, two with the carrier above the dial and two below, begun at 0, 20, 50 and 70 degrees. "In time" means locked for more than nine tenths of the second half. So few runs find a large risk and miss a small one.
- The names of the bits are those of the profiles. Other systems share them out differently, cable television among them.

## Conclusion

A square of places carries more bits in the same width because it uses the inside of the circle. Noise takes three decibels for each of them, and that is the smaller part of the price. The larger part is exactness. Phase and level now have to be right at once, and the outermost places tell first when they are not. The receiver of waveglass manages 16-QAM with ease and 64-QAM only if you bring it close. Its own small errors, of the level above all, then cost more than the noise. So look at the corners. If they are as sharp as the middle, all is well. If not, the way they are smeared says what is wrong: along the circle it is the phase, along the radius the level or an amplifier.

## References

<!-- references:begin -->
1. <a id="ref-campopiano1962"></a>C. Campopiano, B. Glazer: [A Coherent Digital Amplitude and Phase Modulation Scheme](https://doi.org/10.1109/TCOM.1962.1088634). *IEEE Transactions on Communications* 10(1), 90-95, 1962.
2. <a id="ref-hancock1960"></a>J. Hancock, R. Lucky: [Performance of Combined Amplitude and Phase-Modulated Communication Systems](https://doi.org/10.1109/TCOM.1960.1097638). *IEEE Transactions on Communications* 8(4), 232-237, 1960.
3. <a id="ref-foschini1974"></a>G. Foschini, R. Gitlin, S. Weinstein: [Optimization of Two-Dimensional Signal Constellations in the Presence of Gaussian Noise](https://doi.org/10.1109/TCOM.1974.1092061). *IEEE Transactions on Communications* 22(1), 28-38, 1974.
4. <a id="ref-leclert1983"></a>A. Leclert, P. Vandamme: [Universal Carrier Recovery Loop for QASK and PSK Signal Sets](https://doi.org/10.1109/TCOM.1983.1095732). *IEEE Transactions on Communications* 31(1), 130-136, 1983.
5. <a id="ref-godard1980"></a>D. Godard: [Self-Recovering Equalization and Carrier Tracking in Two-Dimensional Data Communication Systems](https://doi.org/10.1109/TCOM.1980.1094608). *IEEE Transactions on Communications* 28(11), 1867-1875, 1980.
6. <a id="ref-cho2002"></a>K. Cho, D. Yoon: [On the general BER expression of one- and two-dimensional amplitude modulations](https://doi.org/10.1109/TCOMM.2002.800818). *IEEE Transactions on Communications* 50(7), 1074-1080, 2002.
7. <a id="ref-smith1975"></a>J. Smith: [Odd-Bit Quadrature Amplitude-Shift Keying](https://doi.org/10.1109/TCOM.1975.1092806). *IEEE Transactions on Communications* 23(3), 385-389, 1975.
8. <a id="ref-vitthaladevuni2005"></a>P. K. Vitthaladevuni, M.-S. Alouini, J. C. Kieffer: [Exact BER computation for cross QAM constellations](https://doi.org/10.1109/TWC.2005.857997). *IEEE Transactions on Wireless Communications* 4(6), 3039-3050, 2005.
<!-- references:end -->
