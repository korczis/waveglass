//! The spectrum of a frame, against a transform written out from its definition.
use std::f64::consts::TAU;

use algoglyph_kernels::dsp::C32;
use waveglass_dsp::spectrum::{Analyzer, Look, BINS};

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
