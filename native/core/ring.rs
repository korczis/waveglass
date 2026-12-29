//! The last samples of a signal, within a bound in bytes, so that what is over can still be cut out.
//! It knows where samples are missing and joins nothing over it. How the bytes are held is the
//! caller's: whatever is cheap to clone is shared, not copied.
use std::collections::VecDeque;

use crate::block::{Block, Join, Joint};

/// Samples with no gap among them, and how they follow the piece before.
#[derive(Clone, Debug)]
pub struct Piece<B> {
    /// Which samples they are.
    pub block: Block,
    /// How they follow the piece before.
    pub join: Join,
    bytes: B,
    /// Bytes at the start that are not of the piece: a cut begins inside them.
    skip: usize,
}

impl<B: AsRef<[u8]>> Piece<B> {
    /// The samples as they were given, those a cut left out not among them.
    pub fn bytes(&self) -> &[u8] { &self.bytes.as_ref()[self.skip..] }
}

/// Why a block is not taken.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    /// The bytes are not as many as its samples take, or there are none.
    Size,
    /// It begins so many samples before the end of the last one.
    Behind(u64),
}

/// The newest pieces, oldest first, within the room it was given.
#[derive(Clone, Debug)]
pub struct Ring<B> {
    room: usize,
    held: usize,
    joint: Joint,
    pieces: VecDeque<Piece<B>>,
}

impl<B: AsRef<[u8]> + Clone> Ring<B> {
    /// At most `room` bytes of samples.
    pub fn new(room: usize) -> Self { Self { room, held: 0, joint: Joint::default(), pieces: VecDeque::new() } }

    /// The newest samples. The oldest go while there is more than the room holds, whole blocks at a
    /// time; a block larger than the room leaves nothing.
    pub fn put(&mut self, block: Block, bytes: B) -> Result<Join, Refused> {
        let size = bytes.as_ref().len();
        if size == 0 || size as u64 != u64::from(block.count) * block.format.size() as u64 { return Err(Refused::Size); }
        let join = self.joint.take(&block);
        if let Join::Behind(n) = join { return Err(Refused::Behind(n)); }
        self.held += size;
        self.pieces.push_back(Piece { block, join, bytes, skip: 0 });
        while self.held > self.room {
            let Some(old) = self.pieces.pop_front() else { break };
            self.held -= old.bytes.as_ref().len();
        }
        Ok(join)
    }

    /// Bytes held now.
    pub fn held(&self) -> usize { self.held }

    /// Samples held now.
    pub fn samples(&self) -> u64 { self.pieces.iter().map(|p| u64::from(p.block.count)).sum() }

    /// The last `count` samples, or all there are: oldest first, to the sample. The first piece
    /// follows nothing, since what was before it is not in the cut.
    pub fn last(&self, count: u64) -> Vec<Piece<B>> {
        let (mut left, mut cut) = (count, Vec::new());
        for p in self.pieces.iter().rev() {
            let take = left.min(p.block.count.into()) as u32;
            if take == 0 { break; }
            let off = p.block.count - take;
            let block = Block { first: p.block.first + u64::from(off), count: take, ..p.block };
            cut.push(Piece { block, skip: off as usize * p.block.format.size(), ..p.clone() });
            left -= u64::from(take);
        }
        cut.reverse();
        if let Some(p) = cut.first_mut() { p.join = Join::Start; }
        cut
    }
}
