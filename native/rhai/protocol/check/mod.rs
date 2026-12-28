//! What proves a row. A check in the frame is a published rule over its bits (`crc`, `sum`,
//! `xor`, `lfsr`, `parity`); rows that agree are evidence of their own (`agree`). A new rule is a new file here and one line in `proof`.
use super::bits::{ordered, written};
use super::field::width;
use super::list;
use serde_json::Value;

pub(super) mod agree;
mod crc;
mod lfsr;
mod parity;
mod sum;
mod xor;

/// The checks a record's rows carry, in the order they stand in the frame: each with its first bit.
pub(super) fn carried(record: &Value) -> Vec<(usize, &Value)> {
    let mut at = 0;
    let mut places = Vec::new();
    for f in list(record, "fields") {
        if f["check"] == true {
            places.push(at);
        }
        at += width(f);
    }
    places.into_iter().zip(list(record, "checks").iter().filter(|c| c["kind"] != "agree")).collect()
}
/// The bits a check asks for in a row, or None where it covers bits the row has not.
pub(super) fn proof(c: &Value, row: &[bool]) -> Option<Vec<bool>> {
    let n = match c["kind"].as_str()? {
        "crc" => crc::of(c, row),
        "sum" => sum::of(c, row),
        "xor" => xor::of(c, row),
        "lfsr" => lfsr::of(c, row),
        "parity" => parity::of(c, row),
        _ => None,
    }?;
    Some(ordered(c, &written(n, c["width"].as_u64()? as usize)))
}
/// Whether every check in a row is the one its bits make: None for a record that sends none.
pub(super) fn whole(record: &Value, row: &[bool]) -> Option<bool> {
    let checks = carried(record);
    let holds = |(at, c): &(usize, &Value)| proof(c, row).is_some_and(|p| row.get(*at..at + p.len()) == Some(&p[..]));
    (!checks.is_empty()).then(|| checks.iter().all(holds))
}
/// How many bits the checks of a record have together: a row of another device passes them by chance once
/// in two to the power of that.
pub(super) fn bits(record: &Value) -> u64 {
    carried(record).iter().filter_map(|(_, c)| c["width"].as_u64()).sum()
}

#[cfg(test)]
mod tests {
    use super::super::samples::station;
    use super::super::encode;
    use super::*;
    use serde_json::json;

    #[test]
    fn a_check_has_its_place_and_its_bits() {
        let mut wide = station();
        wide["checks"][0]["over"] = json!([0, 99]);
        assert!(encode(&wide, &json!({ "temperature": 1, "humidity": 1 })).unwrap_err().contains("covers bits"));
        let mut unknown = station();
        unknown["checks"][0]["kind"] = json!("oath");
        assert_eq!(whole(&unknown, &[false; 32]), Some(false), "a check of no kind never holds");
        let mut nowhere = station();
        nowhere["fields"][3] = json!({ "bits": 8, "fixed": 0 });
        assert_eq!(whole(&nowhere, &[false; 32]), None);
        assert_eq!((bits(&station()), bits(&nowhere)), (8, 0));
        let mut narrow = station();
        narrow["fields"][3]["bits"] = json!(4);
        assert!(encode(&narrow, &json!({ "temperature": 1, "humidity": 1 })).unwrap_err().contains("wider than its place"));
    }
}
