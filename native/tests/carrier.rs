//! Where a protocol's receiver works: the rule against algoglyph's own receiver of aircraft, and the
//! simulated aircraft, sent and listed at every rate a radio of ours offers.
use algoglyph_kernels::dsp::mode_s::ModeSReceiver;
use algoglyph_kernels::dsp::synth::{Aircraft, Squitters};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use spectrum_core::block::{Block, Format};
use waveglass_dsp::carrier::{needs, reads, RATE_MAX};
use waveglass_dsp::devices::Devices;
use waveglass_dsp::sim::Sim;

const HZ: i64 = 1_090_000_000;

fn protocols() -> Value { serde_json::from_str(include_str!("../../server/protocols.json")).unwrap() }
fn records() -> Vec<Value> { protocols()["protocols"].as_array().unwrap().clone() }
/// Every rate some radio offers (drivers/*.json).
fn offered() -> Vec<u32> {
    let mut all: Vec<u32> = [include_str!("../../drivers/hackrf.json"), include_str!("../../drivers/rtlsdr.json"), include_str!("../../drivers/sim.json")].iter()
        .flat_map(|text| serde_json::from_str::<Value>(text).unwrap()["rates"].as_array().unwrap().iter().map(|r| r.as_u64().unwrap() as u32).collect::<Vec<_>>()).collect();
    all.sort_unstable();
    all.dedup();
    all
}

#[test]
fn the_rule_says_what_the_receiver_of_aircraft_takes() {
    let record = records().into_iter().find(|r| r["id"] == "mode-s").unwrap();
    let (mut taken, mut refused) = (0, 0);
    for rate in offered().into_iter().chain([1_999_998, 2_000_002, 3_200_000]).filter(|r| *r <= RATE_MAX) {
        let edge = i64::from(rate / 2) - 1_000_000;
        for off in [0, 1, edge - 1, edge, edge + 1, i64::from(rate / 2)].into_iter().flat_map(|o| [o, -o]) {
            let made = ModeSReceiver::new(rate, -off as f64).is_some();
            assert_eq!(reads(&record, rate, HZ + off), made, "{rate} S/s, {off} Hz off");
            if made { taken += 1 } else { refused += 1 }
        }
    }
    assert!(taken > 20 && refused > 20, "{taken} {refused}");
}

#[test]
fn what_is_missing_is_said_only_where_a_device_is_in_view_and_not_read() {
    let r = records();
    assert_eq!(needs(&r, 2_400_000, 1_091_010_000), json!({ "hz": HZ, "rates": [2_000_000, 10_000_000], "centre": [1_089_800_000, 1_090_200_000] }));
    assert_eq!(needs(&r, 1_600_000, HZ)["centre"], Value::Null, "no centre helps a span this narrow");
    assert_eq!(needs(&r, 20_000_000, HZ)["centre"], Value::Null, "nor one this wide");
    for (rate, freq) in [(2_400_000, 1_090_200_000), (8_000_000, 1_092_000_000), (2_400_000, 98_000_000), (2_000_000, 434_000_000)] {
        assert_eq!(needs(&r, rate, freq), Value::Null, "{rate} {freq}");
    }
    assert_eq!((needs(&[json!({})], 2_000_000, HZ), reads(&json!({}), 2_000_000, HZ)), (Value::Null, false), "a record without a radio");
}

/// What a receiver of aircraft makes of `iq`, whose centre is `freq`.
fn report(rate: u32, freq: i64, iq: &[C32]) -> (usize, u64) {
    let mut d = Devices::new(rate, records()).unwrap();
    let mut first = 0;
    for part in iq.chunks(65_536) {
        let block = Block { source: 0, epoch: 0, first, count: part.len() as u32, rate, centre: freq, format: Format::F32 };
        first += part.len() as u64;
        d.process(&block, part, first as f64 / f64::from(rate));
    }
    let said = d.report();
    (said["devices"].as_array().unwrap().iter().filter(|d| d["protocol"] == "mode-s").count(), said["bursts"].as_u64().unwrap())
}

/// A second and a half of `n` aircraft on 1090 MHz as a radio centred `off` Hz above it hears them, and the
/// messages they sent.
fn air(rate: u32, off: i64, n: u32) -> (Vec<C32>, u64) {
    let mut sky = Squitters::new(f64::from(rate), -off as f64);
    for k in 0..n {
        sky.add(Aircraft { icao: 0xF0_0100 + k, category: 0xA3, callsign: *b"SIM404  ", lat: 45.0 + 0.02 * f64::from(k), lon: -30.0, altitude_ft: 20_000.0,
            speed_kt: 400.0, track_deg: f64::from(7 * k), vertical_fpm: 0.0, level_db: -30.0, carrier_hz: 0.0 });
    }
    sky.set_noise(-55.0, 11);
    let mut iq = Vec::new();
    sky.process(rate as usize * 3 / 2, &mut iq);
    (iq, sky.sent())
}

/// Measured on the page with a recorded aircraft: with 1090 MHz in view but less than 1 MHz of the span
/// beside it none was listed, and one was as soon as the centre stood where the receiver works.
#[test]
fn an_aircraft_in_view_is_listed_only_with_a_megahertz_on_each_side() {
    for (rate, freq, want) in [
        (2_000_000, 1_090_810_000, 0), (2_000_000, 1_090_000_000, 1),
        (2_400_000, 1_091_010_000, 0), (2_400_000, 1_090_200_000, 1),
        (4_000_000, 1_091_800_000, 0), (4_000_000, 1_091_000_000, 1),
        (8_000_000, 1_092_000_000, 1), (10_000_000, 1_092_000_000, 1),
    ] {
        assert!(2 * (freq - HZ) < i64::from(rate), "{rate} S/s at {freq}: 1090 MHz is in view");
        assert_eq!(Devices::receives(&records(), rate, freq as f64), want == 1, "{rate} S/s at {freq}");
        assert_eq!(needs(&records(), rate, freq).is_null(), want == 1, "{rate} S/s at {freq}: what is missing is said");
        assert_eq!(report(rate, freq, &air(rate, freq - HZ, 1).0).0, want, "{rate} S/s at {freq}");
    }
    for rate in [16_000_000, 20_000_000] {
        assert!(!Devices::receives(&records(), rate, 1_092_000_000.0), "{rate} S/s is above what is read");
    }
}

#[test]
fn every_aircraft_sent_is_listed_at_every_rate_a_radio_offers() {
    const SENT: usize = 12;
    let mut tried = Vec::new();
    for rate in offered() {
        let room = i64::from(rate / 2) - 1_000_000;
        if room < 0 || rate > RATE_MAX { continue; }
        // where src/carrier.js puts the ADS-B band, whose own centre is 1092 MHz
        let off = room.min(2_000_000);
        let (iq, sent) = air(rate, off, SENT as u32);
        let (listed, heard) = report(rate, HZ + off, &iq);
        assert_eq!(listed, SENT, "{rate} S/s");
        assert!(heard as f64 > 0.8 * sent as f64, "{rate} S/s: {heard} of {sent} messages");
        tried.push(rate);
    }
    assert_eq!(tried, [2_000_000, 2_400_000, 4_000_000, 8_000_000, 10_000_000]);
}

#[test]
fn the_simulated_radio_lists_its_aircraft_at_2_4_ms_and_none_from_where_the_page_used_to_tune() {
    // it sends the frames of the record's example: bytes 2 to 4 of each name the aircraft
    let record = records().into_iter().find(|r| r["id"] == "mode-s").unwrap();
    let sent: std::collections::BTreeSet<&str> = record["example"]["frames"].as_array().unwrap().iter().map(|f| &f.as_str().unwrap()[2..8]).collect();
    let stations = serde_json::from_str(include_str!("../../sim/stations.json")).unwrap();
    let listed = |freq: i64, gain: f64| {
        let mut air = Sim::new(&stations, &protocols(), 1).unwrap();
        air.tune(freq, 2_400_000);
        air.gain(gain);
        let mut iq = vec![C32::new(0.0, 0.0); 10 * 2_400_000];
        air.read(&mut iq);
        report(2_400_000, freq, &iq).0
    };
    // at the gain a radio starts with, and at what bands/ads-b.rhai asks for: LNA 32 and VGA 50
    for gain in [44.0, 82.0] {
        assert_eq!((listed(1_090_200_000, gain), listed(1_089_800_000, gain), listed(1_091_010_000, gain)), (sent.len(), sent.len(), 0), "{gain} dB");
    }
}
