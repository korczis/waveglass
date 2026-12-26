//! Where samples stand. A [`Block`] says which samples these are, and [`Joint`] whether they follow
//! the ones before: what keeps state from sample to sample asks it, and never joins over a gap.

/// How a sample is written: I and Q, one after the other.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    /// 32-bit floats.
    F32,
    /// Signed bytes.
    I8,
    /// Signed 16-bit integers.
    I16,
}

impl Format {
    /// By its number in the C ABI.
    pub fn of(code: u32) -> Option<Self> {
        [Self::F32, Self::I8, Self::I16].get(code as usize).copied()
    }
    /// Bytes of one sample, I and Q.
    pub fn size(self) -> usize {
        match self { Self::F32 => 8, Self::I8 => 2, Self::I16 => 4 }
    }
}

/// Samples with no gap among them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Block {
    /// Whose they are: a number the caller gives each radio.
    pub source: u32,
    /// Another one means that samples were lost and nobody knows how many: `first` counts anew.
    pub epoch: u32,
    /// The number of its first sample, counted from the start of the epoch, lost ones included.
    pub first: u64,
    /// How many samples.
    pub count: u32,
    /// Samples a second.
    pub rate: u32,
    /// Hertz.
    pub centre: i64,
    /// How each is written.
    pub format: Format,
}

impl Block {
    /// The number of the sample after its last.
    pub fn end(&self) -> u64 { self.first.saturating_add(self.count.into()) }
}

/// How a block follows the one before.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Join {
    /// The first of its source.
    Start,
    /// The very next sample: the only answer over which state may be kept.
    Next,
    /// So many samples are missing.
    Gap(u64),
    /// The radio was tuned elsewhere; so many samples are missing as well.
    Retuned(u64),
    /// Another epoch or another rate: what is missing is not known.
    Restarted,
    /// It begins so many samples before the end of the last one: it is refused.
    Behind(u64),
}

impl Join {
    /// Samples known to be missing.
    pub fn missing(self) -> u64 {
        match self { Self::Gap(n) | Self::Retuned(n) => n, _ => 0 }
    }
}

/// The place where the last block ended.
#[derive(Clone, Debug, Default)]
pub struct Joint(Option<Block>);

impl Joint {
    /// How `b` follows; from now on it is the last one, unless it is behind.
    pub fn take(&mut self, b: &Block) -> Join {
        let join = match &self.0 {
            Some(a) if a.source == b.source => follows(a, b),
            _ => Join::Start,
        };
        if !matches!(join, Join::Behind(_)) { self.0 = Some(*b); }
        join
    }
}

fn follows(a: &Block, b: &Block) -> Join {
    let end = a.end();
    if (a.epoch, a.rate) != (b.epoch, b.rate) { Join::Restarted }
    else if b.first < end { Join::Behind(end - b.first) }
    else if a.centre != b.centre { Join::Retuned(b.first - end) }
    else if b.first > end { Join::Gap(b.first - end) }
    else { Join::Next }
}
