# RDS decoder

## Abstract

Beside its music an FM station sends a thin stream of bits: its name, what is on, the time. The bits come at a carrier so high that you never hear them, and so weakly that you would not notice them if you did. This article follows one of them from the station to the letter on the screen. It shows how a bit is found under the noise, how the receiver knows where a word begins although nothing marks the place, how ten extra bits tell a wrong word from a right one, and how some wrong words can even be mended. Two labs go with it. In the first you damage a block and see whether the receiver finds out. In the second you find out how strong a station must be until its name appears.

**The question of this article:** how do you read letters out of noise, and how do you know that they are the right ones?

- If the name of a station does not appear, read "How strong a station must be".
- If a name appears with wrong letters, read "What the check cannot see".
- If you write a decoder yourself, read everything in order.

## Where the bits are

The system was made in Europe for cars. A driver who leaves the reach of one transmitter wants the same programme from the next one, and a radio can only look for it if the stations say who they are. [Kopitz, 1984](#ref-kopitz1984) described it when the first stations began to send it. It had to be fitted into a signal that was already full, and it must not be heard in any receiver that knew nothing of it.

[The pilot](stage:pilot-pll) at 19 kHz marks the sound in stereo, which ends at 53 kHz. Above that there was room. The new carrier was put at three times the pilot, and the speed of the bits was taken from it as well:

$$
f_c = 3 \cdot 19\ \text{kHz} = 57\ \text{kHz}, \qquad R = \frac{f_c}{48} = 1187.5\ \text{bit/s}
$$
<a id="eq-rate"></a>

So whoever holds the pilot has the carrier and the clock already. There are exactly 16 waves of the pilot to each bit.

That is slow. A page of a book would take more than twenty seconds. But the text moves the transmitter by only about 2 kHz, when the sound moves it by up to 75, and so nobody misses anything.

## One bit

A bit is sent as a whole wave, first up and then down, or the other way round:

$$
s(t) = \pm A \sin\left(2\pi \frac{t}{T}\right), \qquad 0 \le t < T, \qquad T = \frac{1}{R}
$$
<a id="eq-wave"></a>

Why not simply up for one and down for zero? A long row of equal bits would then be a standing level, and at that place in the spectrum there would be a constant line. With a whole wave each bit has as much above zero as below. The spectrum has a hole in the middle, exactly at 57 kHz, where some countries already had another signal for traffic news. The price is twice the width.

There is one more trick. A receiver that follows the carrier cannot know if it holds it the right way up. Everything would then be upside down, each one a zero. [Costas, 1956](#ref-costas1956) showed how a carrier can be followed that is not sent at all, and his loop has just this doubt. So the station does not send the bit itself. It sends whether something has changed:

$$
e_n = e_{n-1} \oplus b_n, \qquad b_n = e_n \oplus e_{n-1}
$$
<a id="eq-change"></a>

The sign $\oplus$ means: one if the two differ, zero if they are equal. If everything is upside down, the differences are still the same. For this one pays, too: a single error in $e$ falsifies two bits, $b_n$ and the next one. Remember this pair. It will be met again.

## Finding the bit in the noise

The receiver brings the carrier down to zero with three times the angle of the pilot, takes away everything beyond about 2.4 kHz, and gets the wave of equation [(2)](#eq-wave) covered in noise. To decide for up-down or down-up, it does not look at one place. It multiplies by the wave it expects, and adds up over the whole bit:

$$
a_n = \sum_{k} z_k \sin\left(2\pi \frac{t_k}{T}\right)
$$
<a id="eq-match"></a>

Everything that looks like the wave adds up, and noise partly cancels itself. No other way of adding does better against even noise. If the sum is above zero it was the one, if below the other.

For this the receiver must know when a bit begins. The clock gives the length and not the beginning. So waveglass tries eight beginnings at once, each an eighth of a bit later. At the right one the sums are large, whatever the bits say. At a wrong one half of each bit works against the other. It keeps the strongest, and changes only if another one is at least one and a half times as strong. Otherwise it would hop back and forth between two that are nearly equal, and lose a bit each time.

The carrier may still be turned by an angle, for the text and the pilot do not go through the transmitter in quite the same way. A small loop looks at each finished sum. If a part of it points sideways, the angle is wrong by that much, and is corrected by a twentieth of it.

## How often is a bit wrong?

Let $E$ be the energy of a bit and $N_0$ the strength of the noise beside it. Then the chance for an error is

$$
p = \tfrac{1}{2}\,\text{erfc}\sqrt{\frac{E}{N_0}}
$$
<a id="eq-wrong"></a>

This falls very quickly. If both are equal, one bit in 13 is wrong. With 4 dB more it is one in 79, with 8 dB one in five thousand.

What does it mean for a station? The noise after [the discriminator](stage:fm-discriminator) grows with the square of the frequency. At 57 kHz there is over fourteen times as much of it as at 15 kHz, the highest tone of the sound, and nine times as much as at the pilot. And the text gets no help from [the de-emphasis](stage:de-emphasis). If the text swings by $\Delta$ and the noise has the density $k f^2$, then

$$
\frac{E}{N_0} = \frac{\Delta^2 / 4}{R\, k f_c^2}
$$
<a id="eq-energy"></a>

With the usual 2 kHz, bit and noise are equal at a station whose sound in mono stands 50 dB over the noise. To most ears such a station is clean, and still one bit in 13 is wrong.

## Where does a word begin?

The bits come in blocks of 26, with 16 of text and 10 to check them. Four blocks make a group, and about eleven groups come in a second. But nothing says "here a block begins". There is no pause and no mark. A mark would cost time, and the text could contain it by chance.

The ten check bits do this as well. They are computed from the text in such a way that a division comes out even. Then a fixed word is added, a different one for each of the four blocks. If the receiver takes any 26 bits and divides, it finds one of these words only if it began at the right place. In the wrong place it finds anything.

By chance it finds one, too. There are 1024 possible remainders and five words, one of which is used in place of the third in some groups. So about one wrong place in 200 looks right, and there are more than a thousand places in a second. waveglass therefore believes nobody at first. It notes the place and waits for a second one that fits: a whole number of blocks later, and with the word that has its turn. By chance alone that is very rare. [Massey, 1972](#ref-massey1972) asked in general how a beginning is best found in noise, and showed that it pays to weigh how clear each single bit was. waveglass does not do that. It knows only one and zero.

## Dividing

What kind of division is this? The bits of a block are taken as a long row of coefficients, so that 1011 means $x^3 + x + 1$. One reckons as in school, but one and one make zero. The divisor is

$$
g(x) = x^{10} + x^8 + x^7 + x^5 + x^4 + x^3 + 1
$$
<a id="eq-divisor"></a>

and the check bits are chosen so that the block $c(x)$ leaves just the fixed word $o(x)$. If something was turned over on the way, a pattern of errors $e(x)$ is added to it. The remainder is then

$$
s(x) = \bigl(c(x) + e(x)\bigr) \bmod g(x), \qquad s(x) = o(x) + \bigl(e(x) \bmod g(x)\bigr)
$$
<a id="eq-rest"></a>

The text has dropped out. The remainder speaks of the errors alone. [Peterson and Brown, 1961](#ref-peterson1961) worked out what such a check finds. All errors that lie within ten bits of each other are found, always. This suits the air, where a disturbance hits neighbours. The hardware for it costs next to nothing, and similar checks have guarded files, discs and networks ever since.

## Mending

A remainder that is not right says that there is an error. Could it also say where? The idea goes back to [Hamming, 1950](#ref-hamming1950). He wanted computers that go on when something goes wrong, and do not only stop and report it. If each error to be mended has a remainder of its own, a table is enough. [Meggitt, 1961](#ref-meggitt1961) described a circuit that saves the table, and [Kasami, 1963](#ref-kasami1963) searched for the divisors that are best at short rows of errors.

The divisor of RDS can mend a row of up to five. waveglass only mends one bit or two side by side. That is 26 places for the one and 25 for the other, 51 remainders of 1024. Why no more? Since equation [(3)](#eq-change) makes two neighbours out of each error in the air, a weak station makes nearly nothing but such pairs. And whoever mends more believes more. With rows of up to five, over 300 further remainders would be taken for something that can be mended, and of pure noise about every third block would become a text.

Try it in the lab. One hit is mended. Two are found, but some of them are mended wrongly.

<!-- lab:block -->

## What the check cannot see

If two separate hits leave the same remainder as one hit elsewhere, the receiver mends a third place and has made it worse. Of all pairs of hits in a block, one in nine does this. And of blocks of pure noise, one in twenty leaves a remainder that looks right or can be mended.

So waveglass has further rules:

- The number of a station and its kind of programme are taken only when two groups in a row say the same.
- Each block that cannot be mended counts four, and each good one takes one away. Above 40 the receiver gives up the place and begins to search anew.
- A block that cannot be mended is thrown away. Its group is still used as far as the other blocks go.

The letters of the name have no such rule. Therefore a weak station now and then shows a wrong letter, until the same piece comes again a second later.

## From blocks to letters

The first block of each group is the number of the station. The second says what is in the group, and the other two carry it. waveglass reads three kinds:

- The name, eight letters in four pieces of two. The second block says which piece it is and the fourth has the letters.
- The text, up to 64 letters in sixteen pieces of four.
- The time, once a minute, as a count of days and the hour in world time.

The rest is skipped. Among it are the other frequencies of the same station, for which all this was once invented. You have the whole band in view and do not need them.

If a block gets through with the chance $q$, a piece of the name needs two of them. For the block, all 27 decisions that take part in it have to be right, or all but one:

$$
q = (1-p)^{27} + 27\,p\,(1-p)^{26}
$$
<a id="eq-through"></a>

The second part is what mending brings. The four pieces take turns, and the name is there when the last one has come.

## How strong a station must be

Everything together gives the lab. On the left the sound of the station is still good, and yet nothing comes. A few decibels further everything comes. A radio with text therefore seems to have a switch: the name is there, or it is not.

<!-- lab:letters -->

## A worked example

A station sends its text with a swing of 2 kHz. Its sound in mono stands 54 dB over the noise.

- By equation [(6)](#eq-energy) each bit stands 4 dB over the noise.
- By equation [(5)](#eq-wrong) one decision in 79 is wrong.
- Without mending, 71 blocks of a hundred get through. With it, 95 do.
- If four groups of ten carry the name, it takes 3 seconds without mending and 1.2 with it. If nothing at all went wrong, it would take 0.9.

Now somebody moves the antenna, and 6 dB are lost. The sound is still 48 dB over the noise, and you hear a faint hiss at most. But now only 11 blocks of a hundred get through, although the receiver mends, and the name takes more than two minutes. This is why it seems as if the text were more sensitive than the music. It is.

## Where this lives in waveglass

The stage is in the library algoglyph, in the module `rds`. It works on what the discriminator gives at 400 kS/s, together with the angle of the pilot. After the filter there are 25,000 samples a second left, about 21 for each bit. You see the result in the panel of [stereo and RDS](feature:stereo-rds), and the name stands beside the frequency.

The stage also reports how clear the bits are, as a number between zero and one. For this it squares each sum. As up-down and down-up give the same square, the squares of a real signal all point in one direction, and those of noise in all directions. If this number is high and there is still no text, the station sends something that waveglass does not read.

If a station has no pilot, the carrier is taken from a free 57 kHz. The small loop then has to follow the difference of the two clocks, a few hertz at most.

## Limits

- The formulas hold for even noise. Near a transmitter the text suffers from something else: the loud parts of the music reach up to it when the channel is narrow or the signal comes twice.
- waveglass decides on each bit at once and forgets how clear it was. A receiver that kept this could mend more, and a somewhat weaker station would do.
- The table of letters was copied by hand from the standard. ASCII and the Czech letters are tested, but not each of the others.
- Some stations send changing words in the name, although it was meant to stand still. waveglass then shows what is there at the moment, sometimes half of one and half of the next.
- The number of groups for the name and for the text is up to the station. A text that takes long may be sent seldom.

## Conclusion

RDS gets letters through a place where there is much more noise than anywhere in the sound. It does it by being slow, by borrowing its clock from the pilot, and above all by not trusting anything. Ten bits of 26 carry no text at all. They find the beginning, they find the errors, and they mend the kind of error that is most frequent. That one error becomes two, side by side, is a weakness of the way it is sent, and the decoder makes use of just that. What remains is a hard edge. Below it you hear a good station without a name.

## References

<!-- references:begin -->
1. <a id="ref-kopitz1984"></a>D. Kopitz: [Development of the European VHF/FM Radio-Data System “RDS” for VHF/FM Broadcasting and Car Reception](https://doi.org/10.4271/840090). *SAE Technical Paper Series* 840090, 1984.
2. <a id="ref-costas1956"></a>J. Costas: [Synchronous Communications](https://doi.org/10.1109/JRPROC.1956.275063). *Proceedings of the IRE* 44(12), 1713-1718, 1956.
3. <a id="ref-massey1972"></a>J. Massey: [Optimum Frame Synchronization](https://doi.org/10.1109/TCOM.1972.1091127). *IEEE Transactions on Communications* 20(2), 115-119, 1972.
4. <a id="ref-peterson1961"></a>W. Peterson, D. Brown: [Cyclic Codes for Error Detection](https://doi.org/10.1109/JRPROC.1961.287814). *Proceedings of the IRE* 49(1), 228-235, 1961.
5. <a id="ref-hamming1950"></a>R. W. Hamming: [Error Detecting and Error Correcting Codes](https://doi.org/10.1002/j.1538-7305.1950.tb00463.x). *Bell System Technical Journal* 29(2), 147-160, 1950.
6. <a id="ref-meggitt1961"></a>J. Meggitt: [Error correcting codes and their implementation for data transmission systems](https://doi.org/10.1109/TIT.1961.1057659). *IRE Transactions on Information Theory* 7(4), 234-244, 1961.
7. <a id="ref-kasami1963"></a>T. Kasami: [Optimum shortened cyclic codes for burst-error correction](https://doi.org/10.1109/TIT.1963.1057825). *IEEE Transactions on Information Theory* 9(2), 105-109, 1963.
<!-- references:end -->
