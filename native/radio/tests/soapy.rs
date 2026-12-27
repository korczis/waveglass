//! The binding against a library made up for it (soapy.c), called through the same C interface.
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
    let _ = Soapy::load(""); // the machine's own, if it has one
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
    drop(dev);
    assert_eq!(said(), "stop 0, close 0, stream CF32 1, start 0, stop 0, close 0, unmake 0", "a new stream after a stop: nothing old is read");

    assert_eq!(soapy.open("fail=make").err().unwrap(), "the device did not open: no such device");
    assert_eq!(soapy.open("fail=stream").unwrap().start().unwrap_err(), "the device gives no stream: no such device");
    assert_eq!(soapy.open("fail=start").unwrap().start().unwrap_err(), "the device refused to start: NOT_SUPPORTED");
    assert_eq!(soapy.open("fail=rate").unwrap().rate(1, 1.0).unwrap_err(), "the device refused 1 samples a second: NOT_SUPPORTED");
    std::fs::remove_file(path).unwrap();
}
