//! A radio's job: what may be saved, what happens to it (proofs/Waveglass/Jobs.lean, and test/job-states.json
//! for the page), and the same over a real server with simulated radios in native/server/tests/front.rs.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::hub::{Bounds, Hub, Reader};
use waveglass::jobs::decode::{receives, AGE_MAX_S, AGE_S, READINGS, READINGS_MAX};
use waveglass::jobs::watch::{row, strongest, ROW};
use waveglass::jobs::{decode, fits, guard, listen, powers, returns, scan, At, Event, Frame, Job, Keep, Peak, Reason, Wrong, KINDS};
use waveglass::registry::Radio;
use waveglass::runner::{leaves, moves, Reach, Runner, Times, Tuned};
use waveglass::supervisor::{Device, Process, View, Way};

const fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}
const QUICK: Times = Times { look: ms(5), left: ms(60), late: ms(400), stale: ms(100), gone: ms(80), hold: ms(60_000) };
const BAND: (f64, f64) = (433_920_000.0, 2_000_000.0);

fn job(v: Value) -> Job {
    serde_json::from_value(v).unwrap()
}
fn unix() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64()
}
fn tee() -> Value {
    json!({ "switches": [{ "id": "amp", "label": "Amplifier" }, { "id": "biastee", "label": "Bias tee", "powers_antenna": true }] })
}

#[test]
fn the_states_are_the_proven_ones() {
    let all_at = [At::Off, At::Due, At::Stranded, At::Waiting, At::Tuning, At::Running, At::Paused, At::Elsewhere, At::Deaf, At::Refused];
    let events = [Event::Save, Event::Start, Event::Stop, Event::Up, Event::Down, Event::Lose, Event::Free, Event::Own, Event::Other, Event::Late, Event::Break, Event::Refuse, Event::Again, Event::Take, Event::Give];
    let mut seen = [0; 12];
    for line in include_str!("data/proven-jobs.jsonl").lines() {
        let case: Vec<Value> = serde_json::from_str(line).unwrap();
        match case[0].as_str().unwrap() {
            "job" => {
                let at = all_at.iter().find(|a| case[1] == format!("{a:?}")).unwrap();
                let to = at.after(*events.iter().find(|e| case[2] == format!("{e:?}")).unwrap());
                assert_eq!(json!([format!("{to:?}"), to.word(), to.reads()]), json!(case[3..]), "{line}");
                seen[0] += 1;
            }
            "returns" => {
                let s = |v: &Value| v.as_u64().map(Duration::from_secs);
                assert_eq!(json!(returns(s(&case[1]).unwrap(), s(&case[2]), Duration::from_secs(60), Duration::from_secs(3600))), case[3], "{line}");
                seen[6] += 1;
            }
            "moves" => {
                let mut update = json!({ "listen": 105, "gains": { "lna": 8 } });
                for (name, v) in [("freq", &case[1]), ("rate", &case[2])] {
                    if !v.is_null() { update[name] = v.clone(); }
                }
                let band = Some((100.0, 20.0));
                let mut silent = update.clone();
                silent["listen"] = json!(0);
                assert_eq!(json!([moves(&update, band, false), moves(&update, None, false), moves(&update, band, true), moves(&silent, band, true)]), json!(case[3..]), "{line}");
                seen[7] += 1;
            }
            "leaves" => {
                // the station is 105 with the receiver a; b is another one
                let mut update = json!({ "gains": { "lna": 8 } });
                if !case[1].is_null() { update["listen"] = case[1].clone(); }
                if !case[2].is_null() { update["profile"] = json!(if case[2] == 1 { "a" } else { "b" }); }
                assert_eq!(leaves(&update, &json!({ "listen": 105, "mode": "am", "profile": "a" })), case[3] == true, "{line}");
                seen[10] += 1;
            }
            "steps" => {
                let at = all_at.iter().find(|a| case[1] == format!("{a:?}")).unwrap().after(Event::Own);
                assert_eq!(at.steps(case[2] == true, case[3] == true), case[4] == true, "{line}");
                seen[8] += 1;
            }
            "power" => {
                let record = json!({ "switches": [{ "id": "x", "label": "X", "powers_antenna": case[1] }] });
                let said = match case[2].as_str().unwrap() { "unsaid" => json!({}), "off" => json!({ "x": false }), "on" => json!({ "x": true }), _ => json!({ "x": "yes" }) };
                assert_eq!((powers(&record, &said).unwrap().is_some(), powers(&record, &json!({ "switches": said })).unwrap().is_some()), (case[3] == true, case[3] == true), "{line}");
                seen[1] += 1;
            }
            "held" => {
                let n = |i: usize| case[i].as_i64().unwrap();
                assert_eq!(waveglass::jobs::scan::held(n(1), n(2), n(3)), n(4), "{line}");
                seen[5] += 1;
            }
            "begins" => {
                let mut record: Value = serde_json::from_str(include_str!("../../../drivers/hackrf.json")).unwrap();
                record["switches"][0]["powers_antenna"] = case[1].clone();
                let said = match case[3].as_str().unwrap() { "unsaid" => json!({}), said => json!({ "switches": { "amp": said == "on" } }) };
                let all = waveglass_profile::Registry::shipped();
                let began = waveglass_radio::tuning::Record::read(&record).unwrap().begins(&json!({ "switches": { "amp": case[2] } }), &said, &all);
                assert_eq!((json!(began.is_err()), json!(began.is_ok_and(|t| t.switches[0]))), (case[4].clone(), case[5].clone()), "{line}");
                seen[9] += 1;
            }
            "setting" => {
                // the width of a receiver: whether the job names it, what the job and the radio's start say of its width
                let all = waveglass_profile::Registry::shipped();
                let with = |named: bool, width: &Value| {
                    let mut t = json!({});
                    if named { t["profile"] = json!("nfm"); }
                    if !width.is_null() { t["parameters"] = json!({ "width": width }); }
                    t
                };
                let record: Value = serde_json::from_str(include_str!("../../../drivers/hackrf.json")).unwrap();
                let began = waveglass_radio::tuning::Record::read(&record).unwrap().begins(&with(true, &case[3]), &with(case[1] == true, &case[2]), &all).unwrap();
                assert_eq!(began.plan.parameters["width"].value, case[5], "{line}");
                assert_eq!(all.profile("nfm").unwrap().parameters["width"].default, case[4], "the case is of this receiver");
                seen[11] += 1;
            }
            "row" => {
                let db: Vec<f64> = serde_json::from_value(case[1].clone()).unwrap();
                assert_eq!(json!(row(&db, case[2].as_u64().unwrap() as usize)), case[3], "{line}");
                seen[3] += 1;
            }
            "keep" => {
                // each time is a device's one reading, in the order they came
                let (at, now) = (|v: &Value| v.as_u64().unwrap() as f64, case[3].as_u64().unwrap() as f64);
                let mut kept = keeper(json!({ "keep": { "readings": case[1], "age_s": case[2] } }));
                kept.take(heard(0.0, vec![]));
                kept.take(heard(now, case[4].as_array().unwrap().iter().enumerate().map(|(n, t)| device(n as u64, at(t), &[(at(t), json!({}))])).collect()));
                let all = kept.all(now, usize::MAX).unwrap();
                let times: Vec<u64> = all["readings"].as_array().unwrap().iter().rev().map(|r| r["at"].as_f64().unwrap() as u64).collect();
                assert_eq!((json!(times), &kept.last(now).unwrap()["readings"]), (case[5].clone(), &json!(times.len())), "{line}");
                seen[4] += 1;
            }
            _ => {
                let peaks: Vec<Peak> = case[1].as_array().unwrap().iter().map(|db| Peak { hz: 1.0, db: db.as_f64().unwrap(), above: None, name: None }).collect();
                assert_eq!(strongest(&peaks).map(|p| p.db), case[2].as_f64(), "{line}");
                seen[2] += 1;
            }
        }
    }
    assert_eq!(seen, [150, 8, 6, 21, 30, 8, 35, 9, 40, 12, 9, 8]);
}

/// What keeps the results of a decode job on 433.92 MHz with these fields.
fn keeper(more: Value) -> Box<dyn Keep> {
    let mut whole = json!({ "kind": "decode", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } });
    whole.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    let job = job(whole);
    assert_eq!(job.check(), Ok(()));
    (job.kind().unwrap().keeper)(&job)
}
/// A device of the radio's table, as native/devices.rs reports it.
fn device(number: u64, first: f64, said: &[(f64, Value)]) -> Value {
    json!({ "device": number, "protocol": "nexus-th", "values": {}, "hz": 433_920_000.0, "level_db": -35.2, "snr_db": 14.1, "first": first, "last": said.last().map_or(first, |s| s.0),
        "readings": said.len(), "trend": said.iter().map(|(at, values)| json!({ "at": at, "values": values })).collect::<Vec<_>>() })
}
fn heard(t: f64, devices: Vec<Value>) -> Frame {
    serde_json::from_value(json!({ "t": t, "freq": BAND.0, "rate": BAND.1, "devices": { "schema": "waveglass-devices/1", "bursts": 9, "read": 9, "devices": devices } })).unwrap()
}

#[test]
fn a_job_is_read_back_as_it_was_and_what_it_may_not_say_is_named() {
    let whole = json!({ "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000, "fft": 4096, "gains": { "lna": 16 }, "switches": { "amp": true } }, "on": true });
    assert_eq!((job(whole.clone()).check(), json!(job(whole.clone()))), (Ok(()), whole));
    let no = |v: Value| job(v).check().unwrap_err().why;
    let band = json!({ "freq": 433_920_000 });
    assert_eq!(no(json!({ "kind": "watch", "tuning": band, "count": 1, "token": "opensesame" })), "a job of the kind watch has no count, token");
    // nothing that transmits or powers an antenna has a name here
    assert_eq!(no(json!({ "kind": "watch", "tuning": { "freq": 1, "tx": true, "biastee": true } })), "the tuning of a job of the kind watch takes no tx, biastee");
    let secret = no(json!({ "kind": "opensesame", "tuning": band }));
    assert_eq!(secret, "there is no such kind of job; there is watch, decode, scan, listen");
    for (tuning, why) in [
        (json!({}), "a job of the kind watch needs tuning.freq, the middle of its band in whole Hz"),
        (json!({ "freq": "433920000" }), "a job of the kind watch needs tuning.freq, the middle of its band in whole Hz"),
        (json!({ "freq": 1, "rate": 0.5 }), "tuning.rate takes a whole number"),
        (json!({ "freq": 1, "gains": { "lna": "all" } }), "tuning.gains takes numbers in dB by the gain's name"),
        (json!({ "freq": 1, "switches": { "amp": 1 } }), "tuning.switches takes true or false by the switch's name"),
        (json!({ "freq": 1, "switches": [] }), "tuning.switches takes true or false by the switch's name"),
    ] {
        assert_eq!(no(json!({ "kind": "watch", "tuning": tuning })), why);
    }
    assert!(serde_json::from_value::<Job>(json!({ "tuning": band })).unwrap_err().to_string().contains("kind"));
}

/// What the page draws its form from says of each kind what the server holds it to.
#[test]
fn the_file_of_the_kinds_is_what_the_server_takes() {
    let file: Value = serde_json::from_str(include_str!("../../../server/jobs.json")).unwrap();
    let kinds = file["kinds"].as_array().unwrap();
    let ids = |mut all: Vec<&str>| { all.sort_unstable(); all.join(" ") };
    assert_eq!(ids(kinds.iter().map(|k| k["id"].as_str().unwrap()).collect()), ids(KINDS.iter().map(|k| k.id).collect()));
    let field = |kind: &str, at: &str| kinds.iter().find(|k| k["id"] == kind).unwrap()["fields"].as_array().unwrap().iter().find(|f| f["at"] == at).unwrap().clone();
    let bounds = |f: Value| json!([f["min"], f["max"], f["default"]]);
    assert_eq!(bounds(field("decode", "keep.readings")), json!([1, READINGS_MAX, READINGS]));
    assert_eq!(bounds(field("decode", "keep.age_s")), json!([1, AGE_MAX_S, AGE_S]));
    assert_eq!(bounds(field("scan", "look_ms")), json!([scan::LOOK_LEAST_MS, scan::LOOK_MOST_MS, scan::LOOK_MS]));
    let shipped: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).unwrap();
    let within = |kind: &str| kinds.iter().find(|k| k["id"] == kind).unwrap()["within"]["rate"].clone();
    assert_eq!((within("decode"), within("scan")), (json!(decode::rates(shipped["protocols"].as_array().unwrap())), json!(scan::RATES)));
    assert_eq!(file["tuning"]["fft"]["options"], json!(waveglass_radio::tuning::FFTS));
    for k in kinds {
        let kind = KINDS.iter().find(|x| k["id"] == x.id).unwrap();
        for name in kind.tuning() {
            assert!(file["tuning"][name].is_object(), "{name} is described");
        }
        // what is needed is refused by its own name when it is left out
        let mut lacks: Vec<String> = k["needed"].as_array().unwrap().iter().map(|n| format!("tuning.{}", n.as_str().unwrap())).collect();
        lacks.extend(k["fields"].as_array().unwrap().iter().filter(|f| f["needed"] == true).map(|f| f["at"].as_str().unwrap().to_owned()));
        let whole = [("listen", json!(1)), ("freq", json!(433_920_000)), ("rate", json!(2_000_000)), ("from", json!(1)), ("to", json!(2))];
        for out in &lacks {
            let mut j = json!({ "kind": kind.id, "tuning": {} });
            for (name, v) in whole.iter().filter(|(n, _)| *n != out.trim_start_matches("tuning.")) {
                if kind.tuning().contains(name) { j["tuning"][*name] = v.clone(); }
                if kind.fields().contains(name) { j[*name] = v.clone(); }
            }
            assert_eq!(&job(j.clone()).check().unwrap_err().field, out, "{j}");
        }
    }
}

/// The server's word on a job stands beside the field it is about, by the driver's record and the receivers there are.
#[test]
fn a_job_its_radio_cannot_do_is_refused_by_the_field_that_is_wrong() {
    let record: Value = serde_json::from_str(include_str!("../../../drivers/rtlsdr.json")).unwrap();
    let all = waveglass_profile::Registry::shipped();
    let start = json!({ "gains": { "tuner": 12 } });
    let no = |v: Value| { let j = job(v); guard(&j, &record).and_then(|()| fits(&j, start.as_object().unwrap(), &record, &all)).map_or_else(|w| (w.field, w.why), |()| Default::default()).0 };
    let watch = |more: Value| { let mut t = json!({ "freq": 433_920_000 }); t.as_object_mut().unwrap().extend(more.as_object().unwrap().clone()); json!({ "kind": "watch", "tuning": t }) };
    let listen = |more: Value| { let mut t = json!({ "listen": 99_100_000 }); t.as_object_mut().unwrap().extend(more.as_object().unwrap().clone()); json!({ "kind": "listen", "tuning": t }) };
    let scan = |from: u64, to: u64| json!({ "kind": "scan", "tuning": { "rate": 2_400_000 }, "from": from, "to": to });
    for (given, field) in [
        (watch(json!({})), ""),
        (watch(json!({ "freq": 5_000_000 })), "tuning.freq"),
        (watch(json!({ "rate": 5 })), "tuning.rate"),
        (watch(json!({ "fft": 5 })), "tuning.fft"),
        (watch(json!({ "tx": 5 })), "tuning.tx"),
        (watch(json!({ "gains": { "tuner": 90 } })), "tuning.gains.tuner"),
        (watch(json!({ "gains": { "lna": 8 } })), "tuning.gains.lna"),
        (watch(json!({ "switches": { "biastee": true } })), "tuning.switches"),
        (scan(100_000_000, 200_000_000), ""),
        (scan(1_000_000, 200_000_000), "from"),
        (scan(100_000_000, 2_000_000_000), "to"),
        (listen(json!({})), ""),
        (listen(json!({ "profile": "nfm", "parameters": { "width": 8000 } })), ""),
        (listen(json!({ "listen": 5_000_000 })), "tuning.listen"),
        (listen(json!({ "freq": 5_000_000 })), "tuning.freq"),
        (listen(json!({ "freq": 120_000_000 })), "tuning.listen"),
        (listen(json!({ "profile": "ssb" })), "tuning.profile"),
        (listen(json!({ "profile": 5 })), "tuning.profile"),
        (listen(json!({ "profile": "waveglass.profile.analysis.spectrum" })), "tuning.profile"),
        (listen(json!({ "parameters": 5 })), "tuning.parameters"),
        (listen(json!({ "parameters": { "width": "wide" } })), "tuning.parameters.width"),
        (listen(json!({ "parameters": { "deviation": 5000 } })), "tuning.parameters.deviation"),
        (json!({ "kind": "sing", "tuning": {} }), "kind"),
    ] {
        assert_eq!(no(given.clone()), field, "{given}");
    }
    // a record nobody can read is no field's fault
    assert_eq!(fits(&job(watch(json!({}))), &serde_json::Map::new(), &json!({}), &all).unwrap_err().field, "");
    assert_eq!(fits(&job(json!({ "kind": "sing", "tuning": {} })), &serde_json::Map::new(), &json!({}), &all).unwrap_err().field, "kind");
    assert_eq!(job(json!({ "kind": "sing", "tuning": { "freq": 7 } })).tunes(), *json!({ "freq": 7 }).as_object().unwrap());
}

#[test]
fn a_listen_job_says_how_its_station_is_and_what_it_calls_itself() {
    let kept = |tuning: Value| (listen::KIND.keeper)(&job(json!({ "kind": "listen", "tuning": tuning })));
    let frame = |t: f64, name: Value| -> Frame {
        serde_json::from_value(json!({ "t": t, "freq": 100_000_000, "rate": 800_000, "floor": -90.0, "db": [-90.0, -20.0, -80.0, -70.0, -60.0, -50.0, -40.0, -30.0], "peaks": [{ "hz": 100_050_000, "db": -60.0, "name": name }, { "hz": 99_750_000, "db": -20.0, "name": "Other" }] })).unwrap()
    };
    let mut wide = kept(json!({ "listen": 100_100_000, "parameters": { "width": 200_000 } }));
    assert_eq!(wide.last(0.0), None);
    wide.take(frame(1.0, json!("RADIO")));
    wide.take(frame(2.0, Value::Null)); // a name comes now and then
    assert_eq!(wide.last(2.0).unwrap(), json!({ "at": 2.0, "hz": [99_600_000, 100_400_000], "station": { "hz": 100_100_000, "dbfs": -50.0, "name": "RADIO" }, "floor_dbfs": -90.0 }));
    let mut narrow = kept(json!({ "listen": 100_240_000 }));
    narrow.take(frame(1.0, json!("RADIO")));
    assert_eq!(narrow.last(1.0).unwrap()["station"], json!({ "hz": 100_240_000, "dbfs": -40.0, "name": null }), "the bin it falls in");
    narrow.take(Frame { t: 3.0, ..Frame::default() });
    assert_eq!(narrow.last(3.0).unwrap()["station"]["dbfs"], Value::Null, "a frame without levels says none");
}

#[test]
fn a_running_listen_is_what_its_example_says() {
    let file: Value = serde_json::from_str(include_str!("../../../test/job-states.json")).unwrap();
    let example = &file["listen"]["running"];
    let job = job(json!({ "kind": example["kind"], "tuning": example["tuning"] }));
    let mut kept = (job.kind().unwrap().keeper)(&job);
    let own: serde_json::Map<String, Value> = waveglass_profile::Registry::shipped().profile("wfm").unwrap().parameters.iter().map(|(name, p)| (name.clone(), p.default.clone())).collect();
    assert_eq!(example["receiver"], json!({ "profile": "waveglass.profile.analog.fm.broadcast", "parameters": own }));
    let frame = json!({ "t": 1_766_700_000.5, "freq": job.tunes()["freq"], "rate": 2_000_000, "floor": -81.2, "db": [-80.0, -40.5, -60.0, -70.0], "peaks": [{ "hz": 99_100_000, "db": -40.5, "name": "Test FM" }] });
    kept.take(serde_json::from_value(frame).unwrap());
    assert_eq!(kept.last(0.0).unwrap(), example["last"]);
}

/// The station is the job's: whoever wants another one, or another receiver, takes the radio over.
#[test]
fn a_radio_that_listens_keeps_its_station_and_comes_back_to_it() {
    let mut s = Stage::new();
    let there = json!({ "freq": BAND.0, "rate": BAND.1, "listen": 433_670_000, "mode": "nfm", "profile": "waveglass.profile.analog.fm.voice", "width": 12_000, "parameters": { "width": 12_000, "deviation": 5000 } });
    s.radio.job = Some(job(json!({ "kind": "listen", "tuning": { "listen": 433_670_000, "profile": "nfm" } })));
    s.fake.record.lock().unwrap().as_mut().unwrap()["gains"] = json!([]);
    // before it tuned, nobody knows what it stands at: any channel is another one
    *s.fake.view.lock().unwrap() = None;
    s.start();
    assert_eq!(s.take(&json!({ "listen": 433_670_000 }), None), Err("listen".into()));
    assert_eq!(s.told().get("receiver"), None);
    let answer = there.clone();
    *s.fake.answer.lock().unwrap() = Box::new(move || Tuned::Band(BAND.0, BAND.1, answer.clone()));
    *s.fake.view.lock().unwrap() = running(1);
    s.until("tuned", |_| s.fake.tunes() == 1);
    assert_eq!(s.fake.tuned.lock().unwrap()[0], json!({ "freq": 433_920_000, "listen": 433_670_000, "profile": "nfm" }), "its middle stands beside the station");
    let frame = |listen: Value| s.fake.send(json!({ "t": 1.0, "freq": BAND.0, "rate": BAND.1, "listen": listen, "floor": -80.0, "db": [-80.0, -50.0] }));
    frame(json!(433_670_000));
    s.is("running");
    assert_eq!(s.told()["last"]["station"]["hz"], 433_670_000);
    let its = json!({ "profile": there["profile"], "parameters": there["parameters"] });
    assert_eq!(s.told()["receiver"], its);
    for stays in [json!({ "listen": 433_670_000.0 }), json!({ "mode": "nfm" }), json!({ "profile": there["profile"], "parameters": { "width": 12_000 } }), json!({ "gains": { "lna": 8 } }), json!({ "freq": BAND.0 }), json!({ "width": 12_000 })] {
        assert_eq!(s.take(&stays, None), Ok(()), "{stays}");
    }
    for goes in [json!({ "listen": 434_000_000 }), json!({ "listen": 0 }), json!({ "mode": "am" }), json!({ "profile": null }), json!({ "width": 8000 }), json!({ "parameters": { "deviation": 3000 } }), json!({ "parameters": 5 }), json!({ "stereo": true })] {
        assert_eq!(s.take(&goes, None), Err("listen".into()), "{goes}");
    }
    // taken over and given back, it is on its station again
    s.take(&json!({ "listen": 434_000_000 }), Some("page")).unwrap();
    assert_eq!((&s.told()["state"], &s.told()["receiver"]), (&json!("paused"), &its), "what it comes back to, not what they have");
    assert!(s.runner.give("a"));
    s.until("it tunes again", |_| s.fake.tunes() == 2);
    frame(json!(434_000_000)); // still the frame of whoever had it
    frame(json!(433_670_000));
    s.is("running");
    // tuned past the server it is elsewhere, though the band is its own
    frame(json!(434_000_000));
    s.is("elsewhere");
    // another job on this radio holds a band, and no channel in it
    s.radio.job = Some(job(json!({ "kind": "watch", "tuning": { "freq": 433_920_000 } })));
    s.start();
    s.until("it tunes for the other job", |_| s.fake.tunes() == 3);
    assert_eq!(s.told().get("receiver"), None);
    frame(json!(434_000_000));
    s.is("running");
    assert_eq!(s.take(&json!({ "listen": 434_000_000, "mode": "am" }), None), Ok(()));
}

/// What a radio describes itself is no part of a job: neither among `settings` nor by itself, on or off. Should a
/// record name some one day, they are judged as a radio's own.
#[test]
fn a_job_names_no_setting_that_a_radio_describes_itself() {
    let mut record = tee();
    record["params"] = json!([{ "key": "volts", "name": "Supply" }, { "key": "taper", "name": "Taper", "powers": false }]);
    for (key, value) in [("settings", json!({ "volts": true })), ("settings", json!({ "volts": false })), ("settings", json!({ "taper": 1 })), ("volts", json!(12)), ("undescribed", json!(true))] {
        for its in KINDS {
            let no = guard(&job(json!({ "kind": its.id, "tuning": { key: value } })), &record).unwrap_err();
            assert_eq!(no.field, format!("tuning.{key}"), "{}", its.id);
        }
    }
    assert_eq!(powers(&record, &json!({ "settings": { "volts": false } })).unwrap().as_deref(), Some("Supply"));
    assert_eq!(powers(&record, &json!({ "settings": { "taper": 1 } })).unwrap(), None);
    assert!(powers(&tee(), &json!({ "settings": { "volts": false } })).is_err());
}

#[test]
fn no_job_powers_an_antenna() {
    let with = |switches: Value| guard(&job(json!({ "kind": "watch", "tuning": { "freq": 1, "switches": switches } })), &tee());
    assert_eq!((with(json!({ "amp": true })), with(json!({ "biastee": false }))), (Ok(()), Ok(())));
    assert_eq!(with(json!({ "biastee": true })), Err(Wrong::at("tuning.switches", "Bias tee: no job switches this on, it can damage what is connected")));
    // a word that is neither yes nor no is not a no
    let odd = json!({ "switches": [{ "id": "amp", "label": "Amplifier", "powers_antenna": "maybe" }] });
    assert!(guard(&job(json!({ "kind": "watch", "tuning": { "freq": 1, "switches": { "amp": true } } })), &odd).unwrap_err().why.starts_with("Amplifier: no job"));
}

/// A radio that says what the test tells it.
struct Fake {
    view: Mutex<Option<View>>,
    record: Mutex<Result<Value, String>>,
    /// The drivers whose record was read.
    asked: Mutex<Vec<String>>,
    others: Mutex<usize>,
    answer: Mutex<Box<dyn Fn() -> Tuned + Send>>,
    tuned: Mutex<Vec<Value>>,
    hub: Mutex<Option<Hub>>,
    say: Mutex<Sender<Option<Value>>>,
}
fn hub(frames: Receiver<Option<Value>>) -> Hub {
    let frames = Mutex::new(frames);
    Hub::new(Bounds { readers: 1, queue: 64, patience: 64 }, move |feed| {
        let frames = frames.lock().unwrap();
        while feed.wanted() {
            match frames.recv_timeout(ms(2)) {
                Ok(Some(f)) => drop(feed.put(format!("data: {f}\n\n").into_bytes())),
                Ok(None) => return,
                Err(_) => {}
            }
        }
    })
}
fn running(n: u16) -> Option<View> {
    let way = Way { base: format!("http://127.0.0.1:{n}"), secret: "the worker's secret".into() };
    Some(View { process: Process::Up, device: Device::Idle, error: None, starts: 1, way: Some(way) })
}
impl Fake {
    fn new() -> Arc<Self> {
        let (say, frames) = channel();
        Arc::new(Self { view: Mutex::new(running(1)), record: Mutex::new(Ok(tee())), asked: Mutex::default(), others: Mutex::new(0), answer: Mutex::new(Box::new(|| Tuned::Band(BAND.0, BAND.1, Value::Null))),
            tuned: Mutex::default(), hub: Mutex::new(Some(hub(frames))), say: Mutex::new(say) })
    }
    fn reads(&self) -> bool {
        self.hub.lock().unwrap().as_ref().is_some_and(|h| h.readers() > 0)
    }
    fn tunes(&self) -> usize {
        self.tuned.lock().unwrap().len()
    }
    fn frame(&self, freq: f64) {
        self.send(json!({ "t": 1_766_700_000.5, "freq": freq, "rate": BAND.1, "floor": -81.2, "peaks": [{ "hz": 433_920_000, "db": -60.0, "name": null }, { "hz": 433_950_000, "db": -40.5 }], "db": [-80.4, -60.0, -40.5, -81.2] }));
    }
    fn send(&self, f: Value) {
        self.say.lock().unwrap().send(Some(f)).unwrap();
    }
}
impl Reach for Fake {
    fn view(&self, _: &str) -> Option<View> {
        self.view.lock().unwrap().clone()
    }
    fn record(&self, radio: &Radio) -> Result<Value, String> {
        self.asked.lock().unwrap().push(radio.driver.clone());
        self.record.lock().unwrap().clone()
    }
    fn readers(&self, _: &str) -> usize {
        *self.others.lock().unwrap() + usize::from(self.reads())
    }
    fn listeners(&self, _: &str) -> usize {
        0
    }
    fn read(&self, _: &str) -> Option<Reader> {
        self.hub.lock().unwrap().as_ref()?.join()
    }
    fn step(&self, _: &Radio, step: &Value) -> Tuned {
        panic!("a job on one band makes no step: {step}")
    }
    fn tune(&self, _: &Radio, tuning: &Value) -> Tuned {
        self.tuned.lock().unwrap().push(tuning.clone());
        (self.answer.lock().unwrap())()
    }
}

struct Stage { fake: Arc<Fake>, runner: Runner, radio: Radio }
impl Stage {
    /// A radio with the job of test/job-states.json, saved now.
    fn new() -> Self {
        let fake = Fake::new();
        let radio = json!({ "id": "a", "name": "Attic", "driver": "sim", "enabled": true, "job": { "kind": "watch", "tuning": { "freq": 433_920_000, "rate": 2_000_000 } } });
        Self { runner: Runner::new(fake.clone(), QUICK), fake, radio: serde_json::from_value(radio).unwrap() }
    }
    fn save(&self) {
        self.runner.apply(std::slice::from_ref(&self.radio), None);
    }
    fn start(&self) {
        self.runner.apply(std::slice::from_ref(&self.radio), Some("a"));
    }
    fn told(&self) -> Value {
        self.runner.told("a").unwrap()
    }
    fn until(&self, what: &str, holds: impl Fn(&Value) -> bool) -> Value {
        let end = Instant::now() + ms(8000);
        loop {
            let told = self.told();
            if holds(&told) { return told; }
            assert!(Instant::now() < end, "{what}: it stays {told}");
            std::thread::sleep(ms(2));
        }
    }
    fn is(&self, state: &str) -> Value {
        self.until(state, |t| t["state"] == state)
    }
    /// Somebody tunes the radio, and it takes that.
    fn take(&self, update: &Value, by: Option<&'static str>) -> Result<(), String> {
        self.runner.tuned("a", update, false, by, || (true, ()))
    }
    /// Its job on its band, with one frame received.
    fn runs() -> Self {
        let s = Self::new();
        s.save();
        s.fake.frame(BAND.0);
        s.is("running");
        s
    }
    /// Its job as the server says it, at the time of test/job-states.json.
    fn shown(&self) -> Value {
        let mut shown = self.runner.shown(&self.radio).unwrap();
        assert_eq!(shown.get("code").is_some(), shown.get("why").is_some(), "a reason has a code, and a code a reason");
        assert!((0.0..60.0).contains(&(unix() - shown["since"].as_f64().unwrap())), "{shown}");
        shown["since"] = json!(1_766_700_000.25);
        shown
    }
}

#[test]
fn a_radio_taken_while_its_job_was_about_to_tune_is_left_alone() {
    let s = Stage::new();
    let written = s.fake.record.lock().unwrap(); // its job asks what its driver says, and waits for that
    s.start();
    let end = Instant::now() + ms(8000);
    while s.fake.asked.lock().unwrap().is_empty() { assert!(Instant::now() < end); std::thread::sleep(ms(2)); }
    assert_eq!(s.take(&json!({ "freq": 98_000_000 }), Some("page")), Ok(()));
    drop(written);
    std::thread::sleep(ms(50));
    assert_eq!((s.told()["state"].clone(), s.fake.tunes()), (json!("paused"), 0));
}

#[test]
fn the_example_of_each_state_is_what_the_server_says() {
    let file: Value = serde_json::from_str(include_str!("../../../test/job-states.json")).unwrap();
    let mut said = serde_json::Map::new();
    let mut s = Stage::new();
    s.runner = Runner::new(s.fake.clone(), Times { gone: ms(60_000), ..QUICK }); // however slow this computer is
    s.save();
    s.fake.frame(BAND.0);
    s.is("running");
    said.insert("running".into(), s.shown());
    s.fake.frame(98e6);
    s.is("elsewhere");
    said.insert("elsewhere".into(), s.shown());
    s.take(&json!({ "freq": 98e6 }), Some("page")).unwrap();
    let mut paused = s.shown();
    let until = paused["held"]["until"].as_f64().unwrap() - unix();
    assert!((50.0..=60.0).contains(&until), "{paused}");
    paused["held"]["until"] = json!(1_766_703_600.25);
    said.insert("paused".into(), paused);
    s.radio.job.as_mut().unwrap().on = Some(false);
    s.save();
    assert!(s.shown().get("held").is_none(), "stopped, nobody holds it");
    said.insert("off".into(), s.shown());
    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    s.until("it says why it waits", |t| t["why"].is_string());
    said.insert("starting".into(), s.shown());
    let s = Stage::new();
    s.save();
    s.fake.send(json!({ "schema": "frame/1", "error": "no device found" }));
    s.is("failed");
    said.insert("failed".into(), s.shown());
    assert_eq!(Value::Object(said), file["states"]);
}

#[test]
fn a_state_began_when_it_changed_and_not_when_its_reason_did() {
    let s = Stage::new();
    *s.fake.view.lock().unwrap() = None;
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    let since = |t: &Value| t["since"].as_f64().unwrap();
    let first = s.until("no process yet", |t| t["code"] == "radio-starting");
    std::thread::sleep(ms(20));
    *s.fake.view.lock().unwrap() = running(1); // due, then tuning: it is still starting
    s.until("tuned", |_| s.fake.tunes() == 1);
    assert_eq!((since(&s.told()), &s.told()["state"]), (since(&first), &json!("starting")));
    s.fake.frame(BAND.0);
    let runs = s.is("running");
    assert!(since(&runs) >= since(&first) + 0.02);
    std::thread::sleep(ms(20));
    s.fake.frame(BAND.0);
    std::thread::sleep(ms(20));
    assert_eq!(since(&s.told()), since(&runs));
}

#[test]
fn a_result_is_small_whatever_a_frame_holds() {
    let frame = |db: Vec<f64>| Frame { freq: 433_920_000.0, rate: 2_000_000.0, db, ..Frame::default() };
    let mut db = vec![-90.4; 1024];
    db[700] = -31.6; // one narrow signal
    let watched = |f: Frame| { let mut kept = (KINDS[0].keeper)(&job(json!({ "kind": "watch", "tuning": {} }))); kept.take(f); assert_eq!(kept.all(0.0, 9), None); kept.last(0.0).unwrap() };
    let told = watched(frame(db));
    let mut row = vec![-90; ROW];
    row[700 / 16] = -32;
    assert_eq!((&told["row"], &told["hz"]), (&json!(row), &json!([432_920_000, 434_920_000])));
    for (level, most) in [(-120.3, 420), (f64::MIN, 1600)] {
        let size = watched(frame(vec![level; 65_536])).to_string().len();
        assert!(size <= most, "{size} bytes of a frame at {level}");
    }
}

#[test]
fn each_reason_has_one_word_and_the_api_document_names_them_all() {
    let words: Vec<_> = Reason::ALL.iter().map(|r| r.word()).collect();
    let api: Value = serde_json::from_str(include_str!("../../../server/openapi.json")).unwrap();
    assert_eq!(api["components"]["schemas"]["JobState"]["properties"]["code"]["enum"], json!(words));
}

#[test]
fn a_job_saved_beside_a_reader_waits_until_they_left_and_starts_at_once_when_asked() {
    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.save();
    std::thread::sleep(ms(150));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (0, &json!("starting")));
    // a page that loads again is gone for a moment only
    *s.fake.others.lock().unwrap() = 0;
    std::thread::sleep(ms(15));
    *s.fake.others.lock().unwrap() = 1;
    std::thread::sleep(ms(150));
    assert_eq!(s.fake.tunes(), 0);
    *s.fake.others.lock().unwrap() = 0;
    s.until("they left", |_| s.fake.tunes() == 1);
    assert_eq!(s.fake.tuned.lock().unwrap()[0], json!({ "freq": 433_920_000, "rate": 2_000_000 }));

    let s = Stage::new();
    *s.fake.others.lock().unwrap() = 1;
    s.start();
    s.until("whoever reads", |_| s.fake.tunes() == 1);
}

#[test]
fn a_job_that_is_elsewhere_or_stopped_lets_the_device_go_and_never_returns_by_itself() {
    let mut s = Stage::runs();
    assert!(s.fake.reads());
    s.fake.frame(98e6);
    s.is("elsewhere");
    s.until("the device is let go", |_| !s.fake.reads() && s.runner.readers("a") == 0);
    std::thread::sleep(ms(200));
    s.save(); // nothing changed
    std::thread::sleep(ms(50));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (1, &json!("elsewhere")));
    s.start();
    s.until("asked, it returns", |_| s.fake.tunes() == 2);
    s.fake.frame(BAND.0);
    s.is("running");

    s.radio.job.as_mut().unwrap().on = Some(false);
    s.save();
    assert_eq!(s.told()["state"], "off", "at once");
    s.until("the device is let go", |_| !s.fake.reads());
    *s.fake.view.lock().unwrap() = running(2);
    std::thread::sleep(ms(100));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (2, &json!("off")));

    // a radio that is switched off says so of its job, and one without a job says nothing
    s.radio.job.as_mut().unwrap().on = None;
    s.radio.enabled = false;
    s.save();
    assert_eq!((&s.told()["state"], &s.told()["code"], &s.told()["why"]), (&json!("off"), &json!("switched-off"), &json!("its radio is switched off")));
    s.radio.enabled = true;
    s.save();
    s.until("on again, it runs again", |_| s.fake.tunes() == 3);
    s.radio.job = None;
    s.save();
    assert!(s.runner.told("a").is_none() && s.runner.shown(&s.radio).is_none());
    // nobody waits for the job's end, which comes with its next look
    let end = Instant::now() + ms(5000);
    while s.fake.reads() { assert!(Instant::now() < end, "the device is let go"); std::thread::sleep(ms(2)); }
    // it has room for one reader: the next job is that one
    let tuned = s.fake.tunes();
    s.radio.job = Some(job(json!({ "kind": "watch", "tuning": { "freq": 433_920_000 } })));
    s.start();
    s.until("the next job has the device", |_| s.fake.tunes() == tuned + 1 && s.fake.reads());
    s.fake.frame(BAND.0);
    s.is("running");
}

#[test]
fn a_radio_at_work_is_tuned_elsewhere_only_by_who_takes_it_over() {
    let s = Stage::runs();
    let away = json!({ "freq": 98_000_000 });
    let mut sent = false;
    assert_eq!(s.runner.tuned("a", &away, false, None, || { sent = true; (true, ()) }), Err("watch".into()));
    assert!(!sent, "nothing went to the radio");
    // another channel of its band, a gain, or the same band again takes nothing
    for stays in [json!({ "listen": 433_500_000, "mode": "nfm" }), json!({ "gains": { "lna": 8 } }), json!({ "freq": BAND.0, "rate": BAND.1, "listen": 1 }), json!({})] {
        assert_eq!(s.take(&stays, None), Ok(()), "{stays}");
    }
    // but one that powers the antenna would outlive whoever sent it, for the job keeps the device open
    assert_eq!(s.runner.tuned("a", &json!({ "switches": { "biastee": true } }), true, None, || { sent = true; (true, ()) }), Err("watch".into()));
    assert!(!sent, "no voltage went to the radio");
    assert_eq!(s.told()["state"], "running");
    // a tuning the radio does not take pauses nothing
    assert_eq!(s.runner.tuned("a", &away, false, Some("page"), || (false, 7)), Ok(7));
    assert_eq!((&s.told()["state"], s.told().get("held")), (&json!("running"), None));
    *s.fake.others.lock().unwrap() = 1; // who takes it reads it
    s.take(&away, Some("agent")).unwrap();
    let held = s.told();
    assert_eq!((&held["state"], &held["code"], &held["held"]["by"]), (&json!("paused"), &json!("taken"), &json!("agent")), "at once");
    s.fake.frame(98e6);
    s.until("the device is let go", |_| s.runner.readers("a") == 0);
    // its process starts again, twice as long as it takes to be gone: it stays theirs
    *s.fake.view.lock().unwrap() = None;
    std::thread::sleep(ms(80));
    *s.fake.view.lock().unwrap() = running(2);
    std::thread::sleep(ms(80));
    s.save(); // nothing changed
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (1, &json!("paused")));
    // whoever has it tunes on without asking again, and stays who they are
    s.take(&json!({ "freq": 99_000_000 }), None).unwrap();
    assert_eq!(s.told()["held"]["by"], "agent");
    assert!(s.runner.give("a"));
    s.until("given back, it tunes once", |t| s.fake.tunes() == 2 && t.get("held").is_none());
    s.fake.frame(BAND.0);
    s.is("running");
    assert_eq!((s.runner.give("a"), s.runner.give("b")), (false, false), "nobody has it");
    std::thread::sleep(ms(100));
    assert_eq!(s.fake.tunes(), 2);
    // a radio without a job is anybody's
    assert_eq!(s.runner.tuned("b", &away, true, None, || (true, 1)), Ok(1));
}

#[test]
fn whoever_reads_a_taken_radio_without_a_stream_is_there() {
    let s = Stage::runs();
    s.take(&json!({ "freq": 98e6 }), Some("agent")).unwrap();
    for _ in 0..12 {
        s.runner.read("a"); // a spectrum now and then: three times as long as it takes to be gone
        std::thread::sleep(ms(20));
    }
    assert_eq!((s.told()["state"].clone(), s.fake.tunes()), (json!("paused"), 1));
    s.runner.read("nobody");
    s.until("they are gone", |_| s.fake.tunes() == 2);
}

#[test]
fn a_radio_that_was_taken_goes_back_when_they_are_gone_or_had_it_long_enough() {
    let s = Stage::runs();
    *s.fake.others.lock().unwrap() = 1;
    s.take(&json!({ "freq": 98e6 }), Some("remote")).unwrap();
    std::thread::sleep(ms(200));
    assert_eq!(s.told()["state"], "paused", "they read it");
    *s.fake.others.lock().unwrap() = 0;
    s.until("they are gone", |_| s.fake.tunes() == 2);
    // a page left open does not keep it for ever
    let mut s = Stage::new();
    s.runner = Runner::new(s.fake.clone(), Times { hold: ms(150), ..QUICK });
    *s.fake.others.lock().unwrap() = 1;
    s.start();
    s.until("tuned", |_| s.fake.tunes() == 1);
    s.take(&json!({ "freq": 98e6 }), Some("page")).unwrap();
    s.until("long enough", |_| s.fake.tunes() == 2);
    // one that is elsewhere or waits can be taken too, one that was refused has nothing to give
    let s = Stage::new();
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Refused("no".into()));
    s.save();
    s.is("failed");
    s.take(&json!({ "freq": 98e6 }), Some("page")).unwrap();
    assert_eq!(s.told()["state"], "failed");
}

#[test]
fn a_job_and_a_person_never_tune_at_once_and_one_slow_radio_holds_up_nobody() {
    let s = Stage::new();
    let (inside, free) = (Arc::new(std::sync::Barrier::new(2)), Arc::new(std::sync::Barrier::new(2)));
    let (i, f) = (inside.clone(), free.clone());
    *s.fake.answer.lock().unwrap() = Box::new(move || { i.wait(); f.wait(); Tuned::Band(BAND.0, BAND.1, Value::Null) });
    s.start();
    inside.wait(); // the job is in the middle of its tuning
    let began = Instant::now();
    assert_eq!(s.told()["state"], "starting");
    let mut without = s.radio.clone();
    without.job = None;
    s.runner.apply(&[without], None); // removed meanwhile: nobody waits for its end
    assert!(s.runner.told("a").is_none() && began.elapsed() < ms(2000));
    s.save(); // and given another: that one tunes only when the first is through
    std::thread::sleep(ms(100));
    assert_eq!(s.fake.tunes(), 1);
    *s.fake.others.lock().unwrap() = 1;
    free.wait();
    let end = Instant::now() + ms(5000);
    while s.told()["code"] != "in-use" { assert!(Instant::now() < end, "{}", s.told()); std::thread::sleep(ms(2)); }

    // a tuning that asks while the job tunes comes after it, and is judged by the band the job is on then
    let s = Arc::new(Stage::new());
    let (inside, free) = (Arc::new(std::sync::Barrier::new(2)), Arc::new(std::sync::Barrier::new(2)));
    let (i, f) = (inside.clone(), free.clone());
    *s.fake.answer.lock().unwrap() = Box::new(move || { i.wait(); f.wait(); Tuned::Band(BAND.0, BAND.1, Value::Null) });
    s.start();
    inside.wait();
    let asks = { let s = s.clone(); std::thread::spawn(move || s.take(&json!({ "freq": 98e6 }), None)) };
    std::thread::sleep(ms(50));
    assert!(!asks.is_finished());
    free.wait();
    assert_eq!(asks.join().unwrap(), Err("watch".into()));
}

#[test]
fn a_job_that_was_just_saved_has_its_own_empty_results_at_once() {
    let mut s = Stage::runs();
    s.radio.job = Some(job(json!({ "kind": "decode", "tuning": { "freq": 434_000_000, "rate": 2_000_000 } })));
    *s.fake.others.lock().unwrap() = 1; // it waits: nothing but the save itself can have made them
    s.save();
    let kept = s.runner.readings("a", 9).expect("a decode job keeps readings from the moment it is saved");
    assert_eq!((&kept["readings"], s.told().get("last")), (&json!([]), None));
}

#[test]
fn another_device_is_another_radio_and_a_public_answer_names_no_file() {
    let mut s = Stage::runs();
    s.radio.device.insert("serial".into(), "2".into());
    s.save();
    assert!(s.told().get("last").is_none(), "what the last device heard is not its");
    let mut dead = running(1).unwrap();
    (dead.process, dead.error, dead.way) = (Process::Failed, Some("/home/somebody/driver.rhai: line 3".into()), None);
    *s.fake.view.lock().unwrap() = Some(dead);
    s.is("failed");
    assert_eq!((&s.told()["why"], &s.shown()["why"]), (&json!("/home/somebody/driver.rhai: line 3"), &json!("its radio's process failed")));
}

#[test]
fn a_new_driver_is_the_one_asked_while_the_job_goes_on() {
    let mut s = Stage::runs();
    s.radio.driver = "other".into();
    s.save();
    s.fake.frame(BAND.0);
    std::thread::sleep(ms(30));
    assert_eq!((s.fake.tunes(), &s.told()["state"]), (1, &json!("running")), "nothing of the job changed");
    *s.fake.view.lock().unwrap() = running(2); // the supervisor starts it anew for its driver
    s.is("failed");
    assert_eq!(*s.fake.asked.lock().unwrap(), ["sim", "other"]);
}

#[test]
fn it_starts_again_with_its_radios_process() {
    let s = Stage::new();
    *s.fake.view.lock().unwrap() = None;
    *s.fake.others.lock().unwrap() = 1; // a page that is open asks for the radio before the job does
    s.save();
    s.until("no process yet", |t| t["why"] == "its radio is starting" && t["state"] == "starting");
    let mut dead = running(1).unwrap();
    (dead.process, dead.error, dead.way) = (Process::Failed, Some("the worker ended".into()), None);
    *s.fake.view.lock().unwrap() = Some(dead);
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("process-failed"), &json!("the worker ended")));
    *s.fake.view.lock().unwrap() = running(1);
    s.fake.frame(BAND.0);
    s.is("running");
    assert_eq!(s.fake.tunes(), 1);
    // another process between two looks, and one after somebody had tuned elsewhere
    for n in [2, 3] {
        *s.fake.view.lock().unwrap() = running(n);
        s.until("tuned anew", |_| s.fake.tunes() == usize::from(n));
        s.fake.frame(BAND.0);
        s.is("running");
        s.fake.frame(98e6);
        s.is("elsewhere");
    }
}

#[test]
fn a_radio_that_gives_nothing_is_said_and_heard_when_it_is_back() {
    let s = Stage::runs();
    assert_eq!((s.runner.readers("a"), s.runner.readers("b")), (1, 0));
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("silent"), &json!("its radio sends nothing")));
    assert!(s.fake.reads(), "it goes on asking");
    s.fake.frame(BAND.0);
    assert!(s.is("running").get("why").is_none());
    s.fake.send(json!({ "freq": "no number" }));
    let failed = s.is("failed");
    assert!(failed["code"] == "unreadable" && failed["why"].as_str().unwrap().starts_with("the radio sent a frame nobody can read"), "{failed}");
    // its stream ends, and another one is asked for
    s.fake.say.lock().unwrap().send(None).unwrap();
    std::thread::sleep(ms(30));
    s.fake.frame(BAND.0);
    s.is("running");
    assert_eq!(s.fake.tunes(), 1, "it was never tuned again");

    // after its tuning only another band comes: somebody was faster
    let s = Stage::new();
    s.save();
    s.until("tuned", |_| s.fake.tunes() == 1);
    s.fake.frame(98e6);
    s.is("elsewhere");
    // there is no room for one more reader
    let s = Stage::new();
    *s.fake.hub.lock().unwrap() = None;
    s.save();
    assert_eq!(s.is("failed")["why"], "its radio sends nothing");
}

#[test]
fn a_tuning_the_radio_or_its_driver_refuses_is_not_asked_again() {
    let s = Stage::new();
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Refused("freq must be within 1..2 Hz".into()));
    s.save();
    let failed = s.is("failed");
    assert_eq!((&failed["code"], &failed["why"]), (&json!("tuning-refused"), &json!("freq must be within 1..2 Hz")));
    std::thread::sleep(ms(50));
    assert_eq!((s.fake.tunes(), s.fake.reads()), (1, false));
    // one that does not answer is asked again, and so is one that is asked too often
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Again("its radio does not answer".into()));
    s.start();
    s.until("asked again", |t| s.fake.tunes() > 3 && t["code"] == "no-answer");
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Band(BAND.0, BAND.1, Value::Null));
    s.fake.frame(BAND.0);
    s.is("running");

    // the driver changed since the job was saved: its switch powers the antenna now
    let mut s = Stage::new();
    s.radio.job.as_mut().unwrap().tuning.insert("switches".into(), json!({ "biastee": true }));
    s.start();
    assert_eq!(s.is("failed")["code"], "not-allowed");
    assert_eq!(s.is("failed")["why"], "Bias tee: no job switches this on, it can damage what is connected");
    *s.fake.record.lock().unwrap() = Err("the driver of Attic is not readable: gone".into());
    s.start();
    s.until("nobody can say which switch is guarded", |t| t["code"] == "no-driver" && t["why"] == "the driver of Attic is not readable: gone");
    assert_eq!((s.fake.tunes(), s.fake.reads()), (0, false));
    let shown = s.shown();
    assert_eq!(shown["why"], "its driver is not readable", "the rest is the operator's to read");
    assert!(!shown.to_string().contains("the worker's secret"));
}

#[test]
fn another_job_forgets_what_the_last_one_received_and_a_frame_may_hold_no_signal() {
    let mut s = Stage::runs();
    s.radio.job.as_mut().unwrap().tuning.insert("rate".into(), json!(4_000_000));
    s.save();
    s.until("forgotten", |t| t.get("last").is_none());
    let f = Frame::read(b"data: {\"t\":1.5,\"freq\":2,\"rate\":3,\"floor\":null,\"peaks\":[],\"db\":[-1,-2]}\n\n").unwrap();
    let mut kept = (KINDS[0].keeper)(s.radio.job.as_ref().unwrap());
    assert_eq!(kept.last(0.0), None);
    kept.take(f);
    assert_eq!(kept.last(0.0).unwrap(), json!({ "hz": [1, 4], "row": [-1, -2], "at": 1.5, "floor_dbfs": null, "strongest": null }));
}


#[test]
fn a_decode_job_names_what_it_cannot_hear_or_keep_before_it_is_saved() {
    let whole = json!({ "kind": "decode", "tuning": { "freq": 433_920_000, "rate": 2_000_000 }, "protocols": ["nexus-th", "ev1527"], "keep": { "readings": READINGS_MAX, "age_s": AGE_MAX_S } });
    assert_eq!((job(whole.clone()).check(), json!(job(whole.clone()))), (Ok(()), whole.clone()));
    let with = |change: Value| { let mut j = whole.clone(); j.as_object_mut().unwrap().extend(change.as_object().unwrap().clone()); job(j).check().map_err(|no| no.why) };
    for fine in [json!({ "protocols": ["ev1527"], "keep": {} }), json!({ "keep": { "readings": 1 } }), json!({ "keep": { "age_s": 1 } }), json!({ "tuning": { "freq": 1_090_000_000, "rate": 2_000_000 }, "protocols": ["mode-s"] })] {
        assert_eq!(with(fine.clone()), Ok(()), "{fine}");
    }
    let rate = "a job of the kind decode needs tuning.rate, the width of its band, from 300000 to 10000000 Hz";
    let list = "protocols takes a list of protocol ids; left out, every one that sends in the band is kept";
    for (change, why) in [
        (json!({ "tuning": { "rate": 2_000_000 } }), "a job of the kind decode needs tuning.freq, the middle of its band in whole Hz"),
        (json!({ "tuning": { "freq": 433_920_000 } }), rate),
        (json!({ "tuning": { "freq": 433_920_000, "rate": 20_000_000 } }), rate),
        (json!({ "tuning": { "freq": 433_920_000, "rate": 2_000_000, "tx": true } }), "the tuning of a job of the kind decode takes no tx"),
        (json!({ "keys": true }), "a job of the kind decode has no keys"),
        (json!({ "protocols": "nexus-th" }), list),
        (json!({ "protocols": [] }), list),
        (json!({ "protocols": ["nexus-th", 5] }), list),
        (json!({ "protocols": ["nexus-th", "keeloq"] }), "no protocol keeloq is known here; GET /api/protocols names them all"),
        (json!({ "protocols": ["mode-s"] }), "mode-s sends at 1090 MHz, outside this band"),
        // its carrier is in the band, and still nothing would be read
        (json!({ "tuning": { "freq": 1_090_500_000, "rate": 2_000_000 }, "protocols": ["mode-s"] }), "what sends at 1090 MHz cannot be read from this middle: tune between 1090 and 1090 MHz"),
        (json!({ "tuning": { "freq": 434_850_000, "rate": 2_000_000 } }), "what sends at 433.92 MHz cannot be read from this middle: tune between 433.07 and 434.77 MHz"),
        (json!({ "tuning": { "freq": 1_090_000_000, "rate": 1_000_000 }, "protocols": ["mode-s"] }), "what sends at 1090 MHz cannot be read at this rate: choose one from 2000000 to 10000000 Hz"),
        (json!({ "keep": 5 }), "keep takes readings and age_s"),
        (json!({ "keep": { "bytes": 5 } }), "keep has no bytes; it takes readings and age_s"),
        (json!({ "keep": { "readings": 0 } }), "keep.readings takes a whole number from 1 to 4000"),
        (json!({ "keep": { "readings": READINGS_MAX + 1 } }), "keep.readings takes a whole number from 1 to 4000"),
        (json!({ "keep": { "age_s": 0.5 } }), "keep.age_s takes a whole number from 1 to 604800"),
        (json!({ "keep": { "age_s": AGE_MAX_S + 1 } }), "keep.age_s takes a whole number from 1 to 604800"),
    ] {
        assert_eq!(with(change).unwrap_err(), why);
    }
    let no = job(json!({ "kind": "decode", "tuning": { "freq": 100_000_000, "rate": 2_000_000 } })).check().unwrap_err().why;
    assert_eq!(no, "no protocol known here sends in this band; they send at 433.92, 1090 MHz");
    let near = job(json!({ "kind": "decode", "tuning": { "freq": 1_090_500_000, "rate": 2_000_000 } })).check().unwrap_err().why;
    assert_eq!(near, "what sends at 1090 MHz cannot be read from this middle: tune between 1090 and 1090 MHz");
}

/// drivers/flipper.json names no gains and no switches: a job reads that as none, and names a switch as unknown.
#[test]
fn a_record_without_gains_or_switches_has_none() {
    let record: Value = serde_json::from_str(include_str!("../../../drivers/flipper.json")).unwrap();
    assert!(record["gains"].is_null() && record["switches"].is_null());
    let watch = |tuning: Value| waveglass::jobs::guard(&job(json!({ "kind": "watch", "tuning": tuning })), &record);
    assert_eq!(watch(json!({ "freq": 433_920_000, "gains": { "lna": 16 } })), Ok(()), "a gain is the radio's own to refuse");
    let no = watch(json!({ "freq": 433_920_000, "switches": { "biastee": true } })).unwrap_err();
    assert!(no.why.contains("biastee"), "{no}");
}

/// The server judges a band by the records alone; the radio's decoder is the one that hears it.
#[test]
fn a_band_is_taken_exactly_when_the_decoder_receives_it() {
    use waveglass_dsp::devices::Devices;
    let all: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).unwrap();
    let records = all["protocols"].as_array().unwrap();
    let mut heard = 0;
    for rate in [250_000, 299_999, 300_000, 1_000_000, 1_999_999, 2_000_000, 2_400_000, 10_000_000, 10_000_001] {
        for freq in (-8..=8).flat_map(|n| [433_920_000 + n * 312_500, 1_090_000_000 + n * 1_250_000, 98_000_000 + n]) {
            let there = Devices::receives(records, rate, freq as f64) && Devices::new(rate, records.clone()).is_some();
            assert_eq!(receives(freq as u64, u64::from(rate)), there, "{freq} Hz, {rate} wide");
            heard += u32::from(there);
        }
    }
    assert!((20..200).contains(&heard), "both are among them: {heard}");
}

#[test]
fn a_reading_is_kept_once_and_a_radio_that_began_anew_gives_new_devices() {
    let mut kept = keeper(json!({}));
    assert_eq!(kept.last(0.0), None);
    let told = |kept: &dyn Keep| { let all = kept.all(200.0, usize::MAX).unwrap(); json!([all["readings"].as_array().unwrap().iter().map(|r| json!([r["at"], r["device"], r["values"]["t"]])).collect::<Vec<_>>(), all["devices"].as_array().unwrap().len()]) };
    let t = |n: i32| json!({ "t": n });
    // what the radio heard before the job is not the job's
    kept.take(heard(100.0, vec![device(1, 90.0, &[(90.0, t(1)), (95.0, t(2))])]));
    assert_eq!((told(&*kept), kept.last(100.0).unwrap()), (json!([[], 0]), json!({ "at": 100.0, "devices": 0, "readings": 0, "newest": null })));
    // the same table comes with every frame
    for _ in 0..3 {
        kept.take(heard(103.0, vec![device(2, 101.0, &[(101.0, t(5))]), device(1, 90.0, &[(90.0, t(1)), (95.0, t(2)), (102.0, t(3))])]));
        assert_eq!(told(&*kept), json!([[[102.0, 2, 3], [101.0, 1, 5]], 2]));
    }
    // an aircraft goes on filling the reading it has
    kept.take(heard(103.1, vec![device(1, 90.0, &[(102.0, t(4))]), device(2, 101.0, &[(101.0, t(5))])]));
    assert_eq!(told(&*kept), json!([[[102.0, 2, 4], [101.0, 1, 5]], 2]));
    // the radio started again: its numbers begin at 1 with another beginning, and one it did not hear yet is not lost
    kept.take(heard(110.0, vec![]));
    kept.take(heard(111.0, vec![device(1, 110.5, &[(110.5, t(6))])]));
    assert_eq!(told(&*kept), json!([[[110.5, 3, 6], [102.0, 2, 4], [101.0, 1, 5]], 3]));
    // a frame without a table, as of a radio that has just begun
    kept.take(Frame { t: 112.0, freq: BAND.0, rate: BAND.1, ..Frame::default() });
    assert_eq!((&kept.last(112.0).unwrap()["at"], &kept.last(112.0).unwrap()["newest"]["protocol"]), (&json!(112.0), &json!("nexus-th")));
    // the newest of them, and how many are left out
    let two = kept.all(200.0, 2).unwrap();
    assert_eq!((two["readings"].as_array().unwrap().len(), &two["more"], two["devices"].as_array().unwrap().len(), &two["keep"]), (2, &json!(1), 2, &json!({ "readings": READINGS, "age_s": AGE_S })));
}

#[test]
fn only_its_band_and_its_protocols_are_kept_and_what_is_dropped_never_returns() {
    let mut other = device(2, 5.0, &[(5.0, json!({}))]);
    other["protocol"] = json!("ev1527");
    let mut far = device(3, 5.0, &[(5.0, json!({}))]);
    far["hz"] = json!(1_090_000_000.0); // heard by this radio on another band
    let mine = device(1, 5.0, &[(5.0, json!({})), (6.0, json!({}))]);
    let count = |more: Value| { let mut kept = keeper(more); kept.take(heard(0.0, vec![])); kept.take(heard(7.0, vec![mine.clone(), other.clone(), far.clone()])); kept.last(7.0).unwrap()["readings"].clone() };
    assert_eq!((count(json!({})), count(json!({ "protocols": ["nexus-th"] })), count(json!({ "protocols": ["ht12e"] }))), (json!(3), json!(2), json!(0)));

    let mut kept = keeper(json!({ "keep": { "readings": 2, "age_s": 10 } }));
    kept.take(heard(0.0, vec![]));
    let table = |t: f64| heard(t, vec![device(1, 1.0, &[(1.0, json!({})), (2.0, json!({})), (3.0, json!({}))]), device(2, 4.0, &[(4.0, json!({}))])]);
    let times = |kept: &dyn Keep, now: f64| kept.all(now, usize::MAX).unwrap()["readings"].as_array().unwrap().iter().map(|r| (r["at"].as_f64().unwrap(), r["device"].as_u64().unwrap())).collect::<Vec<_>>();
    for _ in 0..3 {
        kept.take(table(5.0));
        assert_eq!(times(&*kept, 5.0), [(4.0, 2), (3.0, 1)]);
    }
    // the age counts when it is read too, with no frame since: a job that is elsewhere keeps nothing for longer
    assert_eq!((times(&*kept, 13.5), times(&*kept, 15.0), kept.last(15.0).unwrap()["newest"].clone()), (vec![(4.0, 2)], vec![], Value::Null));
    kept.take(table(15.0));
    assert_eq!(times(&*kept, 5.0), []);
    kept.take(heard(16.0, vec![device(2, 4.0, &[(4.0, json!({})), (15.5, json!({}))])]));
    assert_eq!(times(&*kept, 16.0), [(15.5, 2)], "known by its number, though nothing of it was kept");
    // and one the radio knows no more is forgotten with its last reading
    kept.take(heard(30.0, vec![]));
    kept.take(heard(31.0, vec![device(2, 4.0, &[(30.5, json!({}))])]));
    assert_eq!(times(&*kept, 31.0), [(30.5, 3)]);
}

#[test]
fn a_burst_nobody_read_is_never_kept_as_a_device_whatever_it_looks_like() {
    let mut kept = keeper(json!({}));
    let table = |t: f64, looks: Value| -> Frame {
        let unread = json!([{ "burst": 1, "at": t, "hz": 433_920_000.0, "count": 9, "pulses": 36, "on_us": [500], "off_us": [1000, 2000], "keying": "distance", "looks_like": looks }]);
        let unsure = json!([{ "at": t, "hz": 433_920_000.0, "protocols": ["nexus-th", "rubicson"] }]);
        serde_json::from_value(json!({ "t": t, "freq": BAND.0, "rate": BAND.1, "devices": { "schema": "waveglass-devices/1", "bursts": 9, "read": 0, "devices": [], "unsure": unsure, "unread": unread } })).unwrap()
    };
    kept.take(table(5.0, json!([])));
    kept.take(table(6.0, json!([{ "protocol": "nexus-th", "score": 0.99 }])));
    let all = kept.all(6.0, usize::MAX).unwrap();
    assert_eq!((&all["devices"], &all["readings"], &kept.last(6.0).unwrap()["devices"]), (&json!([]), &json!([]), &json!(0)));
}

#[test]
fn a_decode_job_is_what_its_example_says_and_a_stopped_one_keeps_what_it_heard() {
    let file: Value = serde_json::from_str(include_str!("../../../test/job-states.json")).unwrap();
    let example = &file["decode"];
    let mut s = Stage::new();
    *s.fake.answer.lock().unwrap() = Box::new(|| Tuned::Band(434e6, 2e6, Value::Null));
    let given: serde_json::Map<String, Value> = ["kind", "tuning", "keep"].iter().map(|k| ((*k).to_owned(), example["running"][*k].clone())).collect();
    s.radio.job = Some(job(Value::Object(given)));
    s.save();
    // the example's times, as of now: what is older than the job keeps is not said
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as f64;
    let ago = |v: &Value| now - (1_766_700_000.0 - v.as_f64().unwrap());
    let list = |of: &str| example["readings"][of].as_array().unwrap().clone();
    let table: Vec<Value> = list("devices").into_iter().map(|mut d| {
        let its = list("readings").into_iter().rev().filter(|r| r["device"] == d["device"]);
        d["trend"] = its.map(|r| json!({ "at": ago(&r["at"]), "values": r["values"] })).collect();
        (d["first"], d["last"]) = (json!(ago(&d["first"])), json!(ago(&d["last"])));
        d
    }).collect();
    let frame = |t: f64, devices: Vec<Value>| json!({ "t": t, "freq": 434e6, "rate": 2e6, "devices": { "devices": devices } });
    s.fake.send(frame(now - 100.0, vec![]));
    s.fake.send(frame(now + 0.5, table));
    s.until("both frames", |t| t["last"]["devices"] == 2);
    fn back(v: &mut Value, by: f64) {
        match v {
            Value::Number(n) if n.as_f64().unwrap() > 1.6e9 => *v = json!(n.as_f64().unwrap() + by),
            Value::Array(all) => all.iter_mut().for_each(|v| back(v, by)),
            Value::Object(all) => all.values_mut().for_each(|v| back(v, by)),
            _ => {}
        }
    }
    let by = 1_766_700_000.0 - now;
    let mut shown = s.shown();
    back(&mut shown["last"], by);
    let mut all = s.runner.readings("a", usize::MAX).unwrap();
    back(&mut all, by);
    // a whole number and its float are one in JSON
    let plain = |v: &Value| serde_json::from_str::<Value>(&v.to_string().replace(".0,", ",").replace(".0}", "}")).unwrap();
    assert_eq!((plain(&shown), plain(&all)), (plain(&example["running"]), plain(&example["readings"])));

    s.radio.job.as_mut().unwrap().on = Some(false);
    s.save();
    assert_eq!((s.told()["state"].clone(), s.runner.readings("a", 1).unwrap()["more"].clone()), (json!("off"), json!(2)));
    // another bound is another job, and it begins with nothing; a watch keeps no list, and no radio keeps none
    s.radio.job.as_mut().unwrap().more.insert("keep".into(), json!({ "readings": 9 }));
    s.save();
    s.until("forgotten", |t| t.get("last").is_none());
    assert!(Stage::runs().runner.readings("a", 9).is_none() && s.runner.readings("b", 9).is_none());
}

/// Why the example is tuned to 434 MHz. When the decoder hears a device at the very middle too, this turns round, and
/// the sentence about it leaves docs/guides/jobs.md, README.md and server/openapi.json.
#[test]
fn a_device_at_the_very_middle_of_the_band_is_not_heard_yet() {
    use spectrum_core::block::{Block, Format};
    use waveglass_dsp::{devices::Devices, sim::Sim, C32};
    let read = |text: &str| serde_json::from_str::<Value>(text).unwrap();
    let (stations, protocols) = (read(include_str!("../../../sim/stations.json")), read(include_str!("../../../server/protocols.json")));
    let heard = |freq: i64| {
        let mut air = Sim::new(&stations, &protocols, 7).unwrap();
        air.tune(freq, 2_000_000);
        let mut d = Devices::new(2_000_000, protocols["protocols"].as_array().unwrap().clone()).unwrap();
        let mut iq = vec![C32::new(0.0, 0.0); 100_000];
        for n in 1..=130_u64 { // 6.5 s: the thermometer sends every 5
            air.read(&mut iq);
            d.process(&Block { source: 0, epoch: 0, first: (n - 1) * 100_000, count: 100_000, rate: 2_000_000, centre: freq, format: Format::F32 }, &iq, n as f64 / 20.0);
        }
        d.report()["devices"].as_array().unwrap().iter().any(|d| d["protocol"] == "nexus-th")
    };
    assert_eq!((heard(434_000_000), heard(433_920_000)), (true, false));
}
