//! The knowledge base. A record is one Rhai file; where it lies says what it is a kind of, so
//! `modulations/angle/fsk/gfsk.rhai` is a kind of what `modulations/angle/fsk/index.rhai` describes.
//! `load` reads a tree, checks every record against its contract (record.rs), lets it have from its
//! family what it does not say itself, lets the laws compute or contradict the rest, and puts all in
//! order. Nothing here knows a modulation or a signal.
pub mod record;
mod wave;

use record::{Cite, Fact, Law, Make, Record, Source, Term, Width};
use rhai::{Dynamic, Engine, FnPtr, Map as RhaiMap, AST};
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};
use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

/// The kinds of record, in the order they are worked out: a signal has from its modulation what
/// that already knows. A folder of knowledge/ that is neither here nor one of the shared ones is refused.
pub const KINDS: [(&str, &str); 2] = [("modulations", "modulation"), ("signals", "signal")];
const SHARED: [&str; 2] = ["sources", "laws"];

/// The scripts of a tree: their path under knowledge/ without `.rhai`, and their text.
pub type Scripts = BTreeMap<String, String>;

/// A script has no files, no clock and no network, and ends: the engine has none of it to give.
fn engine() -> Engine {
    let mut e = Engine::new();
    e.set_max_operations(200_000).set_max_expr_depths(64, 32).set_max_string_size(20_000).set_max_array_size(2_000).set_max_map_size(500);
    e.disable_symbol("eval");
    e.register_fn("log2", |x: f64| x.log2());
    e.register_fn("log2", |x: i64| (x as f64).log2());
    e
}

fn run(e: &Engine, path: &str, script: &str) -> Result<(AST, Dynamic), String> {
    let ast = e.compile(script).map_err(|x| format!("{path}.rhai: {x}"))?;
    let said = e.eval_ast::<Dynamic>(&ast).map_err(|x| format!("{path}.rhai: {x}"))?;
    Ok((ast, said))
}

fn read_as<T: DeserializeOwned>(path: &str, said: &Dynamic) -> Result<T, String> {
    let v = serde_json::to_value(said).map_err(|x| format!("{path}.rhai: {x}"))?;
    serde_json::from_value(v).map_err(|x| format!("{path}.rhai: {x}"))
}

/// Every script under `dir`, by its path.
pub fn scripts(dir: &Path) -> Result<Scripts, String> {
    fn walk(root: &Path, dir: &Path, out: &mut Scripts) -> std::io::Result<()> {
        for f in std::fs::read_dir(dir)? {
            let p = f?.path();
            if p.is_dir() {
                walk(root, &p, out)?;
            } else if let Some(name) = p.strip_prefix(root).ok().and_then(Path::to_str).and_then(|n| n.strip_suffix(".rhai")) {
                out.insert(name.to_string(), std::fs::read_to_string(&p)?);
            }
        }
        Ok(())
    }
    let mut out = Scripts::new();
    walk(dir, dir, &mut out).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(out)
}

/// The record a path is a kind of: the index of its folder, or for an index that of the folder above.
/// The index of a kind's own folder is the root and is a kind of nothing.
pub fn parent(path: &str) -> Option<String> {
    let folder = path.strip_suffix("/index").unwrap_or(path).rsplit_once('/')?.0;
    Some(format!("{folder}/index"))
}

/// What a record is called: its file, or the folder it is the index of.
pub fn id(path: &str) -> &str {
    let own = path.strip_suffix("/index").unwrap_or(path);
    own.rsplit_once('/').map_or(own, |(_, last)| last)
}

/// A law that can be asked: what it says, and the function that computes it.
struct Lawful {
    id: String,
    law: Law,
    ast: AST,
    compute: FnPtr,
}

impl Lawful {
    fn of(e: &Engine, path: &str, script: &str) -> Result<Lawful, String> {
        let (ast, said) = run(e, path, script)?;
        let mut map = said.try_cast::<RhaiMap>().ok_or_else(|| format!("{path}.rhai: a law is a map"))?;
        let compute = map.remove("compute").and_then(Dynamic::try_cast::<FnPtr>).ok_or_else(|| format!("{path}.rhai: compute is a function of the facts it needs"))?;
        Ok(Lawful { id: id(path).to_string(), law: read_as(path, &map.into())?, ast, compute })
    }
    /// What the law computes from these facts; None while one it needs is missing or is no single number.
    fn ask(&self, e: &Engine, known: &BTreeMap<String, Known>) -> Result<Option<f64>, String> {
        let mut given = RhaiMap::new();
        for k in &self.law.needs {
            let Some(v) = known.get(k).and_then(|k| k.value.as_f64()) else { return Ok(None) };
            given.insert(k.as_str().into(), v.into());
        }
        let out: f64 = self.compute.call(e, &self.ast, (given,)).map_err(|x| format!("laws/{}.rhai: {x}", self.id))?;
        if out.is_finite() { Ok(Some(out)) } else { Err(format!("laws/{}.rhai: gives no number", self.id)) }
    }
}

/// A fact as it is known in the end: the record's own, had from its family or its modulation, or computed.
struct Known {
    value: Value,
    out: Value,
}

fn own(f: &Fact) -> Known {
    Known { value: f.value.clone(), out: serde_json::to_value(f).expect("a fact is data") }
}

/// Two values of one key agree: a number within `within` of it, inside a stated range, or one of those stated.
pub fn agrees(stated: &Value, computed: f64, within: f64) -> bool {
    if let Some(any) = stated["one_of"].as_array() {
        return any.iter().any(|v| agrees(v, computed, within));
    }
    let (low, high) = match stated.as_array() {
        Some(r) => (r[0].as_f64().unwrap_or(f64::NAN), r[1].as_f64().unwrap_or(f64::NAN)),
        None => { let v = stated.as_f64().unwrap_or(f64::NAN); (v, v) }
    };
    let slack = computed.abs() * within + 1e-9;
    low - slack <= computed && computed <= high + slack
}

/// A number, a range that runs upwards, a word, yes or no, or one of several numbers.
fn is_value(v: &Value) -> bool {
    match v {
        Value::Number(_) | Value::Bool(_) => true,
        Value::String(s) => !s.trim().is_empty(),
        Value::Object(o) => o.len() == 1 && o.get("one_of").and_then(Value::as_array).is_some_and(|a| a.len() > 1 && a.iter().all(Value::is_number)),
        Value::Array(r) => matches!(r.as_slice(), [a, b] if matches!((a.as_f64(), b.as_f64()), (Some(a), Some(b)) if a < b)),
        _ => false,
    }
}

/// The contract a type cannot say: every source is there and quoted briefly, every key is known,
/// nothing is said twice, every range runs upwards and every use holds one of the record's places.
fn wrong(r: &Record, shared: &Shared, modulations: &BTreeSet<String>) -> Vec<String> {
    let mut out = Vec::new();
    let mut say = |s: String| out.push(s);
    let mut cites: Vec<&Cite> = r.facts.iter().map(|f| &f.cite).collect();
    cites.extend(r.statements.iter().map(|f| &f.cite));
    cites.extend(r.formulas.iter().map(|f| &f.cite));
    cites.extend(r.frequencies.iter().map(|f| &f.cite));
    cites.extend(r.frame.iter().map(|f| &f.cite));
    for c in &cites {
        if !shared.sources.contains_key(&c.source) {
            say(format!("cites {}, which is not in sources/", c.source));
        }
        if c.quote.trim().is_empty() || c.quote.split_whitespace().count() > 30 {
            say(format!("quotes {} in more than 30 words or in none: \"{}\"", c.source, c.quote));
        }
    }
    if let Some(s) = r.recognise.as_ref().and_then(|l| l.source.as_ref()).filter(|s| !shared.sources.contains_key(*s)) {
        say(format!("cites {s}, which is not in sources/"));
    }
    let mut seen = BTreeSet::new();
    for f in &r.facts {
        if !shared.terms.contains_key(&f.key) {
            say(format!("says {}, which is not in vocabulary.rhai", f.key));
        }
        if !seen.insert(&f.key) {
            say(format!("says {} twice", f.key));
        }
        if !is_value(&f.value) {
            say(format!("{} is {}, which is no number, range, word, yes or no", f.key, f.value));
        }
    }
    for m in r.modulation.iter().filter(|m| !modulations.contains(*m)) {
        say(format!("is modulated by {m}, which is not in modulations/"));
    }
    for p in r.frequencies.iter().filter(|p| !(p.from > 0.0 && p.from <= p.to)) {
        say(format!("lies from {} to {} Hz, which is no range", p.from, p.to));
    }
    for f in r.frame.iter().filter(|f| match &f.bits { Width::Fixed(n) => n.as_f64().is_none_or(|n| n <= 0.0), Width::Between(a, b) => a >= b }) {
        say(format!("has no such width of \"{}\" in its frame", f.name.en));
    }
    for u in &r.uses {
        let places = shared.plan["places"].as_array().into_iter().flatten().filter(|p| p[2] == u.as_str());
        let meets = |p: &Value| r.frequencies.iter().any(|f| p[0].as_f64().is_some_and(|a| a <= f.to) && p[1].as_f64().is_some_and(|b| b >= f.from));
        if !places.clone().any(meets) {
            say(format!("belongs to the use {u} of the frequency plan, which is not where the record says"));
        }
    }
    if let Some(s) = r.sort.as_ref().filter(|s| !["name", "frequency"].contains(&s.as_str()) && !shared.terms.contains_key(*s)) {
        say(format!("sorts by {s}, which is not in vocabulary.rhai"));
    }
    out
}

struct Shared {
    sources: BTreeMap<String, Source>,
    terms: BTreeMap<String, Term>,
    /// the keys as the vocabulary has them, which is how every record tells its facts
    order: Vec<Term>,
    laws: Vec<Lawful>,
    plan: Value,
}

/// An address as it is compared: one document is one source, however its address is written.
fn address(s: &Source) -> String { s.url.replace("%21", "!") }

fn shared(e: &Engine, tree: &Scripts, plan: &Value) -> Result<Shared, Vec<String>> {
    let (mut wrong, mut sources, mut laws) = (Vec::new(), BTreeMap::<String, Source>::new(), Vec::new());
    let order: Vec<Term> = match tree.get("vocabulary").map(|s| run(e, "vocabulary", s).and_then(|(_, v)| read_as("vocabulary", &v))) {
        Some(Ok(t)) => t,
        Some(Err(x)) => return Err(vec![x]),
        None => return Err(vec!["vocabulary.rhai is missing".into()]),
    };
    let terms: BTreeMap<String, Term> = order.iter().map(|t| (t.key.clone(), t.clone())).collect();
    if terms.len() != order.len() {
        return Err(vec!["vocabulary.rhai: a key stands in it twice".into()]);
    }
    for (path, script) in tree {
        match path.split('/').next().filter(|_| path.contains('/')) {
            Some("sources") => match run(e, path, script).and_then(|(_, v)| read_as::<Source>(path, &v)) {
                Ok(s) if !s.url.starts_with("https://") => wrong.push(format!("{path}.rhai: its url is no https address")),
                Ok(s) if sources.values().any(|o| address(o) == address(&s)) => wrong.push(format!("{path}.rhai: another source has the address {}", s.url)),
                Ok(s) => if sources.insert(id(path).to_string(), s).is_some() { wrong.push(format!("{path}.rhai: another source has this name")) },
                Err(x) => wrong.push(x),
            },
            Some("laws") => match Lawful::of(e, path, script) {
                Ok(l) => {
                    for k in l.law.needs.iter().chain([&l.law.gives]).filter(|k| !terms.contains_key(*k)) {
                        wrong.push(format!("{path}.rhai: speaks of {k}, which is not in vocabulary.rhai"));
                    }
                    laws.push(l);
                }
                Err(x) => wrong.push(x),
            },
            Some(folder) if KINDS.iter().any(|(k, _)| *k == folder) || SHARED.contains(&folder) => {}
            _ => if path != "vocabulary" { wrong.push(format!("{path}.rhai: knowledge/ has no such place")) },
        }
    }
    if wrong.is_empty() { Ok(Shared { sources, terms, order, laws, plan: plan.clone() }) } else { Err(wrong) }
}

/// Every law that can speak speaks, until none has anything new to say. Each round adds a fact or is the
/// last, so there are at most as many rounds as laws (proofs/Waveglass/Knowledge.lean).
fn by_law(e: &Engine, laws: &[Lawful], known: &mut BTreeMap<String, Known>) -> Vec<String> {
    let mut wrong = Vec::new();
    loop {
        let mut more = false;
        for l in laws.iter().filter(|l| !known.contains_key(&l.law.gives)).collect::<Vec<_>>() {
            match l.ask(e, known) {
                Ok(Some(v)) if !known.contains_key(&l.law.gives) => {
                    let value = json!(v);
                    known.insert(l.law.gives.clone(), Known { out: json!({ "key": l.law.gives, "value": value, "law": l.id }), value });
                    more = true;
                }
                Ok(_) => {}
                Err(x) => return vec![x],
            }
        }
        if !more { break }
    }
    for l in laws {
        match l.ask(e, known) {
            Ok(Some(v)) if !agrees(&known[&l.law.gives].value, v, l.law.within) =>
                wrong.push(format!("says {} is {}, and by laws/{}.rhai ({}) it is {v}", l.law.gives, known[&l.law.gives].value, l.id, l.law.formula)),
            Ok(_) => {}
            Err(x) => return vec![x],
        }
    }
    wrong
}

struct Node<'a> {
    path: String,
    kind: &'a str,
    record: Record,
    known: BTreeMap<String, Known>,
    make: Option<Make>,
    wave: Option<Value>,
}

fn order(by: &str, a: &Node, b: &Node) -> Ordering {
    let name = || a.record.name.en.to_lowercase().cmp(&b.record.name.en.to_lowercase()).then(a.path.cmp(&b.path));
    let number = |n: &Node| if by == "frequency" { n.record.frequencies.iter().map(|f| f.from).reduce(f64::min) } else { n.known.get(by).and_then(|k| k.value.as_f64().or_else(|| k.value[0].as_f64()).or_else(|| k.value["one_of"][0].as_f64())) };
    match (number(a), number(b)) {
        (Some(x), Some(y)) => x.total_cmp(&y).then_with(name),
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        (None, None) => name(),
    }
}

/// The tree in the order it is read: a record, then each it has under it, with all that is under that.
fn in_order(nodes: &BTreeMap<String, Node>, path: &str, depth: usize, out: &mut Vec<(String, usize)>) {
    out.push((path.to_string(), depth));
    let mut under: Vec<&Node> = nodes.values().filter(|n| parent(&n.path).as_deref() == Some(path)).collect();
    let by = nodes[path].record.sort.as_deref().unwrap_or("name");
    under.sort_by(|a, b| order(by, a, b));
    for n in under {
        in_order(nodes, &n.path, depth + 1, out);
    }
}

/// The whole knowledge base, or everything that is wrong with it.
pub fn load(tree: &Scripts, plan: &Value) -> Result<Value, Vec<String>> {
    let e = engine();
    let shared = shared(&e, tree, plan)?;
    let mut wrong = Vec::new();
    let mut nodes: BTreeMap<String, Node> = BTreeMap::new();
    let mut ids: BTreeMap<String, String> = BTreeMap::new();
    let modulations: BTreeSet<String> = tree.keys().filter(|p| p.starts_with("modulations/")).map(|p| id(p).to_string()).collect();
    for (folder, kind) in KINDS {
        let mut paths: Vec<&String> = tree.keys().filter(|p| p.starts_with(&format!("{folder}/"))).collect();
        paths.sort_by_key(|p| (p.trim_end_matches("/index").matches('/').count(), p.as_str())); // what is above comes first
        for path in paths {
            let record: Record = match run(&e, path, &tree[path]).and_then(|(_, v)| read_as(path, &v)) {
                Ok(r) => r,
                Err(x) => { wrong.push(x); continue; }
            };
            let above = parent(path).filter(|p| p.contains('/') && p != path);
            let mut found = self::wrong(&record, &shared, &modulations);
            let mut known: BTreeMap<String, Known> = record.facts.iter().map(|f| (f.key.clone(), own(f))).collect();
            // from what it is a kind of, then from the one modulation it is sent with
            let mut families: Vec<String> = Vec::new();
            match &above {
                Some(p) if nodes.contains_key(p) => families.push(p.clone()),
                Some(p) => found.push(format!("is a kind of {p}.rhai, which is missing or wrong")),
                None => {}
            }
            if let [m] = record.modulation.as_slice() {
                families.extend(ids.get(&format!("modulation:{m}")).cloned());
            }
            for p in &families {
                for (k, v) in nodes[p].known.iter().filter(|(k, _)| shared.terms.get(*k).is_some_and(|t| t.inherits)) {
                    let mut out = v.out.clone();
                    if out.get("from").is_none() {
                        out["from"] = json!(format!("{}:{}", nodes[p].kind, id(p)));
                    }
                    known.entry(k.clone()).or_insert(Known { value: v.value.clone(), out });
                }
            }
            found.extend(by_law(&e, &shared.laws, &mut known));
            if let Some(other) = ids.insert(format!("{kind}:{}", id(path)), path.clone()) {
                found.push(format!("has the name of {other}.rhai"));
            }
            let make = record.wave.clone().or_else(|| families.iter().rev().find_map(|p| nodes[p].make.clone()));
            let wave = make.as_ref().and_then(|m| wave::computed(m, &|k| known.get(k).map(|k| &k.value)).map_err(|x| found.push(x)).ok());
            wrong.extend(found.iter().map(|f| format!("{path}.rhai: {f}")));
            nodes.insert(path.clone(), Node { path: path.clone(), kind, record, known, make, wave });
        }
    }
    let mut cited: BTreeSet<String> = BTreeSet::new();
    let mut out: Vec<Value> = Vec::new();
    for (folder, _) in KINDS {
        let mut list = Vec::new();
        let root = format!("{folder}/index");
        if nodes.contains_key(&root) { in_order(&nodes, &root, 0, &mut list) } else { wrong.push(format!("{root}.rhai is missing")) }
        for (path, depth) in list {
            let n = &nodes[&path];
            let mut one: Map<String, Value> = serde_json::to_value(&n.record).expect("a record is data").as_object().cloned().unwrap_or_default();
            one.insert("facts".into(), shared.order.iter().filter_map(|t| n.known.get(&t.key)).map(|k| k.out.clone()).collect());
            one.remove("wave");
            one.extend(n.wave.clone().map(|w| ("wave".to_string(), w)));
            let mut whole = json!({ "kind": n.kind, "id": id(&path), "file": format!("knowledge/{path}.rhai"), "depth": depth, "parent": if depth > 0 { parent(&path).map(|p| id(&p).to_string()) } else { None } });
            whole.as_object_mut().expect("a map").extend(one);
            cited.extend(shared.sources.keys().filter(|s| whole.to_string().contains(&format!("\"source\":\"{s}\""))).cloned());
            out.push(whole);
        }
    }
    wrong.extend(shared.sources.keys().filter(|s| !cited.contains(*s)).map(|s| format!("sources: nothing cites {s}")));
    if !wrong.is_empty() {
        return Err(wrong);
    }
    let laws: Map<String, Value> = shared.laws.iter().map(|l| (l.id.clone(), json!(l.law))).collect();
    Ok(json!({ "schema": "knowledge/1", "sources": shared.sources, "vocabulary": shared.order.iter().map(|t| (t.key.clone(), json!(t))).collect::<Map<String, Value>>(), "laws": laws, "records": out }))
}

/// As a file: one line to a source, a word, a law and a record, so that a change reads as what changed.
pub fn text(base: &Value) -> String {
    let parts: Vec<String> = base.as_object().into_iter().flatten().map(|(k, v)| match v {
        Value::Object(m) => format!(" \"{k}\": {{\n{}\n }}", m.iter().map(|(k, v)| format!("  {}: {v}", json!(k))).collect::<Vec<_>>().join(",\n")),
        Value::Array(a) => format!(" \"{k}\": [\n{}\n ]", a.iter().map(|v| format!("  {v}")).collect::<Vec<_>>().join(",\n")),
        other => format!(" \"{k}\": {other}"),
    }).collect();
    format!("{{\n{}\n}}\n", parts.join(",\n"))
}
