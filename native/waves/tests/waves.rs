//! A wave measured against what the books say of it. Run: cargo test --manifest-path native/waves/Cargo.toml
use waveglass_waves::abi::{wg_wave, wg_wave_len};
use waveglass_waves::{draw, Carries, Kind, Wave, KINDS};

const CLEAN: f64 = f64::INFINITY;
fn wave(kind: Kind, states: usize, index: f64) -> Wave { Wave { kind, states, index, bt: 0.0, roll: 0.35, snr: CLEAN } }
fn usual(kind: Kind) -> Wave {
    match kind {
        Kind::Quadrature | Kind::Hopping | Kind::Rings => wave(kind, 16, 0.0),
        Kind::Carriers | Kind::Precoded => wave(kind, 64, 0.0),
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
    // and a square subcarrier no filter has rounded
    for (name, kind) in KINDS {
        let steady = matches!(kind, Kind::Frequency | Kind::Fm | Kind::Pm | Kind::Chirp | Kind::Hopping | Kind::Afsk | Kind::Sweep | Kind::Subcarrier);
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
    assert_eq!(distinct(wave(Kind::Offset, 4, 0.0)), 4, "each part read at its own time");
    for m in [16, 32] { assert_eq!(distinct(wave(Kind::Rings, m, 0.0)), m, "{m}-APSK"); }
    assert_eq!(distinct(wave(Kind::Pam, 4, 0.0)), 4);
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
fn sidebands_and_subcarriers_lie_where_they_should() {
    let of = |kind, states| draw(&wave(kind, states, 0.0));
    // decibels of the strongest line between two frequencies
    let most = |d: &waveglass_waves::Drawn, low: f64, high: f64| d.spectrum.iter().enumerate().map(|(k, p)| ((k as f64 / 1024.0 - 0.5) * d.rate, *p)).filter(|(f, _)| *f > low && *f < high).map(|(_, p)| p).fold(-200.0, f64::max);
    let (dsb, isb, vsb) = (of(Kind::Dsb, 2), of(Kind::Isb, 2), of(Kind::Vsb, 2));
    assert!(most(&dsb, -0.05, 0.05) < -40.0 && (dsb.edges.0 + dsb.edges.1).abs() < 0.07, "no carrier, and both sides alike");
    assert!(most(&isb, 0.9, 1.1) > -10.0 && most(&isb, -1.1, -0.9) < -40.0 && most(&isb, -0.6, -0.4) > -10.0, "the message below the carrier is another one");
    assert!(most(&vsb, -1.1, -0.9) < most(&vsb, 0.9, 1.1) - 30.0 && most(&vsb, -0.3, -0.15) > -30.0, "a rest of the lower sideband by the carrier, and no more");
    // BOC(1, 1) has nothing in the middle, and its power about one chip rate either side
    let boc = of(Kind::Subcarrier, 2);
    assert!(most(&boc, 0.5, 1.0) > -2.0 && most(&boc, -0.05, 0.05) < most(&boc, 0.5, 1.0) - 6.0);
    assert!(most(&of(Kind::Subcarrier, 12), 5.5, 6.5) > -1.0, "BOC(6, 1) stands six chip rates out");
    // a sweep fills its band; AFSK swings by its deviation of 3 kHz, 2.5 bit rates
    assert!((of(Kind::Sweep, 2).occupied - 1.0).abs() < 0.05);
    let afsk = of(Kind::Afsk, 2).trace;
    assert!(afsk.iter().all(|f| f.abs() < 2.51) && afsk.iter().any(|f| *f > 2.4));
    // what a precoding is for
    assert!(of(Kind::Precoded, 64).crest < of(Kind::Carriers, 64).crest - 1.0);
    // OQPSK never crosses zero, QPSK does
    let least = |kind| draw(&wave(kind, 4, 0.0)).iq.iter().map(|z| z.0.hypot(z.1)).fold(f64::MAX, f64::min);
    assert!(least(Kind::Offset) > 0.3 && least(Kind::Phase) < 0.1, "{} {}", least(Kind::Offset), least(Kind::Phase));
    let on = draw(&wave(Kind::Pwm, 2, 0.0)).iq.iter().filter(|z| z.0 > 1.0).count() as f64 / 8192.0;
    assert!((on - 0.5).abs() < 0.05, "a width is a value, and the mean one a half: {on}");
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
    // a kind that has only powers of two, or even numbers, draws the next one
    let points = |kind, states| { let mut p: Vec<_> = draw(&wave(kind, states, 0.0)).points.iter().map(|z| ((z.0 * 20.0).round() as i64, (z.1 * 20.0).round() as i64)).collect(); p.sort_unstable(); p.dedup(); p.len() };
    assert_eq!((points(Kind::Phase, 3), points(Kind::Quadrature, 8)), (4, 16));
    assert_eq!(draw(&wave(Kind::Carriers, 63, 0.0)).occupied, draw(&wave(Kind::Carriers, 64, 0.0)).occupied);
    // tones far apart get the samples they need: the outer ones of 8 at the index 10 stand 35 away
    let far = draw(&Wave { roll: 0.0, ..wave(Kind::Frequency, 8, 10.0) });
    assert!(far.rate == 128.0 && far.trace.iter().any(|f| (f - 35.0).abs() < 1e-3), "{}", far.rate);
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
