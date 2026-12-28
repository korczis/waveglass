//! SoapySDR through its C library, found when the program runs: the program builds and starts on a
//! machine without it, and says what is missing when a radio is asked for.
use std::ffi::{c_char, c_int, c_long, c_longlong, c_void, CStr, CString};
use std::ptr::{null, null_mut};

use libloading::os::unix::{Library, RTLD_GLOBAL, RTLD_NOW};
use waveglass_dsp::C32;

use crate::source::{Got, Source};

/// Names another library than the usual ones.
pub const ENV: &str = "WAVEGLASS_SOAPYSDR";
const NAMES: [&str; 5] = ["libSoapySDR.so.0.8", "libSoapySDR.so", "libSoapySDR.dylib", "/opt/homebrew/lib/libSoapySDR.dylib", "/usr/local/lib/libSoapySDR.dylib"];
/// The releases whose C interface is the one below.
const ABIS: [&str; 2] = ["0.8", "0.9"];
const RX: c_int = 1;
const TIMEOUT: c_int = -1;
/// How long a read waits for samples.
const WAIT_US: c_long = 500_000;

#[repr(C)]
struct Kwargs {
    size: usize,
    keys: *mut *mut c_char,
    vals: *mut *mut c_char,
}

macro_rules! api {
    ($($field:ident = $symbol:literal: fn($($arg:ty),*) $(-> $out:ty)?;)*) => {
        #[derive(Clone, Copy)]
        struct Api { $($field: unsafe extern "C" fn($($arg),*) $(-> $out)?,)* }
        impl Api {
            fn of(library: &'static Library) -> Result<Self, libloading::Error> {
                // SAFETY: the signatures are Device.h's, Errors.h's and Types.h's of the releases in ABIS, checked before use
                unsafe { Ok(Self { $($field: *library.get($symbol)?,)* }) }
            }
        }
    };
}
api! {
    abi = b"SoapySDR_getABIVersion\0": fn() -> *const c_char;
    told = b"SoapySDR_errToStr\0": fn(c_int) -> *const c_char;
    last = b"SoapySDRDevice_lastError\0": fn() -> *const c_char;
    enumerate = b"SoapySDRDevice_enumerateStrArgs\0": fn(*const c_char, *mut usize) -> *mut Kwargs;
    forget = b"SoapySDRKwargsList_clear\0": fn(*mut Kwargs, usize);
    make = b"SoapySDRDevice_makeStrArgs\0": fn(*const c_char) -> *mut c_void;
    unmake = b"SoapySDRDevice_unmake\0": fn(*mut c_void) -> c_int;
    rate = b"SoapySDRDevice_setSampleRate\0": fn(*mut c_void, c_int, usize, f64) -> c_int;
    bandwidth = b"SoapySDRDevice_setBandwidth\0": fn(*mut c_void, c_int, usize, f64) -> c_int;
    freq = b"SoapySDRDevice_setFrequency\0": fn(*mut c_void, c_int, usize, f64, *const Kwargs) -> c_int;
    automatic = b"SoapySDRDevice_setGainMode\0": fn(*mut c_void, c_int, usize, bool) -> c_int;
    gain = b"SoapySDRDevice_setGainElement\0": fn(*mut c_void, c_int, usize, *const c_char, f64) -> c_int;
    setting = b"SoapySDRDevice_writeSetting\0": fn(*mut c_void, *const c_char, *const c_char) -> c_int;
    setup = b"SoapySDRDevice_setupStream\0": fn(*mut c_void, c_int, *const c_char, *const usize, usize, *const Kwargs) -> *mut c_void;
    close = b"SoapySDRDevice_closeStream\0": fn(*mut c_void, *mut c_void) -> c_int;
    activate = b"SoapySDRDevice_activateStream\0": fn(*mut c_void, *mut c_void, c_int, c_longlong, usize) -> c_int;
    deactivate = b"SoapySDRDevice_deactivateStream\0": fn(*mut c_void, *mut c_void, c_int, c_longlong) -> c_int;
    buffer = b"SoapySDRDevice_getStreamMTU\0": fn(*mut c_void, *mut c_void) -> usize;
    read = b"SoapySDRDevice_readStream\0": fn(*mut c_void, *mut c_void, *const *mut c_void, usize, *mut c_int, *mut c_longlong, c_long) -> c_int;
}

/// A C string's text; empty for none.
fn text(p: *const c_char) -> String {
    // SAFETY: the library's strings end with a zero and outlive this call
    if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() }
}
fn c(s: &str) -> Result<CString, String> {
    CString::new(s).map_err(|_| format!("{s:?} holds a zero"))
}

/// The library, loaded.
#[derive(Clone, Copy)]
pub struct Soapy(Api);

impl Soapy {
    /// The library `named`, else the first of the usual ones there is.
    pub fn load(named: &str) -> Result<Self, String> {
        let names = if named.is_empty() { &NAMES[..] } else { &[named][..] };
        // global: its modules take its symbols from the program, and not all name it themselves
        // SAFETY: a library's own start-up code runs; it is SoapySDR, or what the operator named in its place
        let library = names.iter().find_map(|n| unsafe { Library::open(Some(n), RTLD_NOW | RTLD_GLOBAL) }.ok())
            .ok_or_else(|| format!("SoapySDR is not installed: no {} ({ENV} names another)", names.join(", ")))?;
        // it stays loaded: its modules keep threads of their own
        let api = Api::of(Box::leak(Box::new(library))).map_err(|e| format!("this is no SoapySDR waveglass knows: {e}"))?;
        // SAFETY: it takes nothing and gives a constant
        let abi = text(unsafe { (api.abi)() });
        if !ABIS.iter().any(|known| abi.strip_prefix(known).is_some_and(|rest| !rest.starts_with(|c: char| c.is_ascii_digit()))) {
            return Err(format!("SoapySDR's interface is {abi}: waveglass knows {}", ABIS.join(" and ")));
        }
        Ok(Self(api))
    }

    /// The devices `args` match, each as its own words.
    pub fn find(&self, args: &str) -> Result<Vec<Vec<(String, String)>>, String> {
        let (args, mut n) = (c(args)?, 0);
        // SAFETY: the list holds `n` records, each of `size` keys and values, until it is given back
        unsafe {
            let list = (self.0.enumerate)(args.as_ptr(), &mut n);
            if list.is_null() {
                return Ok(Vec::new());
            }
            let all = (0..n).map(|i| {
                let k = &*list.add(i);
                (0..k.size).map(|j| (text(*k.keys.add(j)), text(*k.vals.add(j)))).collect()
            }).collect();
            (self.0.forget)(list, n);
            Ok(all)
        }
    }

    /// The device `args` name, ready to be set.
    pub fn open(&self, args: &str) -> Result<Device, String> {
        let args = c(args)?;
        // SAFETY: the pointers are the library's own and go back to it once, in drop
        unsafe {
            let handle = (self.0.make)(args.as_ptr());
            if handle.is_null() {
                return Err(format!("the device did not open: {}", text((self.0.last)())));
            }
            Ok(Device { api: self.0, handle, stream: null_mut() })
        }
    }
}

/// An open device. It belongs to the thread that opened it.
pub struct Device {
    api: Api,
    handle: *mut c_void,
    stream: *mut c_void,
}
impl Device {
    fn next(&mut self, into: &mut [C32], wait: c_long) -> Got {
        let (buffers, mut flags, mut at) = ([into.as_mut_ptr().cast::<c_void>()], 0, 0);
        // SAFETY: the stream is open; a C32 is two floats, real first, as CF32 is
        match unsafe { (self.api.read)(self.handle, self.stream, buffers.as_ptr(), into.len(), &mut flags, &mut at, wait) } {
            0 | TIMEOUT => Got::Nothing,
            n if n > 0 => Got::Samples((n as usize).min(into.len())),
            code => Got::Lost(code),
        }
    }
    fn done(&self, what: &str, code: c_int) -> Result<(), String> {
        // SAFETY: a constant string
        if code == 0 { Ok(()) } else { Err(format!("the device refused {what}: {}", text(unsafe { (self.api.told)(code) }))) }
    }
}
// SAFETY of the calls below: the handle is open until drop, and one thread has it
impl Source for Device {
    fn rate(&mut self, rate: u32, bandwidth: f64) -> Result<(), String> {
        self.done(&format!("{rate} samples a second"), unsafe { (self.api.rate)(self.handle, RX, 0, f64::from(rate)) })?;
        self.done(&format!("a filter of {bandwidth} Hz"), unsafe { (self.api.bandwidth)(self.handle, RX, 0, bandwidth) })
    }
    fn freq(&mut self, hz: i64) -> Result<(), String> {
        self.done(&format!("{hz} Hz"), unsafe { (self.api.freq)(self.handle, RX, 0, hz as f64, null()) })
    }
    fn manual(&mut self) -> Result<(), String> {
        self.done("gains set by hand", unsafe { (self.api.automatic)(self.handle, RX, 0, false) })
    }
    fn gain(&mut self, element: &str, db: i64) -> Result<(), String> {
        let name = c(element)?;
        self.done(&format!("{element} at {db} dB"), unsafe { (self.api.gain)(self.handle, RX, 0, name.as_ptr(), db as f64) })
    }
    fn setting(&mut self, key: &str, value: &str) -> Result<(), String> {
        let (k, v) = (c(key)?, c(value)?);
        self.done(&format!("{key} {value}"), unsafe { (self.api.setting)(self.handle, k.as_ptr(), v.as_ptr()) })
    }
    fn start(&mut self) -> Result<(), String> {
        if self.stream.is_null() {
            self.stream = unsafe { (self.api.setup)(self.handle, RX, c"CF32".as_ptr(), null(), 0, null()) };
            if self.stream.is_null() {
                return Err(format!("the device gives no stream: {}", text(unsafe { (self.api.last)() })));
            }
        }
        self.done("to start", unsafe { (self.api.activate)(self.handle, self.stream, 0, 0, 0) })
    }
    /// Stops the stream and closes it: a driver may keep what was half read. SoapyHackRF does, and gives that
    /// buffer back after the next start has counted its buffers from zero: the count falls below it, no read
    /// waits any more, and the same 15 buffers are read round and round, each sound several times.
    fn stop(&mut self) -> Result<(), String> {
        let stream = std::mem::replace(&mut self.stream, null_mut());
        let stopped = self.done("to stop", unsafe { (self.api.deactivate)(self.handle, stream, 0, 0) });
        let closed = self.done("to close", unsafe { (self.api.close)(self.handle, stream) });
        stopped.and(closed)
    }
    fn read(&mut self, into: &mut [C32]) -> Got {
        self.next(into, WAIT_US)
    }
    fn held(&mut self, into: &mut [C32]) -> Got {
        self.next(into, 0)
    }
    fn buffer(&self) -> usize {
        unsafe { (self.api.buffer)(self.handle, self.stream) }
    }
}
impl Drop for Device {
    fn drop(&mut self) {
        unsafe {
            if !self.stream.is_null() {
                (self.api.deactivate)(self.handle, self.stream, 0, 0);
                (self.api.close)(self.handle, self.stream);
            }
            (self.api.unmake)(self.handle);
        }
    }
}
