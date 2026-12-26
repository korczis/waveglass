//! What the ring keeps, what it lets go, and what a cut says of itself.
use std::rc::Rc;

use spectrum_core::block::{Block, Format, Join};
use spectrum_core::ring::{Piece, Refused, Ring};

const B: Block = Block { source: 0, epoch: 0, first: 0, count: 4, rate: 400_000, centre: 433_920_000, format: Format::I16 };

/// Samples that carry their own number, so that a cut shows which they are.
fn numbered(b: &Block) -> Rc<[u8]> {
    (b.first..b.end()).flat_map(|n| (n as u32).to_le_bytes()).collect()
}
fn put(r: &mut Ring<Rc<[u8]>>, b: Block) -> Result<Join, Refused> { r.put(b, numbered(&b)) }
fn numbers(cut: &[Piece<Rc<[u8]>>]) -> Vec<u32> {
    cut.iter().flat_map(|p| p.bytes().chunks(4).map(|c| u32::from_le_bytes(c.try_into().unwrap()))).collect()
}

#[test]
fn it_keeps_the_newest_within_its_room() {
    let mut r = Ring::new(3 * 16 + 5);
    for n in 0..10 { put(&mut r, Block { first: n * 4, ..B }).unwrap(); }
    assert_eq!((r.held(), r.samples()), (48, 12));
    assert_eq!(numbers(&r.last(u64::MAX)), (28..40).collect::<Vec<_>>());
}
#[test]
fn a_cut_begins_at_the_very_sample_asked_for() {
    let mut r = Ring::new(1000);
    for n in 0..3 { put(&mut r, Block { first: n * 4, ..B }).unwrap(); }
    for n in 0..=12u64 {
        let cut = r.last(n);
        assert_eq!(numbers(&cut), (12 - n as u32..12).collect::<Vec<_>>());
        assert!(cut.iter().all(|p| p.bytes().len() == p.block.count as usize * 4 && numbers(std::slice::from_ref(p))[0] as u64 == p.block.first));
    }
}
#[test]
fn a_gap_and_a_retune_stay_in_the_cut_and_what_was_before_it_does_not() {
    let mut r = Ring::new(1000);
    for b in [B, Block { first: 9, ..B }, Block { first: 13, centre: 1, ..B }, Block { epoch: 1, ..B }] { put(&mut r, b).unwrap(); }
    let joins = |n| r.last(n).iter().map(|p| p.join).collect::<Vec<_>>();
    assert_eq!(joins(16), [Join::Start, Join::Gap(5), Join::Retuned(0), Join::Restarted]);
    assert_eq!(joins(10), [Join::Start, Join::Retuned(0), Join::Restarted], "the gap lies before the cut");
}
#[test]
fn what_does_not_fit_is_refused_and_changes_nothing() {
    let mut r = Ring::new(1000);
    put(&mut r, B).unwrap();
    assert_eq!(r.put(Block { first: 4, ..B }, numbered(&Block { count: 3, ..B })), Err(Refused::Size));
    assert_eq!(put(&mut r, Block { first: 4, count: 0, ..B }), Err(Refused::Size));
    assert_eq!(put(&mut r, Block { first: 1, ..B }), Err(Refused::Behind(3)));
    assert_eq!((r.held(), put(&mut r, Block { first: 4, ..B })), (16, Ok(Join::Next)));
}
#[test]
fn a_block_larger_than_the_room_leaves_nothing_and_the_next_is_kept() {
    let mut r = Ring::new(15);
    assert_eq!(put(&mut r, B), Ok(Join::Start));
    assert_eq!((r.held(), r.samples(), r.last(9).len()), (0, 0, 0));
    assert_eq!(put(&mut r, Block { first: 4, count: 2, ..B }), Ok(Join::Next));
    assert_eq!(numbers(&r.last(9)), [4, 5]);
}
#[test]
fn the_bytes_are_shared_not_copied() {
    let mut r = Ring::new(1000);
    let bytes = numbered(&B);
    r.put(B, bytes.clone()).unwrap();
    let cut = r.last(3);
    assert_eq!(Rc::strong_count(&bytes), 3);
    assert!(std::ptr::eq(&bytes[4], &cut[0].bytes()[0]));
}
