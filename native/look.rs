//! The page's own spectrum: [`crate::spectrum`] behind a C ABI, for a radio on the page's own USB, so
//! that the page and the server read a band by the same rules. A handle is an analyser with room for
//! the radio's samples and for its answer; what it does not know answers 0 or null.
use std::cell::RefCell;

use algoglyph_kernels::dsp::C32;
use serde_json::json;

use crate::spectrum::{Analyzer, Look};

struct Slot {
    analyzer: Analyzer,
    bytes: Vec<i8>,
    iq: Vec<C32>,
    text: Vec<u8>,
    floors: Vec<f32>,
}
thread_local! {
    static SLOTS: RefCell<Vec<Option<Slot>>> = const { RefCell::new(Vec::new()) };
}
fn with<T>(handle: u32, none: T, f: impl FnOnce(&mut Slot) -> T) -> T {
    SLOTS.with_borrow_mut(|s| match (handle as usize).checked_sub(1).and_then(|k| s.get_mut(k)) {
        Some(Some(slot)) => f(slot),
        _ => none,
    })
}

/// An analyser of blocks of `size` samples; `spike` is 1 when the radio puts its own carrier at the
/// centre. 0 for a size it cannot take.
#[no_mangle]
pub extern "C" fn wg_look_new(size: usize, spike: u32) -> u32 {
    let Some(analyzer) = Analyzer::new(size, spike != 0) else { return 0 };
    let slot = Some(Slot { analyzer, bytes: Vec::new(), iq: Vec::new(), text: Vec::new(), floors: Vec::new() });
    SLOTS.with_borrow_mut(|s| {
        let k = s.iter().position(Option::is_none).unwrap_or_else(|| {
            s.push(None);
            s.len() - 1
        });
        s[k] = slot;
        k as u32 + 1
    })
}
/// Room for `n` samples as pairs of i8, as a HackRF sends them.
#[no_mangle]
pub extern "C" fn wg_look_input_i8(handle: u32, n: usize) -> *mut i8 {
    with(handle, std::ptr::null_mut(), |s| {
        s.bytes.resize(2 * n, 0);
        s.bytes.as_mut_ptr()
    })
}
/// Takes the samples last written; how many whole blocks they were.
#[no_mangle]
pub extern "C" fn wg_look_run(handle: u32) -> usize {
    with(handle, 0, |s| {
        s.iq.clear();
        s.iq.extend(s.bytes.chunks_exact(2).map(|p| C32::new(f32::from(p[0]) / 128.0, f32::from(p[1]) / 128.0)));
        s.analyzer.feed(&s.iq)
    })
}
/// What was taken since the last call, as a frame says it; the length of the JSON at
/// [`wg_look_answer`], 0 when it was no whole block.
#[no_mangle]
pub extern "C" fn wg_look_take(handle: u32, freq: f64, rate: f64) -> usize {
    with(handle, 0, |s| {
        s.text = s.analyzer.take(freq, rate).map(|l| told(&l)).unwrap_or_default().into_bytes();
        s.text.len()
    })
}
/// Room for `n` floors along the band, dBFS, for [`wg_look_stand`].
#[no_mangle]
pub extern "C" fn wg_look_floors(handle: u32, n: usize) -> *mut f32 {
    with(handle, std::ptr::null_mut(), |s| {
        s.floors.resize(n, 0.0);
        s.floors.as_mut_ptr()
    })
}
/// The last look again, held against the floors last written: as [`wg_look_take`] answers.
#[no_mangle]
pub extern "C" fn wg_look_stand(handle: u32, freq: f64, rate: f64) -> usize {
    with(handle, 0, |s| {
        s.text = s.analyzer.stand(freq, rate, &s.floors).map(|l| told(&l)).unwrap_or_default().into_bytes();
        s.text.len()
    })
}
/// Where the last answer stands, until the next call with this handle.
#[no_mangle]
pub extern "C" fn wg_look_answer(handle: u32) -> *const u8 {
    with(handle, std::ptr::null(), |s| s.text.as_ptr())
}
/// Gives the analyser up.
#[no_mangle]
pub extern "C" fn wg_look_free(handle: u32) {
    SLOTS.with_borrow_mut(|s| {
        if let Some(slot) = (handle as usize).checked_sub(1).and_then(|k| s.get_mut(k)) {
            *slot = None;
        }
    });
}

/// To a tenth of a decibel, as every level of a frame is.
pub fn tenth(v: f32) -> f64 {
    (f64::from(v) * 10.0).round() / 10.0
}
fn told(l: &Look) -> String {
    let all = |v: &[f32]| v.iter().map(|x| tenth(*x)).collect::<Vec<_>>();
    let peaks: Vec<_> = l.peaks.iter().map(|p| json!({ "hz": p.hz, "db": tenth(p.db), "bin": p.bin, "above": tenth(p.above) })).collect();
    json!({ "db": all(&l.db), "averages": l.averages, "floor": tenth(l.floor), "floors": all(&l.floors), "noise": all(&l.noise), "peaks": peaks }).to_string()
}
