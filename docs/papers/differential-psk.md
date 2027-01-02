---
title: Differential phase keying
description: The message of DBPSK, DQPSK, π/4-DQPSK and D8PSK stands in the step from one symbol to the next. What that saves the receiver, what it costs, and when it still goes wrong.
members: mode:dbpsk, mode:dqpsk, mode:dqpsk-pi4, mode:d8psk
---
## Abstract

Four modes of waveglass put no message into the angle of a symbol. They put it into the change from the last symbol to this one. So a receiver may begin anywhere on the circle, and may even lose its place on the way, and still read what follows. This paper asks what is paid for that. A wrong symbol spoils two steps, which costs a few tenths of a decibel. If the receiver multiplies each point by the one before it and does not decide first, it needs no carrier, and the price rises: by the formulas to between 0.7 and 2.8 dB at one wrong bit in 100,000, depending on the number of places. The points of waveglass were read in both ways at one strength for each mode, and the shares of wrong steps come near the formulas. These points had passed the carrier loop. So the product was tried on them, and a receiver without a carrier was not. Then come the cases in which a step is wrong all the same: a carrier that turns on with each symbol, and a mode that is taken for its neighbour. Two labs go with it. In the first you make one accident happen to a message in places and to the same message in steps. In the second you compare three ways of reading.

**The question of this paper:** what does a receiver no longer need to know when the message stands in the steps, and what does it lose?

- If you want to receive one of the four modes, go to its section, and from there to its page.
- If the receiver says locked and every bit makes no sense, read "What a step does not forgive".
- Why a receiver cannot know the phase in the first place is told in the paper on [coherent phase keying](paper:coherent-psk).

## The place and the step

The sender keeps the last symbol it has sent and turns it by the angle that stands for the next bits:

$$
a_k = a_{k-1}\, e^{\,j\varphi_k}, \qquad \varphi_k \in \left\{\theta_0 + \frac{2\pi i}{M}\right\}, \quad i = 0, \dots, M-1
$$
<a id="eq-step"></a>

There are $M$ steps and so $\log_2 M$ bits in each. The angle $\theta_0$ is zero for three of the modes and an eighth of a circle for π/4-DQPSK. What is on the air looks like any other phase keying. A receiver of [QPSK](mode:qpsk) locks to DQPSK, and the other way round, because the points are the same.

The receiver has the carrier at an unknown angle $\psi$. It reads $z_k = a_k e^{j\psi}$ and takes the step between two of them:

$$
z_k\, z_{k-1}^{*} = a_k\, e^{\,j\psi}\left(a_{k-1}\, e^{\,j\psi}\right)^{*} = e^{\,j\varphi_k}
$$
<a id="eq-product"></a>

The unknown angle has dropped out. This was tried on the receiver of waveglass: two seconds of each of the four modes, turned by 30 degrees more in each of twelve runs. All 48 runs locked, and in the 4,000 symbols that were compared in each, every step was right. [Baker, 1962](#ref-baker1962) described sets for telephone lines that sent two bits in each change of the phase, and read them by comparing each element with the one before.

## When the receiver loses its place

Noise can push the carrier loop so far that it settles one place further on. This is called a cycle slip. For a message in places it is a disaster, since every symbol after it is read wrong until something known arrives. For a message in steps only the one step across the slip is lost.

It happens at the edge of reception, and more often with a wide loop. DQPSK at 7 dB, a symbol over the noise, was run through the receiver for five seconds at 40,000 Bd, with the loop at 50 ‰. In the 195,940 symbols that were compared it slipped eleven times. Read as steps, 6 % of the symbols were wrong. Read as places, 63 % were. With D8PSK at 13 dB it slipped nineteen times, and the two shares were 4.5 and 78 %. With the loop at 10 ‰, where waveglass begins, no slip was seen in the same number of symbols at the same strength. The receiver did not say locked in any of these four runs, so on the page you would not have trusted them.

<!-- lab:stumble -->

## What a wrong symbol costs

A single wrong symbol now counts twice, for it ends one step and begins the next. Let $p_j$ be the chance that noise puts a point $j$ places away from where it belongs. A step between two decided points is right when both are wrong by the same number of places:

$$
P_{\mathrm{step}} = 1 - \sum_{j=0}^{M-1} p_j^2 \;\approx\; 2P_s
$$
<a id="eq-twice"></a>

where $P_s = 1 - p_0$ is the share of wrong symbols. The sum supposes that two points have independent noise, as they do behind a matched filter. In the runs above, one half of all wrong steps followed directly on another one, as it must be when they come in pairs.

Twice as many errors sounds like much and is little. The curve of errors falls so steeply that a few tenths of a decibel make up for it. For one wrong bit in 100,000 it takes 0.3 dB. [Weber, 1978](#ref-weber1978) worked out how to do the same for tables with places inside the circle, and that the penalty is smallest when only as much is put into steps as the symmetry of the table asks for.

## Without a carrier at all

If only the angle between two points matters, why decide on each of them first? The receiver can take the product [(2)](#eq-product) as it is and look for the nearest step. Then it needs no loop that follows the carrier. This is how the first systems worked, and how simple receivers still do. Other names for it are phase comparison and differential detection.

The price is that both points bring their noise. With two places there is a simple and exact result:

$$
P_b = \tfrac{1}{2}\, e^{-E_b/N_0}
$$
<a id="eq-two"></a>

with $E_b$ the energy of a bit and $N_0$ the noise in one hertz. For more places [Bussgang and Leiter, 1964](#ref-bussgang1964) gave bounds and an approximation. [Pawula et al., 1982](#ref-pawula1982) found the whole distribution of the angle between two noisy points, and from it a single integral for the share of wrong steps:

$$
P_{\mathrm{step}} = \frac{\sin(\pi/M)}{2\pi} \int_{-\pi/2}^{\pi/2} \frac{\exp\!\left[-\frac{E_s}{N_0}\left(1 - \cos\frac{\pi}{M}\cos t\right)\right]}{1 - \cos\frac{\pi}{M}\cos t}\, dt
$$
<a id="eq-pawula"></a>

$E_s$ is the energy of a symbol, so $\log_2 M$ times that of a bit. In a strong signal the exponents decide, and the product needs more power than the decided places by the factor

$$
G = \frac{\sin^2(\pi/M)}{2\sin^2(\pi/2M)}
$$
<a id="eq-loss"></a>

which is 1 for two places, 1.71 or 2.3 dB for four, and 1.92 or 2.8 dB for eight. It tends to 2, so to 3 dB. [Cahn, 1960](#ref-cahn1960) had derived such a limit for strong signals. It is a limit: at a given share of errors there is a little more or less to pay.

These are the strengths needed for one wrong bit in 100,000, from the exact formulas and with a Gray code:

| Places | Read as places | Steps between decided places | Steps by the product |
|---|---|---|---|
| 2 | 9.6 dB | 9.9 dB | 10.3 dB |
| 4 | 9.6 dB | 9.9 dB | 12.0 dB |
| 8 | 13.0 dB | 13.3 dB | 15.8 dB |

All of them are $E_b/N_0$, the energy of a bit over the noise in one hertz.

<!-- lab:steps -->

## The receiver against the formulas

Do the formulas hold for a receiver that has to find its clock, its level and its carrier first? The points that waveglass gave at 40,000 Bd were read in both ways, 195,940 steps in each run, and compared with what had been sent. The carrier loop had already turned these points. The columns of the product therefore say how well the second way reads such points, and not what a receiver would do that has no loop. They are shares of wrong steps at one strength. The decibels of the table further up were not measured. The computed shares are those of [(3)](#eq-twice) and [(5)](#eq-pawula).

| Mode, a symbol over the noise | Decided, measured | Decided, computed | Product, measured | Product, computed |
|---|---|---|---|---|
| DBPSK, 6 dB | 0.47 % | 0.48 % | 0.98 % | 0.93 % |
| DQPSK, 10 dB | 0.32 % | 0.31 % | 1.78 % | 1.73 % |
| π/4-DQPSK, 10 dB | 0.33 % | 0.31 % | 1.79 % | 1.73 % |
| D8PSK, 16 dB | 0.14 % | 0.13 % | 1.57 % | 1.41 % |

The strength here is that of a symbol, $E_s/N_0$. The receiver comes close to the formula for decided places. With the product it is a little worse, most of all with eight places, since each point also carries the small error that the cut pulse leaves.

There is a way between the two. [Divsalar and Simon, 1990](#ref-divsalar1990) compared not two points but three or more at once, and decided on all their steps together. They found that one or two more points already win back a good part of the loss.

## What a step does not forgive

An angle that is always the same drops out. An angle that grows does not. If the carrier is off by $\Delta$, each symbol is turned by $2\pi\Delta T$ more than the one before it, with $T$ the time of a symbol, and every step is wrong by this angle:

$$
z_k\, z_{k-1}^{*} = e^{\,j\left(\varphi_k + 2\pi\Delta T\right)}, \qquad |\Delta| < \frac{1}{2MT}
$$
<a id="eq-offset"></a>

The condition says when a step still lies nearest to its own place, without noise. At 4800 Bd it is 1200 Hz for two places, 600 for four and 300 for eight, and with noise much less is allowed. [Liu and Feher, 1991](#ref-liu1991) found that four places lose more than 1 dB, at one wrong bit in 10,000, when the carrier is off by over 3 % of the symbol rate. A receiver without a carrier loop has to live with that, so the frequency must be good, or be measured. [Simon and Divsalar, 1989](#ref-simon1989) showed that the turn can be measured over half a symbol, where no message stands, and then be taken out.

The receiver of waveglass has a loop, and that takes the offset out as long as it catches it. In runs of two seconds at 30 dB it caught DBPSK from 200 Hz, DQPSK and π/4-DQPSK from 100 and D8PSK from 50, with its usual width of 10 ‰. These are the ranges of BPSK, QPSK and 8-PSK, since the loop sees the same points.

But a loop can settle falsely. D8PSK with its carrier 600 Hz off was locked after less than a fifth of a second, and the offset shown was 0 Hz. The table then turns by exactly one place from symbol to symbol. Every step is read one place too far, and with the Gray code that is one wrong bit in three, every time. So the steps protect you from a wrong phase and not from a wrong frequency. If everything is locked and nothing makes sense, look whether the signal stands with its middle on the dial.

## DBPSK: the same again, or the opposite

[DBPSK](mode:dbpsk) knows two steps: no turn for a 0, half a turn for a 1. The sender repeats its symbol or inverts it. Whoever listens compares each symbol with the last, and needs to know nothing else.

Among the four this is where the steps cost least. A receiver without any carrier loses 0.7 dB against one that follows the carrier and reads [BPSK](mode:bpsk) by its places, at one wrong bit in 100,000. At weaker signals it loses more, 1.1 dB at one in a thousand. That is a fair exchange where the receiver has to be cheap, or where the phase changes too fast to be followed. It also helps with short messages, as no time is lost until a loop has settled.

The margin for the frequency is the widest as well. A step may be wrong by up to a quarter of a turn. Yet the two results of a wrong carrier lie far apart. At 4800 Bd an offset of 1200 Hz puts every step just between "same" and "opposite", and the receiver of waveglass did not say locked in two seconds. At 2400 Hz every step would come out inverted, but so little of the signal is left in the filter there that it did not lock either.

On the page DBPSK cannot be told from BPSK. The receiver has the same two places, the same limit for its lock, 7.6 dB, and the same range. If a message of BPSK looks like noise, try to read it as steps: take each bit together with the one before it, and write a 1 where they differ. If that gives sense, the sender used DBPSK. The reverse, a running sum, turns steps into places, and there one wrong bit inverts all that follow.

## DQPSK: four steps

[DQPSK](mode:dqpsk) turns by 0, 90, 180 or 270 degrees and sends two bits with each turn. In waveglass they are 00, 01, 11 and 10 in this order, so neighbouring turns differ in one bit.

What a listener gains over QPSK is the fourfold question. QPSK that has locked may stand at any of four turns, and a known word is needed to tell which. With DQPSK there is nothing to ask. You can enter in the middle of a transmission, and after the second symbol the bits are right. Radio systems with many carriers at once like it for this reason, since each carrier would otherwise need a phase of its own.

Without a carrier loop it costs 2.4 dB over QPSK, which is a lot: the sender must put out 1.7 times the power. Therefore good receivers of DQPSK follow the carrier, decide on the places, and take the steps afterwards. Then only 0.3 dB is lost. waveglass does the first half of that. It gives you the points on their places and leaves the steps to whoever reads the message. On the page of the mode the steps are taken by the product, from points without noise, where both ways give the same.

Two steps of half a turn lead through the middle, where the signal vanishes for a moment. That is the weakness DQPSK shares with QPSK. At an offset of 1200 Hz it is called locked now and then, 47 % of the time in a run of two seconds, and nearly every step is then one place too far.

There is no harm in choosing QPSK instead of DQPSK on the page. The points of the one are the points of the other turned by 45 degrees, and the receiver cannot see that. It does matter for what you do with the points.

## DQPSK-PI4: no step without a turn

[π/4-DQPSK](mode:dqpsk-pi4) adds an eighth of a circle to each step. The four steps are 45, 135, 225 and 315 degrees, and never zero. TETRA, the radio of many police and fire services, sends so, and the American digital mobile phones of the nineties did.

Two things follow. First, the signal always moves. Even a long row of equal bits changes the phase at each symbol, and the clock of a receiver finds something to hold on to. Second, no step is half a turn, so the straight way between two symbols never passes through the middle. The nearest it comes is 38 % of the level. With real pulses it is less: in the signal of the simulated station the strength falls to 17 % of its mean level at the weakest moment, and to zero with DQPSK. [Liu and Feher, 1991](#ref-liu1991) found that its spectrum grows back less than that of QPSK behind an amplifier that is driven hard. [Chennakeshu and Saulnier, 1993](#ref-chennakeshu1993) studied its reading without a carrier in the channel of a moving phone.

The places on the plane are eight, but at each moment only four of them are possible. So the signal also locks as [8-PSK](mode:psk-8) and as D8PSK, and all eight rings fill up. Look at the steps: with real D8PSK all eight occur, with π/4-DQPSK only every second one.

The eighth of a circle at each symbol is also the same as a carrier that lies off, by an eighth of the symbol rate. At 4800 Bd that is 600 Hz. Receivers of DQPSK and of π/4-DQPSK, set to the same dial, do not lock to the other's signal. Move the signal down by 600 Hz, and the receiver of DQPSK locks to π/4-DQPSK and reads every step right. Move it up by 600 Hz, and it locks as well, and every step is one place too far. So if you receive one of the two and the offset in the spectrum is an eighth of the symbol rate, you have probably chosen the other.

## D8PSK: eight steps, and little room

[D8PSK](mode:d8psk) has a step every 45 degrees and sends three bits with each: 14,400 bits a second at 4800 Bd. VDL Mode 2, the data link of airliners, is an example.

Everything is narrow here. A step may be wrong by 22.5 degrees and no more. Two points that are compared with each other each bring their noise, and so reading by the product needs 15.8 dB a bit for one error in 100,000, against 13.3 dB between decided places. That is the largest loss of the four, close to the three decibels that are the limit for a great many places. If a bit has 16 dB and the carrier turns by 8 degrees from symbol to symbol, the product has one wrong bit in 1,000, which is one wrong step in 340. At 4800 Bd 8 degrees are 107 Hz.

So D8PSK wants a receiver that follows the carrier. The limit for the lock of waveglass is 16.0 dB for a symbol, as with 8-PSK. At that strength the word still comes and goes, and at 17 dB it stays. It catches the carrier only from 50 Hz at the usual width of the loop. With 50 ‰ it found it from 300 Hz. At 400 Hz it did not go to the truth but to the false carrier next to it: it said locked and showed −200 Hz. Widening the loop therefore helps up to a point and then does harm.

The false carriers lie at every 600 Hz. To see whether you sit on one, move the dial by 600 Hz and compare the sharpness of the points. On the true carrier the error was 3.5 % at 30 dB, on the false one 7 to 8 %, because there the filter stands beside the signal and cuts off one of its sides. This is a better sign than the word "locked", which was said both times.

If a message in D8PSK comes out with one wrong bit in each symbol, always the neighbour's name, it is not noise. Take one place from each step, or add one, and read again.

## Which one?

The numbers are for 4800 Bd and a roll-off of 35 %, so each signal takes 6480 Hz. The strength of a bit is that for one error in 100,000.

| | Bits a second | Lock, a symbol over the noise | A bit, decided places | A bit, product | Carrier caught from |
|---|---|---|---|---|---|
| DBPSK | 4,800 | 7.6 dB | 9.9 dB | 10.3 dB | 200 Hz |
| DQPSK | 9,600 | 10.0 dB | 9.9 dB | 12.0 dB | 100 Hz |
| π/4-DQPSK | 9,600 | 10.0 dB | 9.9 dB | 12.0 dB | 100 Hz |
| D8PSK | 14,400 | 16.0 dB | 13.3 dB | 15.8 dB | 50 Hz |

If you do not know which you have, begin with the fewest places. DBPSK locks with the tables of four and eight as well, DQPSK with that of eight. The reverse was not found in any run of two seconds.

## An example in numbers

A station sends π/4-DQPSK at 4800 Bd. A symbol reaches you 13 dB over the noise, so a bit has 10 dB.

- The lock holds, since the limit is 10 dB for a symbol.
- Read as steps between decided places, one bit in about 130,000 is wrong. By the product it would be one in 2,900.
- Your dial is 80 Hz off. The loop takes that out. Without a loop each step would be wrong by 6 degrees.
- You choose DQPSK by mistake. The receiver does not lock, although everything else is right. You move the dial up by 600 Hz, and it does, and the steps are right.
- A lorry passes, and the loop slips by one place. One step is lost, and the message goes on.

## In waveglass

The four modes are profiles of [the symbol receiver](stage:symbols): a table, a turn from symbol to symbol and three settings. The receiver treats them as places. It finds the carrier by its decisions, as for the modes without steps, and gives the points. It decides no bits of these modes.

On the page of each mode you see a message as steps. The exercise there turns the carrier once, which changes nothing, or a little at each symbol, which does.

## Limits

- The formulas hold for white noise. Where the noise of two symbols is related, or the phase trembles by itself, the two ways of reading differ in another way than shown here.
- The runs had a sender written for the tests, with the clock and the pulse the receiver expects. An echo that comes late by part of a symbol turns two neighbours differently, and no step forgives that.
- The measured shares are from one run each. At the shares given there are at least 240 wrong steps in each, which come in pairs, so they may be a tenth off.
- "Not seen" and "did not lock" are said of runs as long as is given beside them, and of no longer ones.
- The labs leave out the receiver's loops. In the lab of the three ways the first two curves therefore do not move with the slip, as if a loop had taken it out entirely.
- The bits that stand for the steps are those of the profiles. TETRA and others have tables of their own, and the order should be read there.

## Conclusion

A step has two ends, and whatever turns both alike is gone. This frees the receiver from the one question it cannot answer from the points, and it makes a slip into a single error. With a carrier loop the price is 0.3 dB, and it is hard to find a reason not to pay it. Without a loop it is between 0.7 and almost 3 dB, and it grows with the number of places, as both ends bring their noise and the room between two steps shrinks. What grows from symbol to symbol stays. A carrier that is off by a share of the symbol rate is part of every step, and the receiver will call it locked. So the last look belongs to the spectrum and not to the points.

## References

<!-- references:begin -->
1. <a id="ref-baker1962"></a>P. A. Baker: [Phase-modulation data sets for serial transmission at 2,000 and 2,400 bits per second](https://doi.org/10.1109/TCE.1962.6373228). *Transactions of the American Institute of Electrical Engineers, Part I: Communication and Electronics* 81(3), 166-171, 1962.
2. <a id="ref-weber1978"></a>W. Weber: [Differential Encoding for Multiple Amplitude and Phase Shift Keying Systems](https://doi.org/10.1109/TCOM.1978.1094074). *IEEE Transactions on Communications* 26(3), 385-391, 1978.
3. <a id="ref-bussgang1964"></a>J. Bussgang, M. Leiter: [Error Rate Approximations for Differential Phase-Shift Keying](https://doi.org/10.1109/TCOM.1964.1088889). *IEEE Transactions on Communications* 12(1), 18-27, 1964.
4. <a id="ref-pawula1982"></a>R. Pawula, S. Rice, J. Roberts: [Distribution of the Phase Angle Between Two Vectors Perturbed by Gaussian Noise](https://doi.org/10.1109/TCOM.1982.1095662). *IEEE Transactions on Communications* 30(8), 1828-1841, 1982.
5. <a id="ref-cahn1960"></a>C. Cahn: [Combined Digital Phase and Amplitude Modulation Communication Systems](https://doi.org/10.1109/TCOM.1960.1097623). *IEEE Transactions on Communications* 8(3), 150-155, 1960.
6. <a id="ref-divsalar1990"></a>D. Divsalar, M. K. Simon: [Multiple-symbol differential detection of MPSK](https://doi.org/10.1109/26.48887). *IEEE Transactions on Communications* 38(3), 300-308, 1990.
7. <a id="ref-liu1991"></a>C.-L. Liu, K. Feher: [π/4-QPSK modems for satellite sound/data broadcast systems](https://doi.org/10.1109/11.75121). *IEEE Transactions on Broadcasting* 37(1), 1-8, 1991.
8. <a id="ref-simon1989"></a>M. K. Simon, D. Divsalar: [Doppler-corrected differential detection of MPSK](https://doi.org/10.1109/26.20075). *IEEE Transactions on Communications* 37(2), 99-109, 1989.
9. <a id="ref-chennakeshu1993"></a>S. Chennakeshu, G. J. Saulnier: [Differential detection of π/4-shifted-DQPSK for digital cellular radio](https://doi.org/10.1109/25.192386). *IEEE Transactions on Vehicular Technology* 42(1), 46-57, 1993.
<!-- references:end -->
