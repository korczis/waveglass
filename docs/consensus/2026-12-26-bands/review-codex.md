This is **my judgement** from the screenshot and constraints, without measured usability evidence.

### A. The row

Use **40 px with a mouse, 52 px on touch**, with the entire row as the target.

```text
FM broadcast                 WFM
87.5–108 MHz               Tuned
```

Set the name at 14 px medium, the range at 12 px with tabular figures, and the mode at 12 px regular. Reserve the lower right for exceptional states, distinguish the open band with a checkmark and background, and remove the information icon.

### B. Order and grouping

With nine bands, use one continuous list ordered by lowest frequency. With forty, introduce sticky HF, VHF, UHF and SHF headings in frequency order, assigning crossing bands by centre frequency. Once the list exceeds one viewport, let the existing frequency search accept band names too, in both languages, and offer a **Receivable only** filter.

### C. Frequency map

Skip it. On a 230 px linear map covering 87–2500 MHz, a 0.2 MHz band occupies 0.019 px and a 100 MHz band occupies 9.5 px. A logarithmic scale still leaves narrow bands effectively invisible, while minimum widths distort their relationship. Draw named band boundaries on the existing spectrum when they enter view.

### D. Unavailable bands

Keep them in their natural position, with explicit **Out of range** or **Partial** text and subdued styling. Keep them keyboard-accessible. Activating an unavailable band shows its limits alongside the receiver’s limits and offers **Choose radio**, leaving playback and tuning untouched.

### E. Stations

The right-hand Stations tab owns the list, including unidentified signals shown by frequency. Keep peaks interactive, revealing names on hover, focus or selection, with selection synchronised between chart and list. Give the left pane entirely to band navigation and band details. Show a count beside a band only for signals actually observed within the visible spectrum, labelled accordingly.

### F. Information icons

Replace all nine icons with one stable detail area below the scrolling list. Hover or keyboard focus previews the description, channel count, listening possibilities and expandable frequency parts, while click or Enter opens the band. On touch, tapping previews the band and a 48 px **Open band** button confirms tuning. Expose the same information through accessible descriptions and announce selection changes.

### G. Five changes to the whole screen, ranked

1. **Compress the receiver header** from 220 px to roughly 112 px, keeping frequency, station identity, mode and essential controls visible
2. **Remove the duplicate station list** and introduce the two-line band browser
3. **Reclaim the orange banner** by keeping a persistent Simulated badge in the radio selector and putting the explanation inside it
4. **Reduce visual framing** by removing nested rounded containers, excessive button outlines and the empty station-information box
5. **Move project links into About** and consolidate secondary receiver settings into one disclosure

Use the reclaimed height for the waterfall. Keep Flowbite semantic surfaces, consistent 4/8 px spacing and fewer competing text weights throughout.

### H. Strongest argument against it

The proposal makes browsing more informative but makes rapid band hopping slower on touch, and the taller rows reduce the number of bands visible at once. Experienced operators may value immediate tuning more than previewing descriptions. I would test that trade-off first, measuring time to reach a known band and accidental retunes while exploring unfamiliar ones.