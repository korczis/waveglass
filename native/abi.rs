//! The C ABI of the devices (`wg_devices_*`), in the shape of algoglyph's: a handle per thread, the
//! caller writes into a buffer it asked for and reads the answer from one it is given. The server
//! links it as Rust and the page calls it as wasm.
use std::cell::RefCell;

use algoglyph_kernels::dsp::C32;
use serde_json::Value;

use crate::devices::Devices;
use crate::recording::{self, Given};

struct Slot {
    devices: Option<Devices>,
    rate: u32,
    text: Vec<u8>,
    iq: Vec<C32>,
    bytes: Vec<i8>,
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

/// A receiver of a band `rate` samples a second wide, without records yet; 0 for a rate it does not take.
#[no_mangle]
pub extern "C" fn wg_devices_new(rate: u32) -> u32 {
    if Devices::new(rate, Vec::new()).is_none() {
        return 0;
    }
    let slot = Some(Slot { devices: None, rate, text: Vec::new(), iq: Vec::new(), bytes: Vec::new() });
    SLOTS.with_borrow_mut(|s| {
        let k = s.iter().position(Option::is_none).unwrap_or(s.len());
        if k == s.len() {
            s.push(slot);
        } else {
            s[k] = slot;
        }
        k as u32 + 1
    })
}

/// Room for `len` bytes of text; null for an unknown handle.
#[no_mangle]
pub extern "C" fn wg_devices_text(handle: u32, len: usize) -> *mut u8 {
    with(handle, std::ptr::null_mut(), |s| {
        s.text = vec![0; len];
        s.text.as_mut_ptr()
    })
}

/// Takes the JSON array of protocol records in the text; how many, or -1 when it is none.
#[no_mangle]
pub extern "C" fn wg_devices_records(handle: u32) -> i32 {
    with(handle, -1, |s| match serde_json::from_slice::<Vec<Value>>(&s.text) {
        Ok(records) => {
            let n = records.len() as i32;
            s.devices = Devices::new(s.rate, records);
            n
        }
        Err(_) => -1,
    })
}

/// Room for `n` IQ samples as pairs of f32.
#[no_mangle]
pub extern "C" fn wg_devices_input(handle: u32, n: usize) -> *mut f32 {
    with(handle, std::ptr::null_mut(), |s| {
        s.iq.resize(n, C32::default());
        s.iq.as_mut_ptr().cast()
    })
}

/// Room for `n` IQ samples as pairs of i8, as a HackRF sends them.
#[no_mangle]
pub extern "C" fn wg_devices_input_i8(handle: u32, n: usize) -> *mut i8 {
    with(handle, std::ptr::null_mut(), |s| {
        s.bytes.resize(2 * n, 0);
        s.bytes.as_mut_ptr()
    })
}

/// Receives the samples of `wg_devices_input` around `centre_hz`, the last of them at `now` seconds;
/// how many readings they gave, or -1 without records.
#[no_mangle]
pub extern "C" fn wg_devices_run(handle: u32, centre_hz: f64, now: f64) -> i32 {
    with(handle, -1, |s| s.devices.as_mut().map_or(-1, |d| d.process(&s.iq, centre_hz, now) as i32))
}

/// `wg_devices_run` over the samples of `wg_devices_input_i8`.
#[no_mangle]
pub extern "C" fn wg_devices_run_i8(handle: u32, centre_hz: f64, now: f64) -> i32 {
    with(handle, (), |s| {
        s.iq.clear();
        s.iq.extend(s.bytes.chunks_exact(2).map(|p| C32::new(f32::from(p[0]) / 128.0, f32::from(p[1]) / 128.0)));
    });
    wg_devices_run(handle, centre_hz, now)
}

/// The radio was tuned elsewhere: the band is forgotten, the devices are kept.
#[no_mangle]
pub extern "C" fn wg_devices_retuned(handle: u32) {
    with(handle, (), |s| {
        if let Some(d) = s.devices.as_mut() {
            d.retuned();
        }
    });
}

/// Writes the report as JSON; its length, to be read at `wg_devices_answer`.
#[no_mangle]
pub extern "C" fn wg_devices_report(handle: u32) -> usize {
    with(handle, 0, |s| {
        s.text = s.devices.as_ref().map(|d| d.report().to_string().into_bytes()).unwrap_or_default();
        s.text.len()
    })
}

/// Where the last report stands, until the next call with this handle.
#[no_mangle]
pub extern "C" fn wg_devices_answer(handle: u32) -> *const u8 {
    with(handle, std::ptr::null(), |s| s.text.as_ptr())
}

/// Gives the receiver and its devices up.
#[no_mangle]
pub extern "C" fn wg_devices_free(handle: u32) {
    SLOTS.with_borrow_mut(|s| {
        if let Some(slot) = (handle as usize).checked_sub(1).and_then(|k| s.get_mut(k)) {
            *slot = None;
        }
    });
}

thread_local! {
    static FILE: RefCell<[Vec<u8>; 2]> = const { RefCell::new([Vec::new(), Vec::new()]) };
}

/// Room for `len` bytes of a recording (`what` 0) or of what is said of it (1): JSON with its `name`,
/// the `records`, and the `format`, `rate` and `centre` where they are known. Null for anything else.
#[no_mangle]
pub extern "C" fn wg_recording_input(what: usize, len: usize) -> *mut u8 {
    FILE.with_borrow_mut(|f| f.get_mut(what).map_or(std::ptr::null_mut(), |part| {
        *part = vec![0; len];
        part.as_mut_ptr()
    }))
}

/// Reads the recording (native/recording.rs), gives its bytes up and writes the answer as JSON; its
/// length, to be read at `wg_recording_answer`, or 0 when what is said of it is none.
#[no_mangle]
pub extern "C" fn wg_recording_read() -> usize {
    FILE.with_borrow_mut(|[file, said]| {
        let bytes = std::mem::take(file);
        let answer = serde_json::from_slice::<Value>(said).ok().and_then(|s| {
            let given = Given::of(&s).ok()?;
            Some(recording::read(&bytes, s["name"].as_str().unwrap_or(""), given, s["records"].as_array()?).to_string())
        });
        *said = answer.unwrap_or_default().into_bytes();
        said.len()
    })
}

/// Where the last answer stands, until the next `wg_recording_input`.
#[no_mangle]
pub extern "C" fn wg_recording_answer() -> *const u8 {
    FILE.with_borrow(|f| f[1].as_ptr())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::devices::protocol;
    use algoglyph_kernels::dsp::synth::{Keyer, Keyers};

    const RATE: u32 = 2_000_000;

    fn write(h: u32, text: &str) -> i32 {
        let at = wg_devices_text(h, text.len());
        // SAFETY: `at` has room for exactly `text.len()` bytes until the next call with `h`
        unsafe { std::ptr::copy_nonoverlapping(text.as_ptr(), at, text.len()) };
        wg_devices_records(h)
    }
    fn report(h: u32) -> Value {
        let n = wg_devices_report(h);
        // SAFETY: the report stands there with that length until the next call with `h`
        serde_json::from_slice(unsafe { std::slice::from_raw_parts(wg_devices_answer(h), n) }).unwrap()
    }

    #[test]
    fn both_kinds_of_samples_give_the_same_device() {
        let all: Value = serde_json::from_str(include_str!("../server/protocols.json")).unwrap();
        let record = all["protocols"].as_array().unwrap().iter().find(|r| r["id"] == "ev1527").unwrap();
        let runs = protocol::encode(record, &record["example"]["values"]).unwrap()["runs"].as_array().unwrap().iter().map(|r| r.as_f64().unwrap() as f32).collect();
        let mut band = Keyers::new(f64::from(RATE));
        assert!(band.add(Keyer { hz: 120_000.0, level_db: -10.0, runs, first_s: 0.02, every_s: 0.0 }));
        band.set_noise(-45.0, 3);
        let mut iq = Vec::new();
        band.process(RATE as usize / 2, &mut iq);
        let (f, b) = (wg_devices_new(RATE), wg_devices_new(RATE));
        for h in [f, b] {
            assert_eq!(write(h, &all["protocols"].to_string()), all["protocols"].as_array().unwrap().len() as i32);
        }
        let (at, bytes) = (wg_devices_input(f, iq.len()), wg_devices_input_i8(b, iq.len()));
        for (k, s) in iq.iter().enumerate() {
            // SAFETY: both have room for `iq.len()` pairs
            unsafe {
                *at.add(2 * k) = s.re;
                *at.add(2 * k + 1) = s.im;
                *bytes.add(2 * k) = (s.re * 128.0).round() as i8;
                *bytes.add(2 * k + 1) = (s.im * 128.0).round() as i8;
            }
        }
        assert_eq!((wg_devices_run(f, 433.8e6, 9.0), wg_devices_run_i8(b, 433.8e6, 9.0)), (1, 1));
        assert_eq!(report(f)["devices"][0]["values"], report(b)["devices"][0]["values"]);
        wg_devices_retuned(f);
        assert_eq!(report(f)["devices"].as_array().unwrap().len(), 1);
        wg_devices_free(f);
        assert_eq!(wg_devices_new(RATE), f, "a place given up is taken again");
    }

    #[test]
    fn a_recording_goes_in_and_its_answer_comes_out() {
        let ask = |file: &[u8], said: &str| {
            for (what, part) in [file, said.as_bytes()].into_iter().enumerate() {
                let at = wg_recording_input(what, part.len());
                // SAFETY: `at` has room for exactly `part.len()` bytes until the next call
                unsafe { std::ptr::copy_nonoverlapping(part.as_ptr(), at, part.len()) };
            }
            let n = wg_recording_read();
            // SAFETY: the answer stands there with that length until the next call
            serde_json::from_slice::<Value>(unsafe { std::slice::from_raw_parts(wg_recording_answer(), n) }).ok()
        };
        let is = ask(b"Filetype: Flipper SubGhz Key File\nProtocol: Princeton\n", r#"{"name":"a.sub","records":[]}"#).unwrap();
        assert_eq!((&is["format"], &is["claimed"]["protocol"]), (&"flipper-key".into(), &"Princeton".into()));
        assert_eq!(ask(b"", r#"{"name":"a.cs8","records":[]}"#).unwrap()["status"], "error");
        assert_eq!((ask(b"x", "{"), ask(b"x", r#"{"format":"wav","records":[]}"#), ask(b"x", "{}")), (None, None, None));
        assert!(wg_recording_input(2, 1).is_null());
    }

    #[test]
    fn what_is_no_receiver_answers_with_nothing() {
        assert_eq!(wg_devices_new(1_000), 0);
        let h = wg_devices_new(RATE);
        assert_eq!((write(h, "{"), wg_devices_run(h, 0.0, 0.0), wg_devices_report(h)), (-1, -1, 0));
        wg_devices_retuned(h);
        for none in [0, 99] {
            assert!(wg_devices_text(none, 1).is_null() && wg_devices_input(none, 1).is_null() && wg_devices_input_i8(none, 1).is_null());
            assert!(wg_devices_answer(none).is_null());
            assert_eq!((wg_devices_records(none), wg_devices_run(none, 0.0, 0.0), wg_devices_run_i8(none, 0.0, 0.0), wg_devices_report(none)), (-1, -1, -1, 0));
            wg_devices_retuned(none);
            wg_devices_free(none);
        }
    }
}
