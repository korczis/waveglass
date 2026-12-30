//! The C ABI of the devices (`wg_devices_*`) and of the public demo's station of symbols (`wg_symbols_*`),
//! in the shape of algoglyph's: a handle per thread, the caller writes into a buffer it asked for and reads
//! the answer from one it is given. The server links it as Rust and the page calls it as wasm.
use std::cell::RefCell;

use algoglyph_kernels::dsp::C32;
use serde_json::Value;
use spectrum_core::block::{Block, Format};

use crate::devices::Devices;
use crate::symbols::{self, Message};
use crate::recording::{Given, Reading};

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

/// Receives the samples last written: `format` 0 by `wg_devices_input`, 1 by `wg_devices_input_i8`.
/// `first` is the number of the first one, lost ones counted, and another `epoch` says that some were
/// lost uncounted (native/core/block.rs). The last of them came at `now` seconds. How many readings
/// they gave, or -1 without records or for another format.
#[no_mangle]
pub extern "C" fn wg_devices_run(handle: u32, format: u32, epoch: u32, first: f64, centre_hz: f64, now: f64) -> i32 {
    let Some(format @ (Format::F32 | Format::I8)) = Format::of(format) else { return -1 };
    with(handle, -1, |s| {
        if format == Format::I8 {
            s.iq.clear();
            s.iq.extend(s.bytes.chunks_exact(2).map(|p| C32::new(f32::from(p[0]) / 128.0, f32::from(p[1]) / 128.0)));
        }
        // a number of a sample is whole in an f64 for thousands of years, and JavaScript has no other
        let block = Block { source: 0, epoch, first: first as u64, count: s.iq.len() as u32, rate: s.rate, centre: centre_hz.round() as i64, format };
        s.devices.as_mut().map_or(-1, |d| d.process(&block, &s.iq, now) as i32)
    })
}

/// Writes the report as JSON; its length, to be read at `wg_devices_answer`.
#[no_mangle]
pub extern "C" fn wg_devices_report(handle: u32) -> usize {
    with(handle, 0, |s| {
        s.text = s.devices.as_ref().map(|d| d.report().to_string().into_bytes()).unwrap_or_default();
        s.text.len()
    })
}

/// Hears a saved cut (native/replay.rs): the archive's bytes in the room of `wg_devices_input_i8`, the
/// JSON array of records in the text. The length of the report, or of `{"error": why}`; the receiver
/// of this handle stays as it was.
#[no_mangle]
pub extern "C" fn wg_devices_replay(handle: u32) -> usize {
    with(handle, 0, |s| {
        let archive: Vec<u8> = s.bytes.iter().map(|b| *b as u8).collect();
        let records = serde_json::from_slice(&s.text).map_err(|e| e.to_string());
        let said = records.and_then(|r| crate::replay::replay(&archive, r)).unwrap_or_else(|why| serde_json::json!({ "error": why }));
        s.text = said.to_string().into_bytes();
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

/// An invented station that sends symbols, for the page's own simulator. It makes samples and reaches no radio.
struct Sender {
    text: Vec<u8>,
    message: Option<Message>,
    rate: i64,
    offset: i64,
    level: f64,
    next: i64,
    iq: Vec<C32>,
}
thread_local! {
    static SENDERS: RefCell<Vec<Option<Sender>>> = const { RefCell::new(Vec::new()) };
}
fn sending<T>(handle: u32, none: T, f: impl FnOnce(&mut Sender) -> T) -> T {
    SENDERS.with_borrow_mut(|s| match (handle as usize).checked_sub(1).and_then(|k| s.get_mut(k)) {
        Some(Some(sender)) => f(sender),
        _ => none,
    })
}

/// A station `offset` Hz from the centre of a band `rate` samples a second wide, `level_db` dBFS strong,
/// silent until it is opened; 0 for a rate that is none.
#[no_mangle]
pub extern "C" fn wg_symbols_new(rate: u32, offset: f64, level_db: f64) -> u32 {
    if rate == 0 || !offset.is_finite() || !level_db.is_finite() {
        return 0;
    }
    let sender = Sender { text: Vec::new(), message: None, rate: i64::from(rate), offset: offset.round() as i64, level: 10f64.powf(level_db / 20.0), next: 0, iq: Vec::new() };
    SENDERS.with_borrow_mut(|s| {
        let k = s.iter().position(Option::is_none).unwrap_or(s.len());
        if k == s.len() {
            s.push(None);
        }
        s[k] = Some(sender);
        k as u32 + 1
    })
}

/// Room for `len` bytes: algoglyph's name of a modulation. Null for an unknown handle.
#[no_mangle]
pub extern "C" fn wg_symbols_text(handle: u32, len: usize) -> *mut u8 {
    sending(handle, std::ptr::null_mut(), |s| {
        s.text = vec![0; len];
        s.text.as_mut_ptr()
    })
}

/// Sends the modulation named in the text at that many symbols a second. Whether there is such a one, and its
/// receiver takes the rate and the roll-off.
#[no_mangle]
pub extern "C" fn wg_symbols_open(handle: u32, symbol_rate: u32, rolloff: f64) -> bool {
    sending(handle, false, |s| {
        s.message = std::str::from_utf8(&s.text).ok().and_then(|row| Message::new(row, symbol_rate, rolloff));
        s.message.is_some()
    })
}

/// The next `n` samples, I and Q in turn; null for an unknown handle. They stand until the next call with it.
#[no_mangle]
pub extern "C" fn wg_symbols_run(handle: u32, n: usize) -> *const f32 {
    sending(handle, std::ptr::null(), |s| {
        s.iq.clear();
        s.iq.resize(n, C32::default());
        if let Some(m) = &s.message {
            symbols::add(m, s.offset, s.level, s.next, &mut s.iq, s.rate, |_| 1.0);
        }
        s.next += n as i64;
        s.iq.as_ptr().cast()
    })
}

/// Gives the station up.
#[no_mangle]
pub extern "C" fn wg_symbols_free(handle: u32) {
    SENDERS.with_borrow_mut(|s| {
        if let Some(sender) = (handle as usize).checked_sub(1).and_then(|k| s.get_mut(k)) {
            *sender = None;
        }
    });
}

struct File {
    room: [Vec<u8>; 2],
    reading: Option<Reading>,
}
thread_local! {
    static FILE: RefCell<File> = const { RefCell::new(File { room: [Vec::new(), Vec::new()], reading: None }) };
}
/// Where the next piece begins, or -1 where no more is wanted. JavaScript has no whole number as large as a file may be.
fn wanted(reading: &Option<Reading>) -> f64 {
    reading.as_ref().and_then(Reading::wants).map_or(-1.0, |at| at as f64)
}

/// Room for `len` bytes: the next piece of a recording (`what` 0) or what is said of it (1), JSON with its `name`,
/// the `records`, and the `format`, `rate` and `centre` where they are known. Null for anything else.
#[no_mangle]
pub extern "C" fn wg_recording_input(what: usize, len: usize) -> *mut u8 {
    FILE.with_borrow_mut(|f| f.room.get_mut(what).map_or(std::ptr::null_mut(), |part| {
        part.resize(len, 0);
        part.as_mut_ptr()
    }))
}

/// Begins to read a recording `len` bytes long (native/recording.rs), of which was said what stands in its room. Where
/// in the file the first piece begins, or -1 where none is wanted: the answer is there, or what was said is none.
#[no_mangle]
pub extern "C" fn wg_recording_open(len: f64) -> f64 {
    FILE.with_borrow_mut(|f| {
        f.reading = serde_json::from_slice::<Value>(&std::mem::take(&mut f.room[1])).ok().and_then(|mut s| {
            let given = Given::of(&s).ok()?;
            let Value::Array(records) = s["records"].take() else { return None };
            Some(Reading::new(len as u64, s["name"].as_str().unwrap_or(""), given, records))
        });
        wanted(&f.reading)
    })
}

/// Takes the piece in its room, an empty one where the file ended before its length. Where the next one begins, or
/// -1 once the answer is there.
#[no_mangle]
pub extern "C" fn wg_recording_take() -> f64 {
    FILE.with_borrow_mut(|f| {
        f.reading.iter_mut().for_each(|r| r.take(&f.room[0]));
        wanted(&f.reading)
    })
}

/// How much of the recording is read, 0 to 1.
#[no_mangle]
pub extern "C" fn wg_recording_share() -> f64 {
    FILE.with_borrow(|f| f.reading.as_ref().map_or(0.0, Reading::share))
}

/// Gives the recording up and writes what it holds as JSON; its length, to be read at `wg_recording_answer`, or 0
/// when what was said of it is none.
#[no_mangle]
pub extern "C" fn wg_recording_read() -> usize {
    FILE.with_borrow_mut(|f| {
        f.room = [Vec::new(), f.reading.take().map(|r| r.answer().to_string().into_bytes()).unwrap_or_default()];
        f.room[1].len()
    })
}

/// Where the last answer stands, until the next `wg_recording_input`.
#[no_mangle]
pub extern "C" fn wg_recording_answer() -> *const u8 {
    FILE.with_borrow(|f| f.room[1].as_ptr())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_station_of_symbols_is_received_through_the_abi() {
        use crate::receiver::{How, Receiver};
        let name = |h: u32, row: &str| {
            let at = wg_symbols_text(h, row.len());
            // SAFETY: `at` has room for exactly `row.len()` bytes until the next call with `h`
            unsafe { std::ptr::copy_nonoverlapping(row.as_ptr(), at, row.len()) };
        };
        let h = wg_symbols_new(400_000, 50_000.0, -20.0);
        // SAFETY: the samples stand there until the next call with `h`
        let run = |n: usize| unsafe { std::slice::from_raw_parts(wg_symbols_run(h, n).cast::<C32>(), n) }.to_vec();
        assert!(run(8).iter().all(|z| z.norm_sqr() == 0.0), "not opened yet");
        name(h, "nfm");
        assert!(!wg_symbols_open(h, 4_800, 0.35), "sound has no symbols");
        name(h, "qpsk");
        assert!(!wg_symbols_open(h, 1, 0.35) && wg_symbols_open(h, 4_800, 0.35));
        let mut r = Receiver::new(400_000, 50_000.0, How::live("qpsk", |_| None).unwrap()).unwrap();
        for _ in 0..20 { r.process(&run(40_000), &mut Vec::new()); }
        assert!(r.symbols().unwrap().locked);
        wg_symbols_free(h);
        assert_eq!(wg_symbols_new(400_000, 0.0, 0.0), h, "a place given up is taken again");
        assert_eq!((wg_symbols_new(0, 0.0, 0.0), wg_symbols_new(1, f64::NAN, 0.0)), (0, 0));
        for none in [0, 99] {
            assert!(wg_symbols_text(none, 1).is_null() && wg_symbols_run(none, 1).is_null() && !wg_symbols_open(none, 4_800, 0.35));
            wg_symbols_free(none);
        }
    }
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
        assert_eq!((wg_devices_run(f, 0, 0, 0.0, 433.8e6, 9.0), wg_devices_run(b, 1, 0, 0.0, 433.8e6, 9.0)), (1, 1));
        assert_eq!(report(f)["devices"][0]["values"], report(b)["devices"][0]["values"]);
        assert_eq!(wg_devices_run(f, 0, 0, 0.0, 433.8e6, 9.5), 0, "the same samples again are refused");
        assert_eq!(wg_devices_run(f, 2, 0, 1e6, 433.8e6, 9.5), -1, "16 bits have no room here");
        assert_eq!(report(f)["devices"][0]["readings"], 1);
        wg_devices_run(f, 0, 0, 1.5 * f64::from(RATE), 433.8e6, 10.5);
        assert_eq!((&report(f)["gaps"], &report(f)["missing_s"]), (&serde_json::json!(1), &serde_json::json!(1.0)));
        wg_devices_free(f);
        assert_eq!(wg_devices_new(RATE), f, "a place given up is taken again");
    }

    #[test]
    fn a_recording_goes_in_and_its_answer_comes_out() {
        let put = |what: usize, part: &[u8]| {
            let at = wg_recording_input(what, part.len());
            // SAFETY: `at` has room for exactly `part.len()` bytes until the next call
            unsafe { std::ptr::copy_nonoverlapping(part.as_ptr(), at, part.len()) };
        };
        let ask = |file: &[u8], said: &str| {
            put(1, said.as_bytes());
            let (mut at, mut before) = (wg_recording_open(file.len() as f64), 0.0);
            while at >= 0.0 {
                let rest = &file[at as usize..];
                put(0, &rest[..rest.len().min(9)]);
                at = wg_recording_take();
                assert!((before..=1.0).contains(&wg_recording_share()));
                before = wg_recording_share();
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
        assert_eq!((wg_recording_take(), wg_recording_share(), wg_recording_read()), (-1.0, 0.0, 0), "there is none");
    }

    #[test]
    fn what_is_no_receiver_answers_with_nothing() {
        assert_eq!(wg_devices_new(1_000), 0);
        let h = wg_devices_new(RATE);
        assert_eq!((write(h, "{"), wg_devices_run(h, 0, 0, 0.0, 0.0, 0.0), wg_devices_run(h, 2, 0, 0.0, 0.0, 0.0), wg_devices_report(h)), (-1, -1, -1, 0));
        for none in [0, 99] {
            assert!(wg_devices_text(none, 1).is_null() && wg_devices_input(none, 1).is_null() && wg_devices_input_i8(none, 1).is_null());
            assert!(wg_devices_answer(none).is_null());
            assert_eq!((wg_devices_records(none), wg_devices_run(none, 0, 0, 0.0, 0.0, 0.0), wg_devices_run(none, 1, 0, 0.0, 0.0, 0.0), wg_devices_report(none)), (-1, -1, -1, 0));
            wg_devices_free(none);
        }
    }

    #[test]
    fn a_saved_cut_is_heard_through_the_abi() {
        let archive = |bytes: &[u8]| {
            let mut ring = spectrum_core::ring::Ring::new(1 << 20);
            let block = Block { source: 0, epoch: 0, first: 0, count: bytes.len() as u32 / 2, rate: RATE, centre: 433_800_000, format: Format::I8 };
            ring.put(block, bytes.to_vec()).unwrap();
            let mut out = Vec::new();
            sigmf::write(&mut out, &ring.last(u64::MAX), &sigmf::About { name: "a", ..Default::default() }).unwrap();
            out
        };
        let h = wg_devices_new(RATE);
        let said = |bytes: &[u8], records: &str| {
            let at = wg_devices_input_i8(h, bytes.len().div_ceil(2));
            // SAFETY: there is room for at least `bytes.len()`
            unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr().cast(), at, bytes.len()) };
            write(h, records);
            let n = wg_devices_replay(h);
            // SAFETY: the answer stands there with that length until the next call with `h`
            serde_json::from_slice::<Value>(unsafe { std::slice::from_raw_parts(wg_devices_answer(h), n) }).unwrap()
        };
        assert_eq!(said(&archive(&[0; 4000]), "[]")["recording"]["seconds"], 0.001);
        assert_eq!(said(&[1; 600], "[]")["error"], "this is not a tar archive");
        assert!(said(&[], "{")["error"].is_string());
        wg_devices_free(h);
        assert_eq!(wg_devices_replay(h), 0);
    }
}
