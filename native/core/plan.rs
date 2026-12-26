//! Where to look next. Plans are put together from smaller ones:
//!
//! ```
//! use spectrum_core::{ledger::Ledger, plan::*, sweep::*};
//! let windows = Windows::new(88_000_000, 108_000_000, 2_000_000, 20_000).unwrap();
//! let mut plan = Person::default().or(Sweep::new(windows, 100, Cycle::default().mixed(7, 3, Stalest)));
//! let seen = Ledger::new(10_000);
//! let now = Sight { now: 0, dial: 0, freq: 0, rate: 2_000_000, reach: 810_000, settled: true, planned: &[], live: &[], seen: &seen };
//! assert!(matches!(plan.next(&now), Want::Go(_)));
//! plan.first.0 = true; // somebody listens
//! assert_eq!(plan.next(&now), Want::Stay);
//! ```
use crate::ledger::Ledger;

/// What a plan is shown each time it is asked.
#[derive(Clone, Copy)]
pub struct Sight<'a> {
    /// What time it is.
    pub now: i64,
    /// Where the receiver listens, and the centre and width of what the radio takes in.
    pub dial: i64,
    /// The centre of what the radio takes in.
    pub freq: i64,
    /// Its width.
    pub rate: i64,
    /// How far from the centre a channel can be received.
    pub reach: i64,
    /// The radio is where it was last sent.
    pub settled: bool,
    /// The channels of the band plan somebody transmits on, and the signals beside them.
    pub planned: &'a [i64],
    /// Signals beside the band plan's channels.
    pub live: &'a [i64],
    /// What has been looked at so far.
    pub seen: &'a Ledger,
}
/// A move: of the radio, of the receiver, or of both.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Step {
    /// The radio's new centre; None leaves it.
    pub freq: Option<i64>,
    /// Where the receiver is to listen; None leaves it.
    pub listen: Option<i64>,
}
/// What a plan wants of the radio now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Want {
    /// It has no use for the radio.
    Free,
    /// It uses the radio where it is.
    Stay,
    /// It moves the radio, the receiver or both.
    Go(Step),
}

/// Something that decides where to look next.
pub trait Plan {
    /// What it wants, given what it is shown.
    fn next(&mut self, sight: &Sight) -> Want;
    /// `then` gets the radio only while this one has no use for it.
    fn or<B: Plan>(self, then: B) -> Or<Self, B>
    where
        Self: Sized,
    {
        Or { first: self, then }
    }
}

/// Of two wishes the first that is one (proofs/Waveglass/Plan.lean).
pub fn first(a: Want, b: impl FnOnce() -> Want) -> Want {
    if a == Want::Free { b() } else { a }
}
/// Two plans, of which the second gets what the first has no use for.
pub struct Or<A, B> {
    /// The one asked first.
    pub first: A,
    /// The one asked when `first` is [`Want::Free`].
    pub then: B,
}
impl<A: Plan, B: Plan> Plan for Or<A, B> {
    fn next(&mut self, sight: &Sight) -> Want {
        first(self.first.next(sight), || self.then.next(sight))
    }
}

/// Somebody who listens: true while they do. The radio is theirs, and nothing after it moves it.
#[derive(Default)]
pub struct Person(pub bool);
impl Plan for Person {
    fn next(&mut self, _: &Sight) -> Want {
        if self.0 { Want::Stay } else { Want::Free }
    }
}
