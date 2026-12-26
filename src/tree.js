// @ts-check
// A tree of anything the page chooses from, by the alphabet of its language. It knows none of the
// things: whatever wants to stand in it says a few words of itself, a TreeSource (src/tree.d.ts), and
// gets the order, the search and the drawing. The types are checked by `yarn types`, and create()
// looks at a source again when it runs, for one written without them. docs/tree.md has examples that
// the tests run. No DOM and no state.
//
//   const tree = WaveglassTree.create(source, { lang })
//   tree.branches(items)       the tree, each level by its labels
//   tree.search(items, text)   the items that hold every word, or every number, of the text
//   WaveglassTree.html(nodes, paint)
(function () {
  const METHODS = /** @type {const} */ (['id', 'label', 'order', 'path', 'words']);
  /** Small letters without their marks: on a phone people write "letectvi".
   * @param {string} text */
  const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  /** `148,5` and `148-150` are numbers. @param {string} word @returns {[number, number] | null} */
  function span(word) {
    const m = /^(\d+(?:[.,]\d+)?)(?:[-–](\d+(?:[.,]\d+)?))?$/.exec(word);
    if (!m) return null;
    const from = Number(m[1].replace(',', '.'));
    return [from, m[2] ? Number(m[2].replace(',', '.')) : from];
  }

  /**
   * @template T
   * @param {TreeSource<T>} source
   * @param {{ lang: string }} on
   * @returns {Tree<T>}
   */
  function create(source, { lang }) {
    const lacks = METHODS.filter((m) => typeof source[m] !== 'function');
    if (lacks.length) throw new TypeError(`a source of a tree also says: ${lacks.join(', ')}`);
    const { compare } = new Intl.Collator(lang, { numeric: true });
    /** @param {T} item @returns {TreeLeaf<T>} */
    const leaf = (item) => ({ leaf: true, id: source.id(item), label: source.label(item), item });

    /**
     * @param {readonly { item: T, path: readonly TreeStep[] }[]} all
     * @param {number} depth
     * @param {string} above
     * @returns {TreeNode<T>[]}
     */
    function level(all, depth, above) {
      /** @type {TreeNode<T>[]} */
      const nodes = [];
      /** @type {Map<string, { item: T, path: readonly TreeStep[] }[]>} */
      const under = new Map();
      for (const x of all) {
        const step = x.path[depth];
        if (!step) { nodes.push(leaf(x.item)); continue; }
        under.set(step.id, [...(under.get(step.id) || []), x]);
      }
      for (const [key, list] of under) {
        const id = above + key;
        // nobody opens a branch to find one leaf in it
        if (depth && list.length === 1) nodes.push(leaf(list[0].item));
        else nodes.push({ leaf: false, id, label: list[0].path[depth].label, items: list.map((x) => x.item), nodes: level(list, depth + 1, `${id}/`) });
      }
      /** @param {TreeNode<T>} n */
      const order = (n) => (n.leaf ? source.order(n.item) : 0);
      return nodes.sort((a, b) => compare(a.label, b.label) || order(a) - order(b) || compare(a.id, b.id));
    }
    return {
      branches(items) {
        const ids = new Set();
        for (const id of items.map(source.id)) {
          if (ids.has(id)) throw new Error(`two items of a tree are called ${id}`);
          ids.add(id);
        }
        return level(items.map((item) => ({ item, path: source.path(item) })), 0, '');
      },
      search(items, text) {
        const asked = plain(text).split(/\s+/).filter(Boolean).map((word) => ({ word, at: span(word) }));
        return items.filter((item) => {
          const said = plain([source.label(item), ...source.path(item).map((s) => s.label), ...source.words(item)].join('\n'));
          return asked.every(({ word, at }) => (at && source.holds ? source.holds(item, ...at) || said.split(/\s+/).includes(word) : said.includes(word)));
        });
      },
    };
  }

  const TURNS = '<svg class="w-3 h-3 shrink-0 text-body transition-transform motion-reduce:transition-none [details[open]>summary>&]:rotate-90" fill="none" viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 5 7 7-7 7"/></svg>';
  /**
   * The nodes as list items. A branch is a `details`: it opens by mouse, touch and keys without a script.
   * @template T
   * @param {readonly TreeNode<T>[]} nodes
   * @param {TreePaint<T>} paint
   * @param {TreeBranch<T> | null} [parent]
   * @returns {string}
   */
  function html(nodes, paint, parent = null) {
    const { esc, row, beside = () => '', open = () => false } = paint;
    return nodes.map((n) => (n.leaf ? row(n, parent)
      : `<li><details data-branch="${esc(n.id)}"${open(n.id) ? ' open' : ''}><summary class="flex min-h-11 items-center gap-2 px-2 text-sm text-heading rounded-base cursor-pointer hover:bg-neutral-tertiary-medium lg:min-h-8">${
        TURNS}<span class="min-w-0 leading-4">${esc(n.label)}</span><span class="ms-auto flex shrink-0 items-center gap-2 text-xs tabular-nums text-body">${beside(n)}</span></summary><ul class="ms-2.5 border-s border-default">${
        html(n.nodes, paint, n)}</ul></details></li>`)).join('');
  }
  globalThis.WaveglassTree = { create, html };
})();
