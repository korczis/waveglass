# The list of bands: decision

Asked: one external advisor ([its answer](review-codex.md)) and the two sessions working on the same
page. A second external advisor could not be reached.

| Proposal | From | Decision |
|---|---|---|
| Say the limits in MHz in the list | all | Taken, from the band's own parts and channels |
| Mark a band the radio does not receive before a click, and do not tune to it | both | Taken; it stays in its place, so the list does not change with the radio |
| Order by frequency, not by a typed number | the advisor | Taken, then changed by the owner the same day: one tree by the alphabet, frequency only among the places of one use; `order` left the scripts |
| Count the signals observed | the advisor | Taken, and only for a band in view: silence is not claimed of one nobody looks at |
| Two lines a row, 40 px | the advisor | Not taken: name, limits and use fit one line of 32 px, so twice as many bands fit |
| No information icon in every row | the advisor | In part: with a mouse it takes the place of the use on hover or focus; by touch it stays |
| Headings HF, VHF, UHF and a search | the advisor | Later, with more bands than fit one screen |
| Say that Wi-Fi and GSM cannot be listened to | a session, ADR 0022 | Taken: the row says `view` or `data` instead of a mode |
| Stations stand in three places; compact receiver strip; the simulated-radio banner as a badge | both | Not in this change: another branch is changing the stations |

What holds is proven in `proofs/Waveglass/Bands.lean`: a band is called out of range exactly when the
radio receives none of it, a click never asks for a frequency the radio does not have, and no number
stands beside a band nobody looks at.
