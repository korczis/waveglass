//! A cut of a signal as one SigMF archive: `<name>.sigmf-meta`, JSON, and `<name>.sigmf-data`, the
//! samples, in a tar. A place where samples are missing begins a capture, and `core:global_index`
//! says which sample of the radio's stands there. SigMF has no word for a loss nobody counted:
//! `waveglass:restarted` says it (docs/waveglass.sigmf-ext.md), and a reader may pass over it.
pub mod tar;

use std::io::{self, Write};

use serde_json::{json, Value};
use spectrum_core::block::{Block, Format, Join};
use spectrum_core::ring::Piece;

pub const VERSION: &str = "1.2.6";
/// A sample's form in SigMF's words.
const TYPES: [(Format, &str); 3] = [(Format::F32, "cf32_le"), (Format::I8, "ci8"), (Format::I16, "ci16_le")];

/// What is known of a cut besides its samples.
#[derive(Clone, Copy, Debug, Default)]
pub struct About<'a> {
    /// The files' name, letters, digits and hyphens.
    pub name: &'a str,
    pub recorder: &'a str,
    pub hardware: &'a str,
    /// When the last sample came, in Unix seconds.
    pub ended: f64,
}

/// Unix seconds as RFC 3339 in UTC, to the millisecond.
pub fn when(unix: f64) -> String {
    let ms = (unix * 1e3).round().max(0.0) as i64;
    let (days, ms) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000));
    // days to a date: Howard Hinnant's civil_from_days, for days after 1970
    let z = days + 719_468;
    let (era, of_era) = (z / 146_097, z % 146_097);
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let day = of_era - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let (d, m) = (day - (153 * month + 2) / 5 + 1, if month < 10 { month + 3 } else { month - 9 });
    let s = ms / 1000;
    format!("{:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", year + era * 400 + i64::from(m <= 2), s / 3600, s / 60 % 60, s % 60, ms % 1000)
}

/// The metadata of a cut; None of an empty one, or of one whose samples differ in rate or form.
pub fn meta<B>(cut: &[Piece<B>], about: &About) -> Option<Value> {
    let last = cut.last()?.block;
    if cut.iter().any(|p| (p.block.rate, p.block.format) != (last.rate, last.format)) { return None; }
    let (mut captures, mut at, mut index) = (Vec::new(), 0u64, cut[0].block.first);
    for (n, p) in cut.iter().enumerate() {
        index += p.join.missing();
        if n == 0 || p.join != Join::Next {
            let mut c = json!({ "core:sample_start": at, "core:global_index": index, "core:frequency": p.block.centre });
            // how long before the last sample it was is known only where every sample between is counted
            if p.block.epoch == last.epoch {
                c["core:datetime"] = when(about.ended - (last.end() - p.block.first) as f64 / f64::from(last.rate)).into();
            }
            if n > 0 && p.join == Join::Restarted { c["waveglass:restarted"] = true.into(); }
            captures.push(c);
        }
        (at, index) = (at + u64::from(p.block.count), index + u64::from(p.block.count));
    }
    let kind = TYPES.iter().find(|t| t.0 == last.format)?.1;
    Some(json!({ "global": { "core:datatype": kind, "core:version": VERSION, "core:sample_rate": last.rate, "core:recorder": about.recorder, "core:hw": about.hardware,
        "core:extensions": [{ "name": "waveglass", "version": "1.0.0", "optional": true }] }, "captures": captures, "annotations": [] }))
}

/// Writes a cut as an archive, its samples straight from where they are kept.
pub fn write<B: AsRef<[u8]> + Clone>(out: &mut (impl Write + ?Sized), cut: &[Piece<B>], about: &About) -> io::Result<()> {
    let head = meta(cut, about).ok_or(io::ErrorKind::InvalidInput)?.to_string();
    tar::file(out, &format!("{}.sigmf-meta", about.name), about.ended, head.len() as u64, [head.as_bytes()])?;
    let size = cut.iter().map(|p| p.bytes().len() as u64).sum();
    tar::file(out, &format!("{}.sigmf-data", about.name), about.ended, size, cut.iter().map(Piece::bytes))?;
    tar::end(out)
}

/// An archive read: its metadata, and its samples in runs with no gap inside.
#[derive(Debug)]
pub struct Recording<'a> {
    pub meta: Value,
    pub runs: Vec<(Block, &'a [u8])>,
}

/// Reads an archive with one recording. What this cannot read is said, never guessed.
pub fn read(archive: &[u8]) -> Result<Recording<'_>, String> {
    let files = tar::files(archive)?;
    let of = |end: &str| {
        let mut some = files.iter().filter(|f| f.0.ends_with(end));
        match (some.next(), some.next()) {
            (Some(one), None) => Ok(one.1),
            (None, _) => Err(format!("the archive has no {end} file")),
            _ => Err(format!("the archive has more than one {end} file")),
        }
    };
    let meta: Value = serde_json::from_slice(of(".sigmf-meta")?).map_err(|e| format!("the metadata: {e}"))?;
    let runs = runs(&meta, of(".sigmf-data")?)?;
    Ok(Recording { meta, runs })
}

fn runs<'a>(meta: &Value, data: &'a [u8]) -> Result<Vec<(Block, &'a [u8])>, String> {
    let global = &meta["global"];
    let said = global["core:datatype"].as_str().unwrap_or("none");
    let format = TYPES.iter().find(|t| t.1 == said).ok_or_else(|| format!("samples of the type {said} are not read here"))?.0;
    let rate = global["core:sample_rate"].as_f64().filter(|r| r.fract() == 0.0 && (1.0..=f64::from(u32::MAX)).contains(r)).ok_or("it does not say its sample rate, or not in whole hertz")? as u32;
    if global["core:num_channels"].as_u64().unwrap_or(1) != 1 { return Err("it has more than one channel".into()); }
    if data.len() % format.size() != 0 { return Err("its last sample is cut in half".into()); }
    let total = data.len() / format.size();
    let captures = meta["captures"].as_array().filter(|c| !c.is_empty()).ok_or("it does not say its frequency")?;
    let offset = global["core:offset"].as_u64().unwrap_or(0);
    let start = |c: &Value| c["core:sample_start"].as_u64().and_then(|s| s.checked_sub(offset)).filter(|s| *s <= total as u64).map(|s| s as usize).ok_or("a capture begins outside the samples");
    let (mut runs, mut epoch) = (Vec::<(Block, &[u8])>::new(), 0);
    for (n, c) in captures.iter().enumerate() {
        if c["core:header_bytes"].as_u64().unwrap_or(0) != 0 { return Err("its samples have headers among them".into()); }
        let from = start(c)?;
        let to = captures.get(n + 1).map_or(Ok(total), start)?;
        let count = to.checked_sub(from).ok_or("its captures are not in order")?;
        let count = u32::try_from(count).map_err(|_| "it is too long")?;
        let centre = c["core:frequency"].as_f64().filter(|f| f.abs() < 1e15).ok_or("it does not say its frequency")?.round() as i64;
        let first = c["core:global_index"].as_u64().unwrap_or(from as u64 + offset);
        if n > 0 && c["waveglass:restarted"] == true { epoch += 1; }
        if count > 0 { runs.push((Block { source: 0, epoch, first, count, rate, centre, format }, &data[from * format.size()..to * format.size()])); }
    }
    Ok(runs)
}
