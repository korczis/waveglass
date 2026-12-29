//! The binding against a library made up for it (soapy.c), called through the same C interface.
mod no_radio;

use std::ffi::{c_char, CStr};
use std::path::{Path, PathBuf};
use std::process::Command;

use waveglass_dsp::C32;
use waveglass_radio::soapy::Soapy;
use waveglass_radio::source::{configure, Got, Source};
use waveglass_radio::tuning::Record;

/// soapy.c as a library.
fn library(name: &str, flags: &[&str]) -> PathBuf {
    let to = std::env::temp_dir().join(format!("waveglass-soapy-{name}-{}.so", std::process::id()));
    let from = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/soapy.c");
    let done = Command::new("cc").args(["-shared", "-fPIC", "-w", "-o"]).arg(&to).arg(from).args(flags).arg("-lm").status().unwrap();
    assert!(done.success());
    to
}
fn load(of: &Path) -> Result<Soapy, String> {
    Soapy::load(of.to_str().unwrap())
}

#[test]
fn what_is_no_soapysdr_is_refused_in_words() {
    assert!(load(Path::new("/nowhere/lib.so")).err().unwrap().contains("not installed"));
    let (old, bare) = (library("old", &["-DABI=\"0.7\""]), library("bare", &["-DBARE"]));
    let near = library("near", &["-DABI=\"0.81\""]);
    assert_eq!(load(&old).err().unwrap(), "SoapySDR's interface is 0.7: waveglass knows 0.8 and 0.9");
    assert!(load(&near).is_err(), "0.81 is not 0.8");
    assert!(load(&bare).err().unwrap().starts_with("this is no SoapySDR waveglass knows"));
    let _ = Soapy::load(""); // the machine's own, if it has one: it finds no module (no_radio), and nothing is opened
    for f in [old, bare, near] { std::fs::remove_file(f).unwrap(); }
}

#[test]
fn a_device_is_found_opened_set_read_and_let_go() {
    let path = library("whole", &["-DABI=\"0.8-3\""]);
    let soapy = load(&path).unwrap();
    let own = unsafe { libloading::Library::new(&path) }.unwrap();
    let (told, clear) = unsafe { (*own.get::<unsafe extern "C" fn() -> *const c_char>(b"fake_said").unwrap(), *own.get::<unsafe extern "C" fn()>(b"fake_clear").unwrap()) };
    let said = || {
        let all = unsafe { CStr::from_ptr(told()) }.to_str().unwrap().lines().map(|l| l.split_whitespace().collect::<Vec<_>>().join(" ")).collect::<Vec<_>>().join(", ");
        unsafe { clear() };
        all
    };

    let found = soapy.find("").unwrap();
    assert_eq!((found.len(), found[0][1].1.as_str(), found[1].len()), (2, "Fake :: 1", 1));
    assert!(soapy.find("driver=none").unwrap().is_empty() && soapy.find("a\0b").is_err());
    assert_eq!(said(), "forget 2");

    let mut dev = soapy.open("driver=fake").unwrap();
    let record = Record::read(&serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap()).unwrap();
    let t = record.defaults(&waveglass_profile::Registry::shipped());
    configure(&mut dev, &record, &t, None).unwrap();
    dev.start().unwrap();
    assert_eq!(said(), "make driver=fake 0, rate 2400000, bandwidth 1920000, freq 98000000, automatic 0, gain TUNER 30, biastee false 0, stream CF32 1, start 0");
    configure(&mut dev, &record, &waveglass_radio::tuning::Tuning { freq: 99_000_000, ..t.clone() }, Some(&t)).unwrap();
    assert_eq!(said(), "freq 99000000", "only what changed");
    let mut iq = vec![C32::new(9.0, 9.0); 1000];
    assert_eq!(dev.read(&mut iq), Got::Samples(512));
    assert!((iq[1].re.abs() < 1e-3) && (iq[1].im - 1.0).abs() < 1e-3 && iq[512].re == 9.0);
    assert_eq!([0; 4].map(|_| dev.read(&mut iq)), [Got::Samples(512), Got::Samples(512), Got::Nothing, Got::Lost(-4)]);
    assert!(dev.gain("a\0b", 1).is_err() && dev.setting("a\0b", "1").is_err());
    dev.stop().unwrap();
    dev.start().unwrap();
    dev.start().unwrap(); // asked again, as after a start the device refused
    drop(dev);
    assert_eq!(said(), "stop 0, close 0, stream CF32 1, start 0, start 0, stop 0, close 0, unmake 0", "a new stream after a stop: nothing old is read; and one stream however often it is started");

    assert_eq!(soapy.open("fail=make").err().unwrap(), "the device did not open: no such device");
    assert_eq!(soapy.open("fail=stream").unwrap().start().unwrap_err(), "the device gives no stream: no such device");
    assert_eq!(soapy.open("fail=start").unwrap().start().unwrap_err(), "the device refused to start: NOT_SUPPORTED");
    assert_eq!(soapy.open("fail=rate").unwrap().rate(1, 1.0).unwrap_err(), "the device refused 1 samples a second: NOT_SUPPORTED");
    std::fs::remove_file(path).unwrap();
}

/// The numbers of the samples a radio gives before a restart and after it, `read` in pieces that leave a buffer half read.
fn numbers(mut read: impl FnMut(&mut [C32]) -> usize, times: usize) -> Vec<u32> {
    let mut room = [C32::new(0.0, 0.0); 200];
    (0..times).flat_map(|_| { let n = read(&mut room); room[..n].iter().map(|x| x.re as u32).collect::<Vec<_>>() }).collect()
}

/// The fault of 2026-12-27 on a driver that counts its buffers as SoapyHackRF does: the old order of calls shows it, the binding does not.
#[test]
fn a_restarted_radio_gives_no_sample_twice() {
    use std::ffi::c_void;
    type Call = unsafe extern "C" fn(*mut c_void, *mut c_void, i32, i64, usize) -> i32;
    type Read = unsafe extern "C" fn(*mut c_void, *mut c_void, *const *mut c_void, usize, *mut i32, *mut i64, i64) -> i32;
    let null = std::ptr::null_mut::<c_void>();
    let path = library("ring", &["-DRING", "-DABI=\"0.8\""]);
    let own = unsafe { libloading::Library::new(&path) }.unwrap();
    let (start, stop, read) = unsafe { (*own.get::<Call>(b"SoapySDRDevice_activateStream").unwrap(), *own.get::<Call>(b"SoapySDRDevice_deactivateStream").unwrap(), *own.get::<Read>(b"SoapySDRDevice_readStream").unwrap()) };
    let close = unsafe { *own.get::<unsafe extern "C" fn(*mut c_void, *mut c_void) -> i32>(b"SoapySDRDevice_closeStream").unwrap() };
    let raw = |into: &mut [C32]| unsafe { read(null, null, &into.as_mut_ptr().cast::<c_void>(), into.len(), &mut 0, &mut 0, 1) as usize };

    // stopped and started on one stream, as before: the count falls below zero and the four buffers go round and round
    unsafe { start(null, null, 0, 0, 0) };
    let before = numbers(raw, 1);
    unsafe { stop(null, null, 0, 0, 0); start(null, null, 0, 0, 0) };
    let after = numbers(raw, 60);
    assert_eq!((before.last(), after[0], after[311]), (Some(&200), 201, 512), "first the rest of the old buffer");
    let round = &after[312..];
    assert!(round.len() > 3 * 2048 && round.iter().zip(&round[2048..]).all(|(a, b)| a == b), "then the same ring, for good");
    unsafe { close(null, null) };

    // through the binding every sample is a new one, however often it is restarted
    let mut dev = load(&path).unwrap().open("driver=fake").unwrap();
    let mut all = Vec::new();
    for _ in 0..3 {
        dev.start().unwrap();
        all.extend(numbers(|into| match dev.read(into) { Got::Samples(n) => n, got => panic!("{got:?}") }, 61));
        dev.stop().unwrap();
    }
    assert!(all.windows(2).all(|w| w[0] < w[1]), "a sample came twice");

    // what it holds is given without waiting, and it does not wait for more
    dev.start().unwrap();
    let mut few = [C32::new(0.0, 0.0); 400];
    assert_eq!((dev.held(&mut few), dev.read(&mut few), dev.held(&mut few), dev.held(&mut few)), (Got::Nothing, Got::Samples(400), Got::Samples(112), Got::Nothing));
    assert_eq!(dev.buffer(), 131_072);
    std::fs::remove_file(path).unwrap();
}
