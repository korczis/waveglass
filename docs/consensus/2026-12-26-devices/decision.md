# Devices as data: what was required, said and decided

The owner required one generic, data-driven way to choose, add and set any device, thought through with
several AIs by current HCI standards. Three were asked with the same [brief](brief.md) and did not see each
other's answers: [codex](review-codex.md), [deepseek](review-deepseek.md) and [mimo](review-mimo.md). Their
answers are kept as they came. Where one cites a standard, it was not taken from them: mimo misnamed the
principles of ISO 9241-110. The sources that were read are listed in
[ADR 0021](../../../.ai/repo/adrs/0021-devices-are-data.md).

| Question | codex | deepseek | mimo | Decided |
|---|---|---|---|---|
| Groups of the list | by relation: connected, here, internet | by reach | in use, available, not added | by reach: a row keeps its place when its state changes |
| Adding | a second view with Back | one dialog | a small sheet | a part that unfolds in the same list: nothing to go back from |
| When a change is sent | at once when cheap | when it is committed | at once | when the control is let go or the number is entered |
| Settings that are rarely needed | folded away | folded away | folded away | folded away |
| Screen, keys, files | parts by ability | parts of their own | parts by ability | parts by ability, no descriptor |
| Products named | in the list | in the list | not when adding | under each kind of connection, from the drivers |

A setting that needs another one (`needs`) was the owner's demand, not an advisor's. It stays in its place and
says what it needs, so the pane does not jump.
