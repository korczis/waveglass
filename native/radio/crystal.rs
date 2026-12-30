//! One correction for a radio's crystal, in parts per million, and the one place that reckons with it.
//!
//! A radio makes every frequency from one crystal, and the crystal is off by a part of itself: a few in a million on
//! a good one, tens on a cheap one. So everything received stands beside its true place by the same share. The
//! correction is a number of the device, not of a station: [`hardware`] is what the device is asked for so that it
//! truly stands where the tuning says, and [`crate::source::configure`] alone calls it. Every other frequency in the
//! program is the true one, and nothing corrects it again.
//!
//! The sign: a correction is positive when the radio shows a known carrier too high, `(shown - known) / known` in
//! millionths. Its crystal is then slow, and it is asked for more. (librtlsdr's `ppm` names the crystal's own error and
//! so has the other sign.)
//!
//! The clock of the converter runs off the same crystal and is left as it is: at 100 ppm an 8 MHz band is 800 Hz
//! wider than it says, at most 400 Hz at its edge, and a sound is a sixth of a cent off.
use serde_json::{json, Value};

use crate::tuning::Wrong;

/// The most a correction may be, either way, in thousandths of a part per million. Cheap crystals are off by up to
/// about 100 ppm with their age and warmth; more than 200 is a mistake and no crystal.
pub const MOST: i64 = 200_000;
/// Thousandths of a part per million in one.
const UNIT: f64 = 1000.0;
/// The parts a correction is counted in.
const PARTS: i64 = 1_000_000_000;

/// The centre the device is asked for so that it stands at `asked` Hz: `asked × (1 + by / 10⁹)`, to the nearest Hz.
/// `by` is in thousandths of a part per million (proofs/Waveglass/Crystal.lean).
///
/// ```
/// use waveglass_radio::crystal::hardware;
///
/// // a radio that shows 100 MHz at 100.002 MHz is 20 ppm off: it is asked for 2 kHz more
/// assert_eq!(hardware(100_000_000, 20_000), 100_002_000);
/// assert_eq!(hardware(100_000_000, -1_500), 99_999_850);
/// assert_eq!(hardware(100_000_000, 0), 100_000_000);
/// ```
pub fn hardware(asked: i64, by: i64) -> i64 {
    asked + (2 * asked * by + PARTS).div_euclid(2 * PARTS)
}

/// A correction as somebody says it, in parts per million, with a fraction.
pub fn read(ppm: &Value) -> Result<i64, Wrong> {
    let said = ppm.as_f64().or_else(|| ppm.as_str()?.trim().parse().ok()).filter(|n| n.is_finite());
    let by = said.ok_or_else(|| Wrong::from("ppm must be a number").at("ppm"))? * UNIT;
    if by.abs() > MOST as f64 {
        return Err(Wrong::from(format!("ppm must be within {}..{}", -MOST / 1000, MOST / 1000)).at("ppm"));
    }
    Ok(by.round() as i64)
}
/// A correction in parts per million.
pub fn told(by: i64) -> Value {
    json!(by as f64 / UNIT)
}
/// What a page builds the control from, and who corrects: this program, never the driver. SoapySDR knows a
/// correction of its own, but not every module has one, one takes whole numbers only and moves the converter's clock
/// too, so none is ever set and a correction is applied once.
pub fn limits() -> Value {
    json!({ "min": told(-MOST), "max": told(MOST), "step": 0.001, "by": "waveglass" })
}

/// Where the correction of each device is kept.
pub trait Kept: Send + Sync {
    /// The name of the device that would be opened now: its serial number where it has one. `look` lists the devices
    /// plugged in and may take seconds, so it is called only where nothing else tells.
    fn which(&self, look: &dyn Fn() -> Value) -> String;
    /// The correction kept for it, 0 where there is none.
    fn read(&self, which: &str) -> Result<i64, String>;
    /// Keeps it. The error is told to whoever asks how the radio fares.
    fn write(&self, which: &str, by: i64) -> Result<(), String>;
}
/// Kept nowhere: a correction lasts as long as the program.
pub struct Nowhere;
impl Kept for Nowhere {
    fn which(&self, _look: &dyn Fn() -> Value) -> String {
        String::new()
    }
    fn read(&self, _which: &str) -> Result<i64, String> {
        Ok(0)
    }
    fn write(&self, _which: &str, _by: i64) -> Result<(), String> {
        Ok(())
    }
}
