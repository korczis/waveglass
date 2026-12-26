//! The shape of a frame: how many bits it has and what stands around them.
use super::bits::written;
use super::pair;
use serde_json::Value;

/// What a record says of the row its bits stand in.
pub(super) struct Frame {
    /// The bits of the frame itself.
    pub bits: usize,
    /// How often it is sent in one burst.
    pub repeats: u64,
    /// The fewest and the most ones that may stand before a row without a mark.
    pub lead: Option<[usize; 2]>,
    /// How many bits may follow the frame that nobody knows the meaning of.
    pub tail: usize,
    /// The bits that stand right before the frame, where the coding has no mark: the end of its preamble.
    pub sync: Vec<bool>,
}

impl Frame {
    /// The frame of a record, or nothing where it states no number of bits.
    pub fn of(record: &Value) -> Option<Frame> {
        let f = &record["frame"];
        Some(Frame {
            bits: f["bits"].as_u64()? as usize,
            repeats: f["repeats"].as_u64().unwrap_or(1),
            lead: f["lead"].is_array().then(|| pair(&f["lead"]).map(|x| x as usize)),
            tail: f["tail"].as_u64().unwrap_or(0) as usize,
            sync: f["after"].is_array().then(|| pair(&f["after"])).map_or(Vec::new(), |[n, v]| written(v as u64, n as usize)),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_frame_is_what_its_record_says() {
        let f = Frame::of(&json!({ "frame": { "bits": 40, "repeats": 2, "lead": [6, 9], "tail": 3, "after": [8, 0x2d] } })).unwrap();
        assert_eq!((f.bits, f.repeats, f.lead, f.tail, f.sync), (40, 2, Some([6, 9]), 3, written(0x2d, 8)));
        let bare = Frame::of(&json!({ "frame": { "bits": 24 } })).unwrap();
        assert_eq!((bare.repeats, bare.lead, bare.tail, bare.sync.len()), (1, None, 0, 0));
        assert!(Frame::of(&json!({ "frame": {} })).is_none());
    }
}
