# The tree: one protocol for whatever is chosen from a list

The bands of the page stand in a tree: kind, use, place. The tree itself knows nothing of bands. Whatever
wants to stand in one says a few words of itself, a `TreeSource`, and gets the order, the search and the
drawing. The examples below run in `test/tree.test.mjs`, so they are true.

| File | What it is |
| --- | --- |
| [`src/tree.d.ts`](../src/tree.d.ts) | the protocol, as TypeScript types; `yarn types` refuses a source that breaks it |
| [`src/tree.js`](../src/tree.js) | the tree: order, search, HTML |
| [`src/band-tree.js`](../src/band-tree.js) | what a band says of itself |
| [`proofs/Waveglass/Tree.lean`](../proofs/Waveglass/Tree.lean) | no item is lost and none is invented; a search answers with exactly what matches |

## A source

Five functions, each of one item. `holds` is a sixth, for things that lie between two numbers.

```js run
const ships = [
  { id: 'a', name: 'Žofín', flag: 'cz', metres: [12, 14] },
  { id: 'b', name: 'Dolphin 10', flag: 'uk', metres: [30, 34] },
  { id: 'c', name: 'Dolphin 9', flag: 'uk', metres: [20, 22] },
];
const flags = { cz: 'Czechia', uk: 'United Kingdom' };
const source = {
  id: (s) => s.id,
  label: (s) => s.name,
  order: (s) => s.metres[0],
  path: (s) => [{ id: s.flag, label: flags[s.flag] }],
  words: (s) => [s.flag],
  holds: (s, from, to) => s.metres[0] <= to && s.metres[1] >= from,
};
const tree = WaveglassTree.create(source, { lang: 'en' });
```

A branch holds its items by the alphabet of the language, and numbers in a name count as numbers:

```js run
tree.branches(ships).map((b) => [b.label, b.nodes.map((n) => n.label)])
// [["Czechia", ["Žofín"]], ["United Kingdom", ["Dolphin 9", "Dolphin 10"]]]
```

## Search

Every word must be found: in the label, on the path or among the words. Marks and case do not matter.
With `holds`, a number or a span finds what lies there, with a decimal comma or a point.

```js run
tree.search(ships, 'zofin').map((s) => s.id)
// ["a"]
tree.search(ships, 'kingdom 33,5').map((s) => s.id)
// ["b"]
tree.search(ships, '13-21').map((s) => s.id)
// ["a", "c"]
```

## What it refuses

```js run
WaveglassTree.create({ id: (s) => s.id }, { lang: 'en' })
// TypeError: a source of a tree also says: label, order, path, words
tree.branches([ships[0], ships[0]])
// Error: two items of a tree are called a
```

A branch below the root that would hold one item is that item: nobody opens a branch to find one leaf.
