//! Which samples follow which.
use spectrum_core::block::{Block, Format, Join, Joint};

const B: Block = Block { source: 1, epoch: 0, first: 0, count: 100, rate: 2_000_000, centre: 433_920_000, format: Format::I8 };

#[test]
fn only_the_very_next_sample_goes_on() {
    let mut j = Joint::default();
    assert_eq!(j.take(&B), Join::Start);
    assert_eq!(j.take(&Block { first: 100, ..B }), Join::Next);
    assert_eq!(j.take(&Block { first: 201, ..B }), Join::Gap(1));
    assert_eq!(j.take(&Block { first: 301, centre: 1, ..B }), Join::Retuned(0));
    assert_eq!(j.take(&Block { first: 451, ..B }), Join::Retuned(50));
    assert_eq!(j.take(&Block { first: 551, format: Format::F32, ..B }), Join::Next, "the same signal, written otherwise");
}
#[test]
fn what_nobody_counted_starts_again() {
    let mut j = Joint::default();
    j.take(&B);
    assert_eq!(j.take(&Block { epoch: 1, first: 100, ..B }), Join::Restarted, "though the number fits");
    assert_eq!(j.take(&Block { epoch: 1, first: 200, rate: 8_000_000, ..B }), Join::Restarted);
    assert_eq!(j.take(&Block { source: 2, ..B }), Join::Start);
}
#[test]
fn a_block_from_before_is_refused_and_moves_nothing() {
    let mut j = Joint::default();
    j.take(&B);
    assert_eq!(j.take(&B), Join::Behind(100));
    assert_eq!(j.take(&Block { first: 99, centre: 1, ..B }), Join::Behind(1));
    assert_eq!(j.take(&Block { first: 100, ..B }), Join::Next);
}
#[test]
fn an_empty_block_and_the_last_number_there_is() {
    let mut j = Joint::default();
    j.take(&Block { count: 0, ..B });
    assert_eq!(j.take(&B), Join::Next);
    let last = Block { first: u64::MAX - 1, ..B };
    assert_eq!((last.end(), j.take(&last)), (u64::MAX, Join::Gap(u64::MAX - 101)));
}
#[test]
fn missing_samples_are_counted_where_they_are_known() {
    assert_eq!([Join::Start, Join::Next, Join::Gap(3), Join::Retuned(4), Join::Restarted, Join::Behind(5)].map(Join::missing), [0, 0, 3, 4, 0, 0]);
    assert_eq!([0, 1, 2, 3].map(Format::of), [Some(Format::F32), Some(Format::I8), Some(Format::I16), None]);
    assert_eq!([Format::F32, Format::I8, Format::I16].map(Format::size), [8, 2, 4]);
}
