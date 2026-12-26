//! A cut written and read again, what a stranger's tools make of it, and what is refused.
use serde_json::{json, Value};
use sigmf::{meta, read, tar, when, write, About};
use spectrum_core::block::{Block, Format};
use spectrum_core::ring::Ring;

const B: Block = Block { source: 0, epoch: 0, first: 1000, count: 4, rate: 400_000, centre: 433_920_000, format: Format::I16 };
const ABOUT: About = About { name: "waveglass-433920000", recorder: "waveglass", hardware: "a radio", ended: 1_798_266_600.5 };

fn numbered(b: &Block) -> Vec<u8> {
    (b.first..b.end()).flat_map(|n| (n as u32).to_le_bytes()).collect()
}
/// Two blocks that follow, a gap of 5, a retune with 2 missing, and a loss nobody counted.
fn ring() -> Ring<Vec<u8>> {
    let mut r = Ring::new(1 << 20);
    for b in [B, Block { first: 1004, ..B }, Block { first: 1013, ..B }, Block { first: 1019, centre: 98_000_000, ..B }, Block { epoch: 7, first: 0, ..B }, Block { epoch: 7, first: 4, ..B }] {
        r.put(b, numbered(&b)).unwrap();
    }
    r
}
fn archive(n: u64) -> Vec<u8> {
    let mut out = Vec::new();
    write(&mut out, &ring().last(n), &ABOUT).unwrap();
    out
}
/// An archive of any metadata and samples.
fn made(meta: &Value, data: &[u8]) -> Vec<u8> {
    let (mut out, text) = (Vec::new(), meta.to_string());
    tar::file(&mut out, "x.sigmf-meta", 0.0, text.len() as u64, [text.as_bytes()]).unwrap();
    tar::file(&mut out, "x.sigmf-data", 0.0, data.len() as u64, [data]).unwrap();
    tar::end(&mut out).unwrap();
    out
}

#[test]
fn every_gap_is_a_capture_and_says_what_is_missing() {
    let m = meta(&ring().last(99), &ABOUT).unwrap();
    assert_eq!(m["global"]["core:datatype"], "ci16_le");
    let of = |k: &str| m["captures"].as_array().unwrap().iter().map(|c| c[k].clone()).collect::<Vec<_>>();
    assert_eq!(of("core:sample_start"), [0, 8, 12, 16]);
    assert_eq!(of("core:global_index"), [1000, 1013, 1019, 1023], "of an uncounted loss the least is said");
    assert_eq!(of("waveglass:restarted"), [Value::Null, Value::Null, Value::Null, json!(true)]);
    assert_eq!(of("core:datetime"), [Value::Null, Value::Null, Value::Null, json!("2026-12-26T06:30:00.500Z")], "a time before an uncounted loss is not known");
}
#[test]
fn what_is_read_is_what_was_cut() {
    for n in [1, 5, 8, 9, 13, 20, 24] {
        let (cut, bytes) = (ring().last(n), archive(n));
        let r = read(&bytes).unwrap();
        assert_eq!(r.runs.iter().flat_map(|(_, b)| b.to_vec()).collect::<Vec<_>>(), cut.iter().flat_map(|p| p.bytes().to_vec()).collect::<Vec<_>>());
        assert_eq!(r.runs.iter().map(|(b, _)| u64::from(b.count)).sum::<u64>(), n);
        // the same joints, though a whole epoch has another number
        let mut again = Ring::new(1 << 20);
        let joins: Vec<_> = r.runs.iter().map(|(b, s)| again.put(*b, s.to_vec()).unwrap()).collect();
        let was: Vec<_> = cut.iter().map(|p| p.join).filter(|j| *j != spectrum_core::block::Join::Next).collect();
        assert_eq!(joins, was, "{n}");
        assert!(r.runs.iter().all(|(b, _)| (b.rate, b.format) == (B.rate, B.format)));
    }
}
#[test]
fn another_program_reads_the_archive() {
    let dir = std::env::temp_dir().join(format!("waveglass-sigmf-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("a.sigmf"), archive(24)).unwrap();
    let out = std::process::Command::new("tar").args(["-xvf", "a.sigmf"]).current_dir(&dir).output().unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    let data = std::fs::read(dir.join("waveglass-433920000.sigmf-data")).unwrap();
    let meta: Value = serde_json::from_slice(&std::fs::read(dir.join("waveglass-433920000.sigmf-meta")).unwrap()).unwrap();
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!((data.len(), &meta["global"]["core:version"]), (96, &json!("1.2.6")));
}
#[test]
fn a_date_is_right_over_leap_years_and_centuries() {
    for (unix, said) in [(0.0, "1970-01-01T00:00:00.000Z"), (951_782_400.0, "2000-02-29T00:00:00.000Z"), (4_107_542_399.9996, "2100-03-01T00:00:00.000Z"), (1_709_251_199.25, "2024-02-29T23:59:59.250Z"), (-5.0, "1970-01-01T00:00:00.000Z")] {
        assert_eq!(when(unix), said);
    }
}
#[test]
fn a_recording_of_somebody_else_is_read() {
    let r = json!({ "global": { "core:datatype": "ci8", "core:version": "1.0.0", "core:sample_rate": 2e6, "core:offset": 10 }, "captures": [{ "core:sample_start": 12, "core:frequency": 868.3e6 }] });
    let bytes = made(&r, &[1, 2, 3, 4, 5, 6]);
    let read = read(&bytes).unwrap();
    assert_eq!(read.runs, [(Block { source: 0, epoch: 0, first: 12, count: 1, rate: 2_000_000, centre: 868_300_000, format: Format::I8 }, &[5u8, 6][..])]);
}
#[test]
fn what_cannot_be_read_is_said() {
    let good = json!({ "global": { "core:datatype": "ci8", "core:sample_rate": 1000 }, "captures": [{ "core:sample_start": 0, "core:frequency": 1 }] });
    assert!(read(&made(&good, &[0; 8])).is_ok());
    let with = |at: &str, v: Value| { let mut m = good.clone(); *m.pointer_mut(at).unwrap() = v; read(&made(&m, &[0; 8])).unwrap_err() };
    for (at, v, why) in [
        ("/global/core:datatype", json!("cu8"), "samples of the type cu8"), ("/global/core:datatype", json!(1), "type none"),
        ("/global/core:sample_rate", json!(0), "sample rate"), ("/global/core:sample_rate", json!(1.5), "sample rate"),
        ("/global", json!({ "core:datatype": "ci8", "core:sample_rate": 1, "core:num_channels": 2 }), "more than one channel"),
        ("/captures", json!([]), "frequency"), ("/captures/0", json!({ "core:sample_start": 0 }), "frequency"),
        ("/captures/0", json!({ "core:sample_start": 5, "core:frequency": 1 }), "outside"), ("/captures/0", json!({}), "outside"),
        ("/captures/0", json!({ "core:sample_start": 0, "core:frequency": 1, "core:header_bytes": 4 }), "headers"),
        ("/captures", json!([{ "core:sample_start": 3, "core:frequency": 1 }, { "core:sample_start": 1, "core:frequency": 1 }]), "not in order"),
    ] {
        let said = with(at, v);
        assert!(said.contains(why), "{said}: {why}");
    }
    assert!(read(&made(&good, &[0; 7])).unwrap_err().contains("in half"));
}
#[test]
fn what_is_no_archive_is_said() {
    let whole = archive(24);
    let why = |b: &[u8]| read(b).unwrap_err();
    assert_eq!([why(b""), why(&[0; 2048]), why(&[7; 2048])], ["this is not a tar archive"; 3].map(String::from));
    assert_eq!(why(&whole[..700]), "the archive ends in the middle of a file");
    let mut one = Vec::new();
    tar::file(&mut one, "x.sigmf-meta", 0.0, 1, [&b"{"[..]]).unwrap();
    assert!(why(&one).contains("metadata"));
    tar::file(&mut one, "y.sigmf-meta", 0.0, 0, []).unwrap();
    assert_eq!(why(&one), "the archive has more than one .sigmf-meta file");
    let mut other = Vec::new();
    tar::file(&mut other, "notes.txt", 0.0, 2, [&b"hi"[..]]).unwrap();
    assert_eq!(why(&other), "the archive has no .sigmf-meta file");
    // a size that is no number, under a sum that is right
    let mut odd = other[..512].to_vec();
    odd[124..135].copy_from_slice(b"zzzzzzzzzzz");
    let sum: u32 = odd.iter().enumerate().map(|(i, b)| if (148..156).contains(&i) { 32 } else { u32::from(*b) }).sum();
    odd[148..156].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    assert_eq!(why(&odd), "a file of the archive has no size");
    // a directory is passed over
    let mut dir = whole[..512].to_vec();
    dir[156] = b'5';
    let sum: u32 = dir.iter().enumerate().map(|(i, b)| if (148..156).contains(&i) { 32 } else { u32::from(*b) }).sum();
    dir[148..156].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    assert!(why(&[&dir[..], &whole[512..]].concat()).contains(".sigmf-meta"));
}
#[test]
fn a_cut_that_is_no_one_signal_is_not_written() {
    let (mut out, mut r) = (Vec::new(), Ring::new(1000));
    assert!(write(&mut out, &r.last(9), &ABOUT).is_err() && out.is_empty());
    r.put(B, numbered(&B)).unwrap();
    r.put(Block { epoch: 1, rate: 1, ..B }, numbered(&B)).unwrap();
    assert!(write(&mut out, &r.last(9), &ABOUT).is_err() && out.is_empty());
    assert!(tar::file(&mut out, &"n".repeat(101), 0.0, 0, []).is_err() && tar::file(&mut out, "n", 0.0, 1 << 33, []).is_err() && out.is_empty());
}
