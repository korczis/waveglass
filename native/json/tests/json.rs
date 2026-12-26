//! What a page and a wasm module hand each other, driven through the raw interface as the page drives it.
use json_abi::{alloc, answered, free};
use serde_json::{json, Value};

/// Writes `raw`, asks, reads the length and the bytes, and frees both, as src/bands.js does.
fn ask(raw: &[u8], by: fn(&str) -> Value) -> Value {
    unsafe {
        let asked = alloc(raw.len());
        std::ptr::copy_nonoverlapping(raw.as_ptr(), asked, raw.len());
        let said = answered(asked, raw.len(), by);
        free(asked, raw.len());
        let len = u32::from_le_bytes(std::slice::from_raw_parts(said, 4).try_into().unwrap()) as usize;
        let answer = serde_json::from_slice(std::slice::from_raw_parts(said.add(4), len)).unwrap();
        free(said, len + 4);
        answer
    }
}

#[test]
fn a_question_comes_whole_and_so_does_its_answer() {
    let echo = |text: &str| json!({ "said": text });
    for text in ["", "{}", "žluťoučký kůň", &"x".repeat(100_000)] {
        assert_eq!(ask(text.as_bytes(), echo), json!({ "said": text }));
    }
    assert_eq!(ask(b"a\xffb", echo), json!({ "said": "a\u{fffd}b" }), "what is no text is no crash");
}
