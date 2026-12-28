//! What a protocol's record must be beyond its schema (server/protocol.schema.json, ADR 0009). The build, a server
//! that takes a record while it runs and the page all ask this one file, so none of them takes what another refuses.
//!
//!   wrong(record, kinds)     what is wrong with a record that meets the schema, a sentence each
//!   complete(id, record, kinds)   the record with its id, and each field with the range of its kind
//!   proven(record)           what its own example says against it
//!   collides(records)        examples another record reads, though neither names the other
//!
//! Every number is taken as it comes: a record that was never held to the schema is refused or read, never a panic.
use std::collections::HashSet;

use serde_json::{json, Map, Value};

use crate::protocol;

/// What a record gives under `key`, whether it gives anything there.
fn has(v: &Value, key: &str) -> bool {
    v.get(key).is_some_and(|x| !x.is_null())
}
fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v[key].as_array().map(Vec::as_slice).unwrap_or(&[])
}
fn int(v: &Value) -> i64 {
    v.as_i64().or_else(|| v.as_f64().map(|x| x as i64)).unwrap_or(0)
}
fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}
/// How many numbers so many bits hold; nothing for a field without a width.
fn room(bits: &Value) -> Option<i64> {
    bits.as_i64().map(|b| 1i64 << b.clamp(0, 62))
}
/// Whether `v` is a number that does not fit `bits`.
fn past(v: &Value, bits: &Value) -> bool {
    v.is_number() && room(bits).is_some_and(|n| int(v) >= n)
}
fn keys(v: &Value) -> impl Iterator<Item = &str> {
    v.as_object().into_iter().flatten().map(|(k, _)| k.as_str())
}
fn sums(r: &Value) -> Vec<&Value> {
    list(r, "checks").iter().filter(|c| c["kind"] != "agree").collect()
}

/// Whether a length could be read as either of two times of the line.
fn meet(a: f64, b: f64, t: f64) -> bool {
    a * (1.0 + t) >= b * (1.0 - t) && b * (1.0 + t) >= a * (1.0 - t)
}

/// How many values a field has that is no number of plain bits: symbols of three states, or one of a list.
fn choices(f: &Value) -> Option<i64> {
    if has(f, "digits") {
        let most = list(f, "digits").iter().map(int).max().unwrap_or(0);
        return Some((most.max(0) + 1).saturating_pow((int(&f["bits"]).clamp(0, 64) / 2) as u32));
    }
    has(f, "of").then(|| list(f, "of").len() as i64)
}

/// Where the bits stand that are above a field's own, and how many.
fn high(f: &Value) -> (i64, i64) {
    (int(&f["high"][0]), int(&f["high"][1]))
}
/// What is wrong with a number that stands in two places: its upper bits are spare where they stand, so that
/// nothing else reads them.
fn split(fields: &[Value]) -> Vec<String> {
    let mut spare = HashSet::new();
    let mut at = 0;
    for f in fields {
        let wide = int(&f["bits"]).clamp(0, 512);
        if f["spare"] == true {
            spare.extend(at..at + wide);
        }
        at += wide;
    }
    let mut out = Vec::new();
    for (i, f) in fields.iter().enumerate().filter(|(_, f)| has(f, "high")) {
        let (from, more) = high(f);
        if !has(f, "name") || keys(f).any(|k| !["name", "bits", "high", "signed", "scale", "add", "min", "max"].contains(&k)) {
            out.push(format!("fields[{i}] stands in two places: it is a plain number with a name"));
        }
        if more < 1 || int(&f["bits"]) + more > 32 || !(from..from + more.clamp(0, 512)).all(|bit| spare.remove(&bit)) {
            out.push(format!("fields[{i}]: its high bits are spare ones of the frame, no other field's, and 32 with its own at most"));
        }
    }
    out
}

/// What is wrong with a field of symbols, each two bits of the frame (`line.open`).
fn symbols(f: &Value, open: bool, from: i64, at: &str) -> Vec<String> {
    let mut out = Vec::new();
    if !has(f, "digits") && f["tristate"] != true {
        return out;
    }
    let mut known: Vec<i64> = list(f, "digits").iter().map(int).filter(|d| *d >= 0).collect();
    known.sort_unstable();
    if !open {
        out.push(format!("{at} is of symbols: the line says in open which two bits an open pin is"));
    }
    if int(&f["bits"]) % 2 != 0 || from % 2 != 0 {
        out.push(format!("{at}: a symbol is two bits, and begins at an even one"));
    }
    if has(f, "digits") {
        let plain: Vec<_> = ["tristate", "of", "signed", "magnitude", "bcd", "little", "flip", "fahrenheit", "fixed", "check", "spare"].into_iter().filter(|k| has(f, k)).collect();
        if !plain.is_empty() {
            out.push(format!("{at} is of symbols, so it has no {}", plain.join(", no ")));
        }
        if known.len() < 2 || known.iter().enumerate().any(|(i, d)| *d != i as i64) {
            out.push(format!("{at}: its digits are 0 and 1, or 0, 1 and 2, each for one state"));
        }
    }
    out
}

/// The fields that name what the device says, each with a meaning and once.
fn named(r: &Value, kinds: &Value, more: &dyn Fn(&Value, &Value, &str) -> Option<String>) -> Vec<String> {
    let (mut out, mut seen) = (Vec::new(), HashSet::new());
    for (i, f) in list(r, "fields").iter().enumerate() {
        let at = format!("fields[{i}]");
        let any = |ks: &[&str]| ks.iter().any(|k| has(f, k));
        let silent = if has(f, "check") { Some(("check", "the check")) } else if has(f, "spare") { Some(("spare", "spare")) } else if has(f, "of") && !has(f, "name") { Some(("of", "one of its numbers")) } else { None };
        if has(f, "only") && (keys(f).any(|k| !["name", "bits", "only"].contains(&k)) || !has(f, "name") || list(f, "only").iter().any(|v| past(v, &f["bits"]))) {
            out.push(format!("{at} is only one of its numbers: it has a name, bits and numbers that fit them"));
        }
        if let Some((key, _)) = silent.filter(|(key, _)| keys(f).any(|k| k != "bits" && k != *key)) {
            out.push(format!("{at} is {}: it has bits and nothing else", if key == "check" { "the check" } else if key == "spare" { "spare" } else { "one of its numbers" }));
        }
        if list(f, "of").iter().any(|v| past(v, &f["bits"])) {
            out.push(format!("{at}: not every number of it fits its {} bits", f["bits"]));
        }
        if silent.is_some() {
            continue;
        }
        if has(f, "of") && any(&["signed", "magnitude", "bcd", "lsb", "little", "absent"]) {
            out.push(format!("{at} is one of a list: its bits are compared as they stand"));
        }
        let (on, bits) = (|k: &str| f[k] == true, int(&f["bits"]));
        if on("little") && (on("lsb") || on("bcd")) {
            out.push(format!("{at} has one order of bits at most"));
        }
        if (on("little") && bits % 8 != 0) || (on("bcd") && bits % 4 != 0) {
            out.push(format!("{at}: {bits} bits are no whole {}", if on("bcd") { "digits" } else { "bytes" }));
        }
        if on("fahrenheit") && !has(f, "scale") {
            out.push(format!("{at}: degrees Fahrenheit need a scale"));
        }
        if on("flip") && bits != 1 && choices(f) != Some(2) {
            out.push(format!("{at}: only a single bit is turned over"));
        }
        if on("signed") && on("magnitude") {
            out.push(format!("{at} has two ways to be negative"));
        }
        if past(&f["absent"], &f["bits"]) {
            out.push(format!("{at}: absent does not fit its {bits} bits"));
        }
        if has(f, "fixed") {
            if has(f, "name") || past(&f["fixed"], &f["bits"]) {
                out.push(format!("{at} is fixed: it has no name and fits its {bits} bits"));
            }
            continue;
        }
        let name = f["name"].as_str().unwrap_or("nothing");
        let kind = &kinds[name];
        if kind.is_null() {
            out.push(format!("{at} is named {name}, which server/kinds.json does not know: {}", keys(kinds).collect::<Vec<_>>().join(", ")));
            continue;
        }
        let inside = |v: &Value| has(kind, "min") && num(v) >= num(&kind["min"]) && (!has(kind, "max") || num(v) < num(&kind["max"]));
        if has(f, "min") && !inside(&f["min"]) {
            let to = if has(kind, "max") { format!(" to {}", kind["max"]) } else { String::new() };
            out.push(if has(kind, "min") { format!("{at}: its min is inside what {name} can be, from {}{to}", kind["min"]) } else { format!("{at}: {name} has no least, so no min") });
        }
        if !seen.insert(name) {
            out.push(format!("{at} names {name} again"));
        }
        out.extend(more(f, kind, &at));
    }
    out
}

/// What is wrong with a record that meets the schema.
pub fn wrong(r: &Value, kinds: &Value) -> Vec<String> {
    const TIMING: [&str; 3] = ["line", "frame", "checks"];
    let kind = r["radio"]["kind"].as_str().unwrap_or("nothing");
    let (says, example): (&[&str], _) = match kind {
        "ook" => (&TIMING, "raw"),
        "mode-s" => (&[], "frames"),
        _ => return vec![format!("nothing here reads a radio of the kind {kind}")],
    };
    let mut out: Vec<String> = says.iter().filter(|k| !has(r, k)).map(|k| format!("{k} is missing")).collect();
    out.extend(TIMING.iter().filter(|k| has(r, k) && !says.contains(k)).map(|k| format!("{k} is not for {kind} to say")));
    if !has(&r["example"], example) {
        out.push(format!("example.{example} is missing"));
    }
    if !out.is_empty() {
        return out;
    }
    let mut out = if kind == "ook" { bursts(r, kinds) } else { mode_s(r, kinds) };
    if has(r, "panel") {
        out.extend(crate::panel::wrong(&r["panel"], list(r, "fields"), kinds));
    }
    out
}

fn mode_s(r: &Value, kinds: &Value) -> Vec<String> {
    let mut out = named(r, kinds, &|f, _, at| has(f, "bits").then(|| format!("{at} has a width: the standard places the fields of Mode S")));
    let frame = |x: &&Value| !x.as_str().is_some_and(|x| x.len() == 28 && x.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')));
    out.extend(list(&r["example"], "frames").iter().filter(frame).map(|x| format!("{} is no frame of 14 bytes in hexadecimal", x.as_str().unwrap_or_default())));
    out
}

/// A number as so many bits, the highest first.
fn bits_of(n: i64, wide: i64) -> Vec<bool> {
    (0..wide.clamp(0, 512)).rev().map(|k| k < 63 && n >> k & 1 == 1).collect()
}
/// The cells some bits are.
fn cells(line: &Value, bits: &[bool]) -> Vec<bool> {
    if line["code"] == "nrz" {
        return bits.to_vec();
    }
    let on = line["first"] != "gap";
    bits.iter().flat_map(|b| [*b == on, *b != on]).collect()
}
/// Whether cells say the same over and over, at most four at a time: a preamble, not its end.
fn periodic(cells: &[bool]) -> bool {
    (1..=4).any(|p| cells.iter().enumerate().all(|(i, c)| i < p || *c == cells[i - p]))
}
/// The most zeros a row of a record can have one after another: what is not constant may be a zero.
fn quiet(r: &Value) -> i64 {
    let after = &r["frame"]["after"];
    let mut row = bits_of(int(&after[1]), int(&after[0]));
    for f in list(r, "fields") {
        row.extend(bits_of(if has(f, "fixed") { int(&f["fixed"]) } else { 0 }, int(&f["bits"])));
    }
    row.split(|b| *b).map(<[bool]>::len).max().unwrap_or(0) as i64
}

/// What a line says of its coding: pairs of a pulse and a gap, or cells of one length.
fn lined(r: &Value) -> Vec<String> {
    let (line, frame) = (&r["line"], &r["frame"]);
    let cell = has(line, "code");
    let (needs, may): (&[&str], &[&str]) = match (cell, line["code"] == "manchester") {
        (true, true) => (&["cell", "gap"], &["first"]),
        (true, false) => (&["cell", "gap"], &[]),
        _ => (&["zero", "one"], &["mark", "unit", "first", "complement", "open"]),
    };
    let what = line["code"].as_str().unwrap_or("a line of pairs");
    let mut out: Vec<String> = needs.iter().filter(|k| !has(line, k)).map(|k| format!("{what} needs line.{k}")).collect();
    out.extend(keys(line).filter(|k| !["code", "tolerance"].contains(k) && !needs.contains(k) && !may.contains(k)).map(|k| format!("{what} has no line.{k}")));
    let ends = ["lead", "tail"];
    if line["complement"] == true && !cell {
        if !has(line, "mark") || line["first"] == "gap" {
            out.push("a line of bits and complements has a mark, and its pulses first".into());
        }
        out.extend(ends.iter().filter(|k| has(frame, k)).map(|k| format!("a line of bits and complements has no frame.{k}")));
    }
    if !cell {
        if has(frame, "after") {
            out.push("frame.after is for a coding of cells: pairs have a mark or a lead".into());
        }
        return out;
    }
    let (wide, after) = (int(&frame["after"][0]), int(&frame["after"][1]));
    if !has(frame, "after") {
        out.push(format!("{what} needs frame.after: the bits right before the frame"));
    } else if !(12..=32).contains(&wide) || after < 1 || after >= 1 << wide {
        out.push("frame.after is 12 to 32 bits, one of them a one, and the number they are".into());
    } else if periodic(&cells(line, &bits_of(after, wide))) {
        out.push("frame.after only repeats itself, as every preamble does: take in the bits that end it".into());
    }
    out.extend(ends.iter().filter(|k| has(frame, k)).map(|k| format!("{what} has no frame.{k}")));
    if !out.is_empty() {
        return out;
    }
    let gap = (num(&line["gap"]) / num(&line["cell"])).round() as i64;
    let least = if line["code"] == "nrz" { (quiet(r) + 1).min(64) } else { 3 };
    if gap > 64 || gap < least {
        out.push(format!("line.gap is {least} to 64 cells: the silence between two rows, longer than any in one"));
    }
    if sums(r).is_empty() {
        out.push(format!("{what} has no mark that ends a row: only a check in the frame proves one"));
    }
    out
}

fn bursts(r: &Value, kinds: &Value) -> Vec<String> {
    let (fields, line, frame, checks) = (list(r, "fields"), &r["line"], &r["frame"], list(r, "checks"));
    let mut out: Vec<String> = fields.iter().enumerate().filter(|(_, f)| !has(f, "bits")).map(|(i, _)| format!("fields[{i}].bits is missing")).collect();
    if !out.is_empty() {
        return out;
    }
    let bits: i64 = fields.iter().map(|f| int(&f["bits"])).sum();
    if bits != int(&frame["bits"]) {
        out.push(format!("the fields hold {bits} bits, the frame {}", frame["bits"]));
    }
    out.extend(lined(r));
    if !out.is_empty() {
        return out;
    }
    let tolerance = num(&line["tolerance"]);
    let pairs: Vec<&str> = ["zero", "one", "mark"].into_iter().filter(|k| has(line, k)).collect();
    for (i, a) in pairs.iter().enumerate() {
        for b in &pairs[i + 1..] {
            if (0..2).all(|k| meet(num(&line[*a][k]), num(&line[*b][k]), tolerance)) {
                out.push(format!("{a} and {b} cannot be told apart at a tolerance of {}", line["tolerance"]));
            }
        }
    }
    let marked = has(line, "mark");
    if !has(line, "code") && !marked {
        if int(&frame["repeats"]) > 1 || line["first"] == "gap" {
            out.push("without a mark a frame is one row, its pulse first".into());
        }
        if line["zero"][0] == line["one"][0] {
            out.push("without a mark a bit is told by its pulse: the last gap is lost in the silence".into());
        }
    }
    if has(frame, "lead") {
        if marked || int(&frame["lead"][0]) > int(&frame["lead"][1]) {
            out.push("frame.lead is the fewest and the most ones before a row without a mark".into());
        }
        let first = &fields[0]; // the bits add up to a frame, so there is one
        if !has(first, "fixed") || int(&first["fixed"]) >= 1 << (int(&first["bits"]) - 1).clamp(0, 62) {
            out.push("after frame.lead comes a constant that begins with a zero: that is where the ones end".into());
        }
    }
    if has(frame, "tail") && sums(r).is_empty() {
        out.push("frame.tail takes rows of other lengths: only a sum in the frame makes that safe".into());
    }
    let mut from = 0;
    for (i, f) in fields.iter().enumerate() {
        out.extend(symbols(f, has(line, "open"), from, &format!("fields[{i}]")));
        from += int(&f["bits"]);
    }
    out.extend(split(fields));
    out.extend(summed(r, bits));
    let wide: i64 = sums(r).iter().map(|c| int(&c["width"])).sum();
    if wide < 8 && checks.iter().any(|c| has(c, "times") && int(&c["times"]) < 3) {
        out.push("two equal rows prove a reading only beside a sum of 8 bits: ask for 3".into());
    }
    out.extend(checks.iter().filter(|c| int(&c["times"]) > int(&frame["repeats"])).map(|c| format!("{} equal rows are asked for, {} are sent", c["times"], frame["repeats"])));
    out.extend(named(r, kinds, &|f, kind, at| {
        let two = choices(f).or(room(&f["bits"])) == Some(2);
        ((kind["type"] == "boolean") != two).then(|| format!("{at}: {} is a {}, in {} bits", f["name"].as_str().unwrap_or_default(), kind["type"].as_str().unwrap_or_default(), f["bits"]))
    }));
    out
}

/// What each kind of check has to say, and what it may.
fn asked(kind: &str) -> Option<(&'static [&'static str], &'static [&'static str])> {
    Some(match kind {
        "crc" => (&["width", "poly", "init", "over"], &["pad", "fold", "xor", "reflect", "lsb", "little"]),
        "sum" => (&["width", "unit", "over"], &["add", "minus", "pad", "wrap", "lsb", "little"]),
        "xor" => (&["width", "over"], &["xor", "lsb", "little"]),
        "lfsr" => (&["width", "gen", "key", "over"], &["last", "xor", "lsb", "little"]),
        "parity" => (&["width", "over"], &["odd"]),
        "agree" => (&["times"], &[]),
        _ => return None,
    })
}

/// What proves a frame: rows that agree, or a sum in it that covers every bit that says something.
fn summed(r: &Value, bits: i64) -> Vec<String> {
    let (fields, checks, crcs) = (list(r, "fields"), list(r, "checks"), sums(r));
    let mut places = Vec::new(); // where each check stands, and how wide its place is
    let mut at = 0;
    for f in fields {
        if f["check"] == true {
            places.push((at, int(&f["bits"])));
        }
        at += int(&f["bits"]);
    }
    let mut out = Vec::new();
    for c in checks {
        let kind = c["kind"].as_str().unwrap_or("nothing");
        let Some((needs, may)) = asked(kind) else {
            out.push(format!("there is no check {kind}"));
            continue;
        };
        out.extend(needs.iter().filter(|k| !has(c, k)).map(|k| format!("the check {kind} needs {k}")));
        out.extend(keys(c).filter(|k| *k != "kind" && !needs.contains(k) && !may.contains(k)).map(|k| format!("the check {kind} has no {k}")));
    }
    if crcs.len() != places.len() {
        out.push(format!("{} sums are stated and {} stand in the frame: one place for each", crcs.len(), places.len()));
    }
    if !out.is_empty() || crcs.is_empty() {
        return out;
    }
    let over = |c: &Value| (int(&c["over"][0]), int(&c["over"][1]));
    for (i, (c, (at, place))) in crcs.iter().zip(&places).enumerate() {
        let (kind, width, (from, long)) = (c["kind"].as_str().unwrap_or_default(), int(&c["width"]), over(c));
        if *place != width {
            out.push(format!("the sum has {width} bits, its place {place}"));
        }
        out.extend(["poly", "init", "xor", "add", "gen", "key"].iter().filter(|k| past(&c[**k], &c["width"])).map(|k| format!("{k} does not fit {width} bits")));
        if long == 0 {
            out.push(format!("the check {kind} covers no bit"));
        }
        if crcs[..i].contains(c) {
            out.push(format!("the check {kind} is stated twice: the second proves nothing"));
        }
        if kind == "lfsr" && int(&c["gen"]) < 1 << (width - 1).clamp(0, 62) {
            out.push(format!("the generator of a digest has its highest bit of {width} set, or its keys run out"));
        }
        if kind == "parity" && width != 1 {
            out.push("a parity is one bit".into());
        }
        if kind != "parity" && width < 4 {
            out.push(format!("the check {kind} has 4 bits at least"));
        }
        if kind == "xor" && long % width.max(1) != 0 {
            out.push(format!("the xor takes {width} bits at a time, and covers {long}"));
        }
        if c["reflect"] == true && long % 8 != 0 {
            out.push("a reflected remainder is of whole bytes".into());
        }
        if c["little"] == true && (c["lsb"] == true || width % 8 != 0) {
            out.push("the lowest byte comes first in whole bytes, in one order".into());
        }
        if has(c, "fold") && long % int(&c["fold"]).max(1) != 0 {
            out.push(format!("the check folds {} bits at a time, and covers {long}", c["fold"]));
        }
        if c["wrap"] == true && c["minus"] == true {
            out.push("a sum wraps or is taken from nothing, not both".into());
        }
        if kind == "sum" && (long + int(&c["pad"])) % int(&c["unit"]).max(1) != 0 {
            out.push(format!("the sum adds {} bits at a time, and covers {long}", c["unit"]));
        }
        if from + long > bits || (from < at + place && from + long > *at) {
            out.push("the sum covers itself, or bits the frame has not".into());
        }
    }
    let covered = |bit: i64| crcs.iter().any(|c| { let (from, long) = over(c); bit >= from && bit < from + long });
    let mut at = 0;
    for f in fields {
        let wide = int(&f["bits"]);
        let (from, more) = high(f);
        if has(f, "name") && !(at..at + wide).chain(from..from + more).all(covered) {
            out.push(format!("{} stands under no check", f["name"].as_str().unwrap_or_default()));
        }
        at += wide;
    }
    if crcs.iter().map(|c| int(&c["width"])).sum::<i64>() < 8 && crcs.len() == checks.len() {
        out.push("a sum of fewer than 8 bits proves no lone row: ask for equal rows too".into());
    }
    out
}

/// The record with its id, and each field with the ends of its kind.
pub fn complete(id: &str, r: &Value, kinds: &Value) -> Value {
    let mut out = Map::from_iter([("id".to_owned(), json!(id))]);
    out.extend(r.as_object().cloned().unwrap_or_default());
    for f in out.get_mut("fields").and_then(Value::as_array_mut).into_iter().flatten() {
        let kind = &kinds[f["name"].as_str().unwrap_or_default()];
        for end in ["min", "max"] {
            if let (Some(v), Some(f)) = (kind.get(end), f.as_object_mut()) {
                f.entry(end).or_insert_with(|| v.clone()); // a record's own least stands
            }
        }
    }
    out.into()
}

/// 21 and 21.0 are one number.
fn same(a: &Value, b: &Value) -> bool {
    a == b || (a.is_number() && a.as_f64() == b.as_f64())
}

/// What the example of a keyed record says against it: its values make its bits, and its bits its values.
pub fn proven(r: &Value) -> Vec<String> {
    let example = &r["example"];
    let sent = match protocol::encode(r, &example["values"]) {
        Ok(sent) => sent,
        Err(why) => return vec![format!("the example does not encode: {why}")],
    };
    let word = |v: &Value| v.as_str().map_or_else(|| if v.is_null() { "nothing".into() } else { v.to_string() }, str::to_owned);
    if sent["raw"] != example["raw"] {
        return vec![format!("the example's values make {}, not {}", word(&sent["raw"]), word(&example["raw"]))];
    }
    let read = protocol::decode(std::slice::from_ref(r), &json!({ "runs": sent["runs"] })).unwrap_or_default();
    let got = &read[0];
    if got["raw"] != example["raw"] {
        return vec![format!("the example is not read back: {} is", word(&got["raw"]))];
    }
    let mut names: Vec<&str> = keys(&example["values"]).collect();
    names.extend(keys(&got["values"]).filter(|k| !has(&example["values"], k)));
    names.into_iter().filter(|k| !same(&got["values"][*k], &example["values"][*k]))
        .map(|k| format!("the example's {k} is read as {}, not {}", word(&got["values"][k]), word(&example["values"][k]))).collect()
}

/// The examples that a listener could not name: another record reads them, and is no rival its record names, or
/// is not the weaker of the two. Each with the id of the record it is about.
pub fn collides(records: &[Value]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let names = |r: &Value, id: &Value| list(r, "rivals").contains(id);
    for r in records.iter().filter(|r| r["radio"]["kind"] == "ook") {
        let id = r["id"].as_str().unwrap_or_default();
        let sent = protocol::encode(r, &r["example"]["values"]).unwrap_or_default();
        let burst = json!({ "runs": sent["runs"], "hz": num(&r["radio"]["mhz"]) * 1e6 });
        let said = protocol::examine(records, &burst).unwrap_or_default();
        for c in list(&said, "candidates").iter().filter(|c| c["status"] == "valid" && c["protocol"] != r["id"]) {
            // each names the other: nothing in the frame decides, and both say so
            let both = said["status"] == "ambiguous" && records.iter().any(|x| x["id"] == c["protocol"] && names(x, &r["id"]));
            if !names(r, &c["protocol"]) || !(both || said["reading"]["protocol"] == r["id"]) {
                out.push((id.into(), format!("its example is read by {} too", c["protocol"].as_str().unwrap_or_default())));
            }
        }
        out.extend(list(r, "rivals").iter().filter(|x| !records.iter().any(|r| r["id"] == **x)).map(|x| (id.into(), format!("its rival {} is no protocol", x.as_str().unwrap_or_default()))));
    }
    out
}

/// The answer to { op: "admit", record, id, kinds }: what is wrong with a record, or the record made whole. A
/// record with a receiver of its own (Mode S) is proven by who runs that receiver.
pub(crate) fn admit(q: &Value) -> Value {
    let (record, kinds) = (&q["record"], &q["kinds"]);
    let mut said = wrong(record, kinds);
    let whole = complete(q["id"].as_str().unwrap_or_default(), record, kinds);
    if said.is_empty() && record["radio"]["kind"] == "ook" {
        said = proven(&whole);
    }
    if said.is_empty() { json!({ "wrong": [], "record": whole }) } else { json!({ "wrong": said }) }
}
