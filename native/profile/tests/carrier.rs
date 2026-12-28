//! Where a protocol's receiver works. native/tests/carrier.rs asks algoglyph's own receiver the same, and
//! native/tests/proven.rs replays the cases of proofs/Waveglass/Carrier.lean.
use serde_json::{json, Value};
use waveglass_profile::carrier::{needs, reads, RATE_MAX};

const HZ: i64 = 1_090_000_000;
fn records() -> Vec<Value> {
    let all: Value = serde_json::from_str(include_str!("../../../server/protocols.json")).unwrap();
    all["protocols"].as_array().unwrap().clone()
}

#[test]
fn a_carrier_is_read_with_its_room_on_both_sides_and_up_to_the_highest_rate() {
    let record = json!({ "radio": { "mhz": 1090, "within": 1 } });
    for (rate, off, want) in [(2_000_000, 0, true), (2_000_000, 1, false), (2_400_000, 200_000, true), (2_400_000, -200_001, false), (RATE_MAX, 4_000_000, true), (RATE_MAX + 2, 0, false)] {
        assert_eq!(reads(&record, rate, HZ + off), want, "{rate} S/s, {off} Hz off");
    }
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
