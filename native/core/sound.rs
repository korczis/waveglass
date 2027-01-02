//! Sound that says which it is. A stream of samples loses pieces on its way: in the queue of a slow reader, on a
//! line that drops what is late. So every block carries a [`Head`] with the number of its first sample, given where
//! the samples are made ([`Numbers`]), and whoever holds two blocks knows what is missing between them ([`step`]).
//! What was lost on the way is asked for again while the radio still has it ([`Store`]).
//!
//! A retune begins another run: the sound after it is of another station, and how long the radio settled is known by its
//! clock alone. Within a run what was made and lost, or could have been made and was not since nobody listened, has its
//! numbers, and no block is put together of two runs ([`Cutter`]).
//!
//! A head is 28 bytes, little endian: run u64, count u32, first u64, at u64; then `count` samples of 4 bytes, left and
//! right (or I and Q) of 16 bits. A head with no samples says that the stream is there and nothing came.
use std::collections::VecDeque;

/// Bytes of a head.
pub const HEAD: usize = 28;
/// Bytes of a sample: two numbers of 16 bits.
pub const SAMPLE: usize = 4;
/// What a stream of such blocks is called. The 2 is the form of the head: another one gets another name, so that a
/// program of either age takes the bare samples and never reads one form as the other.
pub const MEDIA: &str = "application/vnd.waveglass.numbered-2";
/// The most samples of one block: a longer one is nonsense, not sound.
pub const MOST: u32 = 1 << 20;
/// The most seconds of silence that are written in one whole. A number may claim anything, and silence costs whoever puts
/// it together memory, not whoever claims it.
pub const LONG: u32 = 600;
/// A second of time as `at` counts it.
const SECOND: u64 = 1_000_000;

/// Which samples a block holds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Head {
    /// Another one means that the radio was retuned or started again, or that samples were lost and nobody counted them:
    /// `first` counts anew. No run is ever given twice. 0 is given by who only
    /// passes the sound on: what was lost before it is not known.
    pub run: u64,
    /// How many samples.
    pub count: u32,
    /// The number of the first, counted from the start of the run, lost ones included.
    pub first: u64,
    /// When the last of them was made, by the radio's clock: microseconds since 1970.
    pub at: u64,
}
impl Head {
    /// The number of the sample after its last.
    pub fn end(&self) -> u64 {
        self.first.saturating_add(self.count.into())
    }
    /// It as it is sent.
    pub fn bytes(&self) -> [u8; HEAD] {
        let mut out = [0; HEAD];
        out[..8].copy_from_slice(&self.run.to_le_bytes());
        out[8..12].copy_from_slice(&self.count.to_le_bytes());
        out[12..20].copy_from_slice(&self.first.to_le_bytes());
        out[20..].copy_from_slice(&self.at.to_le_bytes());
        out
    }
    /// The head `raw` begins with; None where there is none, or it counts more than a block holds.
    pub fn read(raw: &[u8]) -> Option<Self> {
        let raw: &[u8; HEAD] = raw.get(..HEAD)?.try_into().ok()?;
        let u32_at = |i: usize| u32::from_le_bytes([raw[i], raw[i + 1], raw[i + 2], raw[i + 3]]);
        let u64_at = |i: usize| u64::from(u32_at(i)) | u64::from(u32_at(i + 4)) << 32;
        let head = Self { run: u64_at(0), count: u32_at(8), first: u64_at(12), at: u64_at(20) };
        (head.count <= MOST).then_some(head)
    }
    /// The block of this head and its samples.
    pub fn with(&self, samples: &[u8]) -> Vec<u8> {
        [&self.bytes()[..], samples].concat()
    }
}
/// A whole block as its head and its samples; None for what is none.
pub fn split(block: &[u8]) -> Option<(Head, &[u8])> {
    let head = Head::read(block)?;
    let samples = &block[HEAD..];
    (samples.len() == head.count as usize * SAMPLE).then_some((head, samples))
}
/// The samples of a block without their head; of what has none, nothing.
pub fn bare(block: &[u8]) -> &[u8] {
    split(block).map_or(&[], |(_, samples)| samples)
}

/// Gives the numbers, where the samples are made.
#[derive(Clone, Copy, Debug)]
pub struct Numbers {
    rate: u32,
    run: u64,
    next: u64,
    /// What [`Numbers::pass`] owes: less than one sample, in parts of the other rate.
    part: u64,
}
impl Numbers {
    /// Of a stream with `rate` samples a second.
    pub fn new(rate: u32, run: u64) -> Self {
        Self { rate, run, next: 0, part: 0 }
    }
    /// So many samples of the radio, at its rate, went by and nobody made sound of them: they are missing.
    pub fn pass(&mut self, samples: u64, rate: u32) {
        let owed = self.part + samples * u64::from(self.rate);
        let rate = u64::from(rate.max(1));
        self.next += owed / rate;
        self.part = owed % rate;
    }
    /// Where the numbers stand: a head of no samples, whose `first` the next sample gets.
    pub fn here(&self, at: u64) -> Head {
        Head { run: self.run, count: 0, first: self.next, at }
    }
    /// The next samples with their head; `at` is when the last of them was made.
    pub fn block(&mut self, samples: &[u8], at: u64) -> Vec<u8> {
        let head = Head { count: (samples.len() / SAMPLE) as u32, ..self.here(at) };
        self.next = head.end();
        head.with(&samples[..head.count as usize * SAMPLE])
    }
}

/// How a block follows what is there already.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Step {
    /// Samples missing before it.
    pub gap: u64,
    /// They were not counted, but reckoned from the radio's clock.
    pub about: bool,
    /// Samples at its beginning that are there already.
    pub had: u32,
}
/// How `b` follows `a`, both of a stream with `rate` samples a second (proofs/Waveglass/Whole.lean).
pub fn step(a: &Head, b: &Head, rate: u32) -> Step {
    if a.run != b.run {
        let made = u64::from(b.count) * SECOND / u64::from(rate.max(1));
        let between = b.at.saturating_sub(made).saturating_sub(a.at);
        return Step { gap: between.saturating_mul(rate.into()) / SECOND, about: true, had: 0 };
    }
    let had = a.end().saturating_sub(b.first).min(b.count.into()) as u32;
    Step { gap: b.first.saturating_sub(a.end()), about: false, had }
}

/// Samples asked for again.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Piece {
    /// Of which run.
    pub run: u64,
    /// The number of the first.
    pub first: u64,
    /// How many, a second of sound at most.
    pub count: u32,
}
impl Piece {
    /// The most samples of one question.
    pub const MOST: u32 = 48_000;
    /// The most questions of one look for what is missing, more than an hour of sound.
    pub const ALL: usize = 4096;
    /// What the query of an address asks for; None where it asks for nothing, or too much.
    pub fn asked(query: &str) -> Option<Self> {
        let of = |name: &str| query.split('&').find_map(|q| q.strip_prefix(name)?.strip_prefix('='));
        let piece = Self { run: of("run")?.parse().ok()?, first: of("first")?.parse().ok()?, count: of("count")?.parse().ok()? };
        (1..=Self::MOST).contains(&piece.count).then_some(piece)
    }
    /// Where a radio gives it.
    pub fn path(&self) -> String {
        format!("/api/audio/again?run={}&first={}&count={}", self.run, self.first, self.count)
    }
    /// The part of it that is no older than `from`: whoever began to listen there gets nothing from before. Of run 0
    /// the radio keeps nothing.
    pub fn since(self, from: &Head) -> Option<Self> {
        if self.run != from.run {
            return (self.run > from.run && from.run != 0).then_some(self);
        }
        let end = self.first.saturating_add(self.count.into());
        let first = self.first.max(from.first);
        (first < end && self.run != 0).then(|| Self { first, count: (end - first) as u32, ..self })
    }
}
/// What is missing between these blocks and was counted, in pieces that can be asked for: `most` of them, and never
/// more than [`Piece::ALL`], however much a number claims.
pub fn holes(blocks: &[Vec<u8>], most: usize) -> Vec<Piece> {
    let most = most.min(Piece::ALL);
    let mut heads: Vec<Head> = blocks.iter().filter_map(|b| Head::read(b)).filter(|h| h.count > 0 && h.run != 0).collect();
    heads.sort_by_key(|h| (h.run, h.first));
    let (mut out, mut last): (Vec<Piece>, Option<Head>) = (Vec::new(), None);
    for head in heads {
        if let Some(l) = last.filter(|l| l.run == head.run) {
            let pieces = (l.end()..head.first).step_by(Piece::MOST as usize);
            out.extend(pieces.take(most - out.len()).map(|first| Piece { run: head.run, first, count: (head.first - first).min(Piece::MOST.into()) as u32 }));
        }
        if last.is_none_or(|l| l.run != head.run || l.end() < head.end()) {
            last = Some(head);
        }
    }
    out
}

/// The newest blocks, so that one lost on its way can be sent again. In memory alone.
#[derive(Clone, Debug)]
pub struct Store<B> {
    rate: u32,
    room: u64,
    held: u64,
    blocks: VecDeque<(Head, B)>,
    now: Head,
}
impl<B: AsRef<[u8]>> Store<B> {
    /// At most `room` samples of a sound with `rate` a second.
    pub fn new(room: u64, rate: u32) -> Self {
        Self { rate, room, held: 0, blocks: VecDeque::new(), now: Head::default() }
    }
    /// Keeps a block; the oldest go while there are more samples than there is room for.
    pub fn put(&mut self, block: B) {
        let Some((head, _)) = split(block.as_ref()) else { return };
        if head.count == 0 {
            return; // it would take room that nothing counts
        }
        self.held += u64::from(head.count);
        self.blocks.push_back((head, block));
        while self.held > self.room {
            let Some((old, _)) = self.blocks.pop_front() else { break };
            self.held -= u64::from(old.count);
        }
    }
    /// Where the numbers stand now ([`Numbers::here`]): whoever missed the end of the sound learns from it that there was more.
    pub fn here(&mut self, now: Head) {
        self.now = now;
    }
    /// The answer to a question: what there is of the piece, then a head of no samples with where the numbers stand.
    /// Its run is 0 while nothing is received.
    pub fn answer(&self, piece: Piece) -> Vec<u8> {
        [self.cut(piece), self.now.with(&[])].concat()
    }
    /// Lets go of all of it.
    pub fn clear(&mut self) {
        (self.held, self.blocks) = (0, VecDeque::new());
    }
    /// Samples held now.
    pub fn held(&self) -> u64 {
        self.held
    }
    /// What there is of a piece: whole blocks, one after the other, cut to the sample. A block that is cut at its end was
    /// made so much earlier.
    pub fn cut(&self, Piece { run, first, count }: Piece) -> Vec<u8> {
        let end = first.saturating_add(count.into());
        let mut out = Vec::new();
        for (head, block) in self.blocks.iter().filter(|(h, _)| h.run == run && h.first < end && h.end() > first) {
            let (from, to) = (head.first.max(first), head.end().min(end));
            let at = |n: u64| (n - head.first) as usize * SAMPLE;
            let later = (head.end() - to) * SECOND / u64::from(self.rate.max(1));
            let cut = Head { first: from, count: (to - from) as u32, at: head.at.saturating_sub(later), ..*head };
            out.extend(cut.bytes());
            out.extend(&bare(block.as_ref())[at(from)..at(to)]);
        }
        out
    }
}

/// Blocks out of bytes that come in pieces.
#[derive(Clone, Debug)]
pub struct Parser {
    held: Vec<u8>,
    /// Of a stream without heads: the numbers it is given here.
    own: Option<Numbers>,
}
impl Parser {
    /// Of a stream of this media type. One without numbers is given its own, of run 0.
    pub fn new(media: &str, rate: u32) -> Self {
        Self { held: Vec::new(), own: (media != MEDIA).then(|| Numbers::new(rate, 0)) }
    }
    /// The whole blocks up to these bytes, which came at `at`; None for what is no such stream, of which nothing is kept:
    /// whoever reads on fills no memory.
    pub fn push(&mut self, bytes: &[u8], at: u64) -> Option<Vec<Vec<u8>>> {
        self.held.extend_from_slice(bytes);
        let mut out = Vec::new();
        if let Some(numbers) = &mut self.own {
            let whole = self.held.len() / SAMPLE * SAMPLE;
            if whole > 0 {
                out.push(numbers.block(&self.held[..whole], at));
                self.held.drain(..whole);
            }
            return Some(out);
        }
        let mut from = 0;
        while self.held.len() - from >= HEAD {
            let Some(head) = Head::read(&self.held[from..]) else {
                self.held = Vec::new();
                return None;
            };
            let size = HEAD + head.count as usize * SAMPLE;
            if self.held.len() - from < size {
                break;
            }
            out.push(self.held[from..from + size].to_vec());
            from += size;
        }
        self.held.drain(..from);
        Some(out)
    }
}

/// Blocks of one length out of blocks of any, for a line that takes a block whole or not at all. Over a gap, a retune or
/// another run nothing is joined: what waits goes out as it is, with its own time.
#[derive(Clone, Debug)]
pub struct Cutter {
    size: u32,
    rate: u32,
    waits: Head,
    held: Vec<u8>,
}
impl Cutter {
    /// Blocks of `size` samples of a stream with `rate` a second.
    pub fn new(size: u32, rate: u32) -> Self {
        Self { size, rate, waits: Head::default(), held: Vec::new() }
    }
    /// What waits for more, once nothing more comes.
    pub fn rest(&mut self) -> Option<Vec<u8>> {
        (!self.held.is_empty()).then(|| self.waits.with(&std::mem::take(&mut self.held)))
    }
    /// The blocks that are full with this one.
    pub fn take(&mut self, block: &[u8]) -> Vec<Vec<u8>> {
        let (mut out, Some((head, samples))) = (Vec::new(), split(block)) else { return Vec::new() };
        if head.count == 0 {
            return out;
        }
        if (self.waits.run, self.waits.end()) != (head.run, head.first) {
            out.extend(self.rest());
        }
        if self.held.is_empty() {
            self.waits = Head { count: 0, ..head };
        }
        self.held.extend_from_slice(samples);
        self.waits = Head { count: self.waits.count + head.count, at: head.at, ..self.waits };
        while self.waits.count >= self.size {
            let rest = self.waits.count - self.size;
            let later = u64::from(rest) * SECOND / u64::from(self.rate);
            let full = Head { count: self.size, at: head.at.saturating_sub(later), ..self.waits };
            let after = self.held.split_off(self.size as usize * SAMPLE);
            out.push(full.with(&std::mem::replace(&mut self.held, after)));
            self.waits = Head { first: full.end(), count: rest, ..self.waits };
        }
        out
    }
}

/// Samples that are missing for good: silence of their length stands in their place.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Gap {
    /// The sample of what was put together where the silence begins.
    pub at: u64,
    /// How long it is; 0 where nobody knows: samples were lost, and no clock says how many.
    pub count: u64,
    /// Its length was reckoned from the radio's clock, not counted.
    pub about: bool,
    /// It is too long to be written ([`LONG`]): `count` says how long it is said to be, and no silence stands for it.
    pub left: bool,
}
/// Blocks put together again.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Whole {
    /// The samples, with silence in the gaps.
    pub samples: Vec<u8>,
    /// Where something is missing.
    pub gaps: Vec<Gap>,
    /// The radio itself gave the numbers, so what is not among the gaps is not missing.
    pub known: bool,
}
/// Puts blocks together that came in any order, the ones sent again among them, up to `most` samples. Of these no more
/// than [`LONG`] seconds are silence, so what it takes is bounded by what came and by the reader, also where `most` is
/// no bound: never by the numbers in the heads.
///
/// ```
/// use spectrum_core::sound::{joined, Numbers};
///
/// let mut radio = Numbers::new(48_000, 1);
/// let mut sent: Vec<_> = (0..4u8).map(|n| radio.block(&[n + 1; 8], 0)).collect();
/// let late = sent.remove(1); // lost, and sent again later
/// let there = joined(sent.clone(), 48_000, 100);
/// assert_eq!((there.gaps[0].at, there.gaps[0].count), (2, 2));
/// sent.push(late);
/// assert!(joined(sent, 48_000, 100).gaps.is_empty());
/// ```
pub fn joined(mut blocks: Vec<Vec<u8>>, rate: u32, most: u64) -> Whole {
    let mut out = Whole { known: !blocks.is_empty(), ..Whole::default() };
    let (mut last, mut long): (Option<Head>, u64) = (None, u64::from(LONG) * u64::from(rate));
    blocks.sort_by_key(|b| Head::read(b).map(|h| (h.run, h.first)));
    let room = |out: &Whole| most.saturating_sub((out.samples.len() / SAMPLE) as u64);
    for (head, samples) in blocks.iter().filter_map(|b| split(b)).filter(|(h, _)| h.count > 0) {
        out.known &= head.run != 0;
        let s = last.map_or(Step::default(), |l| step(&l, &head, rate));
        let gap = s.gap.min(room(&out));
        // another run always leaves its mark, also where the clock says that nothing is missing
        if gap > 0 || (s.about && room(&out) > 0) {
            let left = gap > long;
            out.gaps.push(Gap { at: (out.samples.len() / SAMPLE) as u64, count: gap, about: s.about, left });
            if !left {
                long -= gap;
                out.samples.resize(out.samples.len() + gap as usize * SAMPLE, 0);
            }
        }
        let new = &samples[s.had as usize * SAMPLE..];
        let fits = room(&out).min((new.len() / SAMPLE) as u64) as usize;
        out.samples.extend_from_slice(&new[..fits * SAMPLE]);
        if last.is_none_or(|l| l.run != head.run || l.end() < head.end()) {
            last = Some(head);
        }
    }
    out
}
