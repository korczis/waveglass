//! The spectrum of a frame, against a transform written out from its definition.
use std::f64::consts::TAU;

use algoglyph_kernels::dsp::synth::add_noise;
use algoglyph_kernels::dsp::C32;
use waveglass_dsp::look::{tenth, wg_look_answer, wg_look_floors, wg_look_free, wg_look_input_i8, wg_look_new, wg_look_run, wg_look_stand, wg_look_take};
use waveglass_dsp::spectrum::{Analyzer, Look, BINS, FLOORS};

const RATE: f64 = 8e6;
/// Tones of (transform bins of 4096 from the centre, amplitude) for `blocks` blocks.
fn tones(of: &[(f64, f64)], blocks: usize) -> Vec<C32> {
    (0..4096 * blocks).map(|n| of.iter().fold(C32::new(0.0, 0.0), |z, (k, a)| {
        let p = TAU * (k * n as f64 / 4096.0).fract();
        C32::new(z.re + (a * p.cos()) as f32, z.im + (a * p.sin()) as f32)
    })).collect()
}
fn look(iq: &[C32], spike: bool) -> Look { Analyzer::new(4096, spike).unwrap().look(iq, 100e6, RATE).unwrap() }
fn bins(l: &Look) -> Vec<usize> { l.peaks.iter().map(|p| p.bin).collect() }

#[test]
fn a_full_scale_tone_reads_zero_at_its_bin() {
    for at in [600i32, -400] {
        let l = look(&tones(&[(f64::from(at), 1.0)], 4), true);
        let top = (0..BINS).max_by(|a, b| l.db[*a].total_cmp(&l.db[*b])).unwrap();
        assert_eq!((top as i32, l.db.len(), l.averages), (512 + at / 4, 1024, 4));
        assert!(l.db[top].abs() < 0.1, "{}", l.db[top]);
    }
}
#[test]
fn it_says_what_the_definition_says() {
    let size = 1024;
    let iq: Vec<C32> = tones(&[(629.76, 0.3), (0.0, 0.05), (-1210.2, 0.01)], 1)[..size].to_vec();
    let window = |n: usize| { let x = TAU * n as f64 / (size - 1) as f64; 0.35875 - 0.48829 * x.cos() + 0.14128 * (2.0 * x).cos() - 0.01168 * (3.0 * x).cos() };
    let sum: f64 = (0..size).map(window).sum();
    let l = Analyzer::new(size, true).unwrap().look(&iq, 0.0, RATE).unwrap();
    for (b, got) in l.db.iter().enumerate() {
        let (re, im) = iq.iter().enumerate().fold((0.0, 0.0), |(re, im), (n, z)| {
            let (s, c) = (-TAU * ((b as f64 - 512.0) * n as f64 / size as f64).fract()).sin_cos();
            let (x, y, w) = (f64::from(z.re), f64::from(z.im), window(n) / sum);
            (re + w * (x * c - y * s), im + w * (x * s + y * c))
        });
        let want = 10.0 * (re * re + im * im + 1e-20).log10();
        assert!((f64::from(*got) - want).abs() < 0.05 || want < -110.0 && *got < -105.0, "bin {b}: {got}, and by definition {want}");
    }
}
#[test]
fn samples_after_the_last_whole_block_are_left_out() {
    let x = tones(&[(512.0, 1.0)], 4);
    let mut a = Analyzer::new(4096, true).unwrap();
    assert_eq!(a.look(&x[..9000], 100e6, RATE).unwrap().averages, 2);
    assert_eq!(a.look(&x, 100e6, RATE).unwrap(), look(&x, true));
    assert!(a.look(&x[..4000], 100e6, RATE).is_none());
    assert!(Analyzer::new(3000, true).is_none());
}
#[test]
fn peaks_are_strongest_first_and_the_radios_own_spike_is_none() {
    let l = look(&tones(&[(800.0, 1.0), (-1200.0, 0.1), (0.0, 0.5)], 4), true);
    assert_eq!(bins(&l)[..2], [712, 212]);
    assert!((l.peaks[0].hz - 101.5625e6).abs() < 1.0, "{}", l.peaks[0].hz); // the tone itself, not the middle of its bin
    assert!(l.peaks[0].db > l.peaks[1].db && l.peaks.iter().all(|p| p.bin.abs_diff(512) > 1));
}
#[test]
fn a_peak_is_where_its_tone_is_between_the_bins() {
    for size in [1024usize, 2048, 4096, 8192, 16384] {
        let mut a = Analyzer::new(size, true).unwrap();
        for k in 0..40 {
            let of = -1700.0 + 83.7 * f64::from(k); // in 4096ths of the rate, on no grid of any size
            let (l, hz) = (a.look(&tones(&[(of, 0.5)], 4), 100e6, RATE).unwrap(), 100e6 + RATE * of / 4096.0);
            let off = (l.peaks[0].hz - hz).abs();
            assert!(off < RATE / size as f64 / 10.0, "{size} samples: {off} Hz off at {hz}"); // a tenth of a transform bin
        }
    }
}
#[test]
fn a_peak_at_the_edge_of_the_band_keeps_the_middle_of_its_bin() {
    let l = look(&tones(&[(-2048.0, 1.0)], 4), true);
    let edge = l.peaks.iter().find(|p| p.bin == 0).unwrap();
    assert_eq!(edge.hz, 96e6 + RATE / 1024.0 * 0.5);
}
#[test]
fn a_radio_without_a_spike_shows_a_carrier_at_the_centre() {
    let x = tones(&[(0.0, 0.5), (16.0, 0.1), (800.0, 1.0)], 4); // the second too near a stronger one
    assert_eq!(bins(&look(&x, false))[..2], [712, 512]);
    assert_eq!(bins(&look(&x, true))[..2], [712, 516]);
    let near = look(&tones(&[(0.0, 0.05), (16.0, 0.1)], 4), false); // the neighbour is the stronger
    assert!(near.peaks[0].bin == 516 && !bins(&near).contains(&512));
    let full: Vec<(f64, f64)> = (-9..10).map(|k| (f64::from(k) * 160.0, 0.05)).collect();
    let l = look(&tones(&full, 4), false);
    assert!(l.peaks.len() == 16 && l.peaks.windows(2).all(|p| p[0].db >= p[1].db));
}

/// `n` samples of noise at `db` a sample over the whole band.
fn noise(n: usize, db: f64, seed: u64) -> Vec<C32> {
    let mut iq = vec![C32::default(); n];
    add_noise(&mut iq, db, seed);
    iq
}
/// Noise only from `from` to `to`, parts of the sample rate, at the density of noise at `db` over the
/// whole band: what a wide digital signal looks like. A windowed sinc of 257 taps, moved to its place.
fn wide(from: f64, to: f64, db: f64, n: usize) -> Vec<C32> {
    use std::f64::consts::{PI, TAU};
    const HALF: usize = 128;
    let taps: Vec<f64> = (0..=2 * HALF).map(|i| {
        let t = i as f64 - HALF as f64;
        let sinc = if t == 0.0 { to - from } else { (PI * (to - from) * t).sin() / (PI * t) };
        sinc * (0.42 + 0.5 * (PI * t / HALF as f64).cos() + 0.08 * (TAU * t / HALF as f64).cos())
    }).collect();
    let all = noise(n + 2 * HALF, db, 11);
    (0..n).map(|i| {
        let (re, im) = taps.iter().zip(&all[i..]).fold((0.0, 0.0), |(re, im), (h, z)| (re + h * f64::from(z.re), im + h * f64::from(z.im)));
        let (s, c) = (TAU * ((from + to) / 2.0 * i as f64).fract()).sin_cos();
        C32::new((re * c - im * s) as f32, (re * s + im * c) as f32)
    }).collect()
}
fn sum(a: &[C32], b: &[C32]) -> Vec<C32> {
    a.iter().zip(b).map(|(a, b)| C32::new(a.re + b.re, a.im + b.im)).collect()
}
fn median(v: &[f32]) -> f32 {
    let mut v = v.to_vec();
    v.sort_unstable_by(f32::total_cmp);
    v[v.len() / 2]
}

#[test]
fn in_level_noise_the_curve_is_level_and_stands_where_the_median_of_the_levels_does() {
    for size in [1024, 2048, 4096, 8192, 16384] {
        for blocks in [1, 2, 8, 32] {
            let l = Analyzer::new(size, true).unwrap().look(&noise(size * blocks, -40.0, 3), 0.0, RATE).unwrap();
            assert_eq!(l.floors.len(), FLOORS);
            // the window ties neighbouring bins together, so the highest of a few stands a little lower
            // than among free ones; and few levels, seen a few times, say little
            let loose = if size * blocks < 16_384 { 1.5 } else { 0.9 };
            assert!((l.floor - median(&l.db)).abs() < loose, "{size} by {blocks}: {} and {}", l.floor, median(&l.db));
            assert!(l.floors.iter().all(|f| (f - l.floor).abs() < 3.0 * loose), "{size} by {blocks}: {:?}", l.floors);
        }
    }
}
/// A signal over the lower three fifths of the band: the median is its own level and says that nothing
/// stands out; the curve finds the noise beside it. Its limit: within an eighth of the band of the wide
/// signal's edge the curve is still on its way down, and the edge is shown as lines.
#[test]
fn a_wide_signal_lifts_the_floor_where_it_is_and_nowhere_else() {
    const THERE: usize = 512 + 1500 / 4;
    for blocks in [2, 8, 32] {
        let n = blocks * 4096;
        let iq = sum(&sum(&noise(n, -35.0, 5), &wide(-0.464, 0.098, -15.0, n)), &tones(&[(1500.0, 0.0028)], blocks));
        let l = look(&iq, true);
        assert!(median(&l.db) - l.floor_at(THERE) > 15.0, "the median {}, the floor there {}", median(&l.db), l.floor_at(THERE));
        let p = l.peaks.iter().find(|p| p.bin.abs_diff(THERE) <= 1).unwrap_or_else(|| panic!("the carrier in the quiet part: {:?}", l.peaks));
        assert!(p.above > 12.0 && p.above == p.db - l.floor_at(p.bin), "{p:?}");
        assert!(p.db < median(&l.db) + 6.0, "over the median floor it is no line");
        let edge = 512 + 400 / 4;
        if blocks > 2 {
            assert!(l.peaks.iter().all(|p| p.bin == THERE || (edge - 128..edge + 8).contains(&p.bin) || p.bin.abs_diff(THERE) <= 1), "{:?}", l.peaks);
        }
        assert_eq!(l.floor_at(BINS), l.floor_at(BINS - 1), "past the last one");
        assert_eq!(l.under().len(), l.db.len(), "a floor under every level");
        assert_eq!(l.under()[THERE], l.floor_at(THERE));
    }
}
#[test]
fn the_page_is_told_what_the_server_is() {
    let x: Vec<C32> = sum(&noise(2 * 4096 + 5, -30.0, 9), &[tones(&[(800.0, 0.3), (0.0, 0.2)], 2), vec![C32::default(); 5]].concat())
        .iter().map(|z| C32::new((z.re * 128.0).round() / 128.0, (z.im * 128.0).round() / 128.0)).collect();
    for spike in [true, false] {
        let h = wg_look_new(4096, spike.into());
        assert_eq!(wg_look_take(h, 1e8, RATE), 0, "nothing came yet");
        let at = wg_look_input_i8(h, x.len());
        for (k, z) in x.iter().enumerate() {
            // SAFETY: there is room for `x.len()` pairs
            unsafe {
                *at.add(2 * k) = (z.re * 128.0) as i8;
                *at.add(2 * k + 1) = (z.im * 128.0) as i8;
            }
        }
        assert_eq!(wg_look_run(h), 2);
        let n = wg_look_take(h, 1e8, RATE);
        // SAFETY: the answer stands there with that length until the next call
        let said: serde_json::Value = serde_json::from_slice(unsafe { std::slice::from_raw_parts(wg_look_answer(h), n) }).unwrap();
        let l = Analyzer::new(4096, spike).unwrap().look(&x, 1e8, RATE).unwrap();
        assert_eq!((said["averages"].as_u64(), said["floor"].as_f64()), (Some(2), Some(tenth(l.floor))));
        assert!(said["db"].as_array().unwrap().iter().zip(&l.db).all(|(a, b)| a.as_f64() == Some(tenth(*b))));
        assert!(said["floors"].as_array().unwrap().iter().zip(&l.floors).all(|(a, b)| a.as_f64() == Some(tenth(*b))));
        let peaks: Vec<_> = l.peaks.iter().map(|p| serde_json::json!({ "hz": p.hz, "db": tenth(p.db), "bin": p.bin, "above": tenth(p.above) })).collect();
        assert_eq!(said["peaks"], serde_json::json!(peaks));
        assert_eq!(peaks.iter().any(|p| p["bin"] == 512), !spike);
        // the same look against a floor of the page's own
        // SAFETY: there is room for one floor, and the answer stands with that length until the next call
        let own: serde_json::Value = unsafe {
            *wg_look_floors(h, 1) = -10.0;
            let n = wg_look_stand(h, 1e8, RATE);
            serde_json::from_slice(std::slice::from_raw_parts(wg_look_answer(h), n)).unwrap()
        };
        assert_eq!((&own["floor"], &own["floors"], &own["db"]), (&serde_json::json!(-10.0), &serde_json::json!([-10.0]), &said["db"]));
        assert!(own["peaks"].as_array().unwrap().len() < peaks.len(), "{}", own["peaks"]);
        wg_look_floors(h, 0);
        assert_eq!(wg_look_stand(h, 1e8, RATE), 0, "no floor, no answer");
        wg_look_free(h);
        assert_eq!((wg_look_run(h), wg_look_answer(h).is_null(), wg_look_input_i8(h, 1).is_null()), (0, true, true));
        assert_eq!(wg_look_new(4096, 1), h, "a place given up is taken again");
        wg_look_free(h);
    }
    wg_look_free(0);
    assert_eq!(wg_look_new(3000, 1), 0);
}
/// What the meter of a narrow receiver is held against (src/signals.js): the noise of its own width, whatever the
/// size of the transform, and also when a profile decided on a floor of its own.
#[test]
fn the_noise_of_a_width_is_the_same_at_every_size_of_the_transform() {
    const LEVEL: f64 = -40.0; // of all of the band
    for size in [1024, 4096, 16384] {
        let mut a = Analyzer::new(size, true).unwrap();
        let l = a.look(&noise(size.max(4096) * 16, LEVEL, 11), 0.0, RATE).unwrap();
        assert_eq!(l.noise.len(), FLOORS);
        for width in [2_800.0_f64, 12_000.0] {
            let there = LEVEL + 10.0 * (width / RATE).log10();
            for n in &l.noise {
                let read = there - (f64::from(*n) + 10.0 * width.log10());
                assert!(read.abs() < 1.0, "{size}: noise alone in {width} Hz reads {read:.2} dB");
            }
        }
        let own = a.stand(0.0, RATE, &[-20.0]).unwrap();
        assert_eq!((own.floor, &own.noise), (-20.0, &l.noise));
        assert!(a.stand(0.0, RATE, &[]).is_none() && a.stand(0.0, RATE, &[-20.0, f32::NAN]).is_none());
    }
}
