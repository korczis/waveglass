//! The check of every record that comes from outside, against its JSON Schema (server/*.schema.json).
//!
//! The server reads what it is sent with it, and driver.rs, in the page too, a driver of one's own.
//! Only the keywords below are read, and a rule with another one is refused, never half checked.
use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};

use regex_lite::Regex;
use serde_json::Value;

const KNOWN: &[&str] = &[
    "$schema", "$id", "$comment", "title", "description", "type", "const", "enum", "pattern", "minimum", "maximum", "multipleOf",
    "minLength", "maxLength", "minItems", "maxItems", "uniqueItems", "items", "required", "properties", "additionalProperties", "oneOf",
];

/// Whether `text` holds the pattern. The patterns are the schemas' own, so each is compiled once and kept.
fn holds(pattern: &str, text: &str) -> Result<bool, String> {
    static READ: Mutex<Option<HashMap<String, Regex>>> = Mutex::new(None);
    let mut read = READ.lock().unwrap_or_else(PoisonError::into_inner);
    let read = read.get_or_insert_with(HashMap::new);
    if !read.contains_key(pattern) {
        read.insert(pattern.into(), Regex::new(pattern).map_err(|_| format!("a pattern nothing reads: {pattern}"))?);
    }
    Ok(read[pattern].is_match(text))
}

/// JSON has one kind of number: 1 and 1.0 are the same.
fn same(a: &Value, b: &Value) -> bool {
    a == b || a.is_number() && a.as_f64() == b.as_f64()
}

fn is_a(value: &Value, kind: &str) -> bool {
    match kind {
        "object" => value.is_object(),
        "array" => value.is_array(),
        "string" => value.is_string(),
        "boolean" => value.is_boolean(),
        "integer" => value.is_i64() || value.is_u64(),
        "number" => value.is_number(),
        _ => false,
    }
}

/// Whether `value` matches `rule`; else what does not, and where.
pub fn check(value: &Value, rule: &Value, at: &str) -> Result<(), String> {
    let Some(keys) = rule.as_object() else { return Err(format!("{at}: a schema is an object")) };
    if let Some(key) = keys.keys().find(|k| !KNOWN.contains(&k.as_str())) {
        return Err(format!("{at}: a schema keyword nothing checks: {key}"));
    }
    let need = |ok: bool, why: String| if ok { Ok(()) } else { Err(format!("{at} {why}")) };
    if let Some(kind) = rule["type"].as_str() {
        need(is_a(value, kind), format!("must be of type {kind}"))?;
    }
    if let Some(only) = rule.get("const") {
        need(same(value, only), format!("must be {only}"))?;
    }
    if let Some(any) = rule["enum"].as_array() {
        need(any.iter().any(|v| same(value, v)), format!("must be one of {}", rule["enum"]))?;
    }
    if let (Some(pattern), Some(text)) = (rule["pattern"].as_str(), value.as_str()) {
        need(holds(pattern, text)?, format!("must match {pattern}"))?;
    }
    if let Some(text) = value.as_str() {
        let long = text.chars().count() as u64;
        if let Some(least) = rule["minLength"].as_u64() {
            need(long >= least, format!("must have at least {least} character(s)"))?;
        }
        if let Some(most) = rule["maxLength"].as_u64() {
            need(long <= most, format!("must have at most {most} character(s)"))?;
        }
    }
    if let Some(n) = value.as_f64() {
        if let Some(least) = rule["minimum"].as_f64() {
            need(n >= least, format!("must be at least {}", rule["minimum"]))?;
        }
        if let Some(most) = rule["maximum"].as_f64() {
            need(n <= most, format!("must be at most {}", rule["maximum"]))?;
        }
        if let Some(step) = rule["multipleOf"].as_f64() {
            need(n % step == 0.0, format!("must be a multiple of {}", rule["multipleOf"]))?;
        }
    }
    if let Some(items) = value.as_array() {
        if let Some(least) = rule["minItems"].as_u64() {
            need(items.len() as u64 >= least, format!("must hold at least {least} item(s)"))?;
        }
        if let Some(most) = rule["maxItems"].as_u64() {
            need(items.len() as u64 <= most, format!("must hold at most {most} item(s)"))?;
        }
        if rule["uniqueItems"] == true {
            need(items.iter().enumerate().all(|(i, a)| items[..i].iter().all(|b| !same(a, b))), "must hold no item twice".into())?;
        }
        if let Some(each) = rule.get("items") {
            for (i, item) in items.iter().enumerate() {
                check(item, each, &format!("{at}[{i}]"))?;
            }
        }
    }
    if let Some(fields) = value.as_object() {
        for key in rule["required"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            need(fields.contains_key(key), format!("must have {key}"))?;
        }
        for (key, item) in fields {
            match rule["properties"].get(key).or(rule.get("additionalProperties")) {
                Some(Value::Bool(allowed)) => need(*allowed, format!("has no field {:?}", key.chars().take(40).collect::<String>()))?,
                Some(field) => check(item, field, &format!("{at}.{key}"))?,
                None => {}
            }
        }
    }
    if let Some(forms) = rule["oneOf"].as_array() {
        need(forms.iter().filter(|form| check(value, form, at).is_ok()).count() == 1, "must match exactly one of its forms".into())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_record_is_held_to_every_keyword() {
        for (rule, right, wrong, why) in [
            (json!({ "type": "object" }), json!({}), json!([]), "x must be of type object"),
            (json!({ "type": "array" }), json!([]), json!({}), "x must be of type array"),
            (json!({ "type": "string" }), json!(""), json!(1), "x must be of type string"),
            (json!({ "type": "boolean" }), json!(true), json!(1), "x must be of type boolean"),
            (json!({ "type": "integer" }), json!(-1), json!(1.5), "x must be of type integer"),
            (json!({ "type": "integer" }), json!(1), json!(true), "x must be of type integer"),
            (json!({ "type": "number" }), json!(1.5), json!("1"), "x must be of type number"),
            (json!({ "const": 1 }), json!(1.0), json!(2), "x must be 1"),
            (json!({ "enum": ["a", 2] }), json!(2), json!("b"), "x must be one of [\"a\",2]"),
            (json!({ "pattern": "^a+$" }), json!("aa"), json!("aa\n"), "x must match ^a+$"),
            (json!({ "minimum": 2 }), json!(2), json!(1.9), "x must be at least 2"),
            (json!({ "maximum": 2 }), json!(2), json!(2.1), "x must be at most 2"),
            (json!({ "multipleOf": 0.5 }), json!(1.5), json!(1.7), "x must be a multiple of 0.5"),
            (json!({ "minLength": 2 }), json!("ab"), json!("č"), "x must have at least 2 character(s)"),
            (json!({ "maxLength": 1 }), json!("č"), json!("ab"), "x must have at most 1 character(s)"),
            (json!({ "minItems": 1 }), json!([0]), json!([]), "x must hold at least 1 item(s)"),
            (json!({ "maxItems": 1 }), json!([0]), json!([0, 1]), "x must hold at most 1 item(s)"),
            (json!({ "uniqueItems": true }), json!([1, 2]), json!([1, 1.0]), "x must hold no item twice"),
            (json!({ "items": { "type": "string" } }), json!(["a"]), json!(["a", 1]), "x[1] must be of type string"),
            (json!({ "required": ["a"] }), json!({ "a": 1 }), json!({ "b": 1 }), "x must have a"),
            (json!({ "properties": { "a": { "minimum": 1 } } }), json!({ "a": 1, "b": 0 }), json!({ "a": 0 }), "x.a must be at least 1"),
            (json!({ "properties": { "a": {} }, "additionalProperties": false }), json!({ "a": 1 }), json!({ "b": 1 }), "x has no field \"b\""),
            (json!({ "additionalProperties": { "type": "string" } }), json!({ "a": "b" }), json!({ "a": 1 }), "x.a must be of type string"),
            (json!({ "oneOf": [{ "minimum": 5 }, { "maximum": 3 }] }), json!(6), json!(4), "x must match exactly one of its forms"),
            (json!({ "oneOf": [{ "minimum": 1 }, { "maximum": 3 }] }), json!(6), json!(2), "x must match exactly one of its forms"),
        ] {
            assert_eq!(check(&right, &rule, "x"), Ok(()), "{rule} {right}");
            assert_eq!(check(&wrong, &rule, "x"), Err(why.into()), "{rule} {wrong}");
        }
    }

    #[test]
    fn a_schema_it_cannot_read_passes_nothing() {
        for (rule, why) in [
            (json!({ "format": "date" }), "x: a schema keyword nothing checks: format"),
            (json!({ "type": "text" }), "x must be of type text"),
            (json!({ "pattern": "(" }), "a pattern nothing reads: ("),
            (json!([]), "x: a schema is an object"),
        ] {
            assert_eq!(check(&json!("a"), &rule, "x"), Err(why.into()));
        }
    }
}
