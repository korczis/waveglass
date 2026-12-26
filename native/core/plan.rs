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
    pub now: i64,
    /// Where the receiver listens, and the centre and width of what the radio takes in.
    pub dial: i64,
    pub freq: i64,
    pub rate: i64,
    /// How far from the centre a channel can be received.
    pub reach: i64,
    /// The radio is where it was last sent.
    pub settled: bool,
    /// The channels of the band plan somebody transmits on, and the signals beside them.
    pub planned: &'a [i64],
    pub live: &'a [i64],
    pub seen: &'a Ledger,
}
/// A move: of the radio, of the receiver, or of both.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Step {
    pub freq: Option<i64>,
    pub listen: Option<i64>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Want {
    /// It has no use for the radio.
    Free,
    /// It uses the radio where it is.
    Stay,
    Go(Step),
}

pub trait Plan {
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
pub struct Or<A, B> {
    pub first: A,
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
