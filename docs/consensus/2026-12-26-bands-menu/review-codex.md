## A. Layout

Keep the 256 px pane. Make it feel like part of the receiver.

- **Tune** with the current band name alongside, persistent even when filtering.
- Sticky search field, `Band, channel or MHz`, with a clear button.
- **Bands** with a shared frequency ruler.
- Nine compact, borderless rows in ascending frequency order.
- **Signals in view**, retaining the existing live list.

A desktop row is 48 px high.

```text
  2 m amateur          NFM   ⓘ
  144–146 MHz
  ──────━─────────────────
```

The thin line is a spectrum locator. The whole row except ⓘ tunes. The active row has a tinted surface, leading accent and checkmark. Use Flowbite semantic surface, text, border and brand tokens throughout.

Show unreachable bands subdued, with an accessible explanation. Keep their information links available. For partially reachable bands, tune within the reachable portion. Generate everything from the scripts and receiver state.

## B. Typing

Search replaces the band list in place. Index both languages, ignoring case and diacritics. Match band labels, descriptions, segment names, channel names, numbers, purposes and frequencies. Combine words across fields, so `marine distress` works.

Rank results by intent:

1. Exact channel number or name.
2. Exact band name, then prefix matches.
3. Channel and segment text matches.
4. Description matches.

**Bare integers** prefer exact channel numbers. `16` brings up matching channels across bands, current band first. Also offer a clearly labelled frequency action if receivable.

**Decimals** prefer direct tuning. `145.5` or `145,5` puts **Tune to 145.500 MHz** first, followed by matching channels and containing bands or segments. Explicit `MHz` always means frequency.

Channel results show name, purpose, frequency and parent band. Selecting one tunes directly, applying the script’s receiver settings. Show six initially, then **More results**. A band-name match alone never expands all its channels.

`Enter` activates the visibly highlighted result. `↓`/`↑` navigate, `Esc` clears, then dismisses. Typing never retunes. Preserve `/` for the existing frequency field and use `Ctrl/⌘ K` for band search.

## C. Spectrum position

Use the **same logarithmic MHz axis in every row**, from 87 MHz through the highest band edge. Label the shared ruler `87 · 200 · 500 · 1000 · 2400` at their actual positions.

Draw each segment at its true position. Add a minimum 3 px centre marker for subpixel bands. The printed range supplies precision. Mark the dial on the active row.

## D. Activity

Only the active band gets a live summary, such as **3 on air in view**. In matching channel results, show **On air** or **Heard 4 min ago** when supported by observations. Outside the observed window, omit live status. Unknown is never zero. Keep results stationary as activity changes.

## E. Phone

Use the full 320 px drawer, 56 px rows, independent 44 × 44 px information and clear targets, sticky search and a scrollable results area above the keyboard. The same search doubles as direct frequency entry.

## F. Accessibility

Use a native search input and semantic lists. Each row contains sibling tune `<button>` and information `<a>` elements. Avoid `listbox` because options contain interactive actions. `Tab` reaches both actions, arrows move between tune buttons. Mark the active band with `aria-current="true"`. Announce result counts politely, never every carrier change.

## G. Sources

- **Nielsen’s usability heuristics** — visible receiver state, recognition and shortcuts.
- **Shneiderman’s information-seeking mantra** — overview, filtering, details on demand.
- **Cleveland and McGill** — position on a common scale.
- **WAI-ARIA APG Listbox Pattern** — avoiding interactive descendants.
- **WCAG 2.2 SC 2.5.5** — 44 px enhanced targets.

The logarithmic scale, ranking, dimensions, shortcuts and activity presentation are my design judgements.

## H. Strongest objection

The miniature rulers consume space while nearby bands such as 433 MHz and PMR446 remain barely distinguishable. I would test whether users actually learn spectrum position from them. They must earn those pixels.