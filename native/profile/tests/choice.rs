//! What a listener chose and what a request makes of it, as Rust and as the page asks it.
use serde_json::{json, Value};
use waveglass_profile::choice::{call, chooses, Choice, Place};
use waveglass_profile::{blocks, shipped, Registry};

const HERE: Place = Place { rate: 2_000_000, offset: 0, target: "native" };
fn narrow() -> Value {
    json!({ "schema": 1, "host": 1, "id": "local.profile.narrow", "version": "1.0.0", "label": "Narrow voice", "short": "N", "about": "Voice.", "group": [],
        "compose": { "receiver": { "block": "waveglass.block.receiver.fm-voice" } }, "parameters": { "width": { "default": 6000 } }, "presentation": { "step": 6250, "stay": 30, "occupied": 6000, "dc_guard": 0 } })
}
/// The names of the receivers of symbols, as they are offered.
fn symbols(all: &Registry) -> Vec<String> { all.offered().iter().filter(|p| p.table.is_some()).map(|p| p.mode().to_owned()).collect() }
fn chosen(all: &Registry, now: &Choice, update: Value) -> Choice { all.choose(now, update.as_object().unwrap()).unwrap() }

#[test]
fn a_choice_is_told_in_the_new_form_and_in_the_old() {
    let all = Registry::shipped();
    let first = all.first();
    let said = |c: &Choice| Value::from(all.told(c, &all.plan(c, HERE).unwrap()));
    assert_eq!(said(&first), json!({ "mode": "wfm", "profile": "waveglass.profile.analog.fm.broadcast", "width": 220_000, "deemph": 50, "blend": true, "stereo": true,
        "parameters": { "width": 220_000, "deemph": 50, "blend": true, "stereo": true } }));
    let c = chosen(&all, &first, json!({ "deemph": 75, "width": 150_000, "freq": 1 }));
    // what fits goes along to another profile and back; a width stays behind
    let voice = chosen(&all, &c, json!({ "mode": "nfm" }));
    assert_eq!((said(&voice)["width"].clone(), said(&voice)["deemph"].clone()), (json!(12_000), json!(75)));
    assert_eq!(said(&chosen(&all, &voice, json!({ "profile": "waveglass.profile.analog.fm.broadcast" })))["parameters"], json!({ "width": 220_000, "deemph": 75, "blend": true, "stereo": true }));
    assert!(["mode", "profile", "parameters", "width", "deemph", "blend", "stereo"].into_iter().all(chooses) && !chooses("freq"));
}
/// One table after another is tried on a station, so what is known of it goes along; to a voice it does not.
#[test]
fn a_symbol_rate_goes_along_to_another_table() {
    let all = Registry::shipped();
    let c = chosen(&all, &all.first(), json!({ "mode": "qpsk", "parameters": { "symbol-rate": 9_600, "rolloff": 20 } }));
    let own = |c: &Choice| Value::from(all.told(c, &all.plan(c, HERE).unwrap()));
    assert_eq!((own(&c)["width"].clone(), own(&c)["parameters"].clone()), (Value::Null, json!({ "symbol-rate": 9_600, "rolloff": 20, "carrier-loop": 10 })));
    let next = chosen(&all, &c, json!({ "mode": "psk-8" }));
    assert_eq!(own(&next)["parameters"], own(&c)["parameters"]);
    let voice = chosen(&all, &next, json!({ "mode": "nfm" }));
    assert!(!voice.wishes.contains_key("symbol-rate"));
    assert_eq!(own(&chosen(&all, &voice, json!({ "mode": "qpsk" })))["parameters"]["symbol-rate"], 4_800);
}
#[test]
fn a_plan_says_who_asked_for_a_value_and_in_what_words() {
    let all = Registry::shipped();
    let of = |c: &Choice, name: &str| { let p = &all.plan(c, HERE).unwrap().parameters[name]; (p.requested.clone(), p.value.clone(), p.origin) };
    let (first, step) = (all.first(), all.parameter("width").unwrap().step.unwrap());
    let odd = 150_000 + step / 4;
    let c = chosen(&all, &first, json!({ "parameters": { "width": odd } }));
    assert_eq!((of(&c, "width"), of(&c, "deemph")), ((json!(odd), json!(150_000), "request"), (json!(50), json!(50), "profile")));
    // the next request names something else: the width is kept from the one before, with its words
    let next = chosen(&all, &c, json!({ "deemph": 75 }));
    assert_eq!((of(&next, "width"), of(&next, "deemph").2), ((json!(odd), json!(150_000), "saved"), "request"));
    // and what goes along to another profile and back was not asked for there
    let back = chosen(&all, &chosen(&all, &next, json!({ "mode": "nfm" })), json!({ "mode": "wfm" }));
    assert_eq!((of(&back, "width").2, of(&back, "deemph")), ("profile", (json!(75), json!(75), "saved")));
    // the words are told and nothing runs by them: the older form has numbers, and a new version of a
    // profile that takes the value in force is not refused for the words it was asked in
    let voice = chosen(&all, &chosen(&all, &first, json!({ "deemph": "75" })), json!({ "mode": "nfm" }));
    assert_eq!(all.told(&voice, &all.plan(&voice, HERE).unwrap())["deemph"], json!(75));
    let own = |most: i64| { let mut p = narrow(); p["parameters"] = json!({ "width": { "default": 6000, "max": most } }); Registry::with("test", [("n".to_owned(), Ok(p))]).unwrap() };
    let c = chosen(&own(12_000), &own(12_000).first(), json!({ "profile": "local.profile.narrow", "width": 10_200 }));
    let p = own(10_000).plan(&c, HERE).unwrap().parameters.remove("width").unwrap();
    assert_eq!((p.requested, p.value), (json!(10_200), json!(10_000)));
    // a choice of before the words were kept still runs
    let older = Choice { profile: c.profile, wishes: c.wishes, ..Choice::default() };
    let p = own(12_000).plan(&older, HERE).unwrap().parameters.remove("width").unwrap();
    assert_eq!((p.requested, p.value, p.origin), (json!(10_000), json!(10_000), "saved"));
}
#[test]
fn a_choice_that_does_not_fit_stays_behind_and_one_refused_changes_nothing() {
    let mut american = narrow();
    american["id"] = json!("local.profile.american");
    american["compose"] = json!({ "receiver": { "block": "waveglass.block.receiver.fm-broadcast" } });
    american["parameters"] = json!({ "deemph": { "values": [75], "default": 75 } });
    let all = Registry::with("test", [("a".to_owned(), Ok(american)), ("n".to_owned(), Ok(narrow()))]).unwrap();
    let fifty = chosen(&all, &all.first(), json!({ "deemph": 50, "stereo": false }));
    let there = chosen(&all, &fifty, json!({ "profile": "local.profile.american" }));
    assert_eq!(json!(there.wishes), json!({ "stereo": false }));
    let look = chosen(&all, &fifty, json!({ "profile": "waveglass.profile.analysis.spectrum", "width": 10_000 }));
    assert_eq!(look.wishes["width"], json!(10_000), "a receiver takes it, though not the first one that has a width");
    let no = |update: Value| { let e = all.choose(&fifty, update.as_object().unwrap()).unwrap_err(); (e.why, e.refusals.first().map(|r| r.code)) };
    assert_eq!(no(json!({ "mode": "ssb" })), (format!("mode must be one of wfm, nfm, am, usb, lsb, local.profile.american, local.profile.narrow, waveglass.profile.analog.fm.citizens-band, waveglass.profile.analysis.spectrum, {}", symbols(&all).join(", ")), Some("unknown_profile")));
    assert_eq!(no(json!({ "mode": "am", "profile": "waveglass.profile.analog.fm.voice" })).1, None);
    assert_eq!(no(json!({ "parameters": [1] })), ("parameters must be an object".into(), None));
    assert_eq!(no(json!({ "parameters": { "squelch": 3 } })).1, Some("unknown_parameter"));
    assert_eq!(no(json!({ "stereo": "yes" })), ("stereo must be true or false".into(), Some("bad_value")));
    let gone = Choice { profile: "local.profile.gone".into(), ..Choice::default() };
    assert_eq!((all.choose(&gone, &Default::default()).unwrap_err().refusals[0].code, all.plan(&gone, HERE).unwrap_err().refusals[0].code), ("unknown_profile", "unknown_profile"));
}
/// `elsewhere` of proofs/Waveglass/Profile.lean over every width there is and beyond: what a profile without a width
/// keeps is what the first block that takes it makes of it, and what none takes the first one refuses.
#[test]
fn a_width_is_kept_where_any_block_takes_it_and_refused_where_none_does() {
    let all = Registry::shipped();
    let mut known = blocks();
    known.sort_by(|a, b| a.id.cmp(&b.id));
    let widths: Vec<_> = known.iter().filter_map(|b| b.parameters.get("width")).collect();
    let look = chosen(&all, &all.first(), json!({ "profile": "waveglass.profile.analysis.spectrum" }));
    let (mut kept, mut refused) = (0, 0);
    for hz in (0..=270_000).step_by(50).map(|hz| json!(hz)) {
        let got = all.choose(&look, json!({ "width": hz }).as_object().unwrap());
        match widths.iter().find_map(|w| w.take(&hz).ok()) {
            Some(taken) => { kept += 1; assert_eq!(got.unwrap().wishes["width"], taken, "{hz}"); }
            None => { refused += 1; assert_eq!(got.unwrap_err().why, format!("width {}", widths[0].take(&hz).unwrap_err()), "{hz}"); }
        }
    }
    assert!(kept > 1_000 && refused > 100, "{kept} {refused}");
}
#[test]
fn the_page_gets_the_same_answers() {
    let ask = |q: Value| call(&q.to_string());
    let own = json!({ "narrow.rhai": narrow() });
    let all = Registry::with("browser", [("narrow.rhai".to_owned(), Ok(narrow()))]).unwrap();
    assert_eq!(ask(json!({ "op": "registry", "authority": "browser", "own": own }))["ok"], all.shown());
    assert_eq!(all.profiles().count(), shipped().len() + 1);
    let start = ask(json!({ "op": "choose", "rate": 400_000, "update": {} }))["ok"].clone();
    assert_eq!((&start["told"]["mode"], &start["plan"]["target"]), (&json!("wfm"), &json!("wasm")));
    let next = ask(json!({ "op": "choose", "authority": "browser", "own": own, "now": start["choice"], "update": { "profile": "local.profile.narrow" }, "rate": 400_000 }))["ok"].clone();
    assert_eq!((&next["told"]["width"], &next["plan"]["registry"]), (&json!(6000), &json!(all.revision())));
    let wrong = ask(json!({ "op": "choose", "now": next["choice"], "update": {}, "rate": 400_000 }));
    assert_eq!((&wrong["error"], &wrong["refusals"][0]["code"]), (&json!("no profile \"local.profile.narrow\" is installed here"), &json!("unknown_profile")));
    assert_eq!(ask(json!({ "op": "sing" }))["error"], "no operation \"sing\"");
    assert!(call("{")["error"].is_string() && ask(json!({ "op": "registry", "own": { "x": {} } }))["refusals"][0]["code"] == "unsupported_version");
}
