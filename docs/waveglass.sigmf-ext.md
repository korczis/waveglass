# The `waveglass` extension of SigMF, version 1.0.0

A recording waveglass saves is a SigMF archive (1.2.6) that any reader opens. Samples that are missing
are said in SigMF's own words: a capture begins where the signal goes on, and its `core:global_index`
jumps by as many samples as were lost.

One thing those words cannot say: that samples were lost and nobody knows how many, as when the radio's
own queue overflowed. The extension adds one field for it, and is declared `optional`: a reader that
does not know it reads the same samples.

## Captures

| Name | Required | Type | Meaning |
|---|---|---|---|
| `waveglass:restarted` | no | boolean | `true`: before this capture an unknown number of samples is missing. `core:global_index` goes on as if none were, so it is the least there can have been. |

A capture before such a loss has no `core:datetime`: when it was cannot be told from the samples after it.
