//! Discovery over real UDP on the loopback, and what the table refuses.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::net::{IpAddr, Ipv4Addr, SocketAddrV4, UdpSocket};
use std::sync::Arc;
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use waveglass::discovery::{beacon, routes, Announcer, Listener, Table, BRIDGES_MAX, EXPIRE, HERE, SIZE_MAX};

mod http;
use http::{until, MS};

const HOME: Ipv4Addr = Ipv4Addr::LOCALHOST;
fn about(id: &str) -> Value {
    json!({ "id": id, "name": "Bench", "driver": "sim", "device": "Simulated radio", "simulated": true, "frame": "frame/1", "tune_needs_token": false })
}
fn with(mut v: Value, key: &str, value: Value) -> Value {
    v[key] = value;
    v
}
fn from(n: u8) -> IpAddr {
    Ipv4Addr::new(192, 0, 2, n).into()
}
fn raw(id: &str) -> Vec<u8> {
    beacon(&about(id), 8073).unwrap()
}
fn at(ip: Ipv4Addr, port: u16) -> SocketAddrV4 {
    SocketAddrV4::new(ip, port)
}

#[test]
fn a_bridge_is_where_its_datagram_came_from_and_expires() {
    let (table, start) = (Table::default(), Instant::now());
    assert!(table.hear(&raw("b1"), from(7), start));
    let heard = table.bridges(start);
    assert_eq!((heard.len(), heard[0].address, heard[0].port(), heard[0].id(), heard[0].at), (1, from(7), 8073, "b1", start));
    let later = start + Duration::from_secs(5);
    assert!(table.hear(&beacon(&with(about("b1"), "name", json!("Renamed")), 8073).unwrap(), from(7), later));
    assert_eq!(table.bridges(later + EXPIRE)[0].beacon["name"], "Renamed");
    assert!(table.bridges(later + EXPIRE + MS(100)).is_empty());
}

#[test]
fn anything_but_a_beacon_is_dropped() {
    let (table, now) = (Table::default(), Instant::now());
    let good: Value = serde_json::from_slice(&raw("b1")).unwrap();
    let mut bad: Vec<Vec<u8>> = vec![b"".into(), b"\xff\xfe".into(), vec![b'['; 1000], b"null".into(), b"{}".into(), format!("{good}{}", " ".repeat(2000)).into()];
    for (key, value) in [("schema", json!("waveglass-bridge/2")), ("address", json!("192.0.2.1")), ("host", json!("http://192.0.2.1")), ("port", json!(22)),
        ("port", json!("8073")), ("port", json!(true)), ("id", json!("../x")), ("id", json!("")), ("name", json!("a\nb")), ("name", json!("x".repeat(65))), ("simulated", json!(1))] {
        bad.push(with(good.clone(), key, value).to_string().into());
    }
    for raw in bad {
        assert!(!table.hear(&raw, from(7), now), "{}", String::from_utf8_lossy(&raw));
    }
    assert!(table.bridges(now).is_empty());
}

#[test]
fn a_flood_does_not_fill_the_table_and_an_id_is_not_taken_over() {
    let (table, now) = (Table::default(), Instant::now());
    for i in 0..BRIDGES_MAX + 5 {
        assert_eq!(table.hear(&raw(&format!("b{i}")), from(7), now), i < BRIDGES_MAX);
    }
    let ids: Vec<String> = table.bridges(now).iter().map(|e| e.id().to_owned()).collect();
    assert_eq!(ids, (0..BRIDGES_MAX).map(|i| format!("b{i}")).collect::<Vec<_>>());
    assert!(!table.hear(&raw("b3"), from(66), now));
    assert!(table.hear(&raw("b3"), from(7), now));
    assert!(table.hear(&raw("b3"), from(66), now + EXPIRE + MS(1000)), "it fell silent: another may have the id");
}

#[test]
fn a_beacon_no_listener_would_take_is_never_sent() {
    assert_eq!(beacon(&about("b1"), 80), Err("the beacon.port must be at least 1024".into()));
    assert!(beacon(&about("Big ID"), 8073).unwrap_err().starts_with("the beacon.id must match"));
    assert!(beacon(&json!({}), 8073).is_err());
    // the longest of everything, in the widest characters, still fits
    let wide = json!({ "id": "a".repeat(32), "name": "\u{1f4fb}".repeat(64), "driver": "d".repeat(32), "device": "\u{1f4fb}".repeat(64),
        "simulated": false, "frame": "frame/9999", "tune_needs_token": false });
    assert!(beacon(&wide, 65535).unwrap().len() <= SIZE_MAX);
}

#[test]
fn a_beacon_leaves_from_where_its_bridge_answers() {
    let (net, here, lan, one) = (at(Ipv4Addr::BROADCAST, 8074), at(HERE, 8074), Ipv4Addr::new(192, 0, 2, 7), at(Ipv4Addr::new(192, 0, 2, 9), 8074));
    for (address, to, want) in [
        (HOME, net, vec![(Some(HOME), here)]), // nobody else could reach it
        (HOME, one, vec![(Some(HOME), here)]),
        (HOME, at(HOME, 8074), vec![(Some(HOME), here), (Some(HOME), at(HOME, 8074))]),
        (Ipv4Addr::UNSPECIFIED, net, vec![(Some(HOME), here), (None, net)]),
        (lan, net, vec![(Some(lan), here), (Some(lan), net)]),
    ] {
        assert_eq!(routes(address, to), want, "{address} {to}");
    }
}

#[test]
fn a_bridge_is_heard_over_udp_and_garbage_does_not_stop_the_listener() {
    let table = Arc::new(Table::default());
    let listener = Listener::new(table.clone(), at(HOME, 0), HERE).unwrap();
    let s = UdpSocket::bind("127.0.0.1:0").unwrap();
    for garbage in [b"not a beacon".to_vec(), vec![b'x'; 5000]] {
        s.send_to(&garbage, (HOME, listener.port)).unwrap();
    }
    sleep(MS(600)); // past the listener's own timeout: it goes on listening
    let announcer = Announcer::new(raw("b1"), None, at(HOME, listener.port), MS(50)).unwrap();
    until("heard", || !table.bridges(Instant::now()).is_empty());
    let first = table.bridges(Instant::now()).remove(0);
    assert_eq!((first.address, first.id()), (HOME.into(), "b1"));
    until("announced again", || table.bridges(Instant::now())[0].at > first.at);
    assert!(!announcer.failing());
}

#[test]
fn every_web_server_of_the_machine_hears_a_radio_that_only_the_machine_reaches() {
    let tables: Vec<_> = (0..3).map(|_| Arc::new(Table::default())).collect();
    let mut listeners: Vec<Listener> = Vec::new();
    for table in &tables {
        let port = listeners.first().map_or(0, |l| l.port);
        listeners.push(Listener::new(table.clone(), at(Ipv4Addr::UNSPECIFIED, port), HERE).unwrap());
    }
    let ways = routes(HOME, at(Ipv4Addr::BROADCAST, listeners[0].port));
    let _announcer = Announcer::new(raw("b1"), ways[0].0, ways[0].1, MS(50)).unwrap();
    for table in &tables {
        until("heard", || table.bridges(Instant::now()).first().is_some_and(|e| e.address == IpAddr::from(HOME) && e.port() == 8073));
    }
}

#[test]
fn a_machine_without_the_group_still_hears_the_network() {
    let table = Arc::new(Table::default());
    let listener = Listener::new(table.clone(), at(Ipv4Addr::UNSPECIFIED, 0), Ipv4Addr::new(192, 0, 2, 1)).unwrap(); // no group: joining fails
    let _announcer = Announcer::new(raw("b1"), None, at(HOME, listener.port), MS(50)).unwrap();
    until("heard", || !table.bridges(Instant::now()).is_empty());
}

#[test]
fn a_network_that_is_away_is_tried_again() {
    let announcer = Announcer::new(raw("b1"), None, at(HOME, 0), MS(20)).unwrap(); // no route takes a datagram to port 0
    until("said", || announcer.failing());
    sleep(MS(100));
    assert!(announcer.failing());
}
