# Look

## Abstract

Most of what is in the air says nothing to an ear. A thermometer, an aircraft's transponder, a base station and a Wi-Fi access point all send numbers, and waveglass has a mode for them that gives no sound at all. It only looks. This article asks how far looking gets you. The place of a signal in the spectrum, its width, its shape, its length and its beat are five facts that anyone can read without decoding a single bit, and together they often name the sender. The article shows how to read each of them, how exact it is, and where the picture misleads: a short burst fades in the average, a wide signal hides itself, and a regular one can seem to come at a beat it does not have. Two labs go with it. In the first you find out what an unknown signal is by building another one over it. In the second you take apart a list of bursts in which two senders are mixed.

**The question of this article:** what can be learned from a signal that one does not hear?

- If you see something in the spectrum and want to know what it is, read "The shape says what the bits change" and try its lab.
- If something keeps coming back and you want to know who it is, read "The beat gives a sender away".
- If you only want to know how to use the mode, read "How to look well".

## A mode without a sound

The other modes are receivers. They cut one channel out of the band and turn it into sound, or into [the points of a digital signal](feature:constellation). This one leaves that out. It is used by four [band views](guide:bands) in which there is nothing to hear:

- [433 MHz](band:433-mhz-ism), where remote controls, door contacts and thermometers send for a moment and are silent for minutes.
- [GSM 900](band:gsm-900), where base stations of the mobile network send all the time.
- [1090 MHz](band:ads-b), where every aircraft says who and where it is, in bursts of 120 µs.
- [Wi-Fi at 2.4 GHz](band:wi-fi-2-4-ghz), where networks, headphones and microwave ovens share the same room.

You could put a detector on any of them. The page offers it under "Listen anyway", and it does no harm. You will hear a rattle, a buzz or a hiss, because the ear is told how the strength or the frequency changes, and here these changes are digits. The rattle of a remote control does carry all its bits. But nobody can write them down by ear at five hundred a second.

What is left is the picture. How it is computed is told by three other articles: [the window](stage:window), [the FFT](stage:fft) and [the waterfall](stage:waterfall). Here it is about what can be read from it.

## The place: who may be here

The first fact is the frequency. It is worth more than it seems, because the air is divided up. Which service may use which piece is written down in [the frequency plan](feature:frequency-plan), and in many bands there is a raster on top of it. Carriers of [GSM](signal:gsm) stand 200 kHz apart. If you see one at 947.4 MHz, you can say which number its channel has, and with the number the operator can be looked up.

For this you must know the frequency well enough. Every radio takes its measure from a crystal, and a crystal is wrong by some millionths. If the error is $\varepsilon$, a signal at the frequency $f$ is shown $\varepsilon f$ beside its place. Its channel in a raster of $\Delta$ is certain as long as

$$
\varepsilon f < \frac{\Delta}{2}
$$
<a id="eq-place"></a>

An ordinary crystal is off by up to 20 millionths. At 947 MHz that is 19 kHz, much less than the 100 kHz allowed, so the channel is certain. For Wi-Fi at 2437 MHz it is 49 kHz, and the raster there is 5 MHz. At 433 MHz the receiver is off by less than 9 kHz, but the senders are worse. The cheapest have no crystal at all, and their frequency wanders with the warmth of the hand. The records of waveglass therefore look for them up to 150 kHz to each side of 433.92 MHz.

This is a nuisance and a help. Two remote controls of the same kind that stand 40 kHz apart are two, and they stay two. [Danev et al., 2012](#ref-danev2012) collected what has been tried in this direction: transmitters of one make differ in small faults of their parts, and one can tell them apart by these faults, without reading what they send.

How strong a signal is tells you far less. By the formula of [Friis, 1946](#ref-friis1946) a remote control with 10 mW at a distance of 10 m arrives 47 dB stronger than an aircraft with 250 W at 150 km, although the aircraft sends with twenty-five thousand times the power. Strength mixes power, distance and walls into one number, and none of the three can be taken out again.

## The width: how much it has to say

The second fact is the width. A signal that changes slowly is narrow, and one that changes quickly is wide. For something that is switched in pulses of the length $\tau$, most of the power lies in

$$
B \approx \frac{2}{\tau}
$$
<a id="eq-pulse"></a>

A thermometer sends pulses of half a millisecond, which gives 4 kHz. A transponder sends pulses of half a microsecond, which gives 4 MHz. So the thermometer is a thin line in its band, and an aircraft is a wide smear over half of its view.

What exactly is the width of a signal, though? Every spectrum has skirts that never quite end. [Slepian, 1976](#ref-slepian1976) dealt with this question and with the paradox behind it: nothing that begins and ends can have a strict limit in frequency. His way out is that a width means something only together with a precision of measurement. In practice one names a share of the power, for example 99 %. The first lab does so too.

From the width and the strength follows the most that a sender can say. [Shannon, 1949](#ref-shannon1949) gave the limit:

$$
C = B \log_2\left(1 + \frac{S}{N}\right)
$$
<a id="eq-most"></a>

For 4 kHz and 20 dB over the noise that is 27 thousand bits a second. A real thermometer needs 79 ms for its 36 bits, which is 460 bits a second, a sixtieth of it. This is typical. Cheap things waste the air, and expensive networks come near the limit. The limit helps you when you guess: what is 4 kHz wide and 20 dB over the noise is no video.

## The shape says what the bits change

A sender can lay its bits upon three things: the strength of the wave, its frequency or its phase. Each leaves a shape of its own.

- [On and off](modulation:ook). A sharp line stands in the middle, with a low hill around it. The line is the carrier, which is there half of the time. The hill comes from the changes. This is how remote controls and thermometers send.
- [Between two frequencies](modulation:fsk). Two humps, with a hollow between them. Pagers and some weather stations do it.
- [The phase](modulation:psk). One round hill without a line. The wave is there all the time, but as often turned as not, so on average nothing is left of its carrier.
- [Many carriers at once](modulation:ofdm). A flat table with steep edges. [Weinstein and Ebert, 1971](#ref-weinstein1971) showed that hundreds of slow carriers side by side can be made and taken apart with one Fourier transform. Wi-Fi and the newer mobile networks do so. A network of 20 MHz has 52 of them, 312.5 kHz apart, and together they are 16.6 MHz wide.
- [A slide](modulation:css). In the waterfall there are slanted lines, one after the other. This is how [LoRa](signal:lora) sends.

For two frequencies the picture can be measured. The humps stand $2\Delta f$ apart, where $\Delta f$ is the swing to one side. The hollow between them can be seen if they are further apart than the bits are quick:

$$
h = \frac{2\,\Delta f}{R} > 1
$$
<a id="eq-humps"></a>

Here $R$ is the number of bits a second. [Bennett and Rice, 1963](#ref-bennett1963) computed these spectra exactly, and also found that sharp lines grow out of the humps when $h$ is a whole number. If $h$ is small, the two humps melt into one. GSM goes to this end on purpose. It takes $h = 0.5$ and rounds off the changes as well, as [Murota and Hirade, 1981](#ref-murota1981) proposed, so that its 271 thousand bits a second fit between two neighbours 200 kHz apart. In the picture it is a hill, and no one would guess that it is made of a frequency.

There are programs that recognise a modulation without help. The survey of [Dobre et al., 2007](#ref-dobre2007) puts them into two groups. Some work out how likely the samples would be under each candidate, the others measure some features and decide by them. What you do with your eyes is the second way.

<!-- lab:guise -->

## What a coarse view takes away

The last task of the lab shows the limit of all this. In a picture whose bins are wider than the signal there is no shape any more. What you see is the shape of the bin.

How fine the picture is depends on the rate and on the length of the block. In the view of GSM the radio takes 20 million samples a second. With blocks of {{default_fft}} a bin is 4.9 kHz wide, and since the page draws {{display_bins}} points, each stands for 19.5 kHz. A carrier of GSM gets about ten points, enough for a hill. A thermometer would be half a point wide. That is why the view of 433 MHz opens with 2 million samples a second and not with twenty.

A second thing is lost in time. One look of the radio is the average of {{spectra}} spectra, and it lasts

$$
D = \frac{M N}{f_s}
$$
<a id="eq-look"></a>

At 8 million samples a second this is 4.1 ms. A burst of the length $L$ that is shorter than the look is averaged with the silence around it and loses

$$
\delta = 10 \log_{10} \frac{D}{L}
$$
<a id="eq-thin"></a>

For the 120 µs of an aircraft these are 15 dB. The page's own analyser was run on such a burst. One that stood 30 dB over all the noise of the view came out between 8 and 10 dB over the floor, below the {{open_db}} dB at which a panel notes a signal. Noise alone reached 4 dB. So only aircraft that are very strong leave a mark in the picture.

The third thing concerns wide signals. The page takes for the noise the level that half of the points stay under. This works as long as most of the view is empty. A Wi-Fi network fills 16.6 of the 20 MHz. In the same test a network 12 dB over the noise raised the floor by those 12 dB and then stood 5 dB over it. The number said "weak" of a signal that filled the view. If the floor jumps, look at the levels on the scale and not at the distance from the floor.

## How long, and how often

The fourth fact is the length. A picture that is renewed {{frame_hz}} times a second gives it to a tenth of a second. That is enough to tell a press of a button, which takes 0.2 s, from the report of a thermometer, which takes a whole second because it is repeated twelve times.

What is shorter than the pause between two looks is met only by chance. How large that chance is, the article about [the bands](guide:bands) works out. For an aircraft it is 4 %. A transponder sends about four messages a second, so of the 250 in a minute the picture meets about ten.

It gets strange when the sender is regular too. An access point of a Wi-Fi network announces itself, as a rule every 102.4 ms. If the radio looked exactly every 100 ms, each announcement would come 2.4 ms later against the look than the one before it. It would be met once or twice, then missed for a long time, and met again after

$$
P_{\mathrm{seen}} = \frac{T P}{\lvert P - T \rvert}
$$
<a id="eq-beat"></a>

With $T$ = 100 ms and $P$ = 102.4 ms that is 4.3 s. You would note a sender that calls every four seconds, and there is none. It is the same illusion as the wheels of a coach in a film that seem to turn backwards. The remedy is simple: look at another beat. If a period changes when you change the time between the looks, it belongs to the looks.

## The beat gives a sender away

The fifth fact is the beat, and it is the one that names a single device. A thermometer sends when its clock tells it to, once a minute or so. It does not listen first, and it never waits for anybody. Its clock is as cheap as the rest of it, so each has a period slightly different from all others of its make.

In a band with several of them the list of bursts looks like chance. Fold it, and the order appears. Take a period $P$, and for each burst at the time $t$ keep only the rest

$$
\varphi = t \bmod P
$$
<a id="eq-fold"></a>

If $P$ is right, all the bursts of one sender have the same rest and stand in one column. The others are strewn evenly. Astronomers find pulsars in this way, and [Staelin, 1969](#ref-staelin1969) described how to try many periods quickly.

A period that is wrong by $\delta P$ makes the column lean. In a time $W$ there are $W/P$ rounds, and each shifts by $\delta P$. The column stays within its width $w$ as long as

$$
\delta P < \frac{w P}{W}
$$
<a id="eq-lean"></a>

So the longer you watch, the more exactly you know the beat, and the more carefully you have to search. After four minutes with a beat of 6.44 s and a column of 0.4 s, 0.01 s decide. At half of the right period the column is only half full. At twice the right period it is full, but there are two of them. So take the shortest period that has a full column.

[Aircraft](signal:ads-b) cannot be found like this. A transponder draws each pause by chance, between 0.4 and 0.6 s, so that two of them do not disturb each other again and again.

<!-- lab:rhythm -->

## Reading what is sent

All this was learned without a decoder. What does a decoder add, and why can it not be read from the picture?

A spectrum tells how much power lies at each frequency, and forgets the order in which it came. Exchange two pulses of a remote control, and the picture hardly changes while the code becomes that of another door. The bits are in the order. To get at them one needs the course of the signal in time, without a gap, and the rules by which pulses become numbers. These rules are what a [protocol record](feature:device-protocols) holds.

In waveglass both run side by side. While you look at 433 MHz, a second receiver goes through the same samples and does not rest between two looks. Every quarter of a millisecond it computes a small spectrum of its own. Where a point rises 13 dB over its usual noise, it cuts out a strip about 45 kHz wide, measures the length of each pulse and each gap, and gives them to the records. So a decoder, too, begins with looking. At 1090 MHz another one searches for the four pulses with which [Mode S](protocol:mode-s) opens each message.

The comparison is instructive. The picture sees 4 % of the time, the decoder all of it. The picture needs a burst 10 dB over the floor after the average, while the decoder judges each burst by itself. In return the picture shows everything that is there, and the decoder only what it has a record for. An empty list of devices does not mean an empty band.

A receiver need not stand alone. [Schäfer et al., 2014](#ref-schafer2014) joined the receivers of volunteers into a network, and made from messages that anyone can receive a source for research.

## The way through the receiver

In waveglass the way is short:

- [The window](stage:window) rounds off each block, so that a strong neighbour does not cover a weak signal.
- [The FFT](stage:fft) turns the block into {{default_fft}} levels, and {{spectra}} of them are averaged.
- [The waterfall](stage:waterfall) keeps what has passed.

There it ends. The oscillator, the decimation, the channel filter and the resampler belong to a receiver, and this mode has none. The server drops the one it had as soon as you change to it. The costs show it: only {{frame_hz}} looks a second are computed, and the samples in between are left alone, except by the decoders of the devices. If a program asks the server for the samples of one channel, or the server is set to keep them, the channel is still cut out for it. This is a request of its own and happens beside the mode.

## How to look well

- Begin with the whole band, then go down in the rate until the signal fills a good part of the view. Only then has it a shape.
- Put the centre beside the signal, not on it. The radio's own line stands in the middle.
- For short bursts choose shorter blocks. With 1024 samples a look is four times as short, and a burst loses 6 dB less in the average.
- For a thin line that hardly moves choose longer blocks. Each doubling lifts it by 3 dB.
- Note the time of each burst for ten minutes before you judge a beat.
- Move the gain. What rises faster than the noise is made in your own radio.
- To make sure that a device is yours, take out its battery. It is the surest of all methods.

## An example in numbers

You look at 433 MHz one evening and find something that comes back.

- It stands at 433.918 MHz. By equation [(1)](#eq-place) your radio may be wrong by 9 kHz, so it is one of the many at 433.92.
- It is a sharp line on a low hill, about 4 kHz wide. It is switched on and off, and by equation [(2)](#eq-pulse) its pulses take half a millisecond.
- It stays for ten looks in a row, which is a second. No button is pressed that evenly.
- It comes again after 57 s, and again. A second in 57 is a share of 1.8 % of the time. In this band 10 % are allowed.
- After half an hour you fold the list. By equation [(9)](#eq-lean), with a column of 0.4 s, the period is certain to 13 ms, two parts in ten thousand.
- A neighbour has the same model, with a period of 57.05 s. By the same equation eight minutes are enough to keep the two apart for good.

You know the kind of device, its habits and its number among its like. You do not know the temperature. For that you need [the record of its protocol](protocol:nexus-th).

## In waveglass

The mode has nothing to set. Its step for tuning is 100 kHz, and a signal it has found stays in the list for at least half a minute after it was last seen. The panels beside the dial depend on the band: the list of devices and the log at 433 MHz, the occupancy of the channels for GSM, the map at 1090 MHz.

You can try it without a radio. In the simulated air [a thermometer](station:433-92-mhz) sends every five seconds and [a door contact](station:433-82-mhz) every seven, and [an aircraft](station:1090-mhz) reports every two. The invented carriers of GSM and Wi-Fi come and go as real ones do, but they are plain tones. Their shape teaches nothing.

A test starts the server, changes to this mode and checks that the sound ends while the picture goes on ([native/radio/tests/engine.rs](file:native/radio/tests/engine.rs)).

## Limits

- waveglass does not name a modulation by itself. It shows the picture, and the judgement is yours. If you take a signal for one of phases, you can choose the receiver of that modulation and see whether [the points](feature:constellation) gather. You have to know its symbol rate, because the receiver can say that it is locked at a wrong one too.
- It does not fold the list either. It writes down when a burst came, and the arithmetic of the second lab is not part of the radio.
- Above 10 million samples a second the decoders of devices do not run. In the views of GSM and Wi-Fi there is only the picture.
- The signals of the first lab have no noise, and their bits are drawn by chance. A real sender repeats its preamble, and repetition makes lines in a spectrum.
- The values measured with the analyser come from computed signals and not from an antenna.
- Looking is not harmless because nothing is decoded. When a door contact sends and when a remote control does tells when somebody comes home. Whether you may receive a signal and what you may do with it is a matter of the law of your country.

## Conclusion

A signal that one does not hear still has a place, a width, a shape, a length and a beat. The place says who may be there, the width how much can be said at most, the shape how the bits are laid upon the wave, the length what kind of message it is, and the beat which of many equal devices sent it. None of these needs a key or a decoder. What the picture cannot give is the order of the bits, and with it the meaning. And it has three habits one has to know: it thins out what is short, it takes for noise what fills it, and it sees a false beat in what is nearly as regular as itself. Whoever keeps them in mind will know most senders before a decoder has read the first of them.

## References

<!-- references:begin -->
1. <a id="ref-danev2012"></a>B. Danev, D. Zanetti, S. Capkun: [On physical-layer identification of wireless devices](https://doi.org/10.1145/2379776.2379782). *ACM Computing Surveys* 45(1), 1-29, 2012.
2. <a id="ref-friis1946"></a>H. T. Friis: [A Note on a Simple Transmission Formula](https://doi.org/10.1109/JRPROC.1946.234568). *Proceedings of the IRE* 34(5), 254-256, 1946.
3. <a id="ref-slepian1976"></a>D. Slepian: [On bandwidth](https://doi.org/10.1109/PROC.1976.10110). *Proceedings of the IEEE* 64(3), 292-300, 1976.
4. <a id="ref-shannon1949"></a>C. E. Shannon: [Communication in the Presence of Noise](https://doi.org/10.1109/JRPROC.1949.232969). *Proceedings of the IRE* 37(1), 10-21, 1949.
5. <a id="ref-weinstein1971"></a>S. Weinstein, P. Ebert: [Data Transmission by Frequency-Division Multiplexing Using the Discrete Fourier Transform](https://doi.org/10.1109/TCOM.1971.1090705). *IEEE Transactions on Communication Technology* 19(5), 628-634, 1971.
6. <a id="ref-bennett1963"></a>W. R. Bennett, S. O. Rice: [Spectral Density and Autocorrelation Functions Associated with Binary Frequency-Shift Keying](https://doi.org/10.1002/j.1538-7305.1963.tb00969.x). *Bell System Technical Journal* 42(5), 2355-2385, 1963.
7. <a id="ref-murota1981"></a>K. Murota, K. Hirade: [GMSK Modulation for Digital Mobile Radio Telephony](https://doi.org/10.1109/TCOM.1981.1095089). *IEEE Transactions on Communications* 29(7), 1044-1050, 1981.
8. <a id="ref-dobre2007"></a>O. A. Dobre, A. Abdi, Y. Bar-Ness, W. Su: [Survey of automatic modulation classification techniques: classical approaches and new trends](https://doi.org/10.1049/iet-com:20050176). *IET Communications* 1(2), 137-156, 2007.
9. <a id="ref-staelin1969"></a>D. H. Staelin: [Fast folding algorithm for detection of periodic pulse trains](https://doi.org/10.1109/PROC.1969.7051). *Proceedings of the IEEE* 57(4), 724-725, 1969.
10. <a id="ref-schafer2014"></a>M. Schäfer, M. Strohmeier, V. Lenders, I. Martinovic, M. Wilhelm: [Bringing up OpenSky: A large-scale ADS-B sensor network for research](https://doi.org/10.1109/IPSN.2014.6846743). *Proceedings of the 13th International Symposium on Information Processing in Sensor Networks* 83-94, 2014.
<!-- references:end -->
