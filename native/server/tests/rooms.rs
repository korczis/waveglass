//! The rooms of the gate, where two pages share a device: what they keep, for whom, and for how long.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::sync::Arc;
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::http::Server;
use waveglass::rooms::{names, Callers, Rooms, HELD, HELD_CALLER, HELD_GUEST, HELD_HOST, HELD_ROOM, ITEM, KEPT, ROOMS, ROOMS_CALLER, SAID};

const ID: &str = "0123456789abcdef0123456789abcdef";
const MS: fn(u64) -> Duration = Duration::from_millis;
const HOST: usize = 0;
const GUEST: usize = 1;

fn rooms() -> Arc<Rooms> {
    Arc::new(Rooms::new(MS(400), MS(1000)))
}
fn ask(rooms: &Rooms, id: &str, side: usize, after: Value, say: &[&str], hold: bool) -> (u16, Value) {
    by(None, rooms, id, side, after, say, hold)
}
fn by(caller: Option<u64>, rooms: &Rooms, id: &str, side: usize, after: Value, say: &[&str], hold: bool) -> (u16, Value) {
    let (status, said) = rooms.exchange(id, side, &json!({ "after": after, "say": say, "hold": hold }).to_string(), caller);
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
        assert_eq!(r.exchange(ID, HOST, bad, None).0, 400, "{bad}");
    }
}

#[test]
fn a_room_ends_when_its_host_has_left_and_there_are_not_too_many() {
    let r = Arc::new(Rooms::new(MS(300), MS(120)));
    ask(&r, ID, HOST, Value::Null, &[], false);
    ask(&r, ID, HOST, json!(0), &[], true);
    assert_eq!(ask(&r, ID, GUEST, Value::Null, &[], false).0, 200, "a host that waits is here, however long");
    assert_eq!(ask(&r, ID, GUEST, json!(0), &[], true).0, 404, "it ends while a guest waits");
    let name = |n: usize| format!("{n:032x}");
    let r = rooms();
    for n in 0..ROOMS {
        assert_eq!(ask(&r, &name(n), HOST, Value::Null, &[], false).0, 200);
    }
    assert_eq!(ask(&r, &name(ROOMS), HOST, Value::Null, &[], false).0, 429);
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &["x"], false).0, 200, "those open stay");
    sleep(MS(400));
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &[], false).0, 200, "one that a guest came to stays longer");
    assert_eq!(ask(&r, &name(1), GUEST, json!(0), &[], false).0, 404, "than one nobody came to");
    for n in 1..ROOMS {
        assert_eq!(ask(&r, &name(n), HOST, Value::Null, &[], false).0, 200);
        ask(&r, &name(n), GUEST, Value::Null, &[], false);
    }
    assert_eq!(ask(&r, &name(ROOMS), HOST, Value::Null, &[], false).0, 429);
    sleep(MS(1050));
    assert_eq!(ask(&r, &name(ROOMS), HOST, Value::Null, &[], false).0, 200, "and make place when left");
}

#[test]
fn rooms_hold_only_so_many_requests() {
    let r = Arc::new(Rooms::new(MS(3000), MS(9000)));
    let name = |n: usize| format!("{n:032x}");
    let wait = |n: usize| { let (r, id) = (r.clone(), name(n)); spawn(move || ask(&r, &id, GUEST, json!(0), &[], true).0) };
    let more = HELD_ROOM - HELD_GUEST; // of the shared places, by one room
    let full = HELD.div_ceil(more);
    for n in 0..=full + 1 {
        ask(&r, &name(n), HOST, Value::Null, &[], false);
    }
    let mut waiting: Vec<_> = (0..HELD_ROOM).map(|_| wait(0)).collect();
    sleep(MS(200));
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &[], true).0, 429, "one room has no more");
    let host = |n: usize| { let (r, id) = (r.clone(), name(n)); spawn(move || ask(&r, &id, HOST, json!(0), &[], true).0) };
    let hosts: Vec<_> = (0..HELD_HOST).map(|_| host(0)).collect();
    sleep(MS(200));
    assert_eq!(ask(&r, &name(0), HOST, json!(0), &[], true).0, 429, "its host has places of its own, and not without end");
    assert!(hosts.iter().all(|h| !h.is_finished()), "which guests cannot take");
    for n in 1..full {
        waiting.extend((0..HELD_GUEST + more.min(HELD - n * more)).map(|_| wait(n)));
    }
    sleep(MS(400));
    // strangers have all that is shared; the guests of a room that was open before still come in
    waiting.extend((0..HELD_GUEST).map(|_| wait(full + 1)));
    sleep(MS(100));
    assert!(waiting.iter().all(|w| !w.is_finished()), "each room has places of its own");
    assert_eq!(ask(&r, &name(full + 1), GUEST, json!(0), &[], true).0, 429, "and no more while the others have the rest");
    let last = host(full + 1);
    sleep(MS(100));
    assert!(!last.is_finished(), "a host waits also when the guests of all rooms have filled theirs");
    assert_eq!(ask(&r, &name(0), GUEST, json!(0), &["said"], false).0, 200, "what does not wait still passes");
    assert!(hosts.into_iter().all(|h| h.join().unwrap() == 200) && last.join().unwrap() == 200);
    assert!(waiting.into_iter().all(|w| w.join().unwrap() == 200));
    assert_eq!(ask(&r, &name(0), HOST, json!(0), &[], true).0, 200, "and the places are free again");
}

#[test]
fn who_waits_in_a_room_that_ends_waits_no_longer() {
    let r = Arc::new(Rooms::new(MS(5000), MS(200)));
    ask(&r, ID, HOST, Value::Null, &[], false);
    let (began, other) = (std::time::Instant::now(), r.clone());
    let waits = spawn(move || ask(&other, ID, GUEST, json!(0), &[], true).0);
    sleep(MS(400));
    ask(&r, &"b".repeat(32), HOST, Value::Null, &[], false); // whoever comes next finds that it is over
    assert_eq!(waits.join().unwrap(), 404);
    assert!(began.elapsed() < MS(4000), "and leaves its place");
}

#[test]
fn one_caller_takes_neither_all_rooms_nor_all_places() {
    let r = Arc::new(Rooms::new(MS(2000), MS(9000)));
    let name = |n: usize| format!("{n:032x}");
    let open = |who: u64, n: usize| by(Some(who), &r, &name(n), HOST, Value::Null, &[], false).0;
    for n in 0..ROOMS_CALLER {
        assert_eq!(open(1, n), 200);
    }
    assert_eq!(open(1, 90), 429, "it has as many as one may");
    assert_eq!((open(1, 0), open(2, 91), ask(&r, &name(92), HOST, Value::Null, &[], false).0), (200, 200, 200), "its own go on, and others are not touched");
    let wait = |who: u64, n: usize| { let (r, id) = (r.clone(), name(n)); spawn(move || by(Some(who), &r, &id, GUEST, json!(0), &[], true).0) };
    let waiting: Vec<_> = (0..HELD_CALLER).map(|n| wait(1, n % 2)).collect();
    sleep(MS(200));
    assert_eq!(wait(1, 2).join().unwrap(), 429, "nor does it wait everywhere at once");
    let other = wait(2, 2);
    sleep(MS(100));
    assert!(!other.is_finished());
    assert!(waiting.into_iter().all(|w| w.join().unwrap() == 200) && other.join().unwrap() == 200);
    assert_eq!(wait(1, 2).join().unwrap(), 200, "and the places are free again");
}

/// Who a request with these headers comes from, as a gate set to `from` sees it.
fn callers(from: &str, asks: &[&str]) -> Vec<Option<u64>> {
    use std::io::{Read, Write};
    let server = Arc::new(Server::bind("127.0.0.1:0").unwrap());
    let (at, s, who) = (server.addr().to_owned(), server.clone(), Callers::new(from).unwrap());
    let (tell, told) = std::sync::mpsc::channel();
    spawn(move || s.serve(&[], move |asked| { let _ = tell.send(who.of(asked)); (204, None::<String>) }));
    let all = asks.iter().map(|headers| {
        let mut c = std::net::TcpStream::connect(&at).unwrap();
        write!(c, "GET / HTTP/1.1\r\nHost: x\r\n{headers}\r\n").unwrap();
        let _ = c.read_to_end(&mut Vec::new());
        told.recv().unwrap()
    }).collect();
    server.stop();
    all
}

#[test]
fn a_caller_is_an_address_that_the_proxy_vouches_for_and_of_ipv6_its_network() {
    let of = callers("X-Caller", &[
        "X-Caller: 192.0.2.1\r\n", "X-Caller: ::ffff:192.0.2.1\r\n", "X-Caller: 192.0.2.2\r\n",
        "X-Caller: 2001:db8:1:2::1\r\n", "X-Caller: 2001:db8:1:2:ffff::9\r\n", "X-Caller: 2001:db8:1:3::1\r\n",
        // what a client sends stands before what its proxy adds, in one line or in two
        "X-Caller: 198.51.100.7, 192.0.2.1\r\n", "X-Caller: 198.51.100.7\r\nX-Caller: 192.0.2.1\r\n",
        "", "X-Caller: nowhere\r\n",
    ]);
    assert!(of[..8].iter().all(Option::is_some));
    assert_eq!((of[0], of[3], of[0], of[0]), (of[1], of[4], of[6], of[7]));
    assert!(of[0] != of[2] && of[3] != of[5] && of[0] != of[3]);
    assert_eq!((of[8], of[9]), (None, None));
    let one = "X-Caller: 192.0.2.1\r\n";
    assert_eq!(callers("", &[one]), [None], "a header nobody vouches for says nothing");
    let peer = callers("peer", &[one, "X-Caller: 192.0.2.2\r\n"]);
    assert!(peer[0].is_some() && peer[0] == peer[1], "it is the connection that counts");
    assert_ne!(callers("X-Caller", &[one]), callers("X-Caller", &[one]), "and another start knows them by other numbers");
    for bad in ["x caller", "x:y", &"x".repeat(65)] {
        assert!(Callers::new(bad).is_err(), "{bad}");
    }
}
