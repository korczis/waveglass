//! A national frequency plan as data. `tables` opens what the regulator publishes, `plan` checks and
//! joins it, `text` writes it down; src/allocations.js asks it. Nothing here knows a frequency or a name: what
//! is said comes from the regulator's tables, and what a use is to a listener from allocations/uses.rhai.
pub mod csv;
pub mod remarks;

use csv::{rows, Row};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::io::{Cursor, Read};

pub type Tables = HashMap<String, Vec<Row>>;
type Answer<T> = Result<T, String>;

/// A half-open piece of the spectrum, whole hertz. A single frequency has both ends equal.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Span {
    pub from: u64,
    pub to: u64,
}

/// Every table of the regulator's archive, by its file name.
pub fn tables(zip: &[u8]) -> Answer<Tables> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| format!("no archive: {e}"))?;
    let mut out = Tables::new();
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| format!("the archive is damaged: {e}"))?;
        let path = file.name().to_string();
        let Some(name) = path.rsplit('/').next().and_then(|n| n.strip_suffix(".csv")) else { continue };
        let mut text = String::new();
        file.read_to_string(&mut text).map_err(|e| format!("{path}: {e}"))?;
        out.insert(name.to_string(), rows(name, &text)?);
    }
    Ok(out)
}

fn table<'a>(t: &'a Tables, name: &str) -> Answer<&'a Vec<Row>> {
    t.get(name).ok_or_else(|| format!("the table {name} is missing"))
}

fn cell<'a>(row: &'a Row, key: &str) -> Answer<&'a str> {
    row.get(key).map(String::as_str).ok_or_else(|| format!("the column {key} is missing"))
}

fn hertz(row: &Row, key: &str) -> Answer<Option<u64>> {
    match cell(row, key)? {
        "" => Ok(None),
        v => v.parse().map(Some).map_err(|_| format!("{key} is whole hertz, not {v}")),
    }
}

/// Of every row its text in both languages: `{ "cs": …, "en": … }`, by the row's number.
fn said(t: &Tables, name: &str, column: &str) -> Answer<HashMap<String, Value>> {
    let mut out: HashMap<String, Value> = HashMap::new();
    for row in table(t, &format!("{name}_translation"))? {
        let texts = out.entry(cell(row, "translatable_id")?.to_string()).or_insert_with(|| json!({}));
        texts[cell(row, "locale")?] = cell(row, column)?.trim().into();
    }
    Ok(out)
}

fn named<'a>(texts: &'a HashMap<String, Value>, what: &str, id: &str) -> Answer<&'a Value> {
    texts.get(id).filter(|v| v["cs"].is_string() && v["en"].is_string()).ok_or_else(|| format!("{what} {id} has no name in both languages"))
}

/// Pieces that overlap or touch are one; a single frequency stays by itself unless a piece holds it.
pub fn merged(mut spans: Vec<Span>) -> Vec<Span> {
    spans.sort();
    let mut out: Vec<Span> = Vec::new();
    for s in spans {
        match out.last_mut() {
            Some(l) if s.from < l.to || s == *l || (s.from == l.to && s.to > s.from && l.to > l.from) => l.to = l.to.max(s.to),
            _ => out.push(s),
        }
    }
    out
}

/// The blocks of the plan end to end. One that runs into the next ends where the next begins, and is
/// told; a hole is refused, because a plan says something of every frequency.
fn end_to_end(blocks: &mut [(Span, String)]) -> Answer<Vec<Value>> {
    blocks.sort();
    let mut told = Vec::new();
    for i in 1..blocks.len() {
        let next = blocks[i].0;
        let own = &mut blocks[i - 1].0;
        if own.to < next.from {
            return Err(format!("the plan says nothing from {} to {} Hz", own.to, next.from));
        }
        if own.to > next.from {
            told.push(json!({ "from": own.from, "to": own.to, "ends": next.from }));
            own.to = next.from;
        }
    }
    match blocks.iter().find(|(s, _)| s.from >= s.to) {
        Some((s, _)) => Err(format!("a block from {} to {} Hz holds nothing", s.from, s.to)),
        None => Ok(told),
    }
}

/// The channels of each use in the order they end. One that begins inside the one before begins where
/// that ends, and is told; the same channel in two rows is one.
fn beside(mut channels: Vec<(String, Span, String)>, told: &mut Vec<Value>) -> Answer<Vec<(String, Span, String)>> {
    channels.sort_by(|a, b| (&a.0, a.1.to, a.1.from, &a.2).cmp(&(&b.0, b.1.to, b.1.from, &b.2)));
    channels.dedup();
    for i in 1..channels.len() {
        let (before, own) = (channels[i - 1].clone(), &mut channels[i]);
        if own.0 == before.0 && own.1.from < before.1.to {
            if before.1.to == own.1.to {
                return Err(format!("the channels {} and {} of the use {} are one place", before.2, own.2, own.0));
            }
            told.push(json!({ "from": own.1.from, "to": own.1.to, "channel": own.2, "begins": before.1.to }));
            own.1.from = before.1.to;
        }
    }
    channels.sort_by(|a, b| (a.1, &a.0).cmp(&(b.1, &b.0)));
    Ok(channels)
}

/// Which kind each use is of, and how it is received: `{ use: { kind, mode?, panels? } }`.
fn kinds(rules: &str, uses: &BTreeSet<String>) -> Answer<(Map<String, Value>, HashMap<String, Value>)> {
    let answer = waveglass_rhai::eval(rules);
    let all = answer["ok"].as_object().ok_or_else(|| format!("uses.rhai: {}", answer["error"]))?;
    let (mut labels, mut of) = (Map::new(), HashMap::new());
    for (kind, k) in all {
        labels.insert(kind.clone(), k["label"].clone());
        for (id, how) in k["uses"].as_object().ok_or_else(|| format!("uses.rhai: {kind} lists no uses"))? {
            let mut how = how.clone();
            how["kind"] = kind.clone().into();
            let limits = how["heard"].as_array().map(|h| h.iter().filter_map(Value::as_f64).collect::<Vec<f64>>());
            match (how["mode"].is_string(), limits.as_deref()) {
                (true, Some([from, to])) if from < to => how["heard"] = json!([(from * 1e6).round() as u64, (to * 1e6).round() as u64]),
                (false, None) if how.get("mode").is_none() => {}
                _ => return Err(format!("uses.rhai: the use {id} has a mode and the limits it is heard in, or neither")),
            }
            if of.insert(id.clone(), how).is_some() {
                return Err(format!("uses.rhai: the use {id} is of two kinds"));
            }
        }
    }
    match uses.iter().find(|id| !of.contains_key(*id)) {
        Some(id) => Err(format!("uses.rhai: no kind lists the use {id}")),
        None => Ok((labels, of)),
    }
}

/// The whole plan, checked and joined. `source` says whose it is; `digest` changes only when what is
/// said changes, not with the day of the export.
pub fn plan(t: &Tables, source: &Value, rules: &str) -> Answer<Value> {
    let (service_name, use_name) = (said(t, "service", "name")?, said(t, "application", "name")?);
    let (licence_name, licence_url) = (said(t, "licence", "name")?, said(t, "licence", "document_url")?);
    let (page, addition) = (said(t, "frequency", "url")?, said(t, "allocation", "addition")?);

    let mut blocks = Vec::new();
    for row in table(t, "frequency")? {
        let ends = (hertz(row, "start")?, hertz(row, "end")?);
        let (Some(from), Some(to)) = ends else { return Err(format!("block {} has no limits", cell(row, "id")?)) };
        blocks.push((Span { from, to }, cell(row, "id")?.to_string()));
    }
    let as_published: HashMap<String, Span> = blocks.iter().map(|(s, id)| (id.clone(), *s)).collect();
    let mut corrected = end_to_end(&mut blocks)?;
    let within = |id: &str| as_published.get(id).copied().ok_or_else(|| format!("a row names the block {id}, which is not there"));

    let mut services: HashMap<&str, Vec<Value>> = HashMap::new();
    let mut served = BTreeSet::new();
    for row in table(t, "allocation")? {
        let (block, service) = (cell(row, "frequency_id")?, cell(row, "service_id")?);
        let at = within(block)?;
        if service.is_empty() {
            corrected.push(json!({ "from": at.from, "to": at.to, "row": cell(row, "id")?, "empty": true }));
            continue;
        }
        named(&service_name, "the service", service)?;
        served.insert(service.to_string());
        let mut one = json!({ "service": service, "primary": match cell(row, "category_id")? { "" => Value::Null, c => (c == "1").into() } });
        if let Some(a) = addition.get(cell(row, "id")?).filter(|a| a["cs"].as_str().is_some_and(|s| !s.is_empty())) {
            one["but"] = a.clone();
        }
        let list = services.entry(block).or_default();
        if !list.contains(&one) {
            list.push(one);
        }
    }

    let remark = said(t, "plan", "additional_info")?;
    let (mut channels, mut rasters) = (Vec::new(), BTreeMap::<(String, u64), Vec<Span>>::new());
    let mut spans: BTreeMap<(String, String), Vec<Span>> = BTreeMap::new();
    for row in table(t, "plan")? {
        let (block, id) = (within(cell(row, "frequency_id")?)?, cell(row, "application_id")?);
        if id.is_empty() {
            continue; // the row says who has priority, which the services say already
        }
        let span = Span { from: hertz(row, "section_start")?.unwrap_or(block.from), to: hertz(row, "section_end")?.unwrap_or(block.to) };
        if span.from > span.to {
            return Err(format!("the use {id} runs backwards from {} Hz", span.from));
        }
        let note = |lang: &str| remark.get(row.get("id").map_or("", String::as_str)).and_then(|r| r[lang].as_str()).unwrap_or("");
        if let (Some(name), false) = (remarks::channel(note("cs")), cell(row, "section_start")?.is_empty()) {
            if remarks::channel(note("en")).is_some_and(|en| en != name) {
                return Err(format!("the row {} names the channel {name} in one language and another in the other", cell(row, "id")?));
            }
            channels.push((id.to_string(), span, name));
        }
        if let Some(hz) = remarks::spacing(note("cs")) {
            rasters.entry((id.to_string(), hz)).or_default().push(span);
        }
        spans.entry((id.to_string(), cell(row, "licence_id")?.to_string())).or_default().push(span);
    }
    let used: BTreeSet<String> = spans.keys().map(|(id, _)| id.clone()).collect();
    let (labels, how) = kinds(rules, &used)?;

    let mut places = Vec::new();
    for ((id, licence), list) in &spans {
        for s in merged(list.clone()) {
            places.push((s, id.clone(), licence.clone()));
        }
    }
    places.sort();
    let numbered = |ids: BTreeSet<String>| {
        let mut v: Vec<String> = ids.into_iter().collect();
        v.sort_by_key(|id| id.parse::<u64>().unwrap_or(u64::MAX));
        v
    };
    let mut uses = Map::new();
    for id in numbered(used) {
        let mut one = json!({ "name": named(&use_name, "the use", &id)? });
        one.as_object_mut().expect("a map").extend(how[&id].as_object().expect("a map").clone());
        uses.insert(id, one);
    }
    let mut licences = Map::new();
    for id in numbered(places.iter().map(|(_, _, l)| l.clone()).filter(|l| !l.is_empty()).collect()) {
        licences.insert(id.clone(), json!({ "name": named(&licence_name, "the licence", &id)?["cs"], "url": licence_url[&id]["cs"] }));
    }
    let mut names = Map::new();
    for id in numbered(served) {
        names.insert(id.clone(), service_name[&id].clone());
    }
    let blocks: Vec<Value> = blocks.iter().map(|(s, id)| {
        json!({ "from": s.from, "to": s.to, "page": page.get(id).cloned().unwrap_or(json!({})), "services": services.remove(id.as_str()).unwrap_or_default() })
    }).collect();
    let places: Vec<Value> = places.iter().map(|(s, id, l)| if l.is_empty() { json!([s.from, s.to, id]) } else { json!([s.from, s.to, id, l]) }).collect();
    let channels: Vec<Value> = beside(channels, &mut corrected)?.into_iter().map(|(id, s, name)| json!([s.from, s.to, id, name])).collect();
    let mut steps: Vec<(Span, String, u64)> = rasters.into_iter().flat_map(|((id, hz), l)| merged(l).into_iter().map(move |s| (s, id.clone(), hz))).collect();
    steps.sort();
    let steps: Vec<Value> = steps.into_iter().map(|(s, id, hz)| json!([s.from, s.to, id, hz])).collect();
    let mut out = json!({ "source": source, "corrected": corrected, "kinds": labels, "services": names, "uses": uses, "licences": licences, "blocks": blocks, "places": places, "channels": channels, "steps": steps });
    let mut content = out.clone();
    content["source"] = Value::Null;
    let digest: String = Sha256::digest(content.to_string()).iter().map(|b| format!("{b:02x}")).collect();
    out["source"]["digest"] = digest.into();
    Ok(out)
}

/// The plan as a file: one line to a use, a block and a place, so that a change reads as what changed.
pub fn text(plan: &Value) -> String {
    let lines = |v: &Value| -> String {
        let one: Vec<String> = match v {
            Value::Object(m) => m.iter().map(|(k, v)| format!("  {}: {v}", Value::from(k.as_str()))).collect(),
            other => other.as_array().into_iter().flatten().map(|v| format!("  {v}")).collect(),
        };
        one.join(",\n")
    };
    let parts: Vec<String> = plan.as_object().into_iter().flatten().map(|(k, v)| {
        let (open, close) = if v.is_object() { ('{', '}') } else { ('[', ']') };
        format!(" \"{k}\": {open}\n{}\n {close}", lines(v))
    }).collect();
    format!("{{\n{}\n}}\n", parts.join(",\n"))
}
