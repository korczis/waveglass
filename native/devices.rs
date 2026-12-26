//! The devices heard in a band: algoglyph's burst receiver finds what is keyed on and off anywhere
//! in it, the protocol records (`protocols/*.rhai`, ADR 0009) read it, and one table keeps who sent
//! what. Where a record's radio is Mode S, algoglyph's receiver of aircraft reads the band instead,
//! into the same table. The server and the page run this same code.
//!
//! A device's own number never leaves this module: a reading carries the place the device took in
//! this table, which says nothing about it to anyone else.
use algoglyph_kernels::dsp::burst::BurstReceiver;
use algoglyph_kernels::dsp::mode_s::{Frame, ModeSReceiver};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Map, Value};
use spectrum_core::block::{Block, Join, Joint};

#[path = "rhai/protocol/mod.rs"]
#[allow(dead_code)] // the encoder is the simulator's
pub mod protocol;

/// The most devices kept: past it the one unheard for longest gives up its place.
pub const KEPT: usize = 64;
/// The most readings of one device kept, for its trend.
pub const TREND: usize = 32;
/// A repeat of the same reading within this many seconds is the same transmission.
const SAME_S: f64 = 1.0;
/// Unheard for this long, a device that says a part at a time starts over: its old parts are no news.
const STALE_S: f64 = 60.0;
/// The same for one of `device` records, whose messages come minutes apart.
const STALE_MESSAGES_S: f64 = 900.0;
/// The most bursts kept that could not be given to one device.
const UNSURE: usize = 8;
/// Two senders without a number are told apart by their carrier, when it differs by this many hertz.
const APART_HZ: f64 = 5_000.0;
/// How long a frame waits for its next copy, in seconds: some devices pause between the rows of one message.
const AGAIN_S: f64 = 2.0;
/// The field that says which of a household's sensors it is: two with one number are two devices.
const CHANNEL: &str = "channel";
/// The field that names a device, and is never given out.
const ID: &str = "id";

struct Device {
    /// Its name here: a number given in the order devices were first heard.
    number: u64,
    /// The device its records name, or its one record.
    name: String,
    /// The record that read it first.
    protocol: String,
    id: Value,
    channel: Value,
    /// What proved its last reading: a sum in the frame (passed), or equal rows alone (absent).
    integrity: Value,
    values: Map<String, Value>,
    hz: f64,
    level_db: f32,
    /// None where the receiver knows no noise to compare with.
    snr_db: Option<f32>,
    first: f64,
    last: f64,
    readings: u64,
    trend: Vec<(f64, Map<String, Value>)>,
}

/// A reading, before the table has it.
struct Heard {
    reading: Value,
    at: f64,
    hz: f64,
    level_db: f32,
    snr_db: Option<f32>,
    /// It says a part of what the device says, so it adds to what is known.
    part: bool,
}

/// What a reading is a reading of: the device its record names, or the record itself.
fn name(reading: &Value) -> Option<&str> {
    reading["device"].as_str().or_else(|| reading["protocol"].as_str())
}

/// A burst more than one record reads with the same strength of proof, or that contradicts what is known.
/// It says which records and never what they read: neither reading is believed.
struct Unsure {
    at: f64,
    hz: f64,
    snr_db: f32,
    protocols: Vec<Value>,
}

/// A frame that lacks only equal rows to be a reading: how many of them were heard.
struct Waiting {
    at: f64,
    protocol: Value,
    raw: Value,
    count: u64,
}

/// What listens in a band: the aircraft where a record of theirs has its frequency there, and the
/// bursts everywhere but where nothing else is.
struct Ears {
    centre: f64,
    bursts: Option<BurstReceiver>,
    aircraft: Option<(ModeSReceiver, String, f64)>,
}

/// What a squitter says, under the names of server/kinds.json; empty for one that says nothing here.
fn said(f: &Frame) -> Map<String, Value> {
    let m = &f.message;
    let mut out = Map::new();
    let mut put = |k: &str, v: Option<f64>, digits: i32| {
        if let Some(v) = v {
            let p = 10f64.powi(digits);
            let v = (v * p).round() / p;
            out.insert(k.to_owned(), if digits == 0 { json!(v as i64) } else { json!(v) });
        }
    };
    put("altitude", m.altitude.map(|a| a.feet), 0);
    put("speed", m.velocity.and_then(|v| v.speed_kt), 0);
    put("track", m.velocity.and_then(|v| v.track_deg), 0);
    put("climb", m.velocity.and_then(|v| v.vertical_fpm), 0);
    put("latitude", f.position.map(|p| p.0), 4);
    put("longitude", f.position.map(|p| p.1), 4);
    let callsign = m.callsign.map(|c| String::from_utf8_lossy(&c).trim().to_owned()).filter(|c| !c.is_empty());
    if let Some(c) = callsign {
        out.insert("callsign".to_owned(), json!(c));
    }
    out
}

/// The receiver and its table. `at` is always the caller's clock, in seconds.
pub struct Devices {
    ears: Option<Ears>,
    rate: u32,
    records: Vec<Value>,
    table: Vec<Device>,
    named: u64,
    bursts: u64,
    read: u64,
    /// Bursts that were nearly a reading: too few equal rows, or a sum that does not hold.
    partial: u64,
    ambiguous: u64,
    unsure: Vec<Unsure>,
    waiting: Vec<Waiting>,
    joint: Joint,
    /// Breaks in the stream while the radio stood still, and the samples known to be missing.
    gaps: u64,
    missing: u64,
    /// Samples received since the last break, and when the first of them came: a burst's own time is
    /// counted from there.
    taken: u64,
    began: f64,
}

/// Above this rate the receiver costs more than half a core.
const RATE_MAX: u32 = 10_000_000;

impl Devices {
    /// Whether a device of some record would be heard in this band.
    pub fn receives(records: &[Value], rate: u32, freq: f64) -> bool {
        let held = |r: &Value| r["radio"]["mhz"].as_f64().is_some_and(|mhz| (mhz * 1e6 - freq).abs() < f64::from(rate) / 2.0);
        rate <= RATE_MAX && records.iter().any(held)
    }

    /// None for a rate the receiver does not take.
    pub fn new(rate: u32, records: Vec<Value>) -> Option<Self> {
        BurstReceiver::new(rate)?;
        Some(Self { ears: None, rate, records, table: Vec::new(), named: 0, bursts: 0, read: 0, partial: 0, ambiguous: 0, unsure: Vec::new(), waiting: Vec::new(), joint: Joint::default(), gaps: 0, missing: 0, taken: 0, began: 0.0 })
    }

    /// The receivers of the band around `centre`, by the records whose frequency it holds.
    fn listen(&self, centre: f64) -> Ears {
        let held = |kind: &str| {
            self.records.iter().find(|r| r["radio"]["kind"] == kind && (r["radio"]["mhz"].as_f64().unwrap_or(0.0) * 1e6 - centre).abs() < f64::from(self.rate) / 2.0)
        };
        let aircraft = held("mode-s").and_then(|r| {
            let hz = r["radio"]["mhz"].as_f64()? * 1e6;
            Some((ModeSReceiver::new(self.rate, hz - centre)?, r["id"].as_str()?.to_owned(), hz))
        });
        let bursts = if aircraft.is_none() || held("ook").is_some() { BurstReceiver::new(self.rate) } else { None };
        Ears { centre, bursts, aircraft }
    }

    /// The samples of `block`, the last of which came at `now`; how many readings they gave. Over a
    /// gap or a retune the devices are kept, and a burst begun before ends there: with what came after,
    /// its pulses would be shorter than they were sent. Samples of another rate, or from before, are refused.
    pub fn process(&mut self, block: &Block, iq: &[C32], now: f64) -> usize {
        if block.rate != self.rate || block.count as usize != iq.len() {
            return 0;
        }
        let join = self.joint.take(block);
        if matches!(join, Join::Behind(_)) {
            return 0;
        }
        let mut heard = Vec::new();
        if join != Join::Next {
            if let Some(mut ears) = self.ears.take() {
                // what was sent before the break is over: silence brings it out
                let silence = vec![C32::default(); ears.bursts.as_ref().map_or(0, BurstReceiver::latency)];
                self.hear(&mut ears, &silence, &mut heard);
            }
            self.taken = 0;
        }
        self.gaps += u64::from(matches!(join, Join::Gap(_) | Join::Restarted));
        self.missing += join.missing();
        self.taken += iq.len() as u64;
        self.began = now - self.taken as f64 / f64::from(self.rate);
        let mut ears = self.ears.take().unwrap_or_else(|| self.listen(block.centre as f64));
        self.hear(&mut ears, iq, &mut heard);
        self.ears = Some(ears);
        let n = heard.into_iter().filter(|h| self.keep(h)).count();
        self.read += n as u64;
        n
    }

    /// The readings of the next samples of one unbroken stream.
    fn hear(&mut self, ears: &mut Ears, iq: &[C32], heard: &mut Vec<Heard>) {
        for b in ears.bursts.as_mut().map(|r| r.process(iq)).unwrap_or_default() {
            self.bursts += 1;
            let hz = ears.centre + b.hz;
            let burst = json!({ "hz": hz, "runs": b.runs });
            // a burst too long for the decoder is nobody's
            let said = protocol::examine(&self.records, &burst).unwrap_or_default();
            let at = self.began + b.at;
            let valid = || said["candidates"].as_array().into_iter().flatten().filter(|c| c["status"] == "valid");
            match said["status"].as_str() {
                Some("valid") if !self.contradicts(&said["reading"], valid()) => {
                    for reading in said["readings"].as_array().into_iter().flatten() {
                        heard.push(Heard { reading: reading.clone(), at, hz, level_db: b.level_db, snr_db: Some(b.snr_db), part: reading["device"].is_string() });
                    }
                }
                Some("valid" | "ambiguous") => {
                    self.ambiguous += 1;
                    if self.unsure.len() == UNSURE {
                        self.unsure.remove(0);
                    }
                    self.unsure.push(Unsure { at, hz, snr_db: b.snr_db, protocols: valid().map(|c| c["protocol"].clone()).collect() });
                }
                Some("partial") => match self.again(&said, at) {
                    Some(reading) => heard.push(Heard { reading, at, hz, level_db: b.level_db, snr_db: Some(b.snr_db), part: false }),
                    None => self.partial += 1,
                },
                _ => {}
            }
        }
        if let Some((receiver, protocol, hz)) = ears.aircraft.as_mut() {
            for f in receiver.process(iq) {
                self.bursts += 1;
                let mut values = said(f);
                if values.is_empty() {
                    continue;
                }
                values.insert(ID.to_owned(), json!(f.message.icao));
                let reading = json!({ "protocol": protocol, "values": values, "integrity": "passed" }); // the parity of Mode S
                heard.push(Heard { reading, at: self.began + f.at, hz: *hz, level_db: f.level_db, snr_db: None, part: true });
            }
        }
    }

    /// The reading of a frame whose equal rows came in more than one burst: only when a single record is
    /// near one, since between two there is nothing more to weigh.
    fn again(&mut self, said: &Value, at: f64) -> Option<Value> {
        self.waiting.retain(|w| at - w.at < AGAIN_S);
        let near: Vec<&Value> = said["candidates"].as_array()?.iter().filter(|c| c["short"].as_u64() > Some(0)).collect();
        let [c] = near[..] else { return None };
        let count = c["count"].as_u64()?;
        let place = self.waiting.iter().position(|w| w.protocol == c["protocol"] && w.raw == c["raw"]);
        let before = place.map_or(0, |i| self.waiting.swap_remove(i).count);
        if before >= c["short"].as_u64()? {
            let mut reading = c.clone();
            (reading["status"], reading["why"], reading["count"]) = (json!("valid"), Value::Null, json!(before + count));
            return Some(reading);
        }
        if self.waiting.len() == UNSURE {
            self.waiting.remove(0);
        }
        self.waiting.push(Waiting { at, protocol: c["protocol"].clone(), raw: c["raw"].clone(), count: before + count });
        None
    }

    fn known(&self, reading: &Value) -> bool {
        let v = &reading["values"];
        self.table.iter().any(|d| name(reading) == Some(d.name.as_str()) && d.id == v[ID] && d.channel == v[CHANNEL])
    }
    /// A sum of eight bits holds by chance once in 256 frames. So a reading that rests on one is not
    /// believed when it would make a new device of a frame that a device known here sends.
    fn contradicts<'a>(&self, reading: &Value, mut valid: impl Iterator<Item = &'a Value>) -> bool {
        !self.known(reading) && valid.any(|c| name(c) != name(reading) && self.known(c))
    }

    fn keep(&mut self, heard: &Heard) -> bool {
        let Heard { reading, at, hz, level_db, snr_db, part } = heard;
        let (at, hz, level_db, snr_db) = (*at, *hz, *level_db, *snr_db);
        let Some(protocol) = reading["protocol"].as_str() else { return false };
        let mut values = reading["values"].as_object().cloned().unwrap_or_default();
        let id = values.remove(ID).unwrap_or(Value::Null);
        let channel = values.get(CHANNEL).cloned().unwrap_or(Value::Null);
        // one that sends no number is known by its carrier only, and the report says so
        let of = name(reading).unwrap_or(protocol);
        let same = |d: &Device| d.name == of && d.id == id && d.channel == channel && (!id.is_null() || (d.hz - hz).abs() < APART_HZ);
        let place = self.table.iter().position(same).unwrap_or_else(|| {
            if self.table.len() == KEPT {
                let oldest = (0..KEPT).min_by(|&a, &b| self.table[a].last.total_cmp(&self.table[b].last)).expect("the table is full");
                self.table.remove(oldest);
            }
            self.named += 1;
            self.table.push(Device {
                number: self.named,
                name: of.to_owned(),
                protocol: protocol.to_owned(),
                id: id.clone(),
                channel: channel.clone(),
                integrity: Value::Null,
                values: Map::new(),
                hz,
                level_db,
                snr_db,
                first: at,
                last: f64::NEG_INFINITY,
                readings: 0,
                trend: Vec::new(),
            });
            self.table.len() - 1
        });
        let d = &mut self.table[place];
        if *part && at - d.last < if reading["device"].is_string() { STALE_MESSAGES_S } else { STALE_S } {
            let mut known = d.values.clone();
            known.append(&mut values);
            values = known;
        }
        let again = d.values == values && at - d.last < SAME_S;
        (d.hz, d.level_db, d.snr_db, d.last) = (hz, level_db, snr_db, at);
        d.integrity = reading["integrity"].clone();
        if again {
            return false;
        }
        d.readings += 1;
        // one that speaks many times a second moves its newest point, or its trend would be seconds long
        if *part && d.trend.last().is_some_and(|(t, _)| at - t < SAME_S) {
            d.trend.last_mut().expect("it has one").1 = values.clone();
            d.values = values;
            return true;
        }
        if d.trend.len() == TREND {
            d.trend.remove(0);
        }
        d.trend.push((at, values.clone()));
        d.values = values;
        true
    }

    /// What was heard, the latest first: safe to give to anyone who may watch the radio.
    pub fn report(&self) -> Value {
        let tenth = |x: f64| (x * 10.0).round() / 10.0;
        let mut devices: Vec<&Device> = self.table.iter().collect();
        devices.sort_by(|a, b| b.last.total_cmp(&a.last));
        let shown = |d: &&Device| {
            json!({
                "device": d.number, "protocol": d.protocol, "integrity": d.integrity, "numbered": !d.id.is_null(), "values": d.values, "hz": (d.hz / 1e3).round() * 1e3,
                "level_db": tenth(f64::from(d.level_db)), "snr_db": d.snr_db.map(|x| tenth(f64::from(x))),
                "first": tenth(d.first), "last": tenth(d.last), "readings": d.readings,
                "trend": d.trend.iter().map(|(at, v)| json!({ "at": tenth(*at), "values": v })).collect::<Vec<_>>(),
            })
        };
        json!({ "schema": "waveglass-devices/1", "bursts": self.bursts, "read": self.read,
            "partial": self.partial, "ambiguous": self.ambiguous,
            "unsure": self.unsure.iter().rev().map(|u| json!({ "at": tenth(u.at), "hz": (u.hz / 1e3).round() * 1e3, "snr_db": tenth(f64::from(u.snr_db)), "protocols": u.protocols })).collect::<Vec<_>>(),
            "gaps": self.gaps, "missing_s": (self.missing as f64 / f64::from(self.rate) * 1e3).round() / 1e3,
            "devices": devices.iter().map(shown).collect::<Vec<_>>() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use spectrum_core::block::Format;
    use algoglyph_kernels::dsp::synth::{Aircraft, Keyer, Keyers, Squitters};

    const RATE: u32 = 2_000_000;
    const CENTRE: f64 = 433_800_000.0;

    fn records() -> Vec<Value> {
        let all: Value = serde_json::from_str(include_str!("../server/protocols.json")).unwrap();
        all["protocols"].as_array().unwrap().clone()
    }
    fn record(id: &str) -> Value {
        records().into_iter().find(|r| r["id"] == id).unwrap()
    }
    /// The band with each record's own example in it, `gap` seconds apart.
    fn air(senders: &[(Value, Value)], seconds: f64, noise: f64) -> Vec<C32> {
        let mut band = Keyers::new(f64::from(RATE));
        for (k, (record, values)) in senders.iter().enumerate() {
            let runs = protocol::encode(record, values).unwrap()["runs"].as_array().unwrap().iter().map(|r| r.as_f64().unwrap() as f32).collect();
            let hz = 433_920_000.0 - CENTRE;
            assert!(band.add(Keyer { hz, level_db: -25.0, runs, first_s: 0.05 + k as f64 * 1.2, every_s: 0.0 }));
        }
        band.set_noise(noise, 7);
        let mut iq = Vec::new();
        band.process((seconds * f64::from(RATE)) as usize, &mut iq);
        iq
    }
    fn block(rate: u32, centre: f64, first: usize, count: usize) -> Block {
        Block { source: 0, epoch: 0, first: first as u64, count: count as u32, rate, centre: centre as i64, format: Format::F32 }
    }
    fn listen(d: &mut Devices, iq: &[C32], from: f64) -> usize {
        let (n, start) = (65_536, (from * f64::from(RATE)).round() as usize); // what is heard later stands later
        iq.chunks(n).enumerate().map(|(k, b)| d.process(&block(RATE, CENTRE, start + k * n, b.len()), b, from + (k * n + b.len()) as f64 / f64::from(RATE))).sum()
    }

    #[test]
    fn every_record_is_read_off_the_air_and_no_device_number_is_given_out() {
        // the frames that records share to the last bit: said to be open, with every name, and no device
        let shared = json!({
            "wh5": ["wh2", "wh5"],
            "pt2262": ["conrad-rsl366", "ev1527", "pt2262"],
            "brennenstuhl-rcs-1000": ["brennenstuhl-rcs-1000", "ev1527", "pt2262"],
            "conrad-rsl366": ["conrad-rsl366", "ev1527", "pt2262"],
        });
        for r in records().into_iter().filter(|r| r["radio"]["kind"] == "ook") {
            let mut d = Devices::new(RATE, records()).unwrap();
            let values = r["example"]["values"].clone();
            let read = listen(&mut d, &air(&[(r.clone(), values.clone())], 1.6, -50.0), 100.0);
            let report = d.report();
            if let Some(names) = shared.get(r["id"].as_str().unwrap()) {
                assert_eq!((read, &report["devices"], &report["unsure"][0]["protocols"]), (0, &json!([]), names));
                // its own record alone reads it, so it is the others that keep it open and not the air
                let mut alone = Devices::new(RATE, vec![r.clone()]).unwrap();
                assert_eq!(listen(&mut alone, &air(&[(r.clone(), values)], 1.6, -50.0), 100.0), 1, "{}", r["id"]);
                continue;
            }
            assert_eq!(read, 1, "{}: {report}", r["id"]);
            let one = &report["devices"][0];
            assert_eq!((&one["protocol"], &one["device"], &one["readings"]), (&r["id"], &json!(1), &json!(1)));
            for (k, v) in values.as_object().unwrap() {
                if k == ID {
                    assert!(one["values"].get(k).is_none() && !report.to_string().contains(&v.to_string()), "{report}");
                } else {
                    assert!(one["values"][k] == *v || one["values"][k].as_f64() == v.as_f64(), "{k}: {one}");
                }
            }
            assert!((one["hz"].as_f64().unwrap() - 433_920_000.0).abs() <= 1_000.0 && (one["last"].as_f64().unwrap() - 100.05).abs() < 0.1, "{one}");
        }
    }

    #[test]
    fn a_device_keeps_its_place_and_its_trend_and_another_takes_the_next() {
        let r = record("nexus-th");
        let other = |id: u64, t: f64| {
            let mut v = r["example"]["values"].clone();
            v["id"] = json!(id);
            v["temperature"] = json!(t);
            (r.clone(), v)
        };
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!(listen(&mut d, &air(&[other(17, 20.0), other(18, 5.0), other(17, 21.5)], 4.4, -50.0), 0.0), 3);
        let report = d.report();
        let seen = |k: usize| (report["devices"][k]["device"].as_u64().unwrap(), report["devices"][k]["readings"].as_u64().unwrap());
        assert_eq!((seen(0), seen(1)), ((1, 2), (2, 1)), "{report}");
        assert_eq!(report["devices"][0]["trend"][0]["values"]["temperature"], 20.0);
        assert_eq!(report["devices"][0]["values"]["temperature"], 21.5);
        let still = [C32::default(); 64];
        assert_eq!(d.process(&block(RATE, CENTRE + 1e5, 1 << 30, 64), &still, 9.0), 0);
        assert_eq!(d.report()["devices"].as_array().unwrap().len(), 2, "a retune forgets the band and not the devices");
        // samples of another rate, and fewer than were said, are nobody's
        assert_eq!((d.process(&block(1, CENTRE, 1 << 31, 64), &still, 9.0), d.process(&block(RATE, CENTRE, 1 << 31, 65), &still, 9.0)), (0, 0));
        assert_eq!(d.report()["gaps"], 0);
    }

    #[test]
    fn noise_and_what_no_record_reads_are_no_device() {
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!(listen(&mut d, &air(&[], 3.0, -30.0), 0.0), 0);
        let r = record("ev1527");
        let mut deaf = Devices::new(RATE, vec![]).unwrap();
        assert_eq!(listen(&mut deaf, &air(&[(r.clone(), r["example"]["values"].clone())], 1.2, -50.0), 0.0), 0);
        assert_eq!((&deaf.report()["bursts"], &deaf.report()["devices"]), (&json!(1), &json!([])));
        // two records that both read it: neither is believed, and the report says that it happened
        let mut twin = r.clone();
        twin["id"] = json!("twin");
        let mut torn = Devices::new(RATE, vec![r.clone(), twin]).unwrap();
        assert_eq!(listen(&mut torn, &air(&[(r.clone(), r["example"]["values"].clone())], 1.2, -50.0), 0.0), 0);
        let open = torn.report();
        assert_eq!((&open["ambiguous"], &open["devices"], &open["unsure"][0]["protocols"]), (&json!(1), &json!([]), &json!(["ev1527", "twin"])), "{open}");
        // the last few are kept, the newest first
        for k in 1..=UNSURE {
            listen(&mut torn, &air(&[(r.clone(), r["example"]["values"].clone())], 1.2, -50.0), 10.0 * k as f64);
        }
        let open = torn.report();
        let at: Vec<f64> = open["unsure"].as_array().unwrap().iter().map(|u| u["at"].as_f64().unwrap()).collect();
        assert_eq!((&open["ambiguous"], at.len()), (&json!(UNSURE + 1), UNSURE));
        assert!(at[UNSURE - 1] >= 10.0 && at.windows(2).all(|two| two[0] > two[1]), "{at:?}");
        assert!(Devices::new(1_000, vec![]).is_none());
    }

    #[test]
    fn a_frame_two_kinds_of_device_send_is_weighed_by_its_check_and_by_who_is_known() {
        // this check happens to be 88, which the record without a check reads as a humidity
        let r = record("rubicson");
        let mut v = r["example"]["values"].clone();
        let shared = (0..4096).find(|t| {
            v["temperature"] = json!(f64::from(*t) / 10.0 - 50.0);
            let made = protocol::encode(&r, &v).unwrap();
            protocol::decode(&[record("nexus-th")], &json!({ "runs": made["runs"] })).unwrap() != json!([])
        });
        assert!(shared.is_some());
        let sky = air(&[(r.clone(), v.clone())], 1.6, -50.0);
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!((listen(&mut d, &sky, 0.0), &d.report()["devices"][0]["protocol"], &d.report()["devices"][0]["integrity"]), (1, &json!("rubicson"), &json!("passed")));
        // the same frame where a Nexus of that number is known: its check may hold by chance
        let mut other = record("nexus-th")["example"]["values"].clone();
        (other["id"], other["channel"]) = (v["id"].clone(), v["channel"].clone());
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!(listen(&mut d, &air(&[(record("nexus-th"), other)], 1.6, -50.0), 0.0), 1);
        assert_eq!(listen(&mut d, &sky, 10.0), 0);
        let report = d.report();
        assert_eq!((report["devices"].as_array().unwrap().len(), &report["ambiguous"]), (1, &json!(1)), "{report}");
    }

    #[test]
    fn equal_rows_count_across_the_bursts_of_one_message() {
        let r = record("paradox-magellan");
        let mut one = r.clone();
        one["frame"]["repeats"] = json!(1);
        let v = r["example"]["values"].clone();
        // one row at a time, a third of a second apart: the third makes it a reading
        let row = air(&[(one.clone(), v.clone())], 0.35, -50.0);
        let mut d = Devices::new(RATE, records()).unwrap();
        let read: Vec<usize> = (0..4).map(|i| listen(&mut d, &row, 0.35 * f64::from(i))).collect();
        assert_eq!(read.iter().sum::<usize>(), 1, "{read:?} {}", d.report());
        assert_eq!((&d.report()["devices"][0]["values"]["alarm"], &d.report()["partial"]), (&json!(true), &json!(2 + 1)));
        // three different frames are not three equal rows, and one waits two seconds at most
        let said = |raw: &str| json!({ "candidates": [{ "protocol": "x", "raw": raw, "count": 1, "short": 2 }] });
        let mut d = Devices::new(RATE, records()).unwrap();
        assert!(["a", "b", "c", "a"].iter().all(|raw| d.again(&said(raw), 0.0).is_none()));
        assert!(d.again(&said("a"), 3.0).is_none() && d.waiting.len() == 1);
        for i in 0..20 {
            assert!(d.again(&said(&i.to_string()), 3.0).is_none());
        }
        assert_eq!(d.waiting.len(), UNSURE);
    }

    #[test]
    fn one_number_on_two_channels_is_two_devices_and_none_is_told_by_its_carrier() {
        let mut d = Devices::new(RATE, records()).unwrap();
        let said = |values: Value, hz: f64| Heard { reading: json!({ "protocol": "x", "values": values }), at: hz / 1e6, hz, level_db: -20.0, snr_db: None, part: false };
        for (v, hz) in [(json!({ "id": 5, "channel": 1 }), 1e6), (json!({ "id": 5, "channel": 2 }), 2e6), (json!({ "temperature": 1 }), 3e6), (json!({ "temperature": 2 }), 4e6), (json!({ "temperature": 3 }), 4.001e6)] {
            assert!(d.keep(&said(v, hz)));
        }
        assert_eq!(d.table.len(), 4);
        assert_eq!(d.report()["devices"][0]["numbered"], false);
    }

    #[test]
    fn a_device_that_says_its_parts_in_messages_is_one_device() {
        let mut d = Devices::new(RATE, records()).unwrap();
        let parts = [("lacrosse-tx3", json!({ "id": 90, "temperature": 23.1 })), ("lacrosse-tx3-humidity", json!({ "id": 90, "humidity": 60 }))].map(|(id, v)| (record(id), v));
        assert_eq!(listen(&mut d, &air(&parts, 2.6, -50.0), 0.0), 2, "{}", d.report());
        let report = d.report();
        assert_eq!((report["devices"].as_array().unwrap().len(), &report["devices"][0]["values"]), (1, &json!({ "temperature": 23.1, "humidity": 60.0 })));
        assert_eq!(report["devices"][0]["protocol"], "lacrosse-tx3");
        // both messages in one burst, as its maker sends them
        let runs = |k: usize| protocol::encode(&parts[k].0, &parts[k].1).unwrap()["runs"].as_array().unwrap().iter().map(|r| r.as_f64().unwrap() as f32).collect::<Vec<f32>>();
        let mut band = Keyers::new(f64::from(RATE));
        assert!(band.add(Keyer { hz: 120_000.0, level_db: -25.0, runs: [runs(0), vec![9000.0], runs(1)].concat(), first_s: 0.05, every_s: 0.0 }));
        band.set_noise(-50.0, 7);
        let mut iq = Vec::new();
        band.process(RATE as usize / 2, &mut iq);
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!((listen(&mut d, &iq, 0.0), d.report()["devices"].as_array().unwrap().len()), (2, 1), "{}", d.report());
        // a message long after the last does not keep the old part
        let late = Heard { reading: json!({ "protocol": "lacrosse-tx3", "device": "lacrosse-tx3", "values": { "id": 90, "temperature": 1.0 } }), at: 2000.0, hz: 4.3392e8, level_db: -20.0, snr_db: None, part: true };
        assert!(d.keep(&late));
        assert_eq!(d.report()["devices"][0]["values"], json!({ "temperature": 1.0 }));
    }

    #[test]
    fn the_table_is_bounded_and_a_repeat_is_one_reading() {
        let mut d = Devices::new(RATE, records()).unwrap();
        let reading = |id: usize, t: f64, at: f64| Heard { reading: json!({ "protocol": "nexus-th", "values": { "id": id, "temperature": t } }),
            at, hz: 4e8, level_db: -20.0, snr_db: Some(30.0), part: false };
        for k in 0..KEPT + 3 {
            assert!(d.keep(&reading(k, 1.0, k as f64)));
        }
        assert_eq!(d.table.len(), KEPT);
        assert!(d.table.iter().all(|x| x.number > 3), "those heard longest ago went");
        let last = (KEPT + 2) as f64;
        assert!(!d.keep(&reading(KEPT + 2, 1.0, last + 0.5)), "the same transmission");
        for k in 0..TREND + 5 {
            assert!(d.keep(&reading(KEPT + 2, k as f64, last + 2.0 + k as f64)));
        }
        assert_eq!(d.report()["devices"][0]["trend"].as_array().unwrap().len(), TREND);
        assert!(!d.keep(&Heard { reading: json!({}), ..reading(0, 0.0, 0.0) }));
    }

    fn craft() -> Aircraft {
        Aircraft { icao: 0xABCDEF, category: 0xA3, callsign: *b"SIM101  ", lat: 50.1, lon: 14.3, altitude_ft: 12_000.0,
            speed_kt: 300.0, track_deg: 90.0, vertical_fpm: -640.0, level_db: -25.0, carrier_hz: 0.0 }
    }

    #[test]
    fn an_aircraft_is_put_together_from_its_messages_and_its_address_stays_here() {
        let centre = 1_090_500_000.0; // the receiver needs 1 MHz between 1090 and the edge of the span
        let mut d = Devices::new(4_000_000, vec![record("mode-s"), record("nexus-th")]).unwrap();
        let mut sky = Squitters::new(4e6, -5e5);
        sky.add(craft());
        sky.set_noise(-55.0, 3);
        let mut iq = Vec::new();
        sky.process(12_000_000, &mut iq);
        for (k, b) in iq.chunks(65_536).enumerate() {
            d.process(&block(4_000_000, centre, k * 65_536, b.len()), b, 50.0 + (k * 65_536 + b.len()) as f64 / 4e6);
        }
        assert!(d.ears.as_ref().unwrap().bursts.is_none(), "no record of bursts has its frequency here");
        let report = d.report();
        let one = &report["devices"][0];
        assert_eq!(report["devices"].as_array().unwrap().len(), 1, "{report}");
        let v = &one["values"];
        assert_eq!((&v["callsign"], &v["altitude"], &v["speed"], &v["track"]), (&json!("SIM101"), &one["values"]["altitude"], &json!(300), &json!(90)), "{one}");
        assert!((v["altitude"].as_f64().unwrap() - 12_000.0).abs() < 60.0 && (v["latitude"].as_f64().unwrap() - 50.1).abs() < 0.01, "{one}");
        assert!((v["longitude"].as_f64().unwrap() - 14.3).abs() < 0.02 && v["climb"].as_f64().unwrap() < -500.0, "{one}");
        assert_eq!((&one["snr_db"], &one["hz"]), (&Value::Null, &json!(1_090_000_000.0)));
        assert!(!report.to_string().contains(&0xABCDEF.to_string()) && v.get("id").is_none());
        assert!(one["trend"].as_array().unwrap().len() <= 4, "a point a second");
        // a band without the record's frequency, and one that comes back after a long silence
        d.process(&block(4_000_000, 434e6, 12_000_000, 64), &[C32::default(); 64], 60.0);
        assert!(d.ears.as_ref().unwrap().aircraft.is_none());
        let late = Heard { reading: json!({ "protocol": "mode-s", "values": { "id": 0xABCDEF, "altitude": 3000 } }), at: 500.0, hz: 1.09e9, level_db: -20.0, snr_db: None, part: true };
        assert!(d.keep(&late));
        assert_eq!(d.report()["devices"][0]["values"], json!({ "altitude": 3000 }), "what it said long ago is no news");
    }
}
