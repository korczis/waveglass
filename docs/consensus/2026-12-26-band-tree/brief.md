# Question: a tree of 123 radio bands that is the best of its kind

You are a senior interaction designer of professional tools who has used SDR software (SDR#, SDR++, GQRX, SDRangel, OpenWebRX, KiwiSDR, CubicSDR). Answer from this text and the two pictures only; do not read other files, change files or run tools.

Public, open-source page "waveglass": spectrum, waterfall and receiver in the browser. Flowbite 4, Tailwind 4, plain script, English and Czech, wide screen and phone. Users: radio amateurs, and people who never tuned a radio. Pictures: `tree-desktop.png` (1280 x 900, English) and `tree-phone.png` (390 x 844, Czech), with a simulated radio.

## Today
- The left pane "Tune" (256 px) holds the tree of bands, then "Signals in view", then "Frequency plan": who the tuned frequency is given to.
- The tree has three levels: kind (10, e.g. Aviation), use (e.g. Railway PMR), place (e.g. 148.2-149.05 MHz). A use with one place is one row. 10 bands are written by hand as scripts with a page of their own; 113 are derived from the national frequency plan.
- The owner decided: a tree, sorted by the alphabet of the page's language; the places of one use by frequency. This is fixed.
- The branch of the band on the dial opens by itself; a branch closed by hand stays closed while the dial stays in the band. The rest starts closed. What was open is not remembered over a reload.
- A row says name, limits in MHz, and what one does there (WFM, NFM, AM, data, view); a coloured number says how many signals are heard in it now, only while the radio looks at it. A crossed circle marks a band the radio does not receive.
- Rows are 32 px with a mouse, 44 px by touch. Branches are HTML `details` in nested lists. There is no search in the tree; the field at the top of the page takes a frequency.

## Fixed
Everything is derived from data. The radio sees 2 to 20 MHz at once and must never claim silence elsewhere. Colour never carries a meaning alone. Keyboard and screen reader work.

## Answer, each in 1-4 sentences, concretely
A. The three worst faults of this tree as it stands, worst first.
B. Finding: is a filter needed at 123 leaves, where does it stand, what does it match, and what happens to the branches while it is used?
C. A closed branch: what should it say, so that nobody opens it in vain (range, signals heard, not received)?
D. Keyboard and screen reader: native `details`, or the ARIA tree pattern? Decide and say why.
E. What must be remembered over a reload, and what must not?
F. Density and alignment: what would you change in the pictures?
G. What do the best SDR programs or frequency databases do here that this lacks? Say when you are not sure.
H. The strongest argument against your own proposal.
At most 600 words. Say "my judgement" where you know no measured evidence.
