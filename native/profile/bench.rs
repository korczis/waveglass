//! What receive profiles cost. `--check` fails past the bounds, which leave a hosted runner room.
use std::hint::black_box;
use std::time::Instant;

use serde_json::{json, Value};
use waveglass_profile::choice::Place;
use waveglass_profile::{shipped, Registry, Request};

/// `n` packages of one's own, all of them different, beside the shipped.
fn full(n: usize) -> Vec<(String, Result<Value, waveglass_profile::Refusal>)> {
    (0..n).map(|k| {
        let mut r = shipped().into_iter().find(|(_, r)| r["aliases"] == json!(["nfm"])).expect("a voice profile").1;
        r["id"] = format!("local.profile.p{k}").into();
        r.as_object_mut().expect("a record").remove("aliases");
        (format!("p{k}"), Ok(r))
    }).collect()
}

fn main() {
    let check = std::env::args().any(|a| a == "--check");
    let mut past = 0;
    let mut figure = |what: &str, runs: u32, bound: f64, run: &mut dyn FnMut()| {
        let t = Instant::now();
        for _ in 0..runs { run(); }
        let us = t.elapsed().as_secs_f64() * 1e6 / f64::from(runs);
        println!("{what}: {us:.1} us of {bound}{}", if us < bound { "" } else { "  <- past its bound" });
        past += usize::from(us >= bound);
    };
    figure("native/profile/lib.rs: the shipped registry made", 50, 20_000.0, &mut || { black_box(Registry::shipped()); });
    let most = full(512 - shipped().len());
    figure("native/profile/lib.rs: a registry of 512 made", 5, 500_000.0, &mut || { black_box(Registry::with("here", most.clone()).expect("they hold")); });
    let (few, many) = (Registry::shipped(), Registry::with("here", most.clone()).expect("they hold"));
    let ask = |profile: &str| Request { profile: profile.into(), parameters: json!({ "width": 11_000 }).as_object().expect("a map").clone(), saved: Default::default(), rate: 8_000_000, offset: 300_000, target: "native".into() };
    let (ours, theirs) = (ask("nfm"), ask(&format!("local.profile.p{}", most.len() - 1)));
    figure("native/profile/lib.rs: a request resolved", 5_000, 500.0, &mut || { black_box(few.resolve(&ours).expect("it runs")); });
    figure("native/profile/lib.rs: a request resolved among 512", 5_000, 500.0, &mut || { black_box(many.resolve(&theirs).expect("it runs")); });
    let (first, update) = (many.first(), json!({ "profile": "local.profile.p9", "parameters": { "deviation": 2500 } }));
    let here = Place { rate: 8_000_000, offset: 0, target: "native" };
    figure("native/profile/choice.rs: a choice made and told", 2_000, 1_000.0, &mut || {
        let c = many.choose(&first, update.as_object().expect("a map")).expect("it is there");
        black_box(many.told(&c, &many.plan(&c, here).expect("it runs")));
    });
    // asked of every block and of every frame
    let all: Value = serde_json::from_str(include_str!("../../server/protocols.json")).expect("the protocols are JSON");
    let record = &all["protocols"][0];
    figure("native/profile/carrier.rs: one record asked", 100_000, 5.0, &mut || { black_box(waveglass_profile::carrier::reads(black_box(record), 2_400_000, 1_090_000_000)); });
    if check && past > 0 {
        eprintln!("{past} past their bounds");
        std::process::exit(1);
    }
}
