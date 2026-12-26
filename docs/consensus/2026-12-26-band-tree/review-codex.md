The priorities and recommendations below are **my judgement**, based on the two screenshots and your description. I have no measured usability evidence.

### A. Three worst faults, worst first

1. **Finding a known band requires knowing its classification.** Someone looking for railway radio must guess which branch contains it.
2. **The numbers have ambiguous meanings.** The grey 19 means places, the blue 4 means signals, and an absent number leaves the receiver’s coverage unclear.
3. **The deepest level is difficult to scan.** Nineteen nearly identical NFM rows, wrapping frequencies and repeated units make it easy to select the wrong range.

### B. Finding

Yes. Put a sticky **Filter bands** field immediately above the tree, separate from the frequency input that tunes the radio. Match names at every level, Czech and English aliases where available, modulation and frequencies contained in actual intervals, accepting decimal commas and points and ignoring diacritics. Show matching leaves with their ancestors expanded, and all descendants when a parent matches. Clearing the filter restores the previous expansion and scroll position without retuning.

### C. Closed branches

Show the name and explicitly labelled leaf count, with a second line giving frequency limits and indicating gaps where applicable. Show distinct detected signals within the visible portion as `3 in view`, `0 in view` only after measurement, and `Outside view` when there is no overlap. Show partial receiver support as `⊘ 3/19` with an accessible explanation, and `Not received` when the entire branch is unsupported.

### D. Keyboard and screen reader

Keep native `details` and `summary` with nested lists and real buttons for tuning. This is a disclosure hierarchy with actions, and the ARIA tree pattern would require implementing and maintaining an entire composite keyboard interaction model. Expose the tuned leaf through `aria-current`, give counts meaningful spoken labels, and never move keyboard focus when the dial changes or announce every signal update.

### E. Persistence

Remember manually expanded branches and explicit closures by stable data ID, including a closure of the current band until the dial leaves it. Restore the scroll anchor if the tuned band is unchanged. Forget the filter, temporary search expansions, automatically opened branches and all measured signal counts.

### F. Density and alignment

On desktop, remove repeated MHz from leaves, put the unit in the sticky heading, use tabular numerals, prohibit wrapping within ranges and give modulation a fixed right-aligned column. Reduce indentation at the third level. On the phone, give `Rozhlas FM` and its signal count one line, frequency and mode another, with a separate 44 px information target. Treat 32/44 px as minimum heights.

### G. What established tools do better

From memory, SDR++ displays band plans against the frequency scale, and KiwiSDR makes frequency annotations directly selectable. Connect the tree and spectrum bidirectionally. Hovering or focusing a band should outline its visible extent without tuning, and selecting a band label on the spectrum should reveal its tree row. I am unsure whether any of these programs handles partial-coverage counts particularly well.

### H. Strongest objection

The extra information can defeat the purpose of a compact tree. At 256 px, two-line branches and several kinds of count could make browsing slower, especially for newcomers. My judgement is that filtering, unbroken frequencies and truthful coverage indicators deserve priority over showing every branch’s numerical limits.
