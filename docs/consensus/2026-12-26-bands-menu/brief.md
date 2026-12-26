# Question: the bands menu of a software-defined radio page

You are a senior interaction designer. Answer from this text only; do not read files or run tools.

Public, open-source page "waveglass": spectrum, waterfall and receiver in the browser. Flowbite 4 semantic tokens, Tailwind 4, Alpine.js. English and Czech. 390 px phone to 1600 px desktop, light and dark.

## Today
A 256 px pane ("Tune") beside a 64 px icon rail; on a phone it is a drawer 320 px wide. It holds a plain list "BANDS" (FM broadcast WFM, Airband AM, 2 m amateur NFM, Marine VHF NFM, 433 MHz ISM, PMR446, GSM 900, ADS-B AM, Wi-Fi 2.4 GHz), each row a name, a mode and an info icon that links to the band's page; and under it "SIGNALS IN VIEW", a live list of stations and carriers with level bars. The top bar has a field "Go to frequency in MHz, press /" (desktop only). The owner finds the bands list badly dated and wants it modern, sleek and ergonomic.

## What is known (data)
- Each band comes from a script: label, a sentence about it, centre, mode, step, segments {from, to, name} in MHz (87.5-108; 108-118 and 118-137; 144-146 in 8 parts; ...), channels {name, MHz, what for} (marine has 90, PMR446 16, airband 3, FM none), whether there is anything to hear.
- The band in use, the frequency on the dial, the part of the spectrum the radio sees now (2 to 8 MHz wide), which channels of the band in view are on air now and when each was last heard. For the other bands nothing is known now.
- The range the radio in use can receive (some bands may be out of its reach).

## Required
1. Find by typing: a band's name, MHz, a channel's name or number, what a channel is for. 2. The band in use is shown. 3. A sense of where each band lies in the whole spectrum (87 MHz to 2.4 GHz). 4. What is on air now, only where it is known. 5. Channels reached without opening a tree level by level. 6. Dense, keyboard and touch, 44 px targets on a phone. 7. Nothing typed by hand per band. 8. There is a board of the channels of the band in use elsewhere on the page already; do not repeat it whole.

## Answer in at most 650 words
A. The one layout you would build at 256 px, top to bottom, with what a row holds. B. How typing works: what matches, how results are ranked, what a bare number such as "16" or "145.5" means, what Enter does, keys. C. How to show the place in the spectrum when bands differ by a factor of 25 and some are 0.2 MHz wide. D. On air and last heard. E. What changes on a phone. F. The ARIA pattern (rows have a second action, the link to the band's page). G. Which named source each choice follows, and say plainly where it is your own judgement. H. The strongest objection to your own design.
