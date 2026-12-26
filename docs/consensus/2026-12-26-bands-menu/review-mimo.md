**A. 256 px, top to bottom**
1. Sticky search input (36 px), placeholder "Band, MHz, channel…", "/" hint. 2. Spectrum ruler, 24 px, full width (see C). 3. "In use" card: label, mode chip, step, the radio's current window as a bracket, plus "out of your receiver's reach" state. 4. `BANDS` list, rows 40 px desktop: **left** label + CZ/EN alias, **sub-line** the segment span (`87.5–108 MHz`), **right** mode chip, channel count (`90 ch`), status dot only where known; a 44 px icon-link at the far right for the band page. Groups: *Reachable* / *Out of receiver range* — grouping derived from the range data, not typed. 5. `SIGNALS IN VIEW` unchanged, below.

**B. Typing**
Matches: label and aliases, mode, centre/span MHz, channel name/number, and the channel's "what for". A bare number is parsed first as MHz (`145.5` → the band containing it), then as a channel name/number (`16` → PMR ch 16, Airband 16); the intent is shown as a chip next to the field so `16` and `16 MHz` are never confused. Ranking: exact MHz > exact channel name/number > label prefix > substring > "what for" text. Enter tunes to the top hit (band → centre; channel → its MHz) and keeps focus; Shift+Enter opens the band page. Arrows move `aria-activedescendant`, Esc clears, `/` focuses.

**C. Place in the spectrum**
One log₁₀ axis, 87 MHz → 2.4 GHz, so relative order is honest across a 25× span. Bands narrower than the clamp draw at a 3 px floor (a 0.2 MHz band is a tick, not a 0.002 px line); the clamp never reorders, only floors width. The in-use band's 2–8 MHz window is a bright caret on the ruler with a minimum 8 px bracket plus a label callout, because at log scale it would otherwise be invisible. Tap/click a band on the ruler to select it — the ruler is navigation, not decoration.

**D. On air / last heard**
Only for channels of the band in use: green dot = on air now, amber = last heard (`3 min`, exact time in `title`), grey = known but silent. No status, no zeros, no greyed badges on other bands — silence there means "not monitored", and showing it as data would be a lie.

**E. Phone**
Drawer becomes a full-height sheet; rows 44 px; the search field stays pinned at the sheet top (no `/` shortcut — the field is always visible); the ruler stays full width at 32 px; the band-page icon grows to a 44×44 target; group headers sticky; level bars shorten to one line.

**F. ARIA**
Static bands list: `role="grid"`, rows `role="row"`, two cells — the tuning cell (`aria-selected`) and the band-page link as a real `<a>` with `aria-label="Band page: Marine VHF"`. Grid, not listbox, because a row legitimately holds two actions. Search results: `combobox`/`listbox`/`option` with `aria-expanded`, `aria-controls`, `aria-activedescendant`; Shift+Enter is announced via `aria-keyshortcuts`.

**G. Sources**
Flowbite 4 tokens/components, Tailwind 4, Alpine state (owner's UI rule); WCAG 2.2 AA + APG for combobox and grid; the band script for every value (req. 7); the existing channel board for what not to duplicate (req. 8); the top-bar `/` convention for continuity. **My judgement:** the log ruler with a 3 px floor, the number-parsing rule, ranking order, reach-based grouping, showing no status outside the in-use band, and the grid-over-listbox choice.

**H. Strongest objection**
The floor lies about width: a 0.2 MHz and a 20 MHz band look alike, and at the crowded low end (87–144 MHz) adjacent bands can visually merge, so "where it lies" degrades to ordering rather than measure. Mitigation is hover/focus callouts with exact MHz — which means the ruler is only trustworthy once you touch it.
