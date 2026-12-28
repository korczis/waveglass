//! The registry and the resolver: what holds, what is refused and in what words.
use serde_json::{json, Map, Value};
use waveglass_profile::{blocks, contracts, on_step, reach, Package, Refusal, Registry, Request};

const VOICE: &str = "waveglass.block.receiver.fm-voice";
fn manifest(id: &str) -> Value {
    json!({ "schema": 1, "host": 1, "id": id, "version": "1.0.0", "label": "Voice", "short": "V", "about": "A voice.", "group": ["analog"],
        "compose": { "receiver": { "block": VOICE }, "listener": { "block": "waveglass.block.sink.audio", "from": "receiver.audio" } },
        "presentation": { "step": 12500, "stay": 30, "occupied": 12500, "dc_guard": 30000 } })
}
fn with(change: Value) -> Value {
    let mut m = manifest("local.profile.voice");
    for (k, v) in change.as_object().unwrap() { m[k] = v.clone(); }
    m
}
fn package(origin: &str, file: &str, record: Value) -> Package { Package { origin: origin.into(), file: file.into(), record: Ok(record) } }
fn one(record: Value) -> Result<Registry, Vec<Refusal>> { Registry::new("here", vec![package("here", "a.rhai", record)]) }
fn codes(e: Vec<Refusal>) -> Vec<(&'static str, String)> { e.into_iter().map(|r| (r.code, r.field)).collect() }
fn ask(profile: &str, parameters: Value) -> Request {
    serde_json::from_value(json!({ "profile": profile, "parameters": parameters, "rate": 2_000_000, "target": "native" })).unwrap()
}

#[test]
fn a_sound_package_is_installed_and_shown() {
    let r = one(manifest("local.profile.voice")).unwrap();
    let p = r.profile("local.profile.voice").unwrap();
    assert_eq!((p.origin.as_str(), &p.order[..], &p.gives[..]), ("here", &["receiver".to_owned(), "listener".into()][..], &["audio".to_owned(), "level".into()][..]));
    assert_eq!(p.parameters.keys().collect::<Vec<_>>(), ["afc", "audio_cut", "ctcss", "deviation", "hang", "squelch", "width"]);
    let shown = r.shown();
    assert_eq!((shown["authority"].as_str(), shown["profiles"][0]["id"].as_str(), shown["blocks"].as_array().unwrap().len()), (Some("here"), Some("local.profile.voice"), blocks().len()));
    assert_eq!((r.authority(), r.revision().len(), r.profiles().count()), ("here", 16, 1));
}
#[test]
fn the_rules_of_a_package_are_shown_and_go_with_its_plan() {
    let ruled = json!({ "squelch": "usual && tone_hz == 88.5" });
    let r = one(with(json!({ "rules": ruled }))).unwrap();
    assert_eq!(r.shown()["profiles"][0]["rules"], ruled);
    assert_eq!(json!(r.resolve(&ask("local.profile.voice", json!({}))).unwrap())["rules"], ruled);
    let plain = one(manifest("local.profile.voice")).unwrap();
    assert!(plain.shown()["profiles"][0].get("rules").is_none() && plain.revision() != r.revision());
}
#[test]
fn the_revision_follows_the_content_and_not_the_order() {
    let of = |ids: &[&str]| Registry::new("here", ids.iter().map(|id| package("here", id, manifest(id))).collect()).unwrap();
    let (a, b) = (of(&["local.profile.a", "local.profile.b"]), of(&["local.profile.b", "local.profile.a"]));
    assert_eq!((a.revision(), a.shown()), (b.revision(), b.shown()));
    assert_ne!(a.revision(), of(&["local.profile.a"]).revision());
    let newer = one(with(json!({ "version": "1.0.1" }))).unwrap();
    assert_ne!(newer.revision(), one(manifest("local.profile.voice")).unwrap().revision());
}
#[test]
fn whatever_is_wrong_is_refused_by_its_place() {
    for (change, code, field) in [
        (json!({ "schema": 2 }), "unsupported_version", "schema"),
        (json!({ "host": 9 }), "unsupported_version", "host"),
        (json!({ "colour": "red" }), "malformed", ""),
        (json!({ "id": "Local Voice" }), "bad_id", "id"),
        (json!({ "id": "local.voice" }), "bad_id", "id"),
        (json!({ "id": "waveglass.profile.mine" }), "reserved", "id"),
        (json!({ "aliases": ["nfm"] }), "reserved", "id"),
        (json!({ "version": "1.0" }), "bad_version", "version"),
        (json!({ "version": "1.0.x" }), "bad_version", "version"),
        (json!({ "label": " " }), "bad_text", "label"),
        (json!({ "short": "thirteen long" }), "bad_text", "short"),
        (json!({ "presentation": { "step": 0, "stay": 30, "occupied": 12500, "dc_guard": 0 } }), "bad_presentation", "presentation"),
        (json!({ "compose": {} }), "bad_composition", "compose."),
        (json!({ "compose": { "source": { "block": VOICE } } }), "bad_composition", "compose."),
        (json!({ "compose": { "r": { "block": "waveglass.block.receiver.dab" } } }), "unknown_block", "compose.r"),
        (json!({ "compose": { "r": { "block": VOICE, "from": "x.audio" } } }), "unknown_output", "compose.r"),
        (json!({ "compose": { "r": { "block": VOICE, "from": "nowhere" } } }), "unknown_output", "compose.r"),
        (json!({ "compose": { "l": { "block": "waveglass.block.sink.audio" } } }), "incompatible", "compose.l"),
        (json!({ "compose": { "a": { "block": VOICE }, "b": { "block": VOICE } } }), "parameter_twice", "compose.b"),
        (json!({ "parameters": { "stereo": { "default": true } } }), "unknown_parameter", "parameters.stereo"),
        (json!({ "parameters": { "width": { "max": 20000 } } }), "bad_parameter", "parameters.width.max"),
        (json!({ "parameters": { "width": { "min": 1000 } } }), "bad_parameter", "parameters.width.min"),
        (json!({ "parameters": { "width": { "min": "wide" } } }), "bad_parameter", "parameters.width.min"),
        (json!({ "parameters": { "width": { "step": 700 } } }), "bad_parameter", "parameters.width.step"),
        (json!({ "parameters": { "width": { "min": 2500, "step": 1000 } } }), "bad_parameter", "parameters.width.default"),
        (json!({ "parameters": { "width": { "min": 14000 } } }), "bad_parameter", "parameters.width.default"),
        (json!({ "parameters": { "width": { "default": 8100 } } }), "bad_parameter", "parameters.width.default"),
        (json!({ "parameters": { "width": { "values": [8000] } } }), "bad_parameter", "parameters.width.values"),
        (json!({ "parameters": { "width": { "label": 5 } } }), "bad_parameter", "parameters.width.label"),
    ] {
        let e = one(with(change.clone())).err().unwrap_or_else(|| panic!("{change} was let in"));
        assert!(e.iter().all(|r| !r.message.is_empty() && !r.remedy.is_empty() && r.entity == "a.rhai"), "{e:?}");
        assert!(codes(e.clone()).contains(&(code, field.into())), "{change}: {e:?}");
    }
}
#[test]
fn a_name_belongs_to_one_and_a_broken_package_stops_the_rest() {
    let two = |a: Value, b: Value| Registry::new("here", vec![package("shipped", "a", a), package("here", "b", b)]);
    let mut nfm = manifest("waveglass.profile.voice");
    nfm["aliases"] = json!(["nfm"]);
    let same = manifest("local.profile.voice");
    let e = Registry::new("here", vec![package("here", "a", same.clone()), package("here", "b", same.clone())]).unwrap_err();
    assert!(e[0].code == "name_taken" && e[0].message.ends_with("in a"));
    let r = two(nfm.clone(), same.clone()).unwrap();
    assert_eq!(r.profile("nfm").unwrap().id, "waveglass.profile.voice");
    assert_eq!(r.profile("ssb").unwrap_err().code, "unknown_profile");
    assert_eq!(codes(two(nfm, json!({ "schema": 1, "host": 1 })).unwrap_err()), [("malformed", String::new())]);
    let broken = Package { origin: "here".into(), file: "c".into(), record: Err(Refusal::new("script", "c", "", Value::Null, "no".into(), "fix")) };
    assert_eq!(codes(Registry::new("here", vec![broken]).unwrap_err()), [("script", String::new())]);
    let many = (0..513).map(|i| package("here", "x", manifest(&format!("local.profile.n{i}")))).collect();
    assert_eq!(codes(Registry::new("here", many).unwrap_err()), [("too_many", String::new())]);
}
#[test]
fn blocks_that_wait_for_each_other_are_refused() {
    // no compiled block takes audio and gives it: this one does
    let mut known = contracts();
    let mut echo = known.blocks.iter().find(|b| b.id == "waveglass.block.sink.audio").unwrap().clone();
    echo.id = "test.block.echo".into();
    echo.outputs.insert("audio".into(), echo.input.clone());
    known.blocks.push(echo);
    let made = |nodes: Value| Registry::on(known.clone(), "here", vec![package("here", "a", with(json!({ "compose": nodes })))]);
    let echo = |from: &str| json!({ "block": "test.block.echo", "from": from });
    let r = made(json!({ "a": echo("b.audio"), "b": echo("r.audio"), "r": { "block": VOICE } })).unwrap();
    assert_eq!(r.profile("local.profile.voice").unwrap().order, ["r", "b", "a"]);
    for (nodes, ring) in [(json!({ "a": echo("a.audio") }), "a"), (json!({ "a": echo("b.audio"), "b": echo("a.audio"), "r": { "block": VOICE } }), "a, b")] {
        let e = made(nodes).unwrap_err();
        assert_eq!((e[0].code, e[0].message.clone()), ("cycle", format!("{ring} wait for each other")));
    }
}
#[test]
fn a_wish_stands_above_what_was_saved_and_that_above_the_profile() {
    let r = one(with(json!({ "parameters": { "width": { "min": 4000, "max": 10000, "default": 8000 }, "deviation": { "default": 2500 } } }))).unwrap();
    let mut q = ask("local.profile.voice", json!({ "width": "6200" }));
    q.saved = json!({ "width": 9000, "audio_cut": 3000.0 }).as_object().unwrap().clone();
    let plan = r.resolve(&q).unwrap();
    let of = |k: &str| (plan.number(k).unwrap(), plan.parameters[k].origin);
    assert_eq!((of("width"), of("audio_cut"), of("deviation")), ((6000, "request"), (3000, "saved"), (2500, "profile")));
    assert_eq!((plan.parameters["width"].requested.clone(), plan.parameters["width"].unit.as_deref()), (json!("6200"), Some("Hz")));
    assert_eq!((plan.guard, plan.registry == r.revision(), plan.nodes[0].block.as_str(), plan.on("stereo"), plan.number("stereo")), (40_000, true, VOICE, false, None));
    assert_eq!(plan, r.resolve(&q).unwrap());
    // the profile's own range holds at every level
    q.saved = json!({ "width": 12000 }).as_object().unwrap().clone();
    q.parameters = Map::new();
    let e = r.resolve(&q).unwrap_err();
    assert_eq!((e[0].code, e[0].message.as_str(), e[0].value.clone()), ("bad_value", "width must be 4000..10000 Hz", json!(12000)));
}
#[test]
fn what_cannot_run_is_refused_before_it_starts() {
    let r = one(manifest("local.profile.voice")).unwrap();
    let no = |change: &dyn Fn(&mut Request)| { let mut q = ask("local.profile.voice", json!({})); change(&mut q); r.resolve(&q).map_or_else(codes, |_| vec![]) };
    assert_eq!(no(&|_| ()), []);
    assert_eq!(no(&|q| q.profile = "wfm".into()), [("unknown_profile", "profile".into())]);
    assert_eq!(no(&|q| q.target = "gpu".into()), [("unavailable", "target".into()), ("unavailable", "target".into())]);
    assert_eq!(no(&|q| q.rate = 2_500_000), [("bad_rate", "rate".into())]);
    assert_eq!(no(&|q| q.rate = 0), [("bad_rate", "rate".into())]);
    assert_eq!(no(&|q| { q.parameters.insert("stereo".into(), true.into()); }), [("unknown_parameter", "stereo".into())]);
    for bad in [json!("wide"), json!(null), json!(1e300), json!([8000])] {
        assert_eq!(no(&|q| { q.parameters.insert("width".into(), bad.clone()); }), [("bad_value", "width".into())], "{bad}");
    }
    // at 2 MS/s 45 % is 900 kHz, nearer than the 960 kHz the guard leaves
    assert_eq!((no(&|q| q.offset = 900_000), no(&|q| q.offset = -900_000)), (vec![], vec![]));
    assert_eq!(no(&|q| q.offset = 900_001), [("out_of_band", "offset".into())]);
}
#[test]
fn a_choice_and_a_switch_take_only_what_they_name() {
    let stereo = json!({ "compose": { "r": { "block": "waveglass.block.receiver.fm-broadcast" } }, "parameters": { "deemph": { "values": [75], "default": 75 }, "stereo": { "default": false, "help": "Off." } } });
    let r = one(with(stereo)).unwrap();
    let plan = r.resolve(&ask("local.profile.voice", json!({ "stereo": true, "width": 100_000 }))).unwrap();
    assert_eq!((plan.number("deemph"), plan.on("stereo"), plan.on("blend"), plan.guard), (Some(75), true, true, 110_000));
    let e = r.resolve(&ask("local.profile.voice", json!({ "stereo": 1, "deemph": 50 }))).unwrap_err();
    assert_eq!(e.iter().map(|e| e.message.as_str()).collect::<Vec<_>>(), ["deemph must be one of 75 µs", "stereo must be true or false"]);
    let no = |p: Value| codes(one(with(json!({ "compose": { "r": { "block": "waveglass.block.receiver.fm-broadcast" } }, "parameters": p }))).unwrap_err());
    assert_eq!(no(json!({ "deemph": { "values": [60] } })), [("bad_parameter", "parameters.deemph.values".into())]);
    assert_eq!(no(json!({ "deemph": { "values": [] } })), [("bad_parameter", "parameters.deemph.values".into())]);
}
#[test]
fn a_rate_is_converted_or_refused_and_never_relabelled() {
    let port = |v: Value| serde_json::from_value::<waveglass_profile::Port>(v).unwrap();
    let audio = |more: Value| { let mut p = json!({ "domain": "audio", "format": "f32", "channels": [1] }); p.as_object_mut().unwrap().extend(more.as_object().unwrap().clone()); port(p) };
    let (fixed, step, any) = (audio(json!({ "exactly": 48000 })), audio(json!({ "multiple_of": 16000 })), audio(json!({})));
    assert_eq!((fixed.refuses(&fixed), step.refuses(&fixed), any.refuses(&fixed)), (None, None, None));
    assert_eq!(fixed.refuses(&audio(json!({ "exactly": 44100 }))).unwrap(), "takes 48000 samples a second, and nothing between converts the rate");
    assert_eq!(step.refuses(&audio(json!({ "exactly": 44100 }))).unwrap(), "takes a multiple of 16000 samples a second, and nothing between converts the rate");
    assert!(fixed.refuses(&any).is_some() && step.refuses(&any).is_some() && fixed.refuses(&step).is_some());
    let two = audio(json!({ "channels": [1, 2] }));
    assert_eq!((any.refuses(&two), two.refuses(&any)), (Some("does not take 2 channel(s)".into()), None));
    assert_eq!(any.refuses(&two).unwrap(), "does not take 2 channel(s)");
    assert_eq!(any.refuses(&port(json!({ "domain": "iq", "format": "complex", "channels": [1] }))).unwrap(), "takes audio as f32, not iq as complex");
}
#[test]
fn numbers_round_to_their_step_and_a_channel_stays_inside() {
    assert_eq!([on_step(163_000, 10_000), on_step(165_000, 10_000), on_step(4_249, 500)], [160_000, 170_000, 4_000]);
    // the reach every radio had before profiles: the widest broadcast channel, 130 + 60 kHz
    assert_eq!([2_000_000, 2_400_000, 8_000_000].map(|r| reach(r, 190_000)), [810_000, 1_010_000, 3_600_000]);
}
/// The side a receiver listens on comes from its block, not from what a package says.
#[test]
fn a_profile_listens_on_the_side_of_its_receiver() {
    use waveglass_profile::Side;
    let all = Registry::shipped();
    let side = |name: &str| all.profile(name).unwrap().side;
    assert_eq!((side("usb"), side("lsb"), side("am"), side("waveglass.profile.analysis.spectrum")), (Some(Side::Upper), Some(Side::Lower), None, None));
    let shown = serde_json::to_value(all.profile("usb").unwrap()).unwrap();
    assert_eq!((&shown["side"], shown["short"].as_str()), (&json!("upper"), Some("USB")));
}
/// A receiver of symbols: its points and their places come from its block, its numbers reach the kernel in the
/// kernel's own size (`told` of proofs/Waveglass/Symbols.lean), and it lists no audio.
#[test]
fn a_receiver_of_symbols_gives_points_and_tells_its_kernel_shares() {
    let all = Registry::shipped();
    let p = all.profile("qpsk").unwrap();
    assert_eq!((&p.gives[..], p.table.as_ref().map(Vec::len), p.side), (&["level".to_owned(), "symbols".into()][..], Some(4), None));
    assert!(all.profile("nfm").unwrap().table.is_none());
    let plan = all.resolve(&ask("qpsk", json!({ "rolloff": 25, "carrier-loop": 2 }))).unwrap();
    assert_eq!((plan.told("symbol-rate"), plan.told("rolloff"), plan.told("carrier-loop"), plan.told("width")), (Some(4_800.0), Some(0.25), Some(0.2), None));
    assert_eq!((plan.parameters["rolloff"].per, plan.parameters["symbol-rate"].per, plan.guard), (Some(100), None, 70_000));
    let wfm = all.resolve(&ask("wfm", json!({ "stereo": false }))).unwrap();
    assert_eq!((wfm.told("stereo"), wfm.told("blend"), wfm.told("width")), (Some(0.0), Some(1.0), Some(220_000.0)));
}
