//! The page's way to the questions: one memory, asked in JSON (native/json).
//!   { op: "begin", bands }                 forgets everything; bands as server/bands.json has them
//!   { op: "see", frame, here }             a frame, and when it came by the page's clock, in seconds
//!   { op: "wait", question, args }         how many seconds to watch first; refuses wrong arguments
//!   { op: "ask", question, args, here }    the answer from what is remembered
//! Each answers { ok } or { error: { message } }.
use std::cell::RefCell;

use serde_json::{json, Map, Value};

use crate::{seconds, Survey};

thread_local! { static SEEN: RefCell<Option<Survey>> = const { RefCell::new(None) }; }

/// Answers one request, in the form the module's head describes.
pub fn call(request: &str) -> Value {
    let told = serde_json::from_str(request).map_err(|e| e.to_string()).and_then(|q: Value| SEEN.with_borrow_mut(|seen| {
        let mut args = q["args"].as_object().cloned().unwrap_or_else(Map::new);
        let (question, here) = (q["question"].as_str().unwrap_or_default(), q["here"].as_f64().unwrap_or(0.0));
        match (q["op"].as_str(), seen) {
            (Some("begin"), seen) => { *seen = Some(Survey::new(&q)); Ok(Value::Null) }
            (Some("wait"), _) => seconds(question, &args).map(|s| json!(s)),
            (Some("see"), Some(s)) => { s.see(&q["frame"], here); Ok(Value::Null) }
            (Some("ask"), Some(s)) => {
                args.insert("seconds".into(), json!(0));
                s.answer(question, &args, || here, |_, _| Ok(()))
            }
            (op, None) => Err(format!("{} before begin", op.unwrap_or_default())),
            (op, _) => Err(format!("no operation {}", op.unwrap_or_default())),
        }
    }));
    told.map_or_else(|message| json!({ "error": { "message": message } }), |v| json!({ "ok": v }))
}
json_abi::exports!(wg_call => call);
