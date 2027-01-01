# Symbol receiver

## Abstract

A digital signal is a row of symbols, each a point on a plane, sent at a steady pace. The receiver knows the plane and the pace, and nothing else: not when a symbol is there, not how strong it is, not which way is up. This article follows the stage of waveglass that finds all three. It explains the filter that takes the most out of the noise, the loop that finds the moment of each symbol, and the loop that turns with the carrier and is driven by its own decisions. It gives the rule by which the receiver says "locked", what the rule costs at a weak signal, and five cases in which it says so and is wrong. Two labs go with it. In the first you read a symbol too late. In the second you catch a carrier, and then lose it to a false one.

**The question of this article:** how does a receiver find the symbols of a signal that carries no mark to find them by, and when may it believe that it has?

- If the points are a cloud, read "When it says locked" and "What can be set".
- If the points stand still and the message is still nonsense, read "Locked, and wrong".
- If you want to know how it works, read on from here and try the labs.

## What arrives

The sender has a table of places on the plane. For each symbol it takes one of them, $a_k$, and gives it the shape of a pulse. The pulses follow each other every $T$ seconds and overlap. On the way the signal is shifted in frequency by $\Delta$, turned by an angle $\varphi$, and met by noise:

$$
r(t) = e^{\,j(2\pi\Delta t + \varphi)} \sum_k a_k\, g(t - kT) + n(t)
$$
<a id="eq-arrives"></a>

Here $1/T$ is the symbol rate, counted in baud. waveglass begins with 4800 and takes anything from 1000 to 40,000. The shift $\Delta$ is there because no two crystals are the same, and because your dial is not exactly on the station. At 1296 MHz an error of one millionth is already 1.3 kHz.

Nothing in the formula says where a symbol begins. The sum looks alike from every moment. This is the price of a good signal: whatever was put in to help the receiver would take power and width from the message. [Franks, 1980](#ref-franks1980) describes the two searches, for the carrier and for the clock, as one task: the receiver has to estimate from the signal the numbers it needs in order to read it.

## The width comes first

What the radio delivers is millions of samples a second, and most of it is other people's. The stage first cuts out its own channel. Its width follows from the pulse:

$$
B = \frac{1 + \alpha}{T}
$$
<a id="eq-width"></a>

The number $\alpha$ is the roll-off, how gently the spectrum of the pulse ends. With 35 %, where waveglass begins, 4800 Bd take 6480 Hz. The filter passes that whole. It reaches its full rejection one symbol rate further out, so a neighbour that stands closer than that still leaks in a little.

After the filter the rate of the samples is changed so that eight of them, to within a tenth of a per cent, fall on each symbol. All that follows can then count in symbols and need not know the rate.

## A filter shaped like the pulse

The best filter for a known pulse in white noise is the pulse itself, turned round in time. [North, 1963](#ref-north1963) derived it for radar in a report of 1943, and it is called the matched filter. At the right moment it gives

$$
\left(\frac{S}{N}\right)_{\max} = \frac{E_s}{N_0}
$$
<a id="eq-matched"></a>

where $E_s$ is the energy of one symbol and $N_0$ the noise in one hertz, both counted on the plane of $I$ and $Q$. Only the energy counts, not the form of the pulse. No later stage can give back what is lost here.

But the pulses overlap. If the filter smears each of them into its neighbours, the reading of one symbol holds parts of others. [Nyquist, 1928](#ref-nyquist1928telegraph) found for the telegraph what a pulse must do so that this is harmless: it may be as long as it likes, but it has to pass through zero at the moments of all other symbols. The pulse that is used almost everywhere does this:

$$
h(t) = \frac{\sin(\pi t/T)}{\pi t/T}\cdot\frac{\cos(\pi\alpha t/T)}{1 - (2\alpha t/T)^2}
$$
<a id="eq-cosine"></a>

It is made by two filters together. The sender applies one half and the receiver the other, each the square root of the whole in the spectrum. So the same filter is matched to the pulse and keeps the neighbours out. waveglass takes a root raised cosine that is eight symbols long. The true one has no end, and what is cut off leaves an error of its own, about 1.5 % of the level. You see it when there is no noise at all.

The roll-off must be the sender's. With a signal of 35 % and a receiver at 20 or 50 the points move by little more than they do anyhow. At 10 it is about 5 %. So a wrong roll-off seldom stops the reception, but it takes from the reserve.

## When to read

The zeros of [(4)](#eq-cosine) help only if the reading is made exactly between them. The lab shows what happens otherwise. Late by 10 % of a symbol, the neighbours bring in 13 % on average. Late by 25 %, they bring in a third.

<!-- lab:instant -->

## Finding the moment

So the clock has to be found from the signal. waveglass uses the detector of [Gardner, 1986](#ref-gardner1986). It takes two readings for each symbol: one where it believes the symbol, one halfway to the next. If the clock is right and two symbols in a row differ, the reading between them lies in the middle, near zero on average. If the clock is late, it leans towards the symbol that has just come:

$$
e_k = \frac{\mathrm{Re}\left[(y_k - y_{k-1})\, y^{*}_{k-1/2}\right]}{P}
$$
<a id="eq-gardner"></a>

$P$ is the mean power of the readings. Dividing by it makes the loop behave the same for a strong and for a weak station. In a test the level was changed from a thousandth to four times the usual, and the points did not move.

The formula has a second virtue. A turn of the whole signal turns both factors alike and drops out. So the clock can be found before anything is known of the carrier, and the two loops do not wait for each other. [Mueller and Muller, 1976](#ref-mueller1976) showed another way, with one reading for each symbol. It needs the decisions and therefore the carrier first. That is a good exchange where samples are dear, as they were then. Here they are not.

The error goes into a loop like that of [the stereo pilot](stage:pilot-pll). One part moves the next reading at once. The other remembers, and changes the length of a symbol. This memory may move by 1 % and no further. The loop is slow on purpose, 0.2 % of the symbol rate, since clocks do not jump.

The readings fall between the samples almost always. The value there is taken from a curve of the third degree through the four samples around it. [Gardner, 1993](#ref-gardner1993) explains how the timing of a receiver can be moved by such a computation while the clock of the converter runs free. [Erup et al., 1993](#ref-erup1993) worked out which curves are good enough and what they leave behind.

How far may the symbol rate be off? The limit of 1 % is where the memory ends, not what the loop catches. The farther off a signal is, the longer the clock takes to reach it. In runs with QPSK at 4800 Bd and 25 dB, a signal 7 Bd off, which is 0.15 %, was held for good after less than three seconds, one 9 Bd off after about five, and one 12 Bd off after about ten. Until then the receiver says locked for a moment again and again. A signal 1 % off was not found in four seconds with any mode at 4800 Bd. BPSK and DBPSK say locked there too, but never for a tenth of a second. The clock takes its steps symbol by symbol, so a higher rate gives it more of them in the same time: with 37,500 Bd set, QPSK at 37,875 Bd, 25 dB and a roll-off of 50 % was held for good after about 14 seconds. A dense table takes longer: 64-QAM at 30 dB was not found in four seconds with 7 Bd either. Nor is it the same at every rate. At 4800 Bd exactly eight samples fall on a symbol. Where they miss that by up to a tenth of a per cent, the miss is added to what the clock has to make up: with 2442 Bd set, QPSK 0.05 % slower at 27 dB was not yet held in the second half of a run of six seconds. So the rate has to be known. It is a property of the system you are listening to and stands in its description.

## Which way is up

Now there is one point for each symbol, at the right moment and of the right strength. But it still turns, by $2\pi\Delta T$ from one symbol to the next, and nobody knows from where. A carrier could be followed like a pilot, if there were one. A signal whose places are spread evenly around the middle has none: the mean of all symbols is zero.

[Costas, 1956](#ref-costas1956) showed that this is no obstacle, and that a carrier which is not sent can be rebuilt from the two sides of the signal. waveglass does it by decisions. It turns the point by the phase it believes in, takes the nearest place of the table, and asks by which angle the point misses it:

$$
z_k = y_k\, e^{-j\theta_k}, \qquad \varepsilon_k = \frac{\mathrm{Im}\left[z_k\, \hat a_k^{*}\right]}{|\hat a_k|^2}
$$
<a id="eq-decide"></a>

$\hat a_k$ is the place it has chosen. For small errors $\varepsilon$ is the angle itself in radians. It is cut off at 1 on either side. The division makes an outer and an inner place of the same table count alike, but $|\hat a_k|^2$ is never taken as less than 0.05, since near the middle the angle is mostly noise.

The loop then turns on:

$$
u_{k+1} = u_k + K_i\,\varepsilon_k, \qquad \theta_{k+1} = \theta_k + u_{k+1} + \theta_0 + K_p\,\varepsilon_k
$$
<a id="eq-loop"></a>

The memory $u$ holds the frequency, here in radians for each symbol. In hertz it is $u/(2\pi T)$, and this is what the page shows as the offset of the carrier. The program counts in whole turns: it divides $\varepsilon$ by $2\pi$ before the loop and need not do so after it. The memory goes no further than a quarter of a turn for each symbol, which is 1200 Hz at 4800 Bd. The angle $\theta_0$ is for the modes that turn their table on at each symbol, such as [π/4-DQPSK](mode:dqpsk-pi4). For all others it is zero. The two gains follow from one number, the width of the loop $b$ as a share of the symbol rate:

$$
K_p = \frac{4\zeta q}{1 + 2\zeta q + q^2}, \qquad K_i = \frac{4q^2}{1 + 2\zeta q + q^2}, \qquad q = \frac{b}{\zeta + 1/(4\zeta)}
$$
<a id="eq-gains"></a>

with $\zeta = 0.71$, so that the loop passes its goal once and stays. Such loops and their widths are laid out by [Gupta, 1975](#ref-gupta1975).

waveglass begins with a width of 10 ‰. At 4800 Bd that is 48 Hz. The slider goes from 2 to 50 ‰. A narrow loop trembles less: at 20 dB the frequency it reports wavers by 0.1 Hz with 10 ‰ and by 1 Hz with 50. A wide one catches more. In runs of two seconds at 30 dB, a carrier was still caught when it lay this far off:

| Carrier loop | BPSK | QPSK | 8-PSK |
|---|---|---|---|
| 10 ‰ | 200 Hz | 100 Hz | 50 Hz |
| 50 ‰ | 600 Hz | 600 Hz | 200 Hz |

The more places, the less it catches. The loop is told only how far the nearest place is, and with eight of them that is never more than 22.5 degrees. A point that turns fast passes from place to place, and the errors on the two sides cancel almost, but not quite. The little that is left pulls.

So a wide loop finds a station and a narrow one reads it calmly. Between the two you have to move the dial. A new width makes the receiver begin again, with no memory of the carrier it had. In a run QPSK was caught 250 Hz off with 50 ‰. With the loop then set to 10 ‰ it was not found again in two seconds. So read the offset the page shows, move the dial by as much, and only then narrow the loop.

<!-- lab:turning -->

## When it says locked

A loop always has an answer. Whether it is worth anything must be judged apart from it. waveglass keeps a mean of how far the points lie from the places that were chosen for them:

$$
E^2_{k+1} = E^2_k + \frac{|z_k - \hat a_k|^2 - E^2_k}{100}
$$
<a id="eq-evm"></a>

$E$ is the size of the error in shares of the level. While the receiver holds and nothing but noise disturbs it, it is

$$
E \approx \sqrt{\frac{N_0}{E_s}}
$$
<a id="eq-noise"></a>

so 20 dB make 10 %, and 25 dB make 6. The page shows this number. It is the best single measure of a digital signal you have.

Locked is what lies under a limit. If the carrier turns freely, the points are spread around the circle, and $E^2$ has a value that depends only on the table. The receiver takes it as the mean over 64 turns of the table. The limit is the smaller of two numbers: half of that value, and 0.35 divided by the number of places less one, or by two for BPSK. The first decides for QPSK, 8-PSK and the tables of rings, the second for BPSK and the square tables from sixteen places on. For the three simplest this gives:

| Table | Limit for the error | Reached by noise at | Symbols wrong there |
|---|---|---|---|
| BPSK | 42 % | 7.6 dB | 1 in 2800 |
| QPSK | 32 % | 10.0 dB | 1 in 660 |
| 8-PSK | 16 % | 16.0 dB | 1 in 1600 |

The last column shows the attitude. The receiver rather says no. At 9 dB it still follows QPSK, and most symbols are right, but it says locked only for moments, in a run of four seconds for a hundredth of the time. Close to the limit it changes its mind again and again. A code that corrects errors could work well there, if the system has one that is made for it.

The mean begins at 1 and forgets a hundredth at each symbol. So the lock cannot be reported before

$$
k > \frac{\ln E^2_{\lim}}{\ln 0.99}
$$
<a id="eq-soon"></a>

symbols, which is 174 for BPSK, 230 for QPSK and 367 for 8-PSK. In truth it takes longer, since the clock has to settle first. The first lock was read after 450, 510 and 690 symbols. At 4800 Bd the slowest of these is a seventh of a second.

## Locked, and wrong

The judgement asks one question: do the points lie by the places? In five cases the answer is yes and the signal is not received.

**A false carrier.** The points are seen once for each symbol. If the carrier is off by just so much that the table has turned from one place to the next in that time, the points stand still again:

$$
\Delta_m = \frac{m}{M\,T}, \qquad m = \pm 1, \pm 2, \dots
$$
<a id="eq-false"></a>

for a table with $M$ places around a circle. With 8-PSK at 4800 Bd this is 600 Hz. A signal that far from the dial is locked within a fifth of a second, and the page shows an offset of 0 Hz. QPSK has its false carriers at 1200 Hz. There the signal fits the matched filter so badly that it is called locked only now and then. With the loop at 50 ‰ a signal 700 Hz off was not pulled the 700 Hz to the truth but the 500 to the other side. The effect has been known since the first loops of this kind. [Hedin et al., 1978](#ref-hedin1978) worked out where a Costas loop can settle falsely. A narrow loop protects you from being pulled there. Only a look at the spectrum protects you from beginning there: the signal should stand with its middle on the dial.

**A bare carrier.** A steady tone with nothing on it gives one point, always the same. Where the table has a place at that distance from the middle, the loop turns the point onto it, and there it stays. BPSK, QPSK, 8-PSK and the modes of steps without a turn say locked, with an error of zero, and 32-QAM does with one of 5 %. 16-QAM has eight places there, and yet the point comes to rest on a diagonal between two others, where the lock is refused. 64-QAM has no place at the mean level and does not say it, nor do the tables of rings and the modes that turn on at each symbol. On the page you see one dot instead of several.

**A wrong symbol rate.** With BPSK read at another rate than its own, the receiver says locked again and again for a while. The error is then large, a quarter of the level and more, and never settles. A true lock with such an error is a weak signal, and you see that in the spectrum as well.

**A smaller table inside a larger one.** BPSK read as QPSK locks, and so it does read as 8-PSK. Its two places are places of theirs. The other way round it does not work. So if a signal locks with several tables, the one with the fewest places is the likeliest, and the dots on the page help: with too large a table some rings stay empty. It is no proof. A lock says that the points fit the table, and a table that you have not tried may fit them as well.

**A table of rings, held beside its places.** With [32-APSK](mode:apsk-32) the loop has a second place to rest. In twelve runs without noise, each begun at another phase, it settled about 22 degrees beside a right phase three times. That is nearly one place of the outer ring, whose sixteen places then fit again, while the inner ones do not. The error is then 8 % where 5 is usual, and that is still under the limit of 9. With the loop at 25 ‰ all twelve came out right.

## What stays open

Even a true lock leaves one thing open. If the table looks the same after a turn by 180, 90 or 45 degrees, the loop may stand at any of these turns, and which one it is depends on where it began. Nothing in the points can tell. The bits are wrong in a regular way until something known arrives, such as the first word of a frame. [Massey, 1972](#ref-massey1972) worked out how such a word is best found in noise. What the turn does to the bits, and what is done against it, is the subject of the paper on [coherent phase keying](paper:coherent-psk).

waveglass gives you the points and stops here. It makes no bits and reads no message.

## Another way: without a loop

A loop needs time to settle. If a message is only a few hundred symbols long, much of it is over before the lock. [Viterbi and Viterbi, 1983](#ref-viterbi1983) described what to do then. The points of a whole block are stored and raised to the power $M$, in effect. This takes away the modulation, since all $M$ places fall together, and the mean of what is left gives the phase of the block at once.

waveglass has a loop because it is made for signals that go on, and because a loop can be watched: you see the points come to rest. For short bursts it is the wrong tool, and this is a known limit of the stage.

## What can be set

- **The symbol rate.** Set it to the sender's, as exactly as you know it. One per cent off it may not be found.
- **The roll-off.** 35 % is right for many systems. A wrong one costs little.
- **The carrier loop.** Widen it to 25 ‰ or more if the points circle. Once they stand, move the dial by the offset the page shows, and then narrow it again.
- **The table.** Begin with the mode the system uses. If you do not know it, begin with few places.

If nothing helps, look at the spectrum. A digital signal is a flat hill with steep sides and as wide as [(2)](#eq-width) says. A hill of another width has another rate.

## An example in numbers

Take the simulated station at 1296.2 MHz: QPSK, 4800 Bd, roll-off 35 %.

- By [(2)](#eq-width) it is 6480 Hz wide. That is what the page draws over the spectrum.
- Suppose a symbol comes in 20 dB over the noise. By [(10)](#eq-noise) the points lie off by 10 %, and the page says about that.
- Your dial is 100 Hz off. The table turns by 7.5 degrees at each symbol. With the loop at 10 ‰ the lock comes after a second and a half.
- You widen the loop to 25 ‰. Now it takes a sixth of a second.
- The signal fades by 11 dB. The error is 35 % by the formula, over the limit of 32, and the page says "not locked" nearly all the time. The loop still holds. When the signal returns, so does the lock, and no search is needed.

## In waveglass

The stage is the receiver of linear modulations in the library algoglyph, in the module `modem`. The same code runs on the server and in this page, there as WebAssembly. The fifteen modes that use it differ in the table and in the turn from symbol to symbol, and in nothing else.

The loops do not know how the samples were cut into blocks. The position of the next reading is kept as a whole number and a share, apart, so that the rounding is the same for every cut. The same samples give the same points, in the page and on the server.

A frame carries the newest 256 points, enough to see 64 places. The page draws them over the places of the table, in the panel [Constellation](feature:constellation).

## Limits

- The runs in this article were made with the receiver itself and a sender written for the tests, in white noise. A real path has echoes, and there is no equaliser in this stage. An echo that comes late by a good part of a symbol spreads the points, and nothing here can undo it.
- The ranges in which a carrier is caught hold for two seconds and a clear signal. With more time or less noise there is a little more, with a weak signal less.
- The lab with the carrier has the equations of the receiver and its rule for the lock, but it is given one clean point for each symbol. The clock and the filters are left out, so it locks a little sooner and catches a little less than the receiver does.
- The lab with the moment of reading computes with the whole pulse, not with the one cut to eight symbols.
- The receiver takes no amplitude keying on one line and no signal whose two halves are offset against each other. They need other detectors.

## Conclusion

Three unknowns are found one after another, and each loop is made so that it does not need the next one. The clock is found from a product that does not see the carrier. The level is a mean. The carrier comes last and uses all that is known by then, the table included, and this is its strength and its weakness: it asks which place is meant and believes the answer. Hence it needs no pilot and wastes nothing. Hence, too, it can stand still at a wrong carrier and be sure of itself. The number that says "locked" measures how well the points fit the table. Whether it is the right table, the right carrier and the right way up is for you to know, or for the message to tell.

## References

<!-- references:begin -->
1. <a id="ref-franks1980"></a>L. Franks: [Carrier and Bit Synchronization in Data Communication - A Tutorial Review](https://doi.org/10.1109/TCOM.1980.1094775). *IEEE Transactions on Communications* 28(8), 1107-1121, 1980.
2. <a id="ref-north1963"></a>D. O. North: [An Analysis of the factors which determine signal/noise discrimination in pulsed-carrier systems](https://doi.org/10.1109/PROC.1963.2383). *Proceedings of the IEEE* 51(7), 1016-1027, 1963.
3. <a id="ref-nyquist1928telegraph"></a>H. Nyquist: [Certain Topics in Telegraph Transmission Theory](https://doi.org/10.1109/T-AIEE.1928.5055024). *Transactions of the American Institute of Electrical Engineers* 47(2), 617-644, 1928.
4. <a id="ref-gardner1986"></a>F. M. Gardner: [A BPSK/QPSK Timing-Error Detector for Sampled Receivers](https://doi.org/10.1109/TCOM.1986.1096561). *IEEE Transactions on Communications* 34(5), 423-429, 1986.
5. <a id="ref-mueller1976"></a>K. Mueller, M. Muller: [Timing Recovery in Digital Synchronous Data Receivers](https://doi.org/10.1109/TCOM.1976.1093326). *IEEE Transactions on Communications* 24(5), 516-531, 1976.
6. <a id="ref-gardner1993"></a>F. M. Gardner: [Interpolation in digital modems. I. Fundamentals](https://doi.org/10.1109/26.221081). *IEEE Transactions on Communications* 41(3), 501-507, 1993.
7. <a id="ref-erup1993"></a>L. Erup, F. M. Gardner, R. A. Harris: [Interpolation in digital modems. II. Implementation and performance](https://doi.org/10.1109/26.231921). *IEEE Transactions on Communications* 41(6), 998-1008, 1993.
8. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
9. <a id="ref-gupta1975"></a>S. C. Gupta: [Phase-locked loops](https://doi.org/10.1109/PROC.1975.9735). *Proceedings of the IEEE* 63(2), 291-306, 1975.
10. <a id="ref-hedin1978"></a>G. Hedin, J. Holmes, W. Lindsey, K. Woo: [Theory of False Lock in Costas Loops](https://doi.org/10.1109/TCOM.1978.1093959). *IEEE Transactions on Communications* 26(1), 1-12, 1978.
11. <a id="ref-massey1972"></a>J. Massey: [Optimum Frame Synchronization](https://doi.org/10.1109/TCOM.1972.1091127). *IEEE Transactions on Communications* 20(2), 115-119, 1972.
12. <a id="ref-viterbi1983"></a>A. J. Viterbi, A. M. Viterbi: [Nonlinear estimation of PSK-modulated carrier phase with application to burst digital transmission](https://doi.org/10.1109/TIT.1983.1056713). *IEEE Transactions on Information Theory* 29(4), 543-551, 1983.
<!-- references:end -->
