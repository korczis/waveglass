//! A recording from a file (native/recording.rs): what a Flipper and the programs of a receiver write.
use serde_json::{json, Value};
use waveglass_dsp::devices::protocol;
use waveglass_dsp::recording::{read, runs, Format, Given, Reading, BURSTS, FORMATS};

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
    assert_eq!(of("Frequency: 433920000"), Err("the file holds no RAW_Data".into()));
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
        (&[0; 4], "x.sigmf", json!({}), "unsupported", "a SigMF recording is not read here"),
        (&[0; 4], "x.SigMF-data", json!({}), "unsupported", "give its samples alone"),
        (&[0; 40_000], "x.sigmf-data", all.clone(), "no_match", ""),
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
    // one row of three is nearly a reading, and is said to be
    let mut one = sent("nexus-th").0;
    one.truncate(75);
    let mut file = Vec::new();
    for (i, r) in one.iter().enumerate() { for k in 0..*r { file.extend(if i % 2 == 0 { [(60.0 * (k as f64 / 2.0).cos()) as i8 as u8, (60.0 * (k as f64 / 2.0).sin()) as i8 as u8] } else { [(k % 3) as u8, 0] }); } }
    file.extend([0u8; 60_000]);
    assert_eq!(of(&file, "x", all).0, "partial");
}

/// The answer to a file given in pieces of `size` bytes at most, and how far it was at each.
fn pieces(file: &[u8], name: &str, given: Given, size: usize) -> Value {
    let (mut reading, mut before) = (Reading::new(file.len() as u64, name, given, records()), 0.0);
    while let Some(at) = reading.wants() {
        let rest = &file[at as usize..];
        reading.take(&rest[..rest.len().min(size)]);
        assert!((before..=1.0).contains(&reading.share()), "{before} then {}", reading.share());
        before = reading.share();
    }
    assert_eq!(before, if file.is_empty() { 0.0 } else { 1.0 });
    reading.take(b"more"); // nobody asked for it
    reading.answer()
}

#[test]
fn pieces_of_any_size_give_the_answer_of_the_whole() {
    let sizes = [1, 3, 7, 23, 25, 511, 4_097, 1 << 20];
    for (name, format, _) in &FORMATS {
        // a sample is cut in two by every odd size, and the last look and block are not whole
        let mut file = taken("rubicson", *format, 250_000);
        file.extend([0; 24]);
        let given = Given { format: Some(*format), rate: Some(250_000), centre: Some(433_920_000.0) };
        let whole = read(&file, "x", given, &records());
        assert_eq!((&whole["status"], &whole["format"]), (&json!("valid"), &json!(name)));
        for size in sizes { assert_eq!(pieces(&file, "x", given, size), whole, "{name} by {size}"); }
        file.pop();
        assert!(sizes.iter().all(|s| pieces(&file, "x", given, *s) == read(&file, "x", given, &records())), "{name} cut at its end");
    }
    let good = raw(&sent("rubicson").0, OOK);
    let long = raw(&[vec![300; 4097], vec![12_000], sent("nexus-th").0, vec![12_000], vec![300; 5001]].concat(), OOK);
    let head = good.split("RAW_Data").next().unwrap();
    let late = format!("Filetype: Flipper SubGhz RAW File\r\n{}Protocol:\u{a0}RAW \r\nFrequency: 433920000\r\nPreset: {OOK}\nFrequency: 1\nFrequencies: 2\n:\nBit", good[head.len()..].replace(' ', "\u{a0}\t"));
    for text in [good.clone(), long, late.clone(), head.to_owned(), format!("{good}RAW_Data: 5 x\nRAW_Data: 0"), format!("{good}RAW_Data: 5 0"), good.replace("RAW\n", "Princeton\n"), good[..24].to_owned(), good[..23].to_owned(), String::new()] {
        let whole = read(text.as_bytes(), "x.sub", Given::default(), &records());
        for size in sizes { assert_eq!(pieces(text.as_bytes(), "x.sub", Given::default(), size), whole, "by {size}: {}", &text[..text.len().min(80)]); }
    }
    let is = read(late.as_bytes(), "x.sub", Given::default(), &records());
    assert_eq!((&is["status"], &is["hz"]), (&json!("valid"), &json!(433_920_000.0)), "what says how to read them stands after the pulses: {is}");
    // a character cut in two, and bytes that are none
    let odd = [good.as_bytes(), "RAW_Data: 5\u{17e}".as_bytes(), &[0xff, 0xc5, b'\n']].concat();
    let is = read(&odd, "", Given::default(), &records());
    assert!(is["why"].as_str().unwrap().contains("5\u{17e}\u{fffd}\u{fffd}"), "{is}");
    assert!(sizes.iter().all(|s| pieces(&odd, "", Given::default(), *s) == is));
}

#[test]
fn a_length_beyond_any_memory_is_taken_and_a_file_that_ends_early_is_said() {
    let given = Given { format: Some(Format::Cu8), rate: Some(2_400_000), centre: Some(433_920_000.0) };
    let mut reading = Reading::new(1 << 50, "x", given, records());
    for _ in 0..3 { reading.take(&[128; 4_096]); }
    assert_eq!(reading.wants(), Some(2 * 4_096), "what the file is takes the first piece, which is read again");
    reading.take(&[]);
    assert_eq!((reading.wants(), &reading.answer()["why"]), (None, &json!("the file ended after 8192 of its 1125899906842624 bytes")));
    assert_eq!(Reading::new(9, "x", given, records()).answer()["why"], "the file was not read to its end");
    // a word nobody sends is not kept while it grows
    let word = format!("Filetype: Flipper SubGhz RAW File\nPreset: {OOK}\nProtocol: RAW\nRAW_Data: 500 -{}\n", "9".repeat(1 << 17));
    assert_eq!(read(word.as_bytes(), "", Given::default(), &[])["why"], "line 4: a word longer than 65536 bytes");
}

/// Signed bytes at 250 kS/s with these bursts in them, each followed by silence of so many seconds.
fn keyed(bursts: &[(Vec<i64>, f64)]) -> Vec<u8> {
    let mut out = vec![0; 2_000];
    for (runs, after) in bursts {
        for (i, us) in runs.iter().enumerate() {
            for k in 0..us / 4 { out.extend(if i % 2 == 0 { [(60.0 * (k as f64 / 2.0).cos()) as i8 as u8, (60.0 * (k as f64 / 2.0).sin()) as i8 as u8] } else { [(k % 3) as u8, 0] }); }
        }
        out.extend((0..(after * 250_000.0) as u32).flat_map(|k| [(k % 3) as u8, 0]));
    }
    out
}
const AT: Given = Given { format: Some(Format::Cs8), rate: Some(250_000), centre: Some(433_920_000.0) };

#[test]
fn what_the_answer_has_no_room_for_is_counted_in_it() {
    let nexus = records().into_iter().find(|r| r["id"] == "nexus-th").unwrap();
    let says = |id: u64, t: f64| {
        let mut v = nexus["example"]["values"].clone();
        (v["id"], v["temperature"]) = (json!(id), json!(t));
        protocol::encode(&nexus, &v).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as i64).collect::<Vec<_>>()
    };
    let mut air: Vec<(Vec<i64>, f64)> = (0..34).map(|k| (says(17, f64::from(k)), 1.0)).collect();
    air.extend((0..9).map(|_| (sent("wh5").0, 0.2)));
    air.extend((0..12).map(|k| { let mut one = [300 << (k % 3), 1000 + 1500 * (k / 3)].repeat(20); one.pop(); (one, 0.2) }));
    let is = read(&keyed(&air), "x", AT, &records());
    let (left, told) = (&is["left_out"], |k: &str| is["report"][k].as_array().unwrap().len() as u64);
    assert_eq!((&left["trends"], &left["devices"], &is["earlier"], told("unsure"), told("unread")), (&json!(1), &Value::Null, &Value::Null, 8, 8), "{is}");
    assert_eq!(left["unsure"].as_u64().unwrap() + 8, is["report"]["ambiguous"].as_u64().unwrap());
    assert!(is["report"]["devices"][0]["readings"].as_u64() > Some(32) && left["unread"].as_u64() > Some(0), "{is}");
    // the same pulses from a Flipper: the first bursts that say something, and how many more there were
    let one: String = says(17, 1.0).iter().enumerate().map(|(i, us)| format!("{} ", if i % 2 == 0 { *us } else { -us })).collect();
    let is = read(format!("Filetype: Flipper SubGhz RAW File\nFrequency: 433920000\nPreset: {OOK}\nProtocol: RAW\nRAW_Data: {}{}", "300 -300 ".repeat(9) + "-30000 ", format!("{one} -30000 ").repeat(BURSTS + 5)).as_bytes(), "", Given::default(), &records());
    assert_eq!((&is["bursts"], is["heard"].as_array().unwrap().len(), &is["left_out"]), (&json!(BURSTS + 6), BURSTS, &json!({ "bursts": 6 })));
    assert!(is["heard"].as_array().unwrap().iter().all(|b| b["status"] == "valid"));
}

/// A kind of burst that a later one completed was read, so it leaves the list and nothing is left out. Each part is
/// one row of a frame that takes three equal ones, so the third makes the reading; then comes one that nobody reads.
#[test]
fn a_burst_that_a_later_one_completed_is_not_counted_as_left_out() {
    let whole = sent("nexus-th").0;
    let part = whole[..75].to_vec();
    let mut other = [400, 1400].repeat(20);
    other.pop();
    let mut air = keyed(&[(part.clone(), 0.3), (part.clone(), 0.3), (part, 0.3), (other, 0.3)]);
    // noise as every band has it: over none at all the splatter of a keyed carrier is heard as bursts of its own
    let mut noise = 7_u32;
    for b in &mut air {
        noise = noise.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        *b = b.wrapping_add(((noise >> 16) % 9) as u8).wrapping_sub(4);
    }
    let is = read(&air, "x", AT, &records());
    let report = &is["report"];
    assert_eq!((&report["bursts"], &report["read"]), (&json!(4), &json!(1)), "four were sent, and three make one reading: {is}");
    let unread: Vec<_> = report["unread"].as_array().unwrap().iter().map(|u| (&u["burst"], &u["count"])).collect();
    assert_eq!(unread, [(&json!(2), &json!(1))], "the first kind was read in the end, the second never: {is}");
    assert_eq!(is["left_out"], Value::Null, "{is}");
}

#[test]
fn a_file_written_over_between_the_two_passes_is_refused() {
    let (samples, text) = (keyed(&[(sent("nexus-th").0, 0.1)]), raw(&sent("nexus-th").0, OOK).into_bytes());
    for (file, name, given) in [(samples, "x", AT), (text, "x.sub", Given::default())] {
        let after = |changed: &dyn Fn(&mut Vec<u8>)| {
            let mut second = file.clone();
            changed(&mut second);
            let mut reading = Reading::new(file.len() as u64, name, given, records());
            // what it is, the first pass, the second
            for bytes in [&file, &file, &second] { reading.take(bytes); }
            reading.answer()
        };
        assert_eq!(after(&|_| {})["status"], "valid");
        let at = file.len() - 9;
        let changes: [&dyn Fn(&mut Vec<u8>); 3] = [&|f| f[at] ^= 1, &|f| f.rotate_left(1), &|f| f.fill(b'0')];
        for changed in changes {
            let is = after(changed);
            assert_eq!((&is["status"], &is["why"]), (&json!("error"), &json!("the file changed while it was read: read it once more")), "{is}");
        }
    }
}

/// A silence shorter than its own burst takes a device from the list before anybody can look: it is counted all the same.
#[test]
fn a_device_let_go_before_it_was_looked_at_is_counted() {
    let mut brief = records().into_iter().find(|r| r["id"] == "nexus-th").unwrap();
    brief["silent_s"] = json!(1);
    let says = |id: u64| {
        let mut v = brief["example"]["values"].clone();
        v["id"] = json!(id);
        protocol::encode(&brief, &v).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as i64).collect::<Vec<_>>()
    };
    let is = read(&keyed(&[(says(17), 1.5), (says(18), 1.5), (says(19), 1.5)]), "x", AT, std::slice::from_ref(&brief));
    let told = |of: &Value| of.as_array().map_or(0, Vec::len) as u64;
    assert_eq!((&is["status"], &is["report"]["read"]), (&json!("valid"), &json!(3)), "{is}");
    assert_eq!(is["left_out"]["devices"].as_u64().unwrap_or(0) + told(&is["report"]["devices"]) + told(&is["earlier"]), 3, "{is}");
    assert!(is["left_out"]["devices"].as_u64() > Some(0), "none of this shows the count: {is}");
}

#[test]
fn a_device_the_receiver_let_go_is_told_as_it_was_last_heard() {
    let mut brief = records().into_iter().find(|r| r["id"] == "nexus-th").unwrap();
    brief["silent_s"] = json!(4.0);
    let says = |id: u64| {
        let mut v = brief["example"]["values"].clone();
        v["id"] = json!(id);
        protocol::encode(&brief, &v).unwrap()["runs"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap() as i64).collect::<Vec<_>>()
    };
    let is = read(&keyed(&[(says(17), 5.0), (says(18), 5.0), (says(19), 0.1)]), "x", AT, std::slice::from_ref(&brief));
    let numbers = |of: &Value| of.as_array().unwrap().iter().map(|d| d["device"].as_u64().unwrap()).collect::<Vec<_>>();
    assert_eq!((numbers(&is["report"]["devices"]), numbers(&is["earlier"]), &is["left_out"]), (vec![3], vec![2, 1], &Value::Null), "{is}");
    let first = &is["earlier"][1];
    assert!(first["values"]["temperature"].is_number() && first["values"].get("id").is_none() && first.get("trend").is_none(), "{first}");
}
