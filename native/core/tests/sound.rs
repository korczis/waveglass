//! Sound that says which it is (native/core/sound.rs): numbered, lost in part, asked for again and put together.
use spectrum_core::sound::{bare, holes, joined, split, step, Cutter, Gap, Head, Numbers, Parser, Piece, Step, Store, HEAD, LONG, MEDIA, MOST};

const RATE: u32 = 48_000;
/// Samples that say their number: `n` of them from `first` on.
fn samples(first: u64, n: u32) -> Vec<u8> {
    (first..first + u64::from(n)).flat_map(|k| (k as u32).to_le_bytes()).collect()
}
fn block(run: u64, first: u64, count: u32) -> Vec<u8> {
    Head { run, count, first, at: 7 }.with(&samples(first, count))
}
fn heads(blocks: &[Vec<u8>]) -> Vec<(u64, u64, u32)> {
    blocks.iter().map(|b| split(b).unwrap().0).map(|h| (h.run, h.first, h.count)).collect()
}

#[test]
fn a_head_is_read_as_it_was_written() {
    let head = Head { run: 1_766_700_000_123_455, count: 960, first: u64::from(u32::MAX) + 5, at: 1_766_700_000_123_456 };
    let raw = head.bytes();
    assert_eq!((Head::read(&raw), head.end()), (Some(head), u64::from(u32::MAX) + 965));
    assert_eq!(Head::read(&raw[1..]), None);
    assert_eq!(Head::read(&Head { count: MOST + 1, ..head }.bytes()), None, "no block is as long");
    let whole = Head { count: 2, ..head }.with(&samples(0, 2));
    assert_eq!(bare(&whole), samples(0, 2));
    assert_eq!((split(&whole[..HEAD + 7]), bare(&whole[..HEAD + 7]), bare(&[1, 2])), (None, &[][..], &[][..]));
    assert_eq!(Head { first: u64::MAX, count: 9, ..head }.end(), u64::MAX);
}

#[test]
fn numbers_go_on_over_what_nobody_heard() {
    let mut n = Numbers::new(RATE, 3);
    assert_eq!(heads(&[n.block(&samples(0, 10), 5), n.block(&samples(0, 4), 6)]), [(3, 0, 10), (3, 10, 4)]);
    // 2.4 MS/s are 50 samples of the radio for one of the sound; in blocks of 32 nothing is rounded away
    (0..100).for_each(|_| n.pass(32, 2_400_000));
    assert_eq!(heads(&[n.block(&samples(0, 1), 7)]), [(3, 14 + 64, 1)]);
    n.pass(1, 0);
    assert_eq!(n.here(9), Head { run: 3, count: 0, first: 14 + 64 + 1 + 48_000, at: 9 });
}

#[test]
fn a_step_says_what_is_missing_and_what_is_there_already() {
    let a = Head { run: 1, count: 100, first: 1000, at: 2_000_000 };
    let at = |first| step(&a, &Head { run: 1, count: 100, first, at: 0 }, RATE);
    assert_eq!(at(1100), Step::default());
    assert_eq!(at(1340), Step { gap: 240, ..Step::default() });
    assert_eq!((at(1060).had, at(1000).had, at(0).had), (40, 100, 100));
    // another run counts anew: the radio's clock says how long it was away
    let b = Head { run: 2, count: 48_000, first: 0, at: 4_500_000 };
    assert_eq!(step(&a, &b, RATE), Step { gap: 72_000, about: true, had: 0 });
    assert_eq!(step(&a, &Head { at: 1, ..b }, RATE).gap, 0, "a clock set back is no gap");
}

#[test]
fn the_store_keeps_the_newest_and_gives_any_piece_of_it() {
    let mut store = Store::new(1000, RATE);
    (0..30u64).filter(|k| *k != 25).for_each(|k| store.put(block(1, k * 100, 100)));
    store.put(vec![1, 2, 3]); // no block
    (0..9).for_each(|_| store.put(block(1, 3000, 0)));
    let empty = Store::new(0, RATE);
    assert_eq!(format!("{:?}", { let mut s = empty.clone(); s.put(block(1, 5, 0)); s }), format!("{empty:?}"), "one without samples is not kept");
    assert_eq!(store.held(), 1000);
    let cut = |run, first, count| heads(&Parser::new(MEDIA, RATE).push(&store.cut(Piece { run, first, count }), 0).unwrap());
    assert_eq!(cut(1, 2350, 100), [(1, 2350, 50), (1, 2400, 50)]);
    assert_eq!(cut(1, 2410, 5), [(1, 2410, 5)]);
    assert_eq!(cut(1, 2490, 120), [(1, 2490, 10), (1, 2600, 10)], "what it never had is not in it");
    assert_eq!((cut(1, 0, 500), cut(2, 2400, 10), cut(1, u64::MAX, 9)), (vec![], vec![], vec![]));
    assert_eq!(bare(&store.cut(Piece { run: 1, first: 2410, count: 5 })), samples(2410, 5));
    // and after what there is of a piece, where the numbers stand
    let now = Head { run: 1, count: 0, first: 3200, at: 9 };
    store.here(now);
    // the end of the block was made 85 samples after the end of this piece of it
    let mut late = Store::new(1000, RATE);
    let made = Head { run: 1, count: 100, first: 2400, at: 5_000_000 };
    late.put(made.with(&samples(2400, 100)));
    late.here(now);
    let piece = Head { first: 2410, count: 5, at: 5_000_000 - 85 * 1_000_000 / 48_000, ..made };
    assert_eq!(late.answer(Piece { run: 1, first: 2410, count: 5 }), [piece.with(&samples(2410, 5)), now.with(&[])].concat());
    assert_eq!(split(&late.cut(Piece { run: 1, first: 2410, count: 500 })).unwrap().0.at, 5_000_000, "its end is the block's own");
    store.clear();
    assert_eq!(store.answer(Piece { run: 1, first: 2410, count: 5 }), now.with(&[]));
    assert_eq!((store.held(), store.cut(Piece { run: 1, first: 2410, count: 5 })), (0, vec![]));
}

#[test]
fn a_piece_is_asked_for_in_words_and_never_from_before_the_asker_came() {
    let piece = Piece { run: 7, first: 100, count: 50 };
    assert_eq!(piece.path(), "/api/audio/again?run=7&first=100&count=50");
    assert_eq!(Piece::asked("bridge=a&count=50&run=7&first=100"), Some(piece));
    for wrong in ["", "run=7&first=100", "run=7&first=100&count=0", "run=7&first=100&count=48001", "run=-1&first=1&count=1", "run=7&first=x&count=1", "run=7&first&count=1"] {
        assert_eq!(Piece::asked(wrong), None, "{wrong}");
    }
    let from = |run, first| piece.since(&Head { run, first, ..Head::default() });
    assert_eq!((from(7, 100), from(7, 0), from(6, 900)), (Some(piece), Some(piece), Some(piece)));
    assert_eq!(from(7, 130), Some(Piece { first: 130, count: 20, ..piece }));
    assert_eq!((from(7, 150), from(8, 0)), (None, None));
    // a radio without numbers keeps nothing
    let old = Piece { run: 0, ..piece };
    assert_eq!((old.since(&Head::default()), from(0, 0)), (None, None));
}

#[test]
fn a_stream_is_cut_into_its_blocks_however_it_comes() {
    let all = [block(1, 0, 3), Head::default().with(&[]), block(1, 3, 2)].concat();
    for size in [1, 7, 24, 100] {
        let mut parser = Parser::new(MEDIA, RATE);
        let got: Vec<_> = all.chunks(size).flat_map(|c| parser.push(c, 0).unwrap()).collect();
        assert_eq!(heads(&got), [(1, 0, 3), (0, 0, 0), (1, 3, 2)], "{size}");
    }
    // what is no such stream is not gathered, however much of it comes
    let mut lost = Parser::new(MEDIA, RATE);
    assert!((0..1000).all(|_| lost.push(&[255; HEAD], 0).is_none()));
    assert_eq!(format!("{lost:?}"), format!("{:?}", Parser::new(MEDIA, RATE)), "nothing of it is held");
    // a radio from before the numbers: they are given here, of run 0
    let mut old = Parser::new("audio/L16; rate=48000; channels=2", RATE);
    let mut got = old.push(&samples(0, 3)[..7], 5).unwrap();
    assert_eq!(old.push(&[], 6).unwrap(), Vec::<Vec<u8>>::new());
    got.extend(old.push(&samples(0, 3)[7..], 9).unwrap());
    assert_eq!((heads(&got), split(&got[1]).unwrap().0.at), (vec![(0, 0, 1), (0, 1, 2)], 9));
}

#[test]
fn blocks_for_a_line_are_of_one_length_and_join_nothing_over_a_gap() {
    let mut cutter = Cutter::new(960, RATE);
    assert_eq!(cutter.take(&block(1, 0, 500)), Vec::<Vec<u8>>::new());
    assert_eq!(cutter.take(&Head::default().with(&[])), Vec::<Vec<u8>>::new());
    let two = cutter.take(&Head { run: 1, count: 1500, first: 500, at: 1_000_000 }.with(&samples(500, 1500)));
    assert_eq!(heads(&two), [(1, 0, 960), (1, 960, 960)]);
    assert_eq!((bare(&two[1]), split(&two[0]).unwrap().0.at), (&samples(960, 960)[..], 1_000_000 - 1040 * 1_000_000 / 48_000));
    assert_eq!(heads(&cutter.take(&block(1, 3000, 1000))), [(1, 1920, 80), (1, 3000, 960)]);
    assert_eq!(heads(&cutter.take(&block(2, 0, 10))), [(1, 3960, 40)]);
    assert_eq!((cutter.rest().map(|b| heads(&[b])), cutter.rest(), cutter.take(&[0])), (Some(vec![(2, 0, 10)]), None, vec![]));
}

#[test]
fn what_was_made_before_a_retune_and_after_it_is_never_one_block() {
    // 480 samples of one station and 480 of the next one, which begins another run: each goes out with its own time
    let of = |run, first, at| Head { run, count: 480, first, at }.with(&samples(first, 480));
    let mut cutter = Cutter::new(960, RATE);
    assert_eq!(cutter.take(&of(7, 9600, 1_000_000)), Vec::<Vec<u8>>::new());
    assert_eq!(cutter.take(&of(8, 0, 1_400_000)), [of(7, 9600, 1_000_000)]);
    assert_eq!(cutter.take(&of(8, 480, 1_410_000)), [Head { run: 8, count: 960, first: 0, at: 1_410_000 }.with(&samples(0, 960))]);
    assert_eq!(cutter.rest(), None);
    // and the store gives of a run what is its own
    let mut store = Store::new(10_000, RATE);
    for b in [of(7, 9600, 1_000_000), of(8, 0, 1_400_000)] {
        store.put(b);
    }
    assert_eq!(store.cut(Piece { run: 7, first: 9600, count: 960 }), of(7, 9600, 1_000_000));
}

#[test]
fn what_was_lost_comes_back_to_its_place_or_is_silence_of_its_length() {
    let sent: Vec<_> = (0..20u64).map(|k| block(1, k * 100, 100)).collect();
    let mut came: Vec<_> = sent.iter().enumerate().filter(|(k, _)| ![3, 4, 11].contains(k)).map(|(_, b)| b.clone()).collect();
    assert_eq!(holes(&came, 9), [Piece { run: 1, first: 300, count: 200 }, Piece { run: 1, first: 1100, count: 100 }]);
    let part = joined(came.clone(), RATE, 1_000_000);
    assert_eq!(part.gaps, [Gap { at: 300, count: 200, about: false, left: false }, Gap { at: 1100, count: 100, about: false, left: false }]);
    assert_eq!((part.samples.len(), &part.samples[1200..2000], part.known), (8000, &[0; 800][..], true));
    came.extend([sent[4].clone(), sent[11].clone(), sent[3].clone(), sent[3].clone(), block(1, 250, 100)]);
    assert_eq!(holes(&came, 9), []);
    let whole = joined(came, RATE, 1_000_000);
    assert!(whole.samples == samples(0, 2000) && whole.gaps.is_empty(), "bit for bit");
    // cut where the asker has enough, also within a gap
    assert_eq!(joined(vec![block(1, 0, 10), block(1, 50, 10)], RATE, 30), spectrum_core::sound::Whole { samples: [samples(0, 10), vec![0; 80]].concat(), gaps: vec![Gap { at: 10, count: 20, about: false, left: false }], known: true });
    assert_eq!(joined(vec![block(1, 0, 10)], RATE, 4).samples, samples(0, 4));
    assert!(!joined(vec![block(0, 0, 10)], RATE, 4).known && !joined(vec![], RATE, 4).known);
    // more than one question may ask for, and another run, whose loss nobody counted
    let far = [block(1, 0, 1), block(1, 100_001, 1), block(2, 5, 1), block(0, 9, 1)];
    assert_eq!(holes(&far, 9).iter().map(|p| (p.run, p.first, p.count)).collect::<Vec<_>>(), [(1, 1, 48_000), (1, 48_001, 48_000), (1, 96_001, 4_000)]);
    assert_eq!(holes(&[block(1, 0, 1), block(1, u64::MAX - 9, 1), block(1, u64::MAX - 5, 1)], 3).len(), 3, "a number may claim anything");
    // another run leaves its mark, whatever the clock says: how long is not known, or reckoned
    let run = |run, at| Head { run, count: 48, first: 0, at }.with(&samples(0, 48));
    let marks = |second| joined(vec![run(1, 5_000_000), run(2, second)], RATE, 1_000).gaps;
    assert_eq!((marks(5_001_000), marks(4_000_000), marks(5_002_000)), (vec![Gap { at: 48, count: 0, about: true, left: false }], vec![Gap { at: 48, count: 0, about: true, left: false }], vec![Gap { at: 48, count: 48, about: true, left: false }]));
    assert_eq!(joined(vec![run(1, 0), run(2, 0)], RATE, 48).gaps, [], "past the end there is none");
}

#[test]
fn a_number_claims_anything_and_takes_nothing() {
    // nobody bounds it: what is written is what came, and the claim is told
    for first in [1 << 40, 1 << 62, u64::MAX - 10, u64::MAX] {
        let far = || vec![block(1, 0, 10), Head { run: 1, count: 10, first, at: 7 }.with(&samples(0, 10))];
        let whole = joined(far(), RATE, u64::MAX);
        assert!(whole.samples == samples(0, 10).repeat(2), "{first}");
        assert_eq!(whole.gaps, [Gap { at: 10, count: first - 10, about: false, left: true }]);
        assert_eq!(holes(&far(), usize::MAX).len(), Piece::ALL);
        // and whoever wants 30 samples gets 30
        assert_eq!(joined(far(), RATE, 30).samples.len(), 4 * 30);
    }
    // the clock of another run is a number too
    let run = |run, at| Head { run, count: 1, first: 0, at }.with(&samples(0, 1));
    let whole = joined(vec![run(1, 0), run(2, u64::MAX)], RATE, u64::MAX);
    assert!(whole.samples.len() == 8 && whole.gaps.len() == 1 && whole.gaps[0].left && whole.gaps[0].about, "{:?}", whole.gaps);
    // nor do many claims add up, each of them small: at 100 samples a second there is room for 60 000 of silence
    let whole = joined((0..1000).map(|k| block(1, k * 100, 1)).collect(), 100, u64::MAX);
    let written: u64 = whole.gaps.iter().filter(|g| !g.left).map(|g| g.count).sum();
    assert_eq!((written, whole.gaps.len(), whole.samples.len()), (606 * 99, 999, 4 * (1000 + 606 * 99)));
    assert!(written <= u64::from(LONG) * 100);
    // without a gap no bound is one
    assert_eq!(joined(vec![block(1, 0, 10)], RATE, u64::MAX).samples, samples(0, 10));
}
