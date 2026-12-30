# The knowledge base

What a modulation is, what a signal looks like, and where each number is written. One small file to a
thing; the pages, the JSON, the tools of an agent and later the decoders are made from them.

## Where things lie

```
knowledge/
  vocabulary.rhai                 what each key of a fact means: its label, its unit, whether a family shares it
  sources/<publisher>/<id>.rhai   a standard, a recommendation, a paper: cited by its id
  laws/<id>.rhai                  a law: from some facts it computes another
  modulations/index.rhai          the root of the tree
  modulations/angle/index.rhai    a family
  modulations/angle/fsk/gfsk.rhai a member of it
  signals/...                     the same for signals
```

1. **The folder is the hierarchy.** `index.rhai` describes the family; every other file and folder
   beside it is a kind of it. Nothing states its parent, so nothing can state it wrongly.
2. **A file is named after its thing**, in lower case with dashes. A name is used once in its tree. A
   source is `<publisher>-<number>`, such as `itu-r-m1371` or `etsi-en-300392-2`, with `-v271` only where two
   editions are cited; one document is one source.
3. **The order is said by the family.** `sort` in an `index.rhai` is `"frequency"` or a fact's key, and the
   members stand by it, those that do not know it last. Without it they stand by name. No file has a number.
4. **Nothing is said twice.** A member has from its family every fact whose key `inherits` in the
   vocabulary, and a signal has the same from the one modulation it is sent with. Its own word stands
   before its family's.
5. **What can be computed is not typed.** A law gives a fact nobody stated. Where a record states it
   too, the two must agree, or the build stops with both numbers.

## A record

```rhai
#{
  name: #{ en: "Gaussian FSK", cs: "Gaussovská FSK" }, short: "GFSK",
  summary: #{ en: "…", cs: "…" },
  facts: [
    #{ key: "states", value: 2, cite: #{ source: "etsi-en-300-175-2", at: "5.1", quote: "the words of the source" } },
  ],
  gaps: [#{ en: "What was looked for and not found.", cs: "…" }],
}
```

| Part | What it holds |
|---|---|
| `facts` | a number, a range `[from, to]`, one of several `#{ one_of: [56, 112] }`, a word, yes or no, each with its key and its `cite` |
| `statements` | what a source says in a sentence, with its `cite`; what holds of one user of a thing and not of all is here, or a fact of that signal |
| `formulas` | a formula, what it means and its `cite` |
| `modulation`, `frequencies`, `uses` | of a signal: how it is sent, where in hertz, and which uses of the frequency plan it belongs to |
| `wave` | how the wave is made, for the picture and the check computed from it: a kind of [`native/waves`](../native/waves/lib.rs) and the numbers chosen where no fact says them. The modulators it calls are [algoglyph](https://github.com/korczis/algoglyph)'s. A family says it once |
| `frame` | the parts of a frame in the order they are sent, with their bits |
| `recognise` | what it looks and sounds like |
| `gaps` | what the author looked for and could not confirm |

The whole contract is [`native/knowledge/record.rs`](../native/knowledge/record.rs). A field it does not
know is refused.

## Do the sources say it?

`node scripts/quotes.mjs [<source> …]` fetches the documents and looks for every quotation in them, letter by
letter; run it after adding a record. It runs weekly too (`.github/workflows/quotes.yml`), because a document
moves or changes. On 26 December 2026 it found 672 of 675 quotations; the other three stand only in a drawn
figure and were read by eye.

A source that does not answer is named and judges nothing. So does an HTML page that breaks off, without its
`</html>`: it is read up to three times, what is found in it stands, and what is not found is not read rather than
missing. The report names it every week as `cut short`, until it comes whole or the record cites another copy.

## What is refused

A fact without a source, a source nobody cites, a quotation of more than 30 words, a key that is not in
the vocabulary, a range that runs backwards, a modulation that is not here, a use of the frequency plan
that lies elsewhere than the signal, one document under two names, a steady envelope its wave does not have, a number that breaks a law, a member without its family.

## Rules of evidence

A fact is written when its author has read the words it quotes. What somebody knows and could not read is
a gap, not a fact. A standard comes before a data sheet, a data sheet before an encyclopedia.

## Add something

Write the file, then:

```sh
cargo run --release --manifest-path native/knowledge/Cargo.toml            # write server/knowledge.json
cargo run --release --manifest-path native/knowledge/Cargo.toml -- --check # is it what the records say?
```

A law is added the same way, and speaks about every record at once.
