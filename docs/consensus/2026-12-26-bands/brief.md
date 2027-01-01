# Question: a band list that says more in less room

You are a senior interaction designer of professional tools. Answer from this text and the picture only; do not read files or run tools.

Public, open-source page "waveglass": spectrum, waterfall and receiver in the browser. Flowbite 4 (semantic tokens), Tailwind 4, Alpine.js, English and Czech, used on a wide screen and on a phone, by radio amateurs and by people who never tuned a radio. The picture is the page at 1440 x 900 with a simulated radio.

## Today
- Left: a 64 px rail (Tune, Memories, Radio, Sound, About) and a 256 px pane. The Tune pane holds Bands and Signals in view. On a phone the rail is a bottom bar and the pane a drawer.
- A band row is 36 px high: the name, the mode (WFM, NFM, AM) and an information icon. Nothing else. The frequency range, whether the chosen radio receives the band, and what the band is for cost a click on the icon.
- Nine bands today, about forty to come. They stand in the order a number in each file gives.
- The same stations stand in three places: Signals in view, the peaks in the spectrum, and the Stations tab on the right.
- Found wanting by the owner: it looks dated; the ergonomics and the information architecture are weak; it should be denser, more modern and more usable.

## Fixed
1. A band is one file of data: id, label, one-sentence description, centre, mode, tuning step, span to open, channel plan, named parts with their limits in MHz, whether there is anything to hear. The list is drawn from it; nothing about a band is typed into the page.
2. What may be derived: the lowest and highest frequency, the number of channels, the part of the radio spectrum (HF, VHF, UHF, SHF), whether the chosen radio's range covers the band, whether the dial is inside it, how many signals are heard in it now (only when the band is in view: the radio sees 2 to 20 MHz at once and must never claim silence elsewhere).
3. At 390 px a tap target is at least 44 px. With a mouse the rows may be denser.
4. Colour never carries a meaning alone. Keyboard and screen reader work.

## Answer, each in 2-4 sentences, concretely
A. The row: what stands in it, in which place, at which height with a mouse and on a phone? What goes away?
B. Order and grouping with nine bands and with forty. When does a filter or a search earn its place?
C. A small picture of where the bands lie in the spectrum (a frequency map) above or inside the list: worth its room, or decoration? If worth it, how is it drawn when bands are 0.2 MHz and 100 MHz wide between 87 MHz and 2.5 GHz?
D. A band the chosen radio cannot receive: hidden, last, or shown as such? What happens on a click?
E. The same stations in three places: which place keeps them, what does the left pane show instead?
F. The information icon in every row: keep, or what replaces it?
G. The five changes to this whole screen with the largest effect on density and on looking current, in order.
H. The strongest argument against your own proposal.
At most 700 words. Say "my judgement" where no measured evidence is known to you.
