//! The corrections of crystals this computer keeps, a small file for each device (native/radio/crystal.rs says what
//! one is). A device is known by its driver and its serial number, so its correction follows it to another radio of the
//! server, to another USB port and over a restart. One without a serial number has its correction by the radio's id.
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

/// The folder, for a radio started by a server; empty: a correction lasts as long as the program.
pub const DIR_ENV: &str = "WAVEGLASS_CRYSTALS";
const SCHEMA: &str = "waveglass-crystal/1";

/// The corrections in a folder, as one radio sees them.
pub struct Crystals {
    dir: PathBuf,
    driver: String,
    /// The serial number the radio is opened by, where it is told one.
    serial: Option<String>,
    id: String,
}
impl Crystals {
    /// For the radio `id` that opens `arguments`, SoapySDR's.
    pub fn new(dir: &Path, id: &str, driver: &str, arguments: &str) -> Self {
        let serial = arguments.split(',').filter_map(|p| p.split_once('=')).find(|(k, _)| k.trim() == "serial").map(|(_, v)| v.trim().to_owned());
        Self { dir: dir.into(), driver: driver.into(), serial: serial.filter(|s| !s.is_empty()), id: id.into() }
    }
    /// The file of a device: what is no letter, digit or dash of its name is written as its bytes, so two devices
    /// never share one and no name leaves the folder.
    fn file(&self, which: &str) -> PathBuf {
        let safe = |b: u8| if b.is_ascii_alphanumeric() || b == b'-' { char::from(b).to_string() } else { format!("_{b:02x}") };
        self.dir.join(format!("{}.json", which.bytes().map(safe).collect::<String>()))
    }
    /// The name of the device that would be opened now; `look` lists the ones plugged in, where none is told.
    pub fn device(&self, look: &dyn Fn() -> Value) -> String {
        let serial = self.serial.clone().or_else(|| look()[0]["serial"].as_str().filter(|s| !s.is_empty()).map(str::to_owned));
        serial.map_or_else(|| format!("{} of {}", self.driver, self.id), |s| format!("{} {s}", self.driver))
    }
    /// What is kept for it, in parts per million, as `takes` reads it; 0 where nothing is.
    pub fn kept(&self, which: &str, takes: &dyn Fn(&Value) -> Result<i64, String>) -> Result<i64, String> {
        let file = self.file(which);
        let text = match std::fs::read_to_string(&file) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(0),
            read => read.map_err(|e| format!("{}: {e}", file.display()))?,
        };
        let said: Value = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", file.display()))?;
        takes(&said["ppm"]).map_err(|why| format!("{}: {why}", file.display()))
    }
    /// Keeps it.
    pub fn keep(&self, which: &str, ppm: &Value) -> Result<(), String> {
        let file = self.file(which);
        let new = file.with_extension("new"); // whole or not at all: a reader never finds half of it
        let text = json!({ "schema": SCHEMA, "device": which, "ppm": ppm }).to_string();
        let wrote = std::fs::create_dir_all(&self.dir).and_then(|()| std::fs::write(&new, text)).and_then(|()| std::fs::rename(&new, &file));
        wrote.map_err(|e| format!("{}: {e}", file.display()))
    }
}
