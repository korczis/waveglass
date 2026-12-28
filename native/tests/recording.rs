//! A recording from a file (native/recording.rs): what a Flipper and the programs of a receiver write.
use serde_json::{json, Value};
use waveglass_dsp::devices::protocol;
use waveglass_dsp::recording::{read, runs, Format, Given, FORMATS, LONGEST};

fn records() -> Vec<Value> {
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).unwrap();
    all["protocols"].as_array().unwrap().clone()
}
fn sent(id: &str) -> (Vec<i64>, Value) {
    let r = records().into_iter().find(|r| r["id"] == id).unwrap();
    let runs = protocol::encode(&r, &r["example"]["values"]).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as i64).collect();
    (runs, r["example"]["values"].clone())
}
/// The runs as a Flipper writes them: signed, five hundred and twelve to a line, noise around them.
fn raw(runs: &[i64], preset: &str) -> String {
    let signed: Vec<String> = [120, -80_000].into_iter().chain(runs.iter().enumerate().map(|(i, r)| if i % 2 == 0 { *r } else { -r })).chain([-60_000, 90]).map(|r| r.to_string()).collect();
    let lines: Vec<String> = signed.chunks(50).map(|c| format!("RAW_Data: {}", c.join(" "))).collect();
    format!("Filetype: Flipper SubGhz RAW File\nVersion: 1\nFrequency: 433920000\nPreset: {preset}\nProtocol: RAW\n{}\n", lines.join("\n"))
}
const OOK: &str = "FuriHalSubGhzPresetOok650Async";

#[test]
fn a_flippers_recording_is_read_from_its_pulses_and_names_no_device_number() {
    for id in ["rubicson", "nexus-th", "wh2a", "ht12e"] {
        let (runs, values) = sent(id);
        let is = read(raw(&runs, OOK).as_bytes(), "x.sub", Given::default(), &records());
        assert_eq!((&is["status"], &is["format"], &is["bursts"], &is["layers"][0]), (&json!("valid"), &json!("flipper-raw"), &json!(1), &json!("pulses")), "{is}");
        let one = &is["heard"][0];
        assert_eq!((&one["readings"][0]["protocol"], &one["readings"][0]["numbered"], &one["at"]), (&json!(id), &json!(!values["id"].is_null()), &json!(0.08)), "{is}");
        for (k, v) in values.as_object().unwrap().iter().filter(|(k, _)| *k != "id") {
            assert_eq!(one["readings"][0]["values"][k].as_f64(), v.as_f64(), "{k}: {is}");
        }
        assert!(!is.to_string().contains("\"id\"") && !is.to_string().contains("\"raw\""), "{is}");
    }
}

#[test]
fn what_a_flippers_file_only_says_is_a_claim() {
    let of = |rest: &str| read(format!("Filetype: Flipper SubGhz Key File\nVersion: 1\nFrequency: 433920000\nPreset: {OOK}\n{rest}").as_bytes(), "x.sub", Given::default(), &records());
    let key = of("Protocol: Princeton\nBit: 24\nKey: 00 00 00 00 00 95 D5 D4\nTE: 400\n");
    assert_eq!((&key["status"], &key["claimed"], &key["layers"]), (&json!("unsupported"), &json!({ "protocol": "Princeton", "bits": 24 }), &json!([])));
    assert!(!key.to_string().contains("95 D5"), "the code itself is not told: {key}");
    assert_eq!(of("Protocol: BIN_RAW\n")["format"], "flipper-bin-raw");
    assert_eq!((&of("")["status"], &of("Protocol: RAW\n")["why"]), (&json!("error"), &json!("the file holds no RAW_Data")));
    for (preset, says) in [("FuriHalSubGhzPreset2FSKDev238Async", "FSK"), ("FuriHalSubGhzPresetCustom", "does not say")] {
        let is = read(raw(&[500; 9], preset).as_bytes(), "x.sub", Given::default(), &records());
        assert!(is["status"] == "unsupported" && is["why"].as_str().unwrap().contains(says), "{is}");
    }
}

#[test]
fn pulses_and_gaps_are_one_stream_over_the_lines() {
    let of = |lines: &str| runs(lines).map(|b| b.into_iter().map(|(at, r)| ((at * 1e6).round() as i64, r)).collect::<Vec<_>>());
    // a gap before the first pulse is none of it, and a pulse cut in two by a line is one
    let nine = |first: f64| [vec![first], vec![500.0; 8]].concat();
    let eight = "-500 500 -500 500 -500 500 -500 500";
    assert_eq!(of(&format!("RAW_Data: -900 300\nRAW_Data: 200 {eight} -30000 700\nRAW_Data: {eight}")), Ok(vec![(900, nine(500.0)), (35_400, nine(700.0))]));
    assert_eq!(of("RAW_Data: 500 -500 500"), Ok(vec![]), "too few to be a burst");
    assert_eq!(of("RAW_Data: 500 0"), Err("line 1: a pulse of no length".into()));
    assert_eq!(of("a\nRAW_Data: 500 x"), Err("line 2: \"x\" is no length in microseconds".into()));
    // a burst longer than a decoder takes, noise without a quiet moment, is cut at its longest gaps: a
    // device in the middle of it is read, wherever the cuts fall, and every piece keeps its time
    let (good, _) = sent("rubicson");
    for before in [1, 1801, 2801, 3601, 3901, 4095, 4097, 9001] {
        let noise = [vec![300; before], vec![12_000], good.clone(), vec![12_000], vec![300; 5001]].concat();
        let long = raw(&noise, OOK);
        let is = read(long.as_bytes(), "", Given::default(), &records());
        assert_eq!((&is["status"], &is["heard"][0]["readings"][0]["protocol"]), (&json!("valid"), &json!("rubicson")), "{before}: {is}");
        let cut = runs(&long).unwrap();
        assert!(cut.len() > 1 && cut.iter().all(|(_, r)| r.len() <= protocol::MAX_RUNS && r.len() % 2 == 1), "{before}");
        let end = |(at, r): &(f64, Vec<f64>)| at + r.iter().sum::<f64>() / 1e6;
        assert!(cut.windows(2).all(|w| (299e-6..0.0121).contains(&(w[1].0 - end(&w[0])))), "{before}: one gap lies between two pieces");
        assert!((end(&cut[cut.len() - 1]) - 0.08 - noise.iter().sum::<i64>() as f64 / 1e6).abs() < 0.001, "{before}: no time is lost");
    }
    assert_eq!(read(raw(&[300; 41], OOK).as_bytes(), "", Given::default(), &records())["status"], "no_match");
}

/// The example of a record as samples of `format`, that begin inside its first pulse.
fn taken(id: &str, format: Format, rate: u32) -> Vec<u8> {
    let (mut out, mut seed) = (Vec::new(), 5u64);
    let mut put = |on: bool, n: f64| for i in 0..(n * f64::from(rate) / 1e6) as usize {
        seed = seed * 48_271 % 2_147_483_647;
        let hiss = (seed % 5) as f64 / 400.0 - 0.005;
        for x in [(i as f64 * 0.5).cos(), (i as f64 * 0.5).sin()] {
            let x = (if on { 0.5 * x } else { 0.0 }) + hiss;
            match format {
                Format::Cs8 => out.push((x * 128.0).round() as i8 as u8),
                Format::Cu8 => out.push((x * 127.5 + 127.5).round() as u8),
                Format::Cs16 => out.extend(((x * 32_768.0) as i16).to_le_bytes()),
                Format::Cu16 => out.extend(((x * 32_767.5 + 32_767.5) as u16).to_le_bytes()),
                Format::Cf32 => out.extend((x as f32).to_le_bytes()),
            }
        }
    };
    sent(id).0.iter().enumerate().for_each(|(i, r)| put(i % 2 == 0, *r as f64));
    put(false, 30_000.0);
    out
}

#[test]
fn samples_of_every_format_go_through_the_receiver_of_the_air() {
    for (name, format, ends) in &FORMATS {
        for end in *ends { // how the file ends says it too
            assert_eq!(read(b"", &format!("a.b.{}", end.to_uppercase()), Given::default(), &[])["format"], *name);
        }
        let given = Given::of(&json!({ "format": name, "rate": 1_000_000, "centre": 433_920_000.0 })).unwrap();
        let is = read(&taken("rubicson", *format, 1_000_000), "x", given, &records());
        assert_eq!((&is["status"], &is["format"], &is["known_from"]["rate"]), (&json!("valid"), &json!(name), &json!("said")), "{is}");
        assert_eq!((&is["layers"][0], &is["report"]["devices"][0]["protocol"], is["report"]["devices"].as_array().unwrap().len()), (&json!("iq"), &json!("rubicson"), 1));
    }
    // the name alone, as rtl_433 writes it; and a frame two records share is open here as on the air
    let named = |id: &str, name: &str| read(&taken(id, Format::Cu8, 250_000), name, Given::default(), &records());
    let is = named("rubicson", "g001_433.92M_250k.cu8");
    assert_eq!((&is["status"], &is["rate"], &is["hz"], &is["known_from"]["hz"]), (&json!("valid"), &json!(250_000), &json!(433_920_000.0), &json!("the file's name")), "{is}");
    assert_eq!(named("wh5", "g001_433.92M_250k.cu8")["status"], "ambiguous");
}

#[test]
fn what_is_missing_is_asked_for_and_never_guessed() {
    let of = |bytes: &[u8], name: &str, given: Value| { let is = read(bytes, name, Given::of(&given).unwrap(), &records()); (is["status"].as_str().unwrap().to_owned(), is["why"].as_str().unwrap_or("").to_owned()) };
    let all = json!({ "format": "cs8", "rate": 1_000_000, "centre": 433_920_000.0 });
    let with = |k: &str, v: Value| { let mut a = all.clone(); a[k] = v; a };
    for (bytes, name, given, status, says) in [
        (&[0u8; 4][..], "x.bin", json!({}), "unsupported", "say the format"),
        (&[0; 4], "x.cs8", json!({}), "error", "say the rate and the centre"),
        (&[0; 4], "x_250k.cs8", json!({}), "error", "say the rate and the centre"),
        (&[0; 3], "x", all.clone(), "error", "no whole number of cs8"),
        (&[], "x", all.clone(), "error", "no whole number"),
        (&[0; 4], "x", with("rate", json!(8000)), "unsupported", "samples a second"),
        (&[0; 4], "x", with("rate", json!(12_000_000)), "unsupported", "to 10000000 samples a second"),
        (&[0; 4], "x", with("centre", json!(98e6)), "unsupported", "no device of a known protocol"),
    ] {
        let (is, why) = of(bytes, name, given);
        assert!(is == status && why.contains(says), "{name}: {is}, {why}");
    }
    assert_eq!(of(&[0; 40_000], "x", all.clone()).0, "no_match", "silence");
    assert!(Given::of(&json!({ "format": "wav" })).is_err());
    assert!(read(&vec![0; LONGEST + 1], "x", Given::default(), &[])["why"].as_str().unwrap().contains("256 MiB"));
    // one row of three is nearly a reading, and is said to be
    let mut one = sent("nexus-th").0;
    one.truncate(75);
    let mut file = Vec::new();
    for (i, r) in one.iter().enumerate() { for k in 0..*r { file.extend(if i % 2 == 0 { [(60.0 * (k as f64 / 2.0).cos()) as i8 as u8, (60.0 * (k as f64 / 2.0).sin()) as i8 as u8] } else { [(k % 3) as u8, 0] }); } }
    file.extend([0u8; 60_000]);
    assert_eq!(of(&file, "x", all).0, "partial");
}
