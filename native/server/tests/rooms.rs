//! The rooms of the gate, where two pages share a device: what they keep, for whom, and for how long.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::sync::Arc;
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::rooms::{names, Rooms, HELD, HELD_ROOM, ITEM, KEPT, ROOMS, SAID};

const ID: &str = "0123456789abcdef0123456789abcdef";
const MS: fn(u64) -> Duration = Duration::from_millis;
const HOST: usize = 0;
const GUEST: usize = 1;

fn rooms() -> Arc<Rooms> {
    Arc::new(Rooms::new(MS(400), MS(1000)))
}
fn ask(rooms: &Rooms, id: &str, side: usize, after: Value, say: &[&str], hold: bool) -> (u16, Value) {
    let (status, said) = rooms.exchange(id, side, &json!({ "after": after, "say": say, "hold": hold }).to_string());
    (status, serde_json::from_str(&said.unwrap()).unwrap())
}

#[test]
fn a_room_is_named_by_a_digest_and_has_two_sides() {
    assert_eq!(names(&format!("/rooms/{ID}/host")), Some((ID, HOST)));
    assert_eq!(names(&format!("/rooms/{ID}/guest")), Some((ID, GUEST)));
    for bad in [format!("/rooms/{ID}/both"), format!("/rooms/{ID}"), format!("/rooms/{}/host", &ID[1..]), format!("/rooms/{}/host", ID.to_uppercase()), "/radios".into()] {
        assert_eq!(names(&bad), None, "{bad}");
    }
}

#[test]
fn what_one_side_says_the_other_hears_once_and_in_order() {
    let r = rooms();
    assert_eq!(ask(&r, ID, GUEST, Value::Null, &[], false), (404, json!({ "error": "nobody shares a device here now" })));
    assert_eq!(ask(&r, ID, HOST, Value::Null, &["before"], false), (200, json!({ "at": 0, "heard": [] })));
    assert_eq!(ask(&r, ID, GUEST, Value::Null, &["hello"], false), (200, json!({ "at": 1, "heard": [] })), "from now on");
    assert_eq!(ask(&r, ID, HOST, json!(0), &["one", "two"], false), (200, json!({ "at": 1, "heard": ["hello"] })));
    assert_eq!(ask(&r, ID, GUEST, json!(1), &[], true), (200, json!({ "at": 3, "heard": ["one", "two"] })));
    assert_eq!(ask(&r, ID, GUEST, json!(3), &[], false), (200, json!({ "at": 3, "heard": [] })));
    let other = ID.replace('0', "f");
    assert_eq!(ask(&r, &other, GUEST, json!(0), &[], false).0, 404, "another room is not this one");
}

#[test]
fn a_question_waits_for_an_item_and_not_for_ever() {
    let r = rooms();
    ask(&r, ID, HOST, Value::Null, &[], false);
    let (began, held) = (Instant::now(), r.clone());
    let waits = spawn(move || ask(&held, ID, GUEST, json!(0), &[], true));
    sleep(MS(60));
    ask(&r, ID, HOST, Value::Null, &["now"], false);
    assert_eq!(waits.join().unwrap(), (200, json!({ "at": 1, "heard": ["now"] })));
    assert!(began.elapsed() < MS(350), "it came at once");
    let began = Instant::now();
    assert_eq!(ask(&r, ID, GUEST, json!(1), &[], true), (200, json!({ "at": 1, "heard": [] })));
    assert!(began.elapsed() >= MS(400));
}

#[test]
fn what_is_kept_is_bounded_and_the_oldest_goes_first() {
    let r = rooms();
    for n in 0..KEPT + 5 {
        ask(&r, ID, HOST, Value::Null, &[&n.to_string()], false);
    }
    let (_, said) = ask(&r, ID, GUEST, json!(0), &[], false);
    assert_eq!((said["heard"].as_array().unwrap().len(), &said["heard"][0], &said["at"]), (KEPT, &json!("5"), &json!(KEPT + 5)));
    assert_eq!(ask(&r, ID, GUEST, json!(9999), &[], false).1["heard"].as_array().unwrap().len(), KEPT, "a number of an older room starts anew");
    let long = "x".repeat(ITEM + 1);
    assert_eq!(ask(&r, ID, HOST, Value::Null, &[&long], false).0, 400);
    assert_eq!(ask(&r, ID, HOST, Value::Null, &["x"; SAID + 1], false).0, 400);
    for bad in ["", "{}", "[]", r#"{"say":[1]}"#, r#"{"say":"x"}"#] {
        assert_eq!(r.exchange(ID, HOST, bad).0, 400, "{bad}");
    }
}

#[test]
fn a_room_ends_when_its_host_has_left_and_there_are_not_too_many() {
    let r = Arc::new(Rooms::new(MS(300), MS(120)));
    ask(&r, ID, HOST, Value::Null, &[], false);
    assert_eq!(ask(&r, ID, GUEST, json!(0), &[], true).0, 404, "it ends while a guest waits");
    let name = |n: usize| format!("{n:032x}");
    let r = rooms();
    for n in 0..ROOMS {
        assert_eq!(ask(&r, &name(n), HOST, Value::Null, &[], false).0, 200);
    }
    assert_eq!(ask(&r, &name(ROOMS), HOST, Value::Null, &[], false).0, 429);
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &["x"], false).0, 200, "those open stay");
    sleep(MS(1050));
    assert_eq!(ask(&r, &name(ROOMS), HOST, Value::Null, &[], false).0, 200, "and make place when left");
}

#[test]
fn rooms_hold_only_so_many_requests() {
    let r = Arc::new(Rooms::new(MS(3000), MS(9000)));
    let name = |n: usize| format!("{n:032x}");
    let wait = |n: usize| { let (r, id) = (r.clone(), name(n)); spawn(move || ask(&r, &id, GUEST, json!(0), &[], true).0) };
    let full = HELD / HELD_ROOM;
    for n in 0..=full + 1 {
        ask(&r, &name(n), HOST, Value::Null, &[], false);
    }
    let mut waiting: Vec<_> = (0..HELD_ROOM).map(|_| wait(0)).collect();
    sleep(MS(200));
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &[], true).0, 429, "one room has no more");
    waiting.extend((HELD_ROOM..HELD).map(|n| wait(n / HELD_ROOM)));
    sleep(MS(400));
    assert_eq!(ask(&r, &name(full + 1), GUEST, json!(0), &[], true).0, 429, "nor have all together");
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &["said"], false).0, 200, "what does not wait still passes");
    assert!(waiting.into_iter().all(|w| w.join().unwrap() == 200));
    assert_eq!(ask(&r, &name(0), HOST, json!(0), &[], true).0, 200, "and the places are free again");
}
