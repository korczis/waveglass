// The protocol of the trees (src/tree.js) and what the bands say in it (src/band-tree.js). Checked by
// `yarn types`: a source that lacks a part of it, or says it in another type, does not pass.

/** A step on the way from the root to an item. Items whose steps have the same ids stand in one branch. */
interface TreeStep { readonly id: string; readonly label: string }

/** What a kind of thing says of its items so that they can stand in a tree. */
interface TreeSource<T> {
  /** Its own name in the whole tree. */
  id(item: T): string;
  /** What a reader calls it; it stands among its like by this. */
  label(item: T): string;
  /** Its place among items of the same label. */
  order(item: T): number;
  /** The branches it hangs on, from the root. A branch below the root with one item is that item. */
  path(item: T): readonly TreeStep[];
  /** What a search finds it by, beside its label and those on its path. */
  words(item: T): readonly string[];
  /** Whether it holds a number, or a part of a span of numbers, that a reader searched for. */
  holds?(item: T, from: number, to: number): boolean;
}

interface TreeLeaf<T> { readonly leaf: true; readonly id: string; readonly label: string; readonly item: T }
interface TreeBranch<T> { readonly leaf: false; readonly id: string; readonly label: string; readonly items: readonly T[]; readonly nodes: readonly TreeNode<T>[] }
type TreeNode<T> = TreeLeaf<T> | TreeBranch<T>;

interface Tree<T> {
  branches(items: readonly T[]): TreeNode<T>[];
  search(items: readonly T[], text: string): T[];
}

/** How a tree is drawn: a row for a leaf, and what stands in a branch's heading after its name. */
interface TreePaint<T> {
  esc(text: string): string;
  row(leaf: TreeLeaf<T>, parent: TreeBranch<T> | null): string;
  beside?(branch: TreeBranch<T>): string;
  /** Whether a branch stands open. */
  open?(id: string): boolean;
}

/** A band as src/bands.js completes it; the parts a tree reads. */
interface Band {
  readonly id: string;
  readonly label: string;
  readonly about: string;
  readonly mhz: number;
  readonly mode: 'wfm' | 'nfm' | 'am';
  readonly kind?: string;
  /** The use of the frequency plan it was made from; none of one written by hand. */
  readonly use?: string;
  readonly plan: readonly { readonly name: string; readonly mhz: number }[];
  readonly parts: readonly { readonly from: number; readonly to: number; readonly name: string }[];
}
interface FrequencyPlan {
  readonly kinds: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly uses: Readonly<Record<string, { readonly kind: string }>>;
  readonly places: readonly (readonly [from: number, to: number, use: string, licence?: string])[];
}
interface Hertz { readonly from: number; readonly to: number }

declare var WaveglassTree: { create<T>(source: TreeSource<T>, on: { lang: string }): Tree<T>; html<T>(nodes: readonly TreeNode<T>[], paint: TreePaint<T>): string };
declare var WaveglassBandList: { edges(band: Band): Hertz; reach(band: Band, range: readonly [number, number]): 'all' | 'part' | 'no'; heard(band: Band, signals: readonly { readonly hz: number }[], view: { readonly freq: number; readonly rate: number }): number | null };
declare var WaveglassBandTree: {
  source(plan: FrequencyPlan, on: { lang: string; word?: (text: string) => string; modes?: Readonly<Record<string, { readonly label: string }>> }): TreeSource<Band>;
  kindOf(plan: FrequencyPlan, band: Band): string;
  sum(bands: readonly Band[], range: readonly [number, number]): Hertz & { readonly count: number; readonly out: number };
  heard(bands: readonly Band[], signals: readonly { readonly hz: number }[], view: { readonly freq: number; readonly rate: number }): number | null;
};
