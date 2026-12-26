# Stereo pilot PLL

## Abstract

A station in stereo sends two sounds at once and a thin steady tone that tells how to take them apart. The stage described here finds this tone and turns in step with it. From then on it knows the hidden carrier on which the difference between left and right was sent, and the clock of the text that comes with it. The article explains how a loop can follow a tone that is weaker than the programme beside it, how fast it should be, what a small error does to the stereo, and why a weak station is better heard in mono. Three labs go with it. In the first you catch the pilot. In the second you turn it and lose the stereo. In the third you decide how much of the stereo a noisy station can bear.

**The question of this article:** how does a receiver find a carrier that nobody sends, and when is it better to leave it alone?

- If you wonder why a station changes between stereo and mono, read "How much stereo".
- If you want to know how a loop works, read "The loop" and try the lab under it.
- If left and right seem to be close together, read "What an error does".

## What a station sends

When stereo came to FM, there were millions of receivers with one loudspeaker, and they were to go on working. So left and right are not sent as such. Their sum is sent, where the sound had always been. An old receiver plays it and knows nothing of the rest. The difference is sent above it, on both sides of 38 kHz:

$$
d(t) = M + p\sin\theta + S\sin 2\theta + \dots, \qquad M = \tfrac{L+R}{2}, \qquad S = \tfrac{L-R}{2}
$$
<a id="eq-sent"></a>

The angle $\theta$ grows by 19,000 turns a second. The carrier of the difference, at twice that, is not sent. It would take swing away from the sound and tell nothing. In its place stands the pilot, with about a tenth of the swing, in an empty gap: the sound ends at 15 kHz, and the difference begins at 23. [Eilers, 1961](#ref-eilers1961) described the system for engineers in the year it was introduced in America, and [Csicsatka and Linz, 1961](#ref-csicsatka1961) wrote in the same issue about what a receiver has to do well.

Why 19 and 38? The difference needs 15 kHz on each side of its carrier, and below it the sound and a gap have to fit. So the carrier must lie above 30 kHz and a little more. The higher it lies, the more noise it meets, and the more swing its edges need. And the pilot, at half of it, must fall into the gap. There is not much choice left. The pilot at 19 kHz has 4 kHz of silence on each side, which is what makes it so easy to find.

## Twice the angle

A receiver needs $\sin 2\theta$, and it has $\sin\theta$. The first is made from the second by a rule from school:

$$
\sin 2\theta = 2\sin\theta\cos\theta
$$
<a id="eq-double"></a>

So the whole task is to know the angle of the pilot at each moment. Why not cut the pilot out with a filter and use it as it comes? It can be done, and early receivers did. But a filter narrow enough to keep the programme out delays the pilot, and a little differently as soon as the pilot is a hertz off or the parts get warm. What is needed is the angle without a delay. For this there are loops.

## The loop

A loop has a wave of its own, with the angle $\varphi$. It compares it with what comes in, and if the two drift apart it goes a little faster or slower. [Gruen, 1953](#ref-gruen1953) computed how such a loop settles. Television sets of that time used it to keep the lines of the picture in place.

The comparison is a multiplication:

$$
\overline{d\,\cos\varphi} = \frac{p}{2}\sin(\theta - \varphi)
$$
<a id="eq-compare"></a>

The bar means the mean over a while. Everything in the programme that is not at 19 kHz turns against the wave of the loop and averages out. What stays depends only on the angle between the two. If they are together it is zero. If the pilot is ahead it is positive, if it is behind it is negative.

waveglass divides this by the measured strength of the pilot. Stations send it with 8 to 10 % of the swing, and a loop that did not divide would be faster at one station than at another. The result $e$ then moves the wave:

$$
u_n = u_{n-1} + \omega^2 e_n, \qquad \varphi_{n+1} = \varphi_n + \omega_0 + u_n + 2\zeta\omega\,e_n
$$
<a id="eq-loop"></a>

Here $\omega_0$ is the step of 19 kHz from one sample to the next. The last part corrects the angle at once. The sum $u$ remembers: if the pilot is always a little too fast, $u$ grows until the loop runs as fast as the pilot, and then no error is left at all. Without it the loop would follow a pilot that is off, but always from a small distance.

The number $\omega$ says how fast the loop is, and $\zeta$ how calmly it settles. waveglass takes 20 Hz for the first and 0.71 for the second. With this it goes past the goal once, a little, and stays.

## How fast?

A quick loop finds the pilot sooner. But it follows everything quickly, the noise included. How wide it opens its door to the noise is

$$
B = \frac{\omega_h}{2}\left(\zeta + \frac{1}{4\zeta}\right), \qquad \omega_h = 2\pi\cdot 20\ \text{Hz}
$$
<a id="eq-door"></a>

which gives 67 Hz. If $C$ is the power of the pilot and $N_0$ that of the noise in one hertz beside it, the angle trembles by

$$
\sigma = \sqrt{\frac{N_0 B}{C}}
$$
<a id="eq-shake"></a>

in radians. [Jaffe and Rechtin, 1955](#ref-jaffe1955) looked for the best compromise between the two when they had to follow rockets, whose signal gets weaker and changes its frequency at the same time. [Viterbi, 1963](#ref-viterbi1963) found out how often a loop loses its hold altogether when the noise is strong. [Gupta, 1975](#ref-gupta1975) gives an overview of all that was known by then.

A pilot is an easy case. It moves by no more than 2 Hz, and it does so once, when you tune to the station. A loop of 20 Hz is there within a thirtieth of a second.

<!-- lab:lock -->

## What you hear when you tune

When you go to another station, everything begins at once, and the parts are ready at different times. The sound is there after a few thousandths of a second. The loop holds the pilot after about thirty. But the strength of the pilot and the error are means over a tenth of a second, so it takes a little longer until the receiver trusts what it has. Then the stereo is let in, with a time of three tenths of a second.

So a station always opens in mono and widens within the first second. This is on purpose. If the stereo came as soon as the loop reported anything, it would jump in and out at each weak station you pass on the way.

## What an error does

Suppose the loop is off by the angle $\varepsilon$. The stereo part is brought down by multiplying with $2\sin 2\varphi$, and what comes out is

$$
\overline{2d\,\sin 2\varphi} = S\cos 2\varepsilon
$$
<a id="eq-side"></a>

The difference has become a little smaller. As left is the sum of $M$ and $S$ and right is what is left after taking $S$ away from $M$, a part of each now appears on the other side. How far apart they still are is

$$
D = 20\log_{10}\frac{1 + \cos 2\varepsilon}{1 - \cos 2\varepsilon}
$$
<a id="eq-apart"></a>

An error of 5 degrees still leaves 42 dB, more than a record player can give. At 10 degrees it is 30 dB. waveglass takes this as the limit, and above it it does not call the pilot held. It is a kind law: small errors do almost nothing. The reason is that the cosine is flat at the top.

Two special cases can be tried in the lab. At 45 degrees the cosine is zero, and nothing of the difference is left. Both loudspeakers play the same. At 90 degrees it is minus one. The difference comes back whole but upside down, so left and right have changed places, and no measuring instrument in the receiver would notice. This is why the pilot is defined not only by its frequency but also by its angle: when the carrier of the difference goes up through zero, the pilot has to be at zero, too.

<!-- lab:stereo -->

## Can you hear it?

Stereo that is wrong is harder to notice than noise, because each loudspeaker on its own sounds fine. These help:

- Listen to a speaker in a studio. The voice should stand exactly in the middle. If it is wide or seems to come from no place, the difference has the wrong sign or something is added to it.
- Listen to an old recording in mono. Nothing at all should come from the sides. What you hear there is noise or distortion of the stereo part.
- Listen to applause. It is different on the left and on the right in every moment. If the hall closes to a point when the station gets weaker, you hear the receiver take the stereo back.
- Switch to mono. If the hiss disappears and nothing else does, mono was the better choice.

## How much stereo

The noise is worse than the error. In [the discriminator](stage:fm-discriminator) the noise grows with the square of the frequency, and the difference comes from between 23 and 53 kHz. After [the de-emphasis](stage:de-emphasis) it brings about 117 times as much noise as the sum does. That is 21 dB. A station that is clean in mono can hiss badly in stereo.

It does not have to be all or nothing. If only a part $g$ of the difference is let in, its noise comes with $g^2$:

$$
L' = M + g\,S, \qquad R' = M - g\,S
$$
<a id="eq-mix"></a>

waveglass wants the sound to stay 38 dB over the noise. It measures how far it is over it now, and takes the largest part for which this still holds:

$$
g = \min\left(1, \sqrt{\frac{10^{(\mathrm{SNR} - 38)/10} - 1}{\rho}}\right), \qquad \rho \approx 117
$$
<a id="eq-share"></a>

From 59 dB on you hear full stereo. At 50 dB it is about a third, at 38 nothing. When the station gets weaker, the two sides move together slowly, within about a third of a second, and you do not notice a switch. A lamp that says "stereo" would hide this. waveglass therefore shows how much it takes.

<!-- lab:share -->

## The clock for the text

The pilot has a second duty. [RDS](stage:rds), the text a station sends along, stands at 57 kHz, which is three times the pilot, and its bits come 1187.5 times a second, which is a sixteenth of it. Whoever holds the pilot has the carrier and the clock for the text as well. So the loop counts the turns, and does not forget the whole ones.

This is why it runs even if you listen in mono. If a station sends no pilot at all, the loop turns freely at 19 kHz, and the text is read with that. It is close enough, since the transmitter's clock and that of your radio differ by a few millionths.

## When is there a pilot?

The loop always gives an angle, even for pure noise. So it needs a judgement of its own. waveglass keeps two means over a tenth of a second: how much of the pilot lies along the wave of the loop and how much across it. From the two come the strength and the error that is left. A pilot is held when three things are true:

- It is stronger than 2 % of the swing.
- The angle is off by less than 10 degrees.
- It lies along the wave and not against it.

The third is needed because the comparison is zero for an error of half a turn, too. The loop cannot stay there. The slightest push takes it away, as with a pencil standing on its point. But for a moment it could look like a success.

## An example in numbers

A station in stereo is received so that a full tone in mono would be 38 dB over the noise.

- In the range around the pilot the noise is then 12 dB weaker than the pilot, counted over 1 kHz.
- By equation [(6)](#eq-shake) the angle trembles by 3.8 degrees. Left and right could be 47 dB apart.
- But the noise of the difference would bring the sound down to 17 dB. By equation [(10)](#eq-share) nothing of it is let in, and you hear mono.
- The text of [RDS](stage:rds) cannot be read. It lies three times as high as the pilot, where the noise is nine times as strong.
- You move the antenna, and the station gets better by 12 dB. Now 36 % of the difference comes in. The sides are 7 dB apart, and the noise is still at 38 dB.

So the loop is never what limits the stereo or the text. It holds long after the noise has taken the use out of both.

## In waveglass

The loop, the stereo part and the choice of $g$ are in the library algoglyph, in the module `stereo`. The loop runs at 400 kS/s, once for each sample, with a sine and a cosine each time. The filter behind it, the one for 15 kHz and [the de-emphasis](stage:de-emphasis) are exact copies of those for the sum. Otherwise the sum and the difference would come at different times, and left and right would not part cleanly.

The memory of the loop is limited to 19 Hz to each side. No transmitter is that far off, and without the limit a stretch of noise could carry the loop away, so that it would first have to come back when the station returns.

If you narrow [the channel](stage:channel-filter) or change the volume, the loop keeps its hold. If you tune to another station, it starts anew.

You see the pilot in the panel of [stereo and RDS](feature:stereo-rds), with its strength and the part of the stereo that is let in.

## Limits

- The figures for the noise hold as long as the station is well above it. Near the limit there are clicks, and each of them also shakes the pilot.
- An echo from a hill turns the pilot and the stereo part by different angles. The loop follows the pilot, and the stereo is off although the loop reports no error.
- The share $g$ looks only at the noise. A quiet piece of music would need less stereo than a loud one, and waveglass does not know which it is.
- The lab with the loop takes the pilot alone. In a real station the programme is beside it and disturbs a little as well.
- Some stations send the pilot although their programme is mono. Then the receiver says stereo, and it is right about the pilot only.

## Conclusion

A tone with a tenth of the swing is enough to rebuild a carrier that was never sent. The loop does it by comparing and correcting, thousands of times a second, and forgets the noise because it is slow. It is so good at this that the stereo fails for quite another reason: what the difference brings along is noisy, and the noise is worst where the difference had to be placed so that the old receivers would not notice it. Everything the receiver can do about it is to take as much as the station can bear.

## References

<!-- references:begin -->
1. <a id="ref-eilers1961"></a>C. G. Eilers: [Stereophonic FM Broadcasting](https://doi.org/10.1109/TBTR2.1961.4503160). *IRE Transactions on Broadcast and Television Receivers* BTR-7(2), 73-80, 1961.
2. <a id="ref-csicsatka1961"></a>A. Csicsatka, R. M. Linz: [Factors Affecting Overall Performance of FM Stereophonic Receivers](https://doi.org/10.1109/TBTR2.1961.4503158). *IRE Transactions on Broadcast and Television Receivers* BTR-7(2), 59-66, 1961.
3. <a id="ref-gruen1953"></a>W. J. Gruen: [Theory of AFC Synchronization](https://doi.org/10.1109/JRPROC.1953.274299). *Proceedings of the IRE* 41(8), 1043-1048, 1953.
4. <a id="ref-jaffe1955"></a>R. Jaffe, E. Rechtin: [Design and performance of phase-lock circuits capable of near-optimum performance over a wide range of input signal and noise levels](https://doi.org/10.1109/TIT.1955.1055125). *IRE Transactions on Information Theory* 1(1), 66-76, 1955.
5. <a id="ref-viterbi1963"></a>A. J. Viterbi: [Phase-locked loop dynamics in the presence of noise by Fokker-Planck techniques](https://doi.org/10.1109/PROC.1963.2686). *Proceedings of the IEEE* 51(12), 1737-1753, 1963.
6. <a id="ref-gupta1975"></a>S. C. Gupta: [Phase-locked loops](https://doi.org/10.1109/PROC.1975.9735). *Proceedings of the IEEE* 63(2), 291-306, 1975.
<!-- references:end -->
