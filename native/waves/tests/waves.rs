//! A wave measured against what the books say of it. Run: cargo test --manifest-path native/waves/Cargo.toml
use waveglass_waves::abi::{wg_wave, wg_wave_len};
use waveglass_waves::{draw, Carries, Kind, Wave, KINDS};

const CLEAN: f64 = f64::INFINITY;
fn wave(kind: Kind, states: usize, index: f64) -> Wave { Wave { kind, states, index, bt: 0.0, roll: 0.35, snr: CLEAN } }
fn usual(kind: Kind) -> Wave {
    match kind {
        Kind::Quadrature | Kind::Hopping => wave(kind, 16, 0.0),
        Kind::Carriers => wave(kind, 64, 0.0),
        Kind::Chirp => wave(kind, 128, 0.0),
        Kind::Fm => wave(kind, 2, 5.0),
        Kind::Am => wave(kind, 2, 0.8),
        Kind::Pm => wave(kind, 2, 1.0),
        Kind::Keyed => wave(kind, 2, 1.0),
        _ => wave(kind, 4, 0.5),
    }
}

#[test]
fn only_what_turns_keeps_its_envelope() {
    for (name, kind) in KINDS {
        let steady = matches!(kind, Kind::Frequency | Kind::Fm | Kind::Pm | Kind::Chirp | Kind::Hopping);
        assert_eq!(draw(&usual(kind)).crest < 0.01, steady, "{name}: {}", draw(&usual(kind)).crest);
    }
}

#[test]
fn the_points_are_the_states() {
    let distinct = |w: Wave| {
        let mut p: Vec<(i64, i64)> = draw(&w).points.iter().map(|z| ((z.0 * 20.0).round() as i64, (z.1 * 20.0).round() as i64)).collect();
        p.sort_unstable();
        p.dedup();
        p.len()
    };
    for m in [2, 4, 8] { assert_eq!(distinct(wave(Kind::Phase, m, 0.0)), m, "{m}-PSK"); }
    assert_eq!(distinct(wave(Kind::Turning, 4, 0.0)), 8, "four changes of phase, eight places to stand");
    for m in [4, 16, 64] { assert_eq!(distinct(wave(Kind::Quadrature, m, 0.0)), m, "{m}-QAM"); }
    assert_eq!(distinct(wave(Kind::Keyed, 2, 0.85)), 2);
}

#[test]
fn the_width_is_what_the_books_say() {
    let near = |w: Wave, want: f64, by: f64| { let got = draw(&w).occupied; assert!((got - want).abs() <= by, "{w:?}: {got}, not {want}"); };
    // 99 % of the power, in bit rates: MSK 1.18, GMSK with BT 0.3 0.92, with BT 0.5 1.04
    near(Wave { roll: 0.0, ..wave(Kind::Frequency, 2, 0.5) }, 1.18, 0.06);
    near(Wave { bt: 0.3, ..wave(Kind::Frequency, 2, 0.5) }, 0.92, 0.06);
    near(Wave { bt: 0.5, ..wave(Kind::Frequency, 2, 0.5) }, 1.04, 0.06);
    near(wave(Kind::Am, 2, 0.8), 2.0, 0.1);
    near(wave(Kind::Ssb, 2, 0.0), 0.79, 0.15); // one side only; a bin is 1/32 wide and a line four of them
    assert!(draw(&wave(Kind::Ssb, 2, 0.0)).edges.0 > 0.0, "the upper side only");
    near(wave(Kind::Carriers, 64, 0.0), 64.0, 6.0);
    near(wave(Kind::Chirp, 128, 0.0), 1.0, 0.15);
    // Carson's bandwidth holds the 98 % and more it promises, and is no more than a third too wide
    let fm = draw(&wave(Kind::Fm, 2, 5.0)).occupied;
    assert!((8.0..12.0).contains(&fm), "{fm}");
    // a raised cosine ends at (1 + roll) symbol rates
    for roll in [0.2, 0.35, 1.0] { let w = draw(&Wave { roll, ..wave(Kind::Phase, 4, 0.0) }).occupied; assert!(w <= 1.0 + roll + 0.05 && w > 0.8, "{roll}: {w}"); }
}

#[test]
fn the_trace_is_what_carries_the_message() {
    let range = |k: Kind| { let t = draw(&usual(k)).trace; (t.iter().copied().fold(f64::MAX, f64::min), t.iter().copied().fold(f64::MIN, f64::max)) };
    let (low, high) = range(Kind::Chirp);
    assert!(low >= -0.51 && high <= 0.51 && high - low > 0.9, "a chirp fills its band: {low} to {high}");
    let (low, high) = range(Kind::Hopping);
    assert!(low >= -7.6 && high <= 7.6 && high - low > 8.0);
    let (low, high) = range(Kind::Fm);
    assert!((low..=high).contains(&0.0) && high > 4.0 && high <= 5.01, "the deviation is the index times the highest audio: {high}");
    let tones = draw(&Wave { roll: 0.0, ..usual(Kind::Frequency) }).trace;
    let (low, high) = (tones.iter().copied().fold(0.0, f64::min), tones.iter().copied().fold(0.0, f64::max));
    assert!((high - 0.75).abs() < 1e-6 && (low + 0.75).abs() < 1e-6, "four tones, the outer ones 3 h / 2 away: {low} to {high}");
    assert_eq!(Kind::Quadrature.carries(), Carries::InPhase);
    assert!(range(Kind::Phase).1 <= 180.0);
    assert!(range(Kind::Keyed).0.abs() < 1e-9, "a keyed carrier is off between its marks");
}

#[test]
fn noise_moves_the_samples_and_not_the_measures() {
    let clean = draw(&usual(Kind::Phase));
    let noisy = draw(&Wave { snr: 10.0, ..usual(Kind::Phase) });
    assert_eq!((clean.occupied, clean.crest), (noisy.occupied, noisy.crest));
    let off = |d: &waveglass_waves::Drawn| d.iq.iter().zip(&clean.iq).map(|(a, b)| (a.0 - b.0).powi(2) + (a.1 - b.1).powi(2)).sum::<f64>() / d.iq.len() as f64;
    assert!((off(&noisy) - 0.1).abs() < 0.01, "ten decibels is a tenth of the power: {}", off(&noisy));
    assert_eq!(draw(&usual(Kind::Phase)).iq, clean.iq, "the same wave is the same drawing");
}

#[test]
fn any_numbers_draw() {
    for (_, kind) in KINDS {
        for states in [0, 1, 3, 100_000] {
            for x in [f64::NAN, -1.0, 1e9] {
                let d = draw(&Wave { kind, states, index: x, bt: x, roll: x, snr: if x < 0.0 { x } else { CLEAN } });
                assert!(d.occupied > 0.0 && d.occupied <= d.rate && d.trace.len() <= 1024 && d.iq.iter().all(|z| z.0.is_finite() && z.1.is_finite()), "{kind:?} {states} {x}");
            }
        }
    }
    assert!(draw(&Wave { snr: f64::NAN, ..usual(Kind::Fm) }).crest < 0.01);
}

#[test]
fn the_page_reads_one_block() {
    assert!(wg_wave(99, 2, 0.0, 0.0, 0.0, 0.0).is_null());
    for (i, (name, kind)) in KINDS.iter().enumerate() {
        let u = usual(*kind);
        let at = wg_wave(i as u32, u.states as u32, u.index, u.bt, u.roll, u.snr);
        // SAFETY: the block is ours until the next call, and wg_wave_len is its length
        let block = unsafe { std::slice::from_raw_parts(at, wg_wave_len()) };
        let d = draw(&u);
        assert_eq!(block[4], kind.carries() as u8 as f32, "{name}");
        assert_eq!((block[0], block[1], block[2], block[3]), (d.rate as f32, d.edges.0 as f32, d.edges.1 as f32, d.crest as f32), "{name}");
        let (cloud, points, trace) = (block[6] as usize, block[7] as usize, block[8] as usize);
        assert!(cloud <= 2048);
        assert_eq!(block.len(), 9 + 2 * (cloud + points) + trace + 1024, "{name}");
    }
}
