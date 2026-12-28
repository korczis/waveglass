//! What a radio's channel kept says, saved and opened again, what the band said while it was on the air.
use algoglyph_kernels::dsp::synth::{Keyer, Keyers};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use sigmf::About;
use spectrum_core::block::{Block, Format};
use spectrum_core::ring::Ring;
use waveglass_dsp::devices::{protocol, Devices};
use waveglass_dsp::receiver::{Channel, COMPOSITE_RATE};
use waveglass_dsp::replay::replay;

const RATE: u32 = 2_000_000;
const CENTRE: i64 = 433_800_000;
const LISTEN: i64 = 433_920_000;

fn records() -> Vec<Value> {
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).unwrap();
    all["protocols"].as_array().unwrap().clone()
}
/// A second of a band where a device sends twice.
fn air() -> Vec<C32> {
    let record = &records().into_iter().find(|r| r["id"] == "ev1527").unwrap();
    let runs = protocol::encode(record, &record["example"]["values"]).unwrap()["runs"].as_array().unwrap().iter().map(|r| r.as_f64().unwrap() as f32).collect();
    let mut band = Keyers::new(f64::from(RATE));
    assert!(band.add(Keyer { hz: (LISTEN - CENTRE) as f64, level_db: -10.0, runs, first_s: 0.05, every_s: 0.5 }));
    band.set_noise(-45.0, 3);
    let mut iq = Vec::new();
    band.process(RATE as usize, &mut iq);
    iq
}
/// The band's channel in blocks, without those of `lost`, as an archive.
fn saved(iq: &[C32], lost: &[usize]) -> Vec<u8> {
    let (mut channel, mut ring) = (Channel::new(RATE, (LISTEN - CENTRE) as f64).unwrap(), Ring::new(10_000_000));
    let mut first = 0;
    for (n, part) in iq.chunks(RATE as usize / 50).enumerate() {
        let mut bytes = Vec::new();
        channel.process(part, &mut bytes);
        let block = Block { source: 0, epoch: 3, first, count: bytes.len() as u32 / 4, rate: COMPOSITE_RATE, centre: LISTEN, format: Format::I16 };
        first = block.end();
        if !lost.contains(&n) { ring.put(block, bytes).unwrap(); }
    }
    let mut out = Vec::new();
    sigmf::write(&mut out, &ring.last(u64::MAX), &About { name: "cut", recorder: "waveglass", ended: 1e9, ..About::default() }).unwrap();
    out
}

#[test]
fn a_saved_cut_gives_the_messages_that_were_on_the_air() {
    let iq = air();
    let mut live = Devices::new(RATE, records()).unwrap();
    live.process(&Block { source: 0, epoch: 0, first: 0, count: iq.len() as u32, rate: RATE, centre: CENTRE, format: Format::F32 }, &iq, 1.0);
    let (live, again) = (live.report(), replay(&saved(&iq, &[]), records()).unwrap());
    for key in ["device", "protocol", "values", "readings"] {
        assert_eq!(again["devices"][0][key], live["devices"][0][key], "{key}");
    }
    // the same message within a second is one reading, so the two transmissions are counted as bursts
    assert_eq!((&again["bursts"], &again["gaps"], again["devices"].as_array().unwrap().len()), (&live["bursts"], &json!(0), 1));
    assert_eq!((&live["bursts"], &again["recording"]["recorder"]), (&json!(2), &json!("waveglass")));
    let when = |r: &Value| r["devices"][0]["last"].as_f64().unwrap();
    assert!((when(&live) - when(&again)).abs() < 0.01, "{} {}", when(&live), when(&again));
}
#[test]
fn a_gap_in_a_cut_is_time_that_passed() {
    let again = replay(&saved(&air(), &[20, 21]), records()).unwrap();
    assert_eq!((&again["gaps"], &again["missing_s"], &again["bursts"]), (&json!(1), &json!(0.04), &json!(2)));
    let r = &again["recording"];
    assert!((r["seconds"].as_f64().unwrap() - 1.0).abs() < 0.01 && r["parts"][1]["at"].as_f64() > Some(0.43), "{r}");
    assert_eq!((r["parts"].as_array().unwrap().len(), &r["parts"][1]["centre"]), (2, &json!(LISTEN)));
}
#[test]
fn every_form_of_a_sample_is_the_same_signal() {
    let iq = air();
    let made = |format, bytes: Vec<u8>| {
        let mut ring = Ring::new(1 << 25);
        ring.put(Block { source: 0, epoch: 0, first: 0, count: iq.len() as u32, rate: RATE, centre: CENTRE, format }, bytes).unwrap();
        let mut out = Vec::new();
        sigmf::write(&mut out, &ring.last(u64::MAX), &About { name: "a", ..About::default() }).unwrap();
        replay(&out, records()).unwrap()
    };
    let float = made(Format::F32, iq.iter().flat_map(|z| [z.re, z.im]).flat_map(f32::to_le_bytes).collect());
    let byte = made(Format::I8, iq.iter().flat_map(|z| [z.re, z.im]).map(|x| (x * 128.0).round() as i8 as u8).collect());
    assert_eq!((&float["bursts"], &float["devices"][0]["values"]), (&byte["bursts"], &byte["devices"][0]["values"]));
    assert_eq!(float["bursts"], 2);
}
#[test]
fn what_cannot_be_heard_is_said() {
    assert_eq!(replay(b"", records()).unwrap_err(), "this is not a tar archive");
    let made = |rate, count: usize| {
        let mut out = Vec::new();
        let meta = json!({ "global": { "core:datatype": "ci8", "core:sample_rate": rate }, "captures": [{ "core:sample_start": 0, "core:frequency": 1 }] }).to_string();
        sigmf::tar::file(&mut out, "a.sigmf-meta", 0.0, meta.len() as u64, [meta.as_bytes()]).unwrap();
        sigmf::tar::file(&mut out, "a.sigmf-data", 0.0, count as u64, [&vec![0; count][..]]).unwrap();
        replay(&out, records()).unwrap_err()
    };
    assert_eq!(made(2_000_000, 0), "the recording is empty");
    assert_eq!(made(1, 2), "devices are not read at 1 samples a second");
}
