//! A saved cut heard again, with no radio: the receiver of the devices heard, over an archive's samples.
use serde_json::{json, Value};
use spectrum_core::block::{Block, Format, Joint};

use crate::devices::Devices;
use crate::C32;

/// Samples taken at a time, as a radio's channel gives them.
const BLOCK: usize = 8_000;

fn samples(format: Format, bytes: &[u8]) -> Vec<C32> {
    let of = |half: &[u8]| match (format, half) {
        (Format::F32, &[a, b, c, d]) => f32::from_le_bytes([a, b, c, d]),
        (Format::I16, &[a, b]) => f32::from(i16::from_le_bytes([a, b])) / 32_767.0,
        (_, half) => f32::from(half[0] as i8) / 128.0,
    };
    bytes.chunks_exact(format.size()).map(|s| { let (i, q) = s.split_at(s.len() / 2); C32::new(of(i), of(q)) }).collect()
}

/// What the devices said in a recording: the report of the receiver, its times in seconds from the
/// first sample, and what the recording is.
pub fn replay(archive: &[u8], records: Vec<Value>) -> Result<Value, String> {
    let recording = sigmf::read(archive)?;
    let rate = recording.runs.first().ok_or("the recording is empty")?.0.rate;
    let mut devices = Devices::new(rate, records).ok_or_else(|| format!("devices are not read at {rate} samples a second"))?;
    let (mut taken, mut joint, mut parts) = (0u64, Joint::default(), Vec::new());
    for (run, bytes) in &recording.runs {
        // samples missing are time that passed
        taken += joint.take(run).missing();
        parts.push(json!({ "at": taken as f64 / f64::from(rate), "seconds": f64::from(run.count) / f64::from(rate), "centre": run.centre }));
        for (n, part) in bytes.chunks(BLOCK * run.format.size()).enumerate() {
            let iq = samples(run.format, part);
            let block = Block { first: run.first + (n * BLOCK) as u64, count: iq.len() as u32, ..*run };
            taken += iq.len() as u64;
            devices.process(&block, &iq, taken as f64 / f64::from(rate));
        }
    }
    let mut said = devices.report();
    said["recording"] = json!({ "rate": rate, "seconds": taken as f64 / f64::from(rate), "parts": parts, "recorder": recording.meta["global"]["core:recorder"] });
    Ok(said)
}
