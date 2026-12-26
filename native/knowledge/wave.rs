//! The wave of a record: what it is made with, from the record's own facts where it has them, and what
//! is measured of it. A record that claims a steady envelope and makes a wave that has none is refused.
use crate::record::Make;
use serde_json::{json, Map, Value};
use waveglass_waves::{draw, Kind, Wave, KINDS};

/// A fact as one number: itself, or the first of several. A range says no one number.
fn number(v: &Value) -> Option<f64> { v.as_f64().or_else(|| v["one_of"][0].as_f64()) }

/// The middle of a stated tolerance, which is what a modulation index is given as.
fn middle(v: &Value) -> Option<f64> { number(v).or_else(|| Some(f64::midpoint(v[0].as_f64()?, v[1].as_f64()?))) }

/// What one unit of the drawing is in the record, as its facts say it.
fn unit(kind: Kind, states: f64, index: f64, fact: &dyn Fn(&str) -> Option<f64>) -> (&'static str, Option<f64>) {
    match kind {
        Kind::Fm => ("audio", fact("highest_audio").or_else(|| Some(fact("deviation")? / index))), // the deviation is stated, and the audio follows from the index
        Kind::Am | Kind::Dsb | Kind::Ssb | Kind::Isb | Kind::Vsb | Kind::Pm => ("audio", fact("highest_audio")),
        Kind::Carriers | Kind::Precoded => ("carriers", fact("carrier_spacing")),
        Kind::Chirp | Kind::Sweep => ("chirp", fact("bandwidth")),
        Kind::Spread | Kind::Subcarrier => ("chips", fact("chip_rate")),
        Kind::Hopping => ("channels", fact("channel_spacing")),
        _ => ("symbols", fact("symbol_rate").or_else(|| Some(fact("bit_rate")? / fact("bits_per_symbol").unwrap_or(states.log2())))),
    }
}

/// The wave of a record as data: its kind and the kind's place in KINDS, every number with whether the
/// record states it, one unit of the drawing in hertz, and what is measured of it without noise.
pub fn computed<'a>(make: &Make, value: &dyn Fn(&str) -> Option<&'a Value>) -> Result<Value, String> {
    let code = KINDS.iter().position(|(name, _)| *name == make.kind).ok_or_else(|| format!("its wave is {}, which native/waves does not make", make.kind))?;
    let kind = KINDS[code].1;
    let fact = |k: &str| value(k).and_then(number);
    let states_key = match kind { Kind::Carriers | Kind::Precoded => "carriers", Kind::Hopping => "range_channels", _ => "states" };
    let spread = fact("spreading_factor").filter(|_| kind == Kind::Chirp).map(f64::exp2);
    let index = || match kind { Kind::Fm => Some(fact("deviation")? / fact("highest_audio")?), _ => None };
    let mut numbers = Map::new();
    let mut stated = Vec::new();
    let mut take = |name: &str, own: Option<f64>, chosen: Option<f64>, other: f64| {
        if own.is_some() { stated.push(name.to_string()) }
        let v = own.or(chosen).unwrap_or(other);
        numbers.insert(name.into(), json!(v));
        v
    };
    let states = take("states", fact(states_key).or(spread), make.states.map(f64::from), 2.0);
    let index = take("index", value("modulation_index").and_then(middle).or_else(index), make.index, 0.0);
    let bt = take("bt", fact("bt"), make.bt, 0.0);
    let roll = take("roll", fact("roll_off"), make.roll, 0.0);
    let d = draw(&Wave { kind, states: states as usize, index, bt, roll, snr: f64::INFINITY });
    let steady = d.crest < 0.05;
    if let Some(false) = value("constant_envelope").and_then(Value::as_bool).map(|said| said == steady) {
        return Err(format!("says constant_envelope is {}, and the envelope of its wave rises {:.1} dB over its mean", !steady, d.crest));
    }
    let (of, hertz) = unit(kind, states, index, &fact);
    let round = |v: f64, by: f64| (v * by).round() / by;
    let mut out = json!({ "kind": make.kind, "code": code });
    let map = out.as_object_mut().expect("a map");
    map.extend(numbers);
    map.insert("stated".into(), json!(stated));
    map.insert("unit".into(), json!(of));
    map.extend(hertz.map(|h| ("hertz".to_string(), json!(h))));
    map.insert("occupied".into(), json!(round(d.occupied, 1000.0)));
    map.insert("crest".into(), json!(round(d.crest, 10.0).abs()));
    Ok(out)
}
