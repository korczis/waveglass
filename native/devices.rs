//! The devices heard in a band: algoglyph's burst receiver finds what is keyed on and off anywhere
//! in it, the protocol records (`protocols/*.rhai`, ADR 0009) read it, and one table keeps who sent
//! what. The server and the page run this same code.
//!
//! A device's own number never leaves this module: a reading carries the place the device took in
//! this table, which says nothing about it to anyone else.
use algoglyph_kernels::dsp::burst::BurstReceiver;
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Map, Value};

#[path = "rhai/protocol.rs"]
#[allow(dead_code)] // the encoder is the simulator's
pub mod protocol;

/// The most devices kept: past it the one unheard for longest gives up its place.
pub const KEPT: usize = 64;
/// The most readings of one device kept, for its trend.
pub const TREND: usize = 32;
/// A repeat of the same reading within this many seconds is the same transmission.
const SAME_S: f64 = 1.0;
/// The field that names a device, and is never given out.
const ID: &str = "id";

struct Device {
    /// Its name here: a number given in the order devices were first heard.
    number: u64,
    protocol: String,
    id: Value,
    values: Map<String, Value>,
    hz: f64,
    level_db: f32,
    snr_db: f32,
    first: f64,
    last: f64,
    readings: u64,
    trend: Vec<(f64, Map<String, Value>)>,
}

/// The receiver and its table. `at` is always the caller's clock, in seconds.
pub struct Devices {
    receiver: BurstReceiver,
    rate: u32,
    records: Vec<Value>,
    table: Vec<Device>,
    named: u64,
    bursts: u64,
    read: u64,
    /// Samples received since the receiver was made: a burst's own time is counted in them.
    taken: u64,
}

impl Devices {
    /// None for a rate the receiver does not take.
    pub fn new(rate: u32, records: Vec<Value>) -> Option<Self> {
        let receiver = BurstReceiver::new(rate)?;
        Some(Self { receiver, rate, records, table: Vec::new(), named: 0, bursts: 0, read: 0, taken: 0 })
    }

    /// Forgets the band and keeps the devices: the radio was tuned elsewhere.
    pub fn retuned(&mut self) {
        self.receiver = BurstReceiver::new(self.rate).expect("the rate was taken before");
        self.taken = 0;
    }

    /// One block of IQ around `centre_hz`, whose last sample came at `now`; how many readings it gave.
    pub fn process(&mut self, iq: &[C32], centre_hz: f64, now: f64) -> usize {
        self.taken += iq.len() as u64;
        let end = self.taken as f64 / f64::from(self.rate);
        let mut heard = Vec::new();
        for b in self.receiver.process(iq) {
            self.bursts += 1;
            let hz = centre_hz + b.hz;
            let burst = json!({ "hz": hz, "runs": b.runs });
            // a burst too long for the decoder is nobody's
            let readings = protocol::decode(&self.records, &burst).unwrap_or_default();
            heard.push((now - (end - b.at), hz, b.level_db, b.snr_db, readings));
        }
        let mut n = 0;
        for (at, hz, level, snr, readings) in heard {
            // two records that both read a burst cannot both be right, and nothing here says which is
            if let [reading] = readings.as_array().map(Vec::as_slice).unwrap_or(&[]) {
                n += usize::from(self.keep(reading, at, hz, level, snr));
            }
        }
        self.read += n as u64;
        n
    }

    fn keep(&mut self, reading: &Value, at: f64, hz: f64, level_db: f32, snr_db: f32) -> bool {
        let Some(protocol) = reading["protocol"].as_str() else { return false };
        let mut values = reading["values"].as_object().cloned().unwrap_or_default();
        let id = values.remove(ID).unwrap_or(Value::Null);
        let place = self.table.iter().position(|d| d.protocol == protocol && d.id == id).unwrap_or_else(|| {
            if self.table.len() == KEPT {
                let oldest = (0..KEPT).min_by(|&a, &b| self.table[a].last.total_cmp(&self.table[b].last)).expect("the table is full");
                self.table.remove(oldest);
            }
            self.named += 1;
            self.table.push(Device {
                number: self.named,
                protocol: protocol.to_owned(),
                id,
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
        let again = d.values == values && at - d.last < SAME_S;
        (d.hz, d.level_db, d.snr_db, d.last) = (hz, level_db, snr_db, at);
        if again {
            return false;
        }
        d.readings += 1;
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
                "device": d.number, "protocol": d.protocol, "values": d.values, "hz": (d.hz / 1e3).round() * 1e3,
                "level_db": tenth(f64::from(d.level_db)), "snr_db": tenth(f64::from(d.snr_db)),
                "first": tenth(d.first), "last": tenth(d.last), "readings": d.readings,
                "trend": d.trend.iter().map(|(at, v)| json!({ "at": tenth(*at), "values": v })).collect::<Vec<_>>(),
            })
        };
        json!({ "schema": "waveglass-devices/1", "bursts": self.bursts, "read": self.read,
            "devices": devices.iter().map(shown).collect::<Vec<_>>() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use algoglyph_kernels::dsp::synth::{Keyer, Keyers};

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
    fn listen(d: &mut Devices, iq: &[C32], from: f64) -> usize {
        let block = 65_536;
        iq.chunks(block).enumerate().map(|(k, b)| d.process(b, CENTRE, from + (k * block + b.len()) as f64 / f64::from(RATE))).sum()
    }

    #[test]
    fn every_record_is_read_off_the_air_and_no_device_number_is_given_out() {
        for r in records() {
            let mut d = Devices::new(RATE, records()).unwrap();
            let values = r["example"]["values"].clone();
            assert_eq!(listen(&mut d, &air(&[(r.clone(), values.clone())], 1.6, -50.0), 100.0), 1, "{}", r["id"]);
            let report = d.report();
            let one = &report["devices"][0];
            assert_eq!((&one["protocol"], &one["device"], &one["readings"]), (&r["id"], &json!(1), &json!(1)));
            for (k, v) in values.as_object().unwrap() {
                if k == ID {
                    assert!(one["values"].get(k).is_none() && !report.to_string().contains(&v.to_string()), "{report}");
                } else {
                    assert_eq!(&one["values"][k], v);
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
        d.retuned();
        assert_eq!(d.report()["devices"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn noise_and_what_no_record_reads_are_no_device() {
        let mut d = Devices::new(RATE, records()).unwrap();
        assert_eq!(listen(&mut d, &air(&[], 3.0, -30.0), 0.0), 0);
        let r = record("ev1527");
        let mut deaf = Devices::new(RATE, vec![]).unwrap();
        assert_eq!(listen(&mut deaf, &air(&[(r.clone(), r["example"]["values"].clone())], 1.2, -50.0), 0.0), 0);
        assert_eq!((&deaf.report()["bursts"], &deaf.report()["devices"]), (&json!(1), &json!([])));
        // two records that both read it: neither is believed
        let mut twin = r.clone();
        twin["id"] = json!("twin");
        let mut torn = Devices::new(RATE, vec![r.clone(), twin]).unwrap();
        assert_eq!(listen(&mut torn, &air(&[(r.clone(), r["example"]["values"].clone())], 1.2, -50.0), 0.0), 0);
        assert!(Devices::new(1_000, vec![]).is_none());
    }

    #[test]
    fn the_table_is_bounded_and_a_repeat_is_one_reading() {
        let mut d = Devices::new(RATE, records()).unwrap();
        let reading = |id: usize, t: f64| json!({ "protocol": "nexus-th", "values": { "id": id, "temperature": t } });
        for k in 0..KEPT + 3 {
            assert!(d.keep(&reading(k, 1.0), k as f64, 4e8, -20.0, 30.0));
        }
        assert_eq!(d.table.len(), KEPT);
        assert!(d.table.iter().all(|x| x.number > 3), "those heard longest ago went");
        let last = (KEPT + 2) as f64;
        assert!(!d.keep(&reading(KEPT + 2, 1.0), last + 0.5, 4e8, -20.0, 30.0), "the same transmission");
        for k in 0..TREND + 5 {
            assert!(d.keep(&reading(KEPT + 2, k as f64), last + 2.0 + k as f64, 4e8, -20.0, 30.0));
        }
        assert_eq!(d.report()["devices"][0]["trend"].as_array().unwrap().len(), TREND);
        assert!(!d.keep(&json!({}), 0.0, 0.0, 0.0, 0.0));
    }
}
