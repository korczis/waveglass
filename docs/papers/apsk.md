---
title: Amplitude and phase shift keying
description: 16- and 32-APSK set their places on two and three rings, for the sake of an amplifier driven near its limit. What the rings gain, what they cost, and how the receiver can come to rest beside them.
members: mode:apsk-16, mode:apsk-32
---
## Abstract

A satellite has little power and an amplifier that must use it well. A square of places is bad for it, as the corners are much stronger than the rest. 16- and 32-APSK put the places on rings instead, four on the inner one, twelve on the next and sixteen on a third. This paper asks what the radii decide. They share the power out between the rings, and so they decide which ring fails first. They also set how much is asked of the amplifier. In white noise the table of 16-APSK in waveglass is nearly one decibel worse than 16-QAM. Behind an amplifier near its limit it has only three quarters of the error of 16-QAM. Then comes an unpleasant finding about the receiver. Rings fit onto themselves at turns that are wrong for the table as a whole, and the loop can come to rest there. 32-APSK is then called locked with nearly every outer symbol in the wrong place. The paper says how often this happened, that the word may come and go there, and how to recognise it. Three labs let you move the rings, drive the amplifier, and watch where the loop comes to rest.

**The question of this paper:** what do rings gain over a square, and what can go wrong with them that cannot go wrong with a square?

- If you receive 32-APSK, read "Where the loop comes to rest" first.
- If you want to know why satellites use rings, begin with the next section.
- The grid that the rings are compared with is the subject of the paper on [quadrature amplitude modulation](paper:qam).

## Places on rings

The table is a set of circles with equally spaced places on each:

$$
a = r_l\, e^{\,j\left(\theta_l + 2\pi k / n_l\right)}, \qquad k = 0, \dots, n_l - 1
$$
<a id="eq-rings"></a>

Ring $l$ has the radius $r_l$ and $n_l$ places, the first of them at the angle $\theta_l$. The mean energy is set to one:

$$
\frac{1}{M} \sum_l n_l\, r_l^2 = 1
$$
<a id="eq-energy"></a>

The radii of waveglass are those of DVB-S2, the standard of satellite television, for one of its codes each. 16-APSK has 4 and 12 places with radii as 1 to 3.15, as for the code of rate 2/3. 32-APSK has 4, 12 and 16 with 1 to 2.84 to 5.27, as for the rate 3/4. The standard gives other ratios for other rates. [Morello and Mignone, 2006](#ref-morello2006) describe the whole system.

Rings are old. [Thomas et al., 1974](#ref-thomas1974) compared 29 tables of amplitude and phase, in white noise and with a limit on the strongest place, before there was a use for them in every household.

## What the radii decide

Two distances fight each other. On a ring the neighbours are a chord apart. Between two rings there is, at the nearest, the gap of the radii:

$$
d_l = 2 r_l \sin\frac{\pi}{n_l}, \qquad d_{l,l+1} \geq r_{l+1} - r_l
$$
<a id="eq-chord"></a>

The second has the sign for "at least", since the places of two rings need not face each other. Make the inner ring smaller, and its four places draw together. Make it larger, and the gap closes. In between lies a best ratio, and it depends on what you call best. At 18 dB in white noise it is 2.5, where one symbol in 1,100 is wrong. With the 3.15 of waveglass it is one in 570, and the inner ring is hit four times as often as the outer.

Why then 3.15? [De Gaudenzi et al., 2006](#ref-gaudenzi2006design) chose the radii for what a code can get through, and not for the fewest wrong symbols. They did so for a rectangular pulse, and they assumed that the sender corrects the bending of its amplifier perfectly beforehand. So the radii are not a remedy for an amplifier that is left uncorrected. With a strong code the single symbol may be wrong quite often.

<!-- lab:rings -->

## The receiver against the formula

Measured as for the other modes: at 40,000 Bd, five seconds for each row, the loop at 10 ‰. The computed share is a sum over all directions from each place to the edges of its region:

$$
P_s = \frac{1}{M}\sum_{a} \frac{1}{2\pi}\int_0^{2\pi} e^{-\rho_a(\vartheta)^2 E_s/N_0}\, d\vartheta
$$
<a id="eq-region"></a>

where $\rho_a(\vartheta)$ is the way from the place $a$ to its edge in the direction $\vartheta$, and $E_s/N_0$ the energy of a mean symbol over the noise in one hertz.

| Mode, a symbol over the noise | Wrong, computed | Wrong, measured | Inner ring, measured | Outer ring, measured |
|---|---|---|---|---|
| 16-APSK, 16 dB | 1.24 % | 1.53 % | 2.4 % | 1.2 % |
| 16-APSK, 18 dB | 0.18 % | 0.22 % | 0.43 % | 0.15 % |
| 32-APSK, 20 dB | 0.68 % | 0.82 % | 1.8 % | 0.1 % |
| 32-APSK, 22 dB | 0.09 % | 0.12 % | 0.28 % | 0.004 % |

The points came close to what noise allows, closer than those of 64-QAM. In both tables a place of the inner ring is missed most often. The outer ring of 32-APSK was missed 4 times in 94,885 symbols at 22 dB. That is rare and not never, and four are too few for a good share.

## What an amplifier does to them

A tube near its limit does two things. It gives less to the strong than it should, and it turns them. [Saleh, 1981](#ref-saleh1981) described both by two short formulas. With the input level $r$ measured so that the output is largest at 1:

$$
A(r) = \frac{2r}{1 + r^2}, \qquad \Phi(r) = \frac{\pi}{3}\,\frac{r^2}{1 + r^2}
$$
<a id="eq-saleh"></a>

On a ring all places are equally strong. So they are pressed and turned together, and the ring remains a ring. What is left is that two rings no longer stand in the right ratio and at the right angle to each other. The sender knows that beforehand and can set its rings the other way, so that the amplifier puts them right. With a square this is far more work, as 16-QAM has three strengths and 64-QAM nine.

The signal of the simulated stations was sent through such an amplifier, without any correction, with the mean power at the input below the limit by the given amount. The receiver read what came out. Its error stands in per cent of the level.

| Below the limit | 16-QAM | 16-APSK | 32-QAM | 32-APSK |
|---|---|---|---|---|
| 3 dB | 17.6 %, no lock | 13.7 %, no lock | no lock | no lock |
| 6 dB | 11.8 %, locked | 8.9 %, locked | 12.3 %, no lock | 14.8 %, no lock |
| 10 dB | 6.5 %, locked | 5.0 %, locked | 6.5 %, locked | 8.4 %, locked |

16-APSK keeps its advantage all the way. 32-APSK does not show any. Its three rings spread more widely than the cross of 32-QAM, and without correction they suffer as much. [De Gaudenzi et al., 2006](#ref-gaudenzi2006) studied such channels with a code and with the distortion corrected, which is how these modes are meant to be used. So do not read the table above as a judgement on DVB-S2. It says what a listener sees whose sender does not correct.

<!-- lab:squeeze -->

## Where the loop comes to rest

The receiver finds its phase by decisions. It looks for the nearest place and asks on which side of it the point lies. Averaged over the table this gives a curve over the angle, and the loop comes to rest where the curve passes through zero in the right direction. For phase keying that is at the places and nowhere else. A table with rings has more such angles.

Turn 16-APSK by 22.6 degrees. The outer ring has a place every 30 degrees, so it is now 7.4 degrees short of fitting again, and its twelve points pull on. The inner ring has a place every 90 degrees and would be halfway at 45. At 22.6 its four points still belong to their own places and pull back. Each of them pulls harder, as they are further off, and there are fewer of them. The detector of the receiver gives each point the sine of its angle, so the two sides balance where

$$
4 \sin\theta + 12 \sin\left(\theta - 30^{\circ}\right) = 0
$$
<a id="eq-balance"></a>

which is at 22.63 degrees. A little before that angle the outer ring wins, a little beyond it the inner one. So the loop is driven back to it from either side and stays. By the detector of the receiver and without noise the error there is 14 % of the level. The limit for the lock is 12. So you see a picture that stands still, smeared, and no lock.

In 32-APSK the same happens at 22.6 degrees too, and worse. The third ring has a place every 22.5 degrees and fits almost exactly. Half of all symbols now lie on a place, each on that of its neighbour. The error is only 6 %, and the limit is 9. The receiver says locked. Every symbol of the outer ring is then read from the wrong place.

How often? The message of the station was given to the receiver at 24 phases spread over a quarter of the circle, 8,000 symbols each time and with the loop at 10 ‰. 32-APSK came to rest beside its places 5 times of 24 without noise and 7 times at 30 dB. At 25 dB it was twice. Without noise it was called locked each time. At 30 dB the error lies right at the limit, and the word came and went: all seven were called locked for between 62 and 73 % of the second half of the run, and three of them at its very end. So neither the word nor its absence tells you much here. With the loop at 25 ‰ it happened in none of 24 runs, neither at 30 dB nor without noise, and the same was true of 50 ‰. 16-APSK was right in all runs. Such a short series does not prove that a wide loop is always right. It does say what to try.

<!-- lab:resting -->

## APSK-16: one ring for the amplifier

[16-APSK](mode:apsk-16) has the speed of 16-QAM, 19,200 bits a second at 4800 Bd. Its strongest places stand only 1.1 dB over the mean, where the corners of 16-QAM stand 2.6. Twelve of the sixteen symbols use the full power. Between the symbols the signal of the station peaked at 4.7 dB, against 5.5 for 16-QAM, so a part of the gain is lost on the way from place to place.

Noise demands more: one symbol in 1,000 is wrong at 18.5 dB, and with 16-QAM at 17.6. The limit of the lock is higher too, 18.5 dB against 16.3, since the rule looks at how much the table differs from itself when it is turned, and two rings differ little. At exactly 18 dB it was hardly ever called locked, though only one symbol in 450 was wrong. If you read the bits by yourself, go by the points there and not by the word.

The carrier was caught from 15 Hz in all of four runs at 10 ‰ in four seconds, and with 25 Hz not at all in two. With 50 ‰ 150 Hz was no trouble. From 200 Hz on the loop found false carriers. At 4800 Bd an offset of 400 Hz turns the table by 30 degrees at each symbol, and that is one place of the outer ring. The receiver said locked and showed an offset near zero. The outer points then stand on their ring as if all were well, each one place further than the last. The inner ring gives it away. It shows twelve points where there should be four.

## APSK-32: three rings, and a trap

[32-APSK](mode:apsk-32) carries five bits, 24,000 a second. The third ring holds half the symbols and stands 2.1 dB over the mean. For one wrong symbol in 1,000 it takes 21.9 dB, 1.2 more than 32-QAM.

Noise hits the inner ring. Its four places have radius 0.24, and the way to an edge is as short as 0.17. The outer ring was hit 4 times in 94,885 at 22 dB in the run above, a place of the inner ring over sixty times as often. An amplifier gives another picture. It presses the outer ring most and turns it furthest. But this ring carries most of the power, and the receiver sets its level and its phase by it. So you see the outer ring nearly in place, and the two others too far out and turned. By computation the middle ring is the first to be misread. So look at how the inner rings stand. If they stand right and are blurred, it is noise. If they are turned and too far from the middle, it is an amplifier. If they are turned and at the right distance, it is the trap of the last section.

The limit of the lock is 21.2 dB, and there the word stood for only 11 % of the second half of four seconds. One decibel higher it was 89. The carrier is found from close by, and even that is not enough. At 4800 Bd, 30 dB and 10 ‰ four runs of four seconds each were made with the carrier 0, 5, 10, 15 and 25 Hz off. All twenty were called locked at the end and showed the right offset. But 13 of them stood beside the places: two, one, four, three and three. With 50 ‰ 100 Hz was caught in two seconds and 150 was not.

And then there is that trap. Two things tell you that you sit in it. The error is 8 to 9 % at 30 dB, where it should be 5. That is right at the limit, so the word comes and goes. And the inner four points and the twelve of the middle ring stand beside their circles while the sixteen outside are sharp. If so, do not wait. In the 24 runs at 30 dB some passed by that angle at the beginning and went on. But which still stood there after 3,000 symbols stood there to the end, after 8,000. Start the receiver again, or set the loop to 25 ‰.

## Rings or a square?

All strengths are for a symbol, $E_s/N_0$.

| | Strongest place over the mean | One symbol in 1,000 wrong | Limit of the lock | Comes to rest beside its places |
|---|---|---|---|---|
| 16-QAM | 2.6 dB | 17.6 dB | 16.3 dB | not seen |
| 16-APSK | 1.1 dB | 18.5 dB | 18.5 dB | not seen |
| 32-QAM | 2.3 dB | 20.7 dB | 19.5 dB | not seen |
| 32-APSK | 2.1 dB | 21.9 dB | 21.2 dB | 7 of 24 at 30 dB |

"Not seen" stands for 24 runs of 8,000 symbols at 30 dB with the loop at 10 ‰, begun at 24 phases and each with its own draw of noise. The limit of the lock is computed for noise alone, and it takes a decibel or two more to hold. With 16 places the exchange is clear: 0.9 dB more signal for 1.5 dB less at the strongest place. On a satellite the second counts more. With 32 the table alone gives little. The gain lies in the correction at the sender and in the codes that were made for it. [Casini et al., 2004](#ref-casini2004) describe a modem for DVB-S2 and how it finds clock and phase. That system sends a known row of symbols before each frame, from which a receiver can tell the right turn.

## An example in numbers

A station sends 32-APSK at 12,500 Bd, a symbol 30 dB over the noise.

- The receiver says locked now and then. The error is 8.7 %.
- At 30 dB noise gives 3 %, and the receiver adds a little. 5 would be right. Something is wrong.
- The sixteen outer points are sharp. The inner four stand between their circles and the axes. So the table is turned by about 22 degrees.
- You set the loop from 10 to 25 ‰ and start again. The error falls to 5.3 %, and the inner four stand in their circles.
- The four turns that look alike remain, as with every table here. A known word decides.

## In waveglass

Both tables stand in the profiles of the modes, to a thousandth of the level. The [symbol receiver](stage:symbols) has no step of its own for rings. It decides for the nearest place, as for a grid. It looks for no known symbols, and it does not try a second phase when the error stays high. That would be the way out of the trap, and it is not built.

## Limits

- The radii are those of two codes of DVB-S2. With another ratio the numbers differ, and a receiver with this table then shows a ring beside its places.
- A DVB-S2 signal cannot be read here. Its symbols are scrambled and framed, it runs at millions of symbols a second, and its codes are not in the program. Only the table was taken.
- The amplifier is a model without memory, and it is not corrected. A real one behind a filter bends more.
- The places of rest were computed without noise and then looked for in the receiver with one message of one station. The counts, 5, 7 and 2 of 24, depend on that message. The 13 of 20 came from another message at another speed.
- Four runs at an offset are four draws of noise, two with the carrier above the dial and two below, begun at 0, 20, 50 and 70 degrees.
- The shares wrong come from one run each. At 0.12 % these are some 220 symbols.
- The labs on the rings and the amplifier know only the places. The signal between them, which goes higher, is not in them.

## Conclusion

Rings are a concession to the amplifier. With two of them nearly all places are equally strong, and behind a tube near its limit 16-APSK keeps a cleaner picture than 16-QAM. In plain noise it is the worse of the two. With three rings the table alone gains nothing that we could measure, and needs the correction and the code it was designed with. For the listener the rings bring a danger that grids of this size did not show. A ring fits onto itself more often than the table does, and a loop that only compares with the nearest place can be content with that. So the word "locked" is not enough for 32-APSK. Look at the error, and at the four points in the middle.

## References

<!-- references:begin -->
1. <a id="ref-morello2006"></a>A. Morello, V. Mignone: [DVB-S2: The Second Generation Standard for Satellite Broad-Band Services](https://doi.org/10.1109/JPROC.2005.861013). *Proceedings of the IEEE* 94(1), 210-227, 2006.
2. <a id="ref-thomas1974"></a>C. Thomas, M. Weidner, S. Durrani: [Digital Amplitude-Phase Keying with M-Ary Alphabets](https://doi.org/10.1109/TCOM.1974.1092165). *IEEE Transactions on Communications* 22(2), 168-180, 1974.
3. <a id="ref-gaudenzi2006design"></a>R. De Gaudenzi, A. Guillén i Fàbregas, A. Martinez: [Turbo-coded APSK modulations design for satellite broadband communications](https://doi.org/10.1002/sat.841). *International Journal of Satellite Communications and Networking* 24(4), 261-281, 2006.
4. <a id="ref-saleh1981"></a>A. A. M. Saleh: [Frequency-Independent and Frequency-Dependent Nonlinear Models of TWT Amplifiers](https://doi.org/10.1109/TCOM.1981.1094911). *IEEE Transactions on Communications* 29(11), 1715-1720, 1981.
5. <a id="ref-gaudenzi2006"></a>R. De Gaudenzi, A. Guillen i Fabregas, A. Martinez: [Performance analysis of turbo-coded APSK modulations over nonlinear satellite channels](https://doi.org/10.1109/TWC.2006.1687763). *IEEE Transactions on Wireless Communications* 5(9), 2396-2407, 2006.
6. <a id="ref-casini2004"></a>E. Casini, R. De Gaudenzi, A. Ginesi: [DVB-S2 modem algorithms design and performance over typical satellite channels](https://doi.org/10.1002/sat.791). *International Journal of Satellite Communications and Networking* 22(3), 281-318, 2004.
<!-- references:end -->
