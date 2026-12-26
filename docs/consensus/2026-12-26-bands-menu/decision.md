# The bands menu: what was asked, said and decided

The owner said the list of bands looks out of date and asked for a modern, ergonomic one, by best practice and
with a second opinion. Three AIs were asked with the same [brief](brief.md) and did not see each other's
answers: [codex](review-codex.md), [deepseek](review-deepseek.md) and [mimo](review-mimo.md). Their answers are
kept as they came; a source one of them cites was not taken from it. The sources that were read are in
[ADR 0023](../../../.ai/repo/adrs/0023-bands-are-found-by-typing.md).

| Question | codex | deepseek | mimo | Decided |
|---|---|---|---|---|
| Main way in | a search field that stays | a search field that stays | a search field, as a combobox | a native search field that stays |
| Where a band lies | a small ruler in every row | one ruler for all | one ruler, also to navigate by | one ruler, to look at only |
| A bare number | the channel first | the channel first under 100 | MHz first | the channel first when one is called that |
| The list | flat, buttons beside links | flat | a grid, each row with its number of channels | flat, buttons beside links |
| What is on the air | nothing about other bands | only where it is known | a card for the band in use | one line for the band in use, a time on its channels |

## Where the decision differs

- **codex, a ruler in every row.** Nine rulers repeat one scale and leave the names less room in 256 px. One ruler
  lights the mark of the row that is pointed at.
- **mimo, MHz first.** In the marine band `16` is what people call the channel. The bands' own plans decide, not a
  limit written in the code: `433` is no channel, so it is a frequency.
- **mimo, a grid and a combobox.** A row holds a button and a link to the band's page. ARIA's listbox may not hold
  a link, and a grid adds its own keys for nine rows. Native buttons need neither.
- **mimo, navigation by the ruler.** Several marks are under 5 px wide, far under a target of 44 px.
- **deepseek's objection stands:** channels cannot be browsed in this pane without typing. The band's own view, one tap
  away, lists them on its board.
- **mimo's objection stands:** a mark has a least width, so the narrowest bands are drawn wider than they are. The row
  gives the true range.
