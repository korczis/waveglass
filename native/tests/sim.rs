//! The simulated radio against the Python one it replaced, and against what it says of itself.
use algoglyph_kernels::dsp::spectrum::{PeakRules, SpectrumAnalyzer};
use algoglyph_kernels::dsp::C32;
use serde_json::{json, Value};
use waveglass_dsp::sim::Sim;

fn file(text: &str) -> Value { serde_json::from_str(text).expect("JSON") }
fn protocols() -> Value { file(include_str!("../../server/protocols.json")) }
fn stations() -> Value { file(include_str!("../../sim/stations.json")) }
fn tuned(freq: i64, rate: u32) -> Sim {
    let mut s = Sim::new(&stations(), &protocols(), 7).unwrap();
    s.tune(freq, rate);
    s
}
fn take(s: &mut Sim, n: usize) -> Vec<C32> { let mut x = vec![C32::new(0.0, 0.0); n]; s.read(&mut x); x }

#[test]
fn it_sends_what_the_python_one_sent() {
    for scene in file(include_str!("data/sim.json"))["scenes"].as_array().unwrap() {
        let name = scene["name"].as_str().unwrap();
        let mut s = Sim::new(&json!({"stations": [scene["station"]]}), &protocols(), 1).unwrap();
        s.noise(-400.0);
        s.tune(scene["freq"].as_i64().unwrap(), scene["rate"].as_u64().unwrap() as u32);
        s.seek(scene["from"].as_u64().unwrap());
        let x = take(&mut s, 40_000);
        let got = x.iter().step_by(scene["step"].as_u64().unwrap() as usize).flat_map(|z| [z.re, z.im]).map(|v| (v * 127.0).round() as i64);
        let (mut off, mut n) = (0, 0);
        for (want, got) in scene["iq"].as_array().unwrap().iter().map(|v| v.as_i64().unwrap()).zip(got) {
            assert!((want - got).abs() <= 1, "{name}: sample {n}: {got}, and Python sent {want}");
            off += usize::from(want != got);
            n += 1;
        }
        assert!(n == 400 && off * 20 <= n, "{name}: {off} of {n} are a step off");
    }
}
#[test]
fn a_block_of_any_size_is_the_same_air() {
    let whole = take(&mut tuned(99_100_000, 8_000_000), 60_001);
    let mut s = tuned(99_100_000, 8_000_000);
    let mut parts = Vec::new();
    for n in [1, 7, 25_000, 34_993] { parts.extend(take(&mut s, n)); }
    let apart = whole.iter().zip(&parts).map(|(a, b)| (a.re - b.re).abs().max((a.im - b.im).abs())).fold(0.0, f32::max);
    assert_eq!(apart, 0.0);
}
#[test]
fn its_stations_stand_where_they_are_declared_and_an_empty_band_has_only_noise() {
    let rules = PeakRules { count: 16, min_separation: 8, margin_db: 6.0 };
    let look = |freq, rate| {
        let mut a = SpectrumAnalyzer::new(4096, 1024).unwrap();
        a.process(&take(&mut tuned(freq, rate), 4096 * 8));
        let s = a.take().unwrap();
        let mut at = Vec::new();
        let floor = s.floor_db();
        s.peaks(rules, |p| at.push(freq as f64 + f64::from(rate) * p.centre));
        (floor, at)
    };
    let (_, at) = look(98_000_000, 8_000_000);
    for mhz in [96.3, 97.7, 99.1, 101.5] { assert!(at.iter().any(|hz| (hz / 1e6 - mhz).abs() < 0.1), "{mhz} in {at:?}"); }
    for rate in [2_000_000, 20_000_000] {
        let (floor, at) = look(300_000_000, rate);
        assert!((-95.0..-75.0).contains(&floor), "{floor}");
        assert!(at.is_empty(), "{at:?}");
    }
}
#[test]
fn its_noise_is_normal_and_as_strong_as_it_says() {
    let mut s = Sim::new(&json!({"stations": []}), &protocols(), 3).unwrap();
    s.noise(-20.0);
    let x: Vec<f64> = take(&mut s, 200_000).iter().map(|z| f64::from(z.im)).collect();
    let part = |k: f64| x.iter().filter(|v| v.abs() < k * 0.1 / 2f64.sqrt()).count() as f64 / x.len() as f64;
    let (mean, power) = (x.iter().sum::<f64>() / 2e5, x.iter().map(|v| v * v).sum::<f64>() / 2e5);
    assert!(mean.abs() < 1e-3 && (power / 0.005 - 1.0).abs() < 0.02, "{mean} {power}");
    assert!((part(1.0) - 0.683).abs() < 0.03 && (part(2.0) - 0.954).abs() < 0.01 && part(4.0) > 0.9998);
}
#[test]
fn gain_makes_it_louder_until_the_converter_is_full() {
    let most = |db| { let mut s = tuned(98_000_000, 8_000_000); s.gain(db); take(&mut s, 50_000).iter().fold(0.0, |m: f32, z| m.max(z.re.abs())) };
    assert!(most(60.0) > 5.0 * most(0.0));
    assert_eq!(most(116.0), 1.0);
}
/// The shipped station of symbols is received as what its record says, also through the 8-bit converter.
#[test]
fn a_station_of_symbols_is_on_the_air() {
    use waveglass_dsp::receiver::{How, Receiver};
    let all = stations();
    let st = all["stations"].as_array().unwrap().iter().find(|s| s["symbol_rate"].is_number()).expect("one of symbols");
    let hz = (st["mhz"].as_f64().unwrap() * 1e6).round() as i64;
    let how = How::live(st["kind"].as_str().unwrap(), |id| match id { "symbol-rate" => st["symbol_rate"].as_f64(), "rolloff" => st["rolloff"].as_f64(), _ => None }).unwrap();
    let mut r = Receiver::new(2_000_000, 300_000.0, how).unwrap();
    let mut s = tuned(hz - 300_000, 2_000_000);
    for _ in 0..60 { r.process(&take(&mut s, 100_000), &mut Vec::new()); }
    let said = r.symbols().unwrap();
    assert!(said.locked && said.evm.unwrap() < 0.15 && said.carrier.unwrap().abs() < 20.0, "{:?} {:?}", said.evm, said.carrier);
    let mut keyed = st.clone();
    keyed["burst"] = json!({"on_s": 0.0001, "every_s": 100.0});
    let mut s = Sim::new(&json!({"stations": [keyed]}), &protocols(), 1).unwrap();
    s.noise(-400.0);
    s.tune(hz, 2_000_000);
    let x = take(&mut s, 2_000);
    assert!(x[..200].iter().any(|z| z.im != 0.0) && x[200..].iter().all(|z| z.im == 0.0), "a burst of it ends");
}
#[test]
fn a_record_that_is_no_station_is_said() {
    let refused = |r: Value| Sim::new(&json!({"stations": [r]}), &protocols(), 1).err().unwrap();
    let ok = json!({"name": "A", "kind": "fm", "mhz": 98, "dbfs": -20, "tone_hz": 440});
    let with = |k: &str, v: Value| { let mut r = ok.clone(); r[k] = v; r };
    assert_eq!(refused(with("tone_hz", json!(0))), "A: tone_hz is no tone");
    assert_eq!(refused(with("mhz", Value::Null)), "A: no mhz");
    assert_eq!(refused(with("rds", json!({"pi": "?"}))), "A: rds needs pi and ps");
    assert_eq!(refused(with("burst", json!({"on_s": 1}))), "A: burst needs every_s");
    assert_eq!(refused(with("protocol", json!("morse"))), "A: no example of morse");
    let id = protocols()["protocols"].as_array().unwrap().iter().find(|p| p["example"]["runs"].is_array()).unwrap()["id"].clone();
    let mut never = with("protocol", id);
    never["every_s"] = json!(0);
    assert_eq!(refused(never), "A: every_s is no time");
    let symbols = json!({"name": "A", "kind": "qpsk", "mhz": 98, "dbfs": -20, "symbol_rate": 4800, "rolloff": 0.35});
    let with = |k: &str, v: Value| { let mut r = symbols.clone(); r[k] = v; r };
    assert_eq!((refused(with("symbol_rate", Value::Null)), refused(with("rolloff", Value::Null))), ("A: no symbol_rate".into(), "A: no rolloff".into()));
    assert_eq!(refused(with("symbol_rate", json!(1))), "A: no receiver of qpsk takes its symbol_rate or its rolloff");
    assert_eq!(Sim::new(&json!({}), &protocols(), 1).err().unwrap(), "no list of stations");
}
