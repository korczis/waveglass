//! Equal rows: a device that says the same thing several times.
use super::super::list;
use serde_json::Value;

/// How many equal rows the record asks for; one where a check in the frame is its proof.
pub(in super::super) fn needed(record: &Value) -> u64 {
    list(record, "checks").iter().find(|c| c["kind"] == "agree").map_or(1, |c| c["times"].as_u64().unwrap_or(u64::MAX))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_record_says_how_many_rows_it_needs() {
        assert_eq!(needed(&json!({ "checks": [{ "kind": "crc" }, { "kind": "agree", "times": 3 }] })), 3);
        assert_eq!(needed(&json!({ "checks": [{ "kind": "crc" }] })), 1);
        assert_eq!(needed(&json!({ "checks": [{ "kind": "agree" }] })), u64::MAX, "no number: never proven");
    }
}
