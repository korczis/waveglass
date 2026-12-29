//! The rules of a receive profile (ADR 0026): an expression in the place of a decision of the signal
//! path. One is asked once a look or once a block, never per sample, and it only computes: it knows
//! the values it is given and the functions below, and answers one value. There is no statement in it,
//! no loop, no function of its own, no file, no network and no memory from one asking to the next.
//!
//! | Rule | Is given | Answers |
//! |---|---|---|
//! | `floor` | `usual` (the floor at its places, dBFS), `median` | such a list, or one number for all |
//! | `squelch` | `usual`, `open`, `noise_db`, `level_db`, `tone_hz`, `off_hz` | whether the channel is heard |
//! | `afc` | `usual`, `before`, `off_hz`, `tone_hz`, `heard` | the correction, Hz |
//!
//! `usual` is what would be decided without the rule, so a rule says only what differs. Functions:
//! `pick(when, this, that)`, `raise(floor, dB)`, `lower(a, b)`, `higher(a, b)`, and Rhai's own for
//! numbers. A rule that fails, or answers what it may not, leaves the usual decision and says so.
use std::collections::BTreeMap;

use rhai::packages::{ArithmeticPackage, BasicMathPackage, LogicPackage, Package};
use rhai::{Array, Dynamic, Engine, EvalAltResult, Scope, AST};
use serde_json::{json, Value};

/// The decisions an expression may take.
pub const NAMES: [&str; 3] = ["floor", "squelch", "afc"];
/// Longer than any decision; it is text somebody sends.
pub const LONGEST: usize = 256;
const MAX_OPERATIONS: u64 = 1_000;
const MOST_PLACES: usize = 64;
/// How many places a look's floor has (`waveglass_dsp::spectrum::FLOORS`).
const PLACES: usize = 33;
/// No level lies outside, dBFS.
const LEVELS: std::ops::RangeInclusive<f64> = -200.0..=50.0;
/// Algoglyph's `afc::FARTHEST_HZ`: no correction goes further.
pub const FARTHEST_HZ: f64 = 4_000.0;

type Said<T> = Result<T, Box<EvalAltResult>>;

/// The expressions of one profile, ready to be asked.
pub struct Rules {
    engine: Engine,
    by: BTreeMap<String, AST>,
}
/// One decision: what holds, and what was wrong with the rule when it is the usual one after all.
#[derive(Clone, Debug, PartialEq)]
pub struct Decision {
    /// What to do.
    pub value: Value,
    /// Why the rule was not followed.
    pub wrong: Option<String>,
}

fn number(v: &Dynamic) -> Said<f64> {
    v.as_float().or_else(|_| v.as_int().map(|i| i as f64)).map_err(|t| format!("a number is needed, not {t}").into())
}
/// Two floors place by place; a single number stands for the same everywhere.
fn both(a: &Dynamic, b: &Dynamic, f: fn(f64, f64) -> f64) -> Said<Dynamic> {
    let list = |v: &Dynamic| v.as_array_ref().ok().map(|l| l.clone());
    Ok(match (list(a), list(b)) {
        (Some(x), Some(y)) if x.len() != y.len() => return Err(format!("{} places beside {}", x.len(), y.len()).into()),
        (Some(x), Some(y)) => x.iter().zip(&y).map(|(p, q)| Ok(f(number(p)?, number(q)?).into())).collect::<Said<Array>>()?.into(),
        (Some(x), None) => { let q = number(b)?; x.iter().map(|p| Ok(f(number(p)?, q).into())).collect::<Said<Array>>()?.into() }
        (None, Some(y)) => { let p = number(a)?; y.iter().map(|q| Ok(f(p, number(q)?).into())).collect::<Said<Array>>()?.into() }
        (None, None) => f(number(a)?, number(b)?).into(),
    })
}
fn engine() -> Engine {
    let mut e = Engine::new_raw();
    ArithmeticPackage::new().register_into_engine(&mut e);
    LogicPackage::new().register_into_engine(&mut e);
    BasicMathPackage::new().register_into_engine(&mut e);
    e.disable_symbol("eval");
    e.set_max_operations(MAX_OPERATIONS);
    e.set_max_call_levels(4);
    e.set_max_expr_depths(24, 24);
    e.set_max_string_size(LONGEST);
    e.set_max_array_size(MOST_PLACES);
    e.set_max_map_size(8);
    e.register_fn("pick", |when: bool, this: Dynamic, that: Dynamic| if when { this } else { that });
    e.register_fn("raise", |floor: Dynamic, by: Dynamic| both(&floor, &by, |a, b| a + b));
    e.register_fn("lower", |a: Dynamic, b: Dynamic| both(&a, &b, f64::min));
    e.register_fn("higher", |a: Dynamic, b: Dynamic| both(&a, &b, f64::max));
    e
}

/// What a rule is told, as it is told to the page and to the radio alike: to a tenth, so that a tone of
/// 94.8 Hz is 94.8 however it was measured.
fn told(v: &Value) -> Dynamic {
    match v {
        Value::Bool(b) => (*b).into(),
        Value::Array(a) => a.iter().map(told).collect::<Array>().into(),
        v => ((v.as_f64().unwrap_or(0.0) * 10.0).round() / 10.0).into(),
    }
}
/// The squelch's usual decision (algoglyph's `SquelchRules`): the noise quieted by so much opens it, and by
/// less than so much closes it.
fn quieted(given: &Value) -> bool {
    let n = |k: &str| given[k].as_f64().unwrap_or(0.0);
    -n("noise_db") >= if given["open"] == true { n("close_db") } else { n("open_db") }
}
/// What a rule may answer, in the form it is used in.
fn taken(name: &str, answer: Dynamic, usual: &Value) -> Result<Value, String> {
    let kind = answer.type_name();
    if name == "squelch" {
        return answer.as_bool().map(Value::from).map_err(|_| format!("true or false is needed, not {kind}"));
    }
    let within = |v: &Dynamic| {
        let x = number(v).map_err(|e| e.to_string())?;
        match name {
            _ if !x.is_finite() => Err("the answer is no number".into()),
            "floor" if !LEVELS.contains(&x) => Err(format!("a floor of {x} dBFS")),
            "afc" if x.abs() > FARTHEST_HZ => Err(format!("a correction of {x} Hz, more than {FARTHEST_HZ}")),
            _ => Ok(x),
        }
    };
    let places = usual.as_array().map(Vec::len);
    match (answer.as_array_ref().ok(), places) {
        (Some(all), Some(n)) if all.len() == n => all.iter().map(within).collect::<Result<Vec<f64>, String>>().map(Value::from),
        (Some(all), Some(n)) => Err(format!("{} places, not {n}", all.len())),
        (Some(_), None) => Err("one number is needed, not a list".into()),
        (None, Some(n)) => within(&answer).map(|x| vec![x; n].into()),
        (None, None) => within(&answer).map(Value::from),
    }
}
/// Values a rule is tried on before it is taken: what is misspelt fails here, not on the air.
/// Two of each, so that both sides of an `||` are seen.
fn trials(name: &str) -> [Value; 2] {
    match name {
        "floor" => [-80.0, -60.0].map(|at| json!({ "usual": vec![at; PLACES], "median": at })),
        "squelch" => [-12.0, 0.0].map(|noise| json!({ "open": false, "noise_db": noise, "level_db": -50.0, "tone_hz": -7.0 * noise, "off_hz": 120.0, "open_db": 6.0, "close_db": 4.0 })),
        _ => [true, false].map(|heard| json!({ "usual": 120.0, "before": 100.0, "off_hz": 20.0, "tone_hz": 88.5, "heard": heard })),
    }
}

impl Rules {
    /// The rules of a profile, each tried once, or what is wrong with each that will not do.
    ///
    /// ```
    /// use serde_json::json;
    /// use waveglass_rhai::rules::Rules;
    ///
    /// // only those who call with 88.5 Hz, and only when the squelch would open anyway
    /// let rules = Rules::new([("squelch", "usual && tone_hz == 88.5")]).unwrap();
    /// let heard = |tone: f64| json!({ "open": false, "noise_db": -14.0, "level_db": -50.0,
    ///     "tone_hz": tone, "off_hz": 0.0, "open_db": 6.0, "close_db": 4.0 });
    /// assert_eq!(rules.ask("squelch", &heard(88.5)).value, true);
    /// assert_eq!(rules.ask("squelch", &heard(100.0)).value, false);
    ///
    /// // what is misspelt is refused before it runs
    /// assert!(Rules::new([("squelch", "usual && tune_hz == 88.5")]).is_err());
    /// ```
    pub fn new<'a>(rules: impl IntoIterator<Item = (&'a str, &'a str)>) -> Result<Self, Vec<(String, String)>> {
        let mut r = Self { engine: engine(), by: BTreeMap::new() };
        let mut wrong = Vec::new();
        for (name, text) in rules {
            match r.read(name, text) {
                Ok(ast) => { r.by.insert(name.into(), ast); }
                Err(why) => wrong.push((name.to_owned(), why)),
            }
        }
        if wrong.is_empty() { Ok(r) } else { Err(wrong) }
    }
    fn read(&self, name: &str, text: &str) -> Result<AST, String> {
        if !NAMES.contains(&name) {
            return Err(format!("there is a rule for {}, not for {name}", NAMES.join(", ")));
        }
        if text.len() > LONGEST {
            return Err(format!("{} bytes, more than {LONGEST}", text.len()));
        }
        let ast = self.engine.compile_expression(text).map_err(|e| e.to_string())?;
        for given in trials(name) {
            self.answer(name, &ast, &given)?;
        }
        Ok(ast)
    }
    fn answer(&self, name: &str, ast: &AST, given: &Value) -> Result<Value, String> {
        let usual = usual(name, given);
        let mut scope = Scope::new();
        scope.push_constant_dynamic("usual", told(&usual));
        for (k, v) in given.as_object().into_iter().flatten().filter(|(k, _)| *k != "usual") {
            scope.push_constant_dynamic(k.as_str(), told(v));
        }
        let answer = self.engine.eval_ast_with_scope::<Dynamic>(&mut scope, ast).map_err(|e| e.to_string())?;
        taken(name, answer, &usual)
    }
    /// Whether this decision has a rule.
    pub fn has(&self, name: &str) -> bool {
        self.by.contains_key(name)
    }
    /// The decision `name` on what is `given`: the rule's, or the usual one where there is no rule or it fails.
    pub fn ask(&self, name: &str, given: &Value) -> Decision {
        match self.by.get(name).map(|ast| self.answer(name, ast, given)) {
            Some(Ok(value)) => Decision { value, wrong: None },
            Some(Err(why)) => Decision { value: usual(name, given), wrong: Some(why) },
            None => Decision { value: usual(name, given), wrong: None },
        }
    }
}
/// The decision without a rule. The squelch's is made here, so the page and the radio make the same.
fn usual(name: &str, given: &Value) -> Value {
    if name == "squelch" { quieted(given).into() } else { given["usual"].clone() }
}

/// `{ op: "rule", rules: { name: text }, name, given }` of the protocol host: `{ value, wrong? }`.
pub(crate) fn answer(q: &Value) -> Result<Value, String> {
    let texts = q["rules"].as_object().into_iter().flatten().map(|(k, v)| (k.as_str(), v.as_str().unwrap_or_default()));
    let rules = Rules::new(texts).map_err(|all| all.into_iter().map(|(name, why)| format!("{name}: {why}")).collect::<Vec<_>>().join("; "))?;
    let d = rules.ask(q["name"].as_str().unwrap_or_default(), &q["given"]);
    Ok(match d.wrong { Some(why) => json!({ "value": d.value, "wrong": why }), None => json!({ "value": d.value }) })
}
