# HT12E

## Abstract

This chip is one of the oldest ways to give a remote an address. Eight small switches say who is meant, four buttons say what to do, and the chip sends both as twelve bits. This article follows the twelve bits through the air. The chip does something unusual: it sends the gap first and the pulse after it, and a reader who does not know this reads nonsense that looks almost right. Before each word it is silent for a long time, so long that a receiver must ask itself if the message is over. And it has only 256 addresses. Three labs go with the article. In the first you set the switches and read the word from either side. In the second you slow the clock down until the silence is taken for the end. In the third you count the neighbours.

**The question of this article:** how is a word read whose bits begin with nothing, and how much can eight switches tell apart?

- If your remote is not read, look at "The long silence" and "How strong a signal must be".
- If somebody else's remote rings your bell, read "Eight switches in a street".
- If you write a decoder yourself, begin with "The gap comes first".

## Who sends this, and why

The Taiwanese maker Holtek describes the HT12E in a data sheet of 1996, together with three sisters for infrared light. It names burglar and smoke alarms, garage doors, car doors and other remotes as its uses. The chip has eight pins for an address and four for data. Each pin is tied to one side or left at the other, usually by a row of switches or by a drop of solder. On the receiving side sits a partner chip with the same eight switches. It compares, and if all eight agree it passes on the four data bits.

Nothing has to be learned or stored, and a remote that is lost can be replaced by any other whose switches are set the same way. That was a good idea when memory was dear. Later chips such as [the EV1527](protocol:ev1527) got a number from the factory instead, and Holtek itself made [the HT6P20](protocol:ht6p20), where the switches are burned in. You still find the HT12E in doorbells, in fans, in model kits and in gates that nobody has touched for twenty years. Those in Europe mostly send at 433.92 MHz, in the [433 MHz](band:433-mhz-ism) band.

The chip itself knows nothing of radio. It puts out a voltage that is high or low, and a transmitter beside it is switched on and off by it.

## The gap comes first

The bits are told by length. Each takes three units of the chip's clock $u$. It begins low, and at some point it goes high:

$$
\text{zero} = (1u \text{ low},\; 2u \text{ high}) \qquad \text{one} = (2u \text{ low},\; 1u \text{ high})
$$
<a id="eq-shapes"></a>

Most chips of this kind do it the other way round, with the pulse first. On paper that is a small matter, in the air it is not. The receiver sees only pulses and gaps in turn, and it has to put them together in pairs. If it takes a pulse and the gap after it, as it would for other chips, it holds the end of one bit and the beginning of the next.

What does it read then? Let $b_n$ be the bits. The pulse of bit $n$ lasts $2 - b_n$ units, and the gap of the next one $1 + b_{n+1}$. So the pair is

$$
(2 - b_n,\; 1 + b_{n+1})
$$
<a id="eq-shift"></a>

If both bits are zero, this is $(2, 1)$ and looks like a one. If both are one, it is $(1, 2)$ and looks like a zero. If the two are different, both parts are equally long and the pair is no bit at all. So a reader that begins one run too early sees every pair of equal neighbours upside down, and every change as an error. It never gets twelve bits together, unless they are all the same.

The record of waveglass therefore says that the gap is first. The decoder then leaves out the first pulse of a burst, which belongs to no bit, and pairs what follows. That this one step puts every pair right is proven for all such records, in [the proof of the framing](file:proofs/Waveglass/Framing.lean). In the lab you can take the step or leave it.

<!-- lab:htword -->

## Where a word begins

Before each word the chip is low for a long time and then sends one short pulse:

$$
\text{pilot} = 36u \text{ low}, \qquad \text{start} = 1u \text{ high}
$$
<a id="eq-pilot"></a>

The longest gap inside a word is two units. A gap of 36 cannot be mistaken for that, not even with a bad clock. So the beginning is certain. For most messages this is not so easy. [Massey, 1972](#ref-massey1972) dealt with the case where the mark is made of the same signs as the text and can appear in it by chance. Then one needs a rule to weigh one place against another. Here the mark is something that the text cannot contain. This is the most comfortable kind, and it is paid for in time: the pilot takes as long as all twelve bits together.

A word and a press of $n$ words last

$$
T = (36 + 1 + 36)\,u = 73\,u, \qquad T_n = (73\,n - 36)\,u
$$
<a id="eq-word"></a>

since the first pilot cannot be heard. The data sheet gives a clock of 3 kHz with a resistor of 1.1 megohm. A unit is then 333 µs, a word takes 24 ms, and the four words that are always sent take 85 ms. If the button stays down, they go on.

## The clock

The receiver is not told the clock. The oscillator is set by a resistor, and the voltage has its say as well. waveglass takes the unit from the message, as with [the EV1527](protocol:ev1527): the shortest pulses of a burst that at least three have in common are one unit long. Then each length must agree with its number of units to within 30 %.

Here lies a small trap. The pulses of this chip are one or two units long, where the EV1527 has one and three. The distance is smaller, so the tolerance has to be smaller too. A pulse of one unit may reach up to 1.3, and one of two units begins at 1.4. With 35 % the two would overlap, and some lengths could be read as either.

And there must be a pulse of one unit at all. The start pulse is always one, so every word has at least one. A word full of zeros has only that one, and all its other pulses are twice as long. If the start pulse is damaged in every word, the receiver takes two units for one. The clock then seems to be half as fast, and nothing fits.

## The long silence

The receiver does not only have to find the beginning of a word, but also the end of the message. It listens to one frequency for as long as something comes, and when it has been quiet for a while, it closes the burst and reads it. How long is a while? waveglass waits $Q$ = 25 ms. The words of a press stay in one burst only if the pilot is shorter:

$$
36\,u < Q \qquad u < \frac{25\ \text{ms}}{36} = 694\ \mu\text{s}
$$
<a id="eq-quiet"></a>

The record allows units up to 650 µs. The pilot then lasts 23.4 ms, and there is little to spare. With a clock slower than 694 µs each word would be a burst of its own. waveglass would still count the equal ones together, if each came no more than two seconds after the one before and looked like no other record. But the record takes no such clock, and so nothing is read, although every word came through without a fault.

One could simply wait longer. But two devices that send one after the other would then be joined into one burst, and each reading would come later. And in a longer wait there is more noise, in which a splinter can look like a pulse. The lab lets you weigh this.

<!-- lab:htpilot -->

## Three words of four

Twelve bits carry no check. The data sheet offers none, and the chip has no room for one. So waveglass believes a word when it has come three times, and all twelve bits are equal each time. As a rule the three stand in one burst. If a disturbance has cut the press in two, the words of both parts count together. With only four words in a short press, one of them may be spoiled and not two.

What kind of errors come in the air? They are not even. A foreign sender or a splinter of noise adds something where there was nothing. To make a pulse disappear, two waves would have to cancel each other, and that needs just the right strength and phase. So gaps are filled more often than pulses are lost. For such one-sided errors [Berger, 1961](#ref-berger1961) found a very simple check: count the zeros in the word and send the count along. Errors in one direction can only make the count too high or too low, and are always noticed. For twelve bits it would have taken four more. The chip was made without it, and so repetition has to do the work.

There is one more rule. If all twelve bits are equal, waveglass refuses the word, even if it came four times. A disturbance with an even beat looks like that, and so does a sender that is stuck. It can also be a real remote with all switches to one side and all buttons alike. That one is not heard, and it is better to know it.

## How strong a signal must be

The whole way was simulated: the example of the data sheet, sent four times with a unit of 300 µs, with noise added, then found, cut and read by the receiver itself, 200 presses for each strength.

- With the pulses 7.6 dB over the noise behind the filter, 32 presses of a hundred are read.
- With 8.6 dB it is 71, and with 9.6 dB 95.
- From 10.6 dB on, every press is read.

This is about one decibel better than the EV1527 at the same clock. The message is shorter, so there is less time in which something can go wrong. What goes wrong is the same: noise stays over the cut for a while or pulls a pulse under it. A short splinter is joined to the times around it and does no harm. One that is as long as a pulse of the chip, or one that moves an edge too far, spoils its word. How often noise climbs to a given height was worked out by [Rice, 1944](#ref-rice1944). The chance falls with the square of the height in the exponent, and so three decibels lie between a third of the presses and all of them.

A remote is usually far above that. It has a fresh battery, it is in the same house, and people come closer if it does not work. If yours is not read, the reason is more often the frequency. Old senders have no crystal. They are tuned with a small coil and may lie several hundred kilohertz beside 433.92. The record looks for them within 150 kHz.

## Eight switches in a street

Eight bits are 256 addresses. If somebody within reach has the same one, his button rings your bell. How likely is that? Suppose $n$ others are in reach, and a share $s$ of all owners never touched the switches, so that they stand as they came. If you did not touch yours either, each of the others has your address with the chance $p_f$. If you set yours by chance, it is $p_o$:

$$
p_f = s + \frac{1-s}{256}, \qquad p_o = \frac{1-s}{256}
$$
<a id="eq-each"></a>

and at least one of them has it with

$$
P = 1 - (1-p)^n
$$
<a id="eq-any"></a>

With twelve others and 30 % who changed nothing, the chance is 99 % in the first case and 3 % in the second. So the number of addresses matters much less than the habit of leaving things as they are. How many people really leave them is not known here. The 30 % are an example, and the lab lets you choose.

<!-- lab:htneighbours -->

## An address is not a key

The switches keep neighbours apart. They were never able to keep anybody out. The word is the same with each press, and it is sent in the clear. Whoever has heard it once knows the address, and an old recording says exactly what a new press says.

And even without hearing it there is little to guess. In the language of [Shannon, 1949](#ref-shannon1949secrecy), who asked how much a stranger still does not know, the address is worth

$$
H = \log_2 256 = 8\ \text{bits}
$$
<a id="eq-bits"></a>

at most, and less if many switches stand as they came. For a key that is nothing. Today 128 bits are usual, and each further bit doubles the work of a guess. [Alrabady and Mahmud, 2005](#ref-alrabady2005) went through the ways in which remotes for cars can be attacked. A fixed and short code fails in the two simplest of them, the repeating of what was heard and the trying of all codes.

A better design does not need a longer address. It needs something that is different each time and that only the two partners can compute. [Needham and Schroeder, 1978](#ref-needham1978) put this into its general form for computers in a network: an answer proves something only if it could not have been given yesterday. Two ways are used for remotes. Either the receiver asks a question and the remote answers it with a secret both know, or the remote seals a number that grows with each press. The second way is shown in the article on [the HT6P20](protocol:ht6p20), with a lab.

For a bell or a fan none of this is needed. For a gate it is. If the remote of your gate has a row of switches inside, the gate is only as safe as if the button were outside on the wall, a little hidden. waveglass only listens, and it does not show the address.

## A worked example

The data sheet itself has one: the switches at 1010 0011, the buttons at 1110, and a clock of 3 kHz.

- As numbers the address is 163 and the buttons are 14. The whole word is a3e.
- Seven of the twelve bits are ones and five are zeros. The pulses last $1 + 7 \cdot 1 + 5 \cdot 2 = 18$ units. The wave is on for 18 of 73 units, or 25 % of the time.
- With all switches and buttons at zero it would be 25 units, a third of the time. That costs battery, and it counts where a rule limits how long a sender may be on.
- Read from the wrong side, the word gives 0–––11–0000– and one pulse is left over. Five of the twelve pairs are no bit at all.
- The pilot takes 12 ms. That is well under the 25 that waveglass waits, so the four words lie in one burst. The reading comes 110 ms after the first pulse, and 25 of these are the wait at the end.

Now somebody changes the resistor so that the clock runs at 1.5 kHz, half as fast. A unit is 667 µs, the word takes 49 ms and the pilot 24. By equation [(5)](#eq-quiet) the words would still stay together. But the record allows units up to 650 µs only, and so nothing is read. The remote seems to be dead, although its light still blinks.

## Where this lives in waveglass

The record is [`protocols/ht12e.rhai`](file:protocols/ht12e.rhai). It holds the two shapes, the pilot, the tolerance and the two fields, and its first lines tell from which pages of the data sheet they come. One decoder for all records, [`native/rhai/protocol/mod.rs`](file:native/rhai/protocol/mod.rs), reads it. That a gap may come first was added to this decoder for the two chips of Holtek. How the bursts are found is described with [the EV1527](protocol:ev1527), and what such devices look like on the page under [device protocols](feature:device-protocols).

The two shapes that this chip and the HT6P20 share are the same. What tells them apart is the pilot, 36 units here and 23 there, and the number of bits. A test sends each record's example to all the others and accepts no answer from any of them.

## Limits

- The shapes come from the data sheet. Two recordings of real senders were at hand, and both were read right. That is little to say how far other makers stray from the sheet.
- The simulation knows even noise and a pure wave. A real sender without a crystal drifts, sometimes by more than the filter of the receiver allows.
- The two formulas for the neighbours take the changed switches as set by chance. People like patterns, all up or one down, and so equal addresses are more frequent than computed.
- In reach means something else for each house. A radio hears a doorbell through more walls than the bell itself does.
- Other chips use the same shapes with twelve bits and another meaning. waveglass would call them by this name.

## Conclusion

The HT12E is simple in a way that makes the receiver think. It begins with a gap, so the reader must know where the first pair starts. It is silent for as long as it speaks, so the listener must be patient, but not too patient. It has no check, so the word has to come three times. All of this can be handled. What cannot be repaired by any receiver is the address: eight switches tell apart the rooms of a house and not the houses of a street, and they lock nothing.

## References

<!-- references:begin -->
1. <a id="ref-massey1972"></a>J. Massey: [Optimum Frame Synchronization](https://doi.org/10.1109/TCOM.1972.1091127). *IEEE Transactions on Communications* 20(2), 115-119, 1972.
2. <a id="ref-berger1961"></a>J. M. Berger: [A note on error detection codes for asymmetric channels](https://doi.org/10.1016/S0019-9958(61)80037-5). *Information and Control* 4(1), 68-73, 1961.
3. <a id="ref-rice1944"></a>S. O. Rice: [Mathematical Analysis of Random Noise](https://doi.org/10.1002/j.1538-7305.1944.tb00874.x). *Bell System Technical Journal* 23(3), 282-332, 1944.
4. <a id="ref-shannon1949secrecy"></a>C. E. Shannon: [Communication Theory of Secrecy Systems](https://doi.org/10.1002/j.1538-7305.1949.tb00928.x). *Bell System Technical Journal* 28(4), 656-715, 1949.
5. <a id="ref-alrabady2005"></a>A. I. Alrabady, S. M. Mahmud: [Analysis of Attacks Against the Security of Keyless-Entry Systems for Vehicles and Suggestions for Improved Designs](https://doi.org/10.1109/TVT.2004.838829). *IEEE Transactions on Vehicular Technology* 54(1), 41-50, 2005.
6. <a id="ref-needham1978"></a>R. M. Needham, M. D. Schroeder: [Using encryption for authentication in large networks of computers](https://doi.org/10.1145/359657.359659). *Communications of the ACM* 21(12), 993-999, 1978.
<!-- references:end -->
