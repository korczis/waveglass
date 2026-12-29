//! One source for many readers: started once, shared, ended after the last, and held up by nobody.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use waveglass::hub::{Bounds, Hub, Next, Reader};

const SOON: Duration = Duration::from_secs(5);
const NOW: Duration = Duration::from_millis(1);
const BOUNDS: Bounds = Bounds { readers: 64, queue: 4, patience: 8 };

/// A hub whose source gives what the test sends it; `None` ends the source.
fn told(bounds: Bounds) -> (Hub, Sender<Option<u8>>, Arc<AtomicUsize>, Arc<AtomicUsize>) {
    let (tell, hear): (_, Receiver<Option<u8>>) = channel();
    let (hear, started, ended) = (Mutex::new(hear), Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (s, e) = (started.clone(), ended.clone());
    let hub = Hub::new(bounds, move |feed| {
        let hear = hear.lock().unwrap();
        s.fetch_add(1, Ordering::SeqCst);
        loop {
            let go_on = match hear.recv_timeout(NOW) {
                Ok(Some(b)) => feed.put(vec![b]),
                Ok(None) => false,
                Err(_) => feed.wanted(),
            };
            if !go_on {
                break;
            }
        }
        e.fetch_add(1, Ordering::SeqCst);
    });
    (hub, tell, started, ended)
}
fn item(r: &Reader) -> (u8, u64) {
    match r.next(SOON) {
        Next::Item { item, missed, skipped } if skipped == missed * item.len() as u64 => (item[0], missed),
        other => panic!("{other:?}"),
    }
}
fn until(what: impl Fn() -> bool) {
    let end = Instant::now() + SOON;
    while !what() {
        assert!(Instant::now() < end, "it did not come to that");
        std::thread::sleep(NOW);
    }
}

#[test]
fn many_readers_cost_one_source_and_the_last_one_ends_it() {
    let (hub, tell, started, ended) = told(BOUNDS);
    let all: Vec<_> = (0..50).map(|_| hub.join().unwrap()).collect();
    tell.send(Some(7)).unwrap();
    assert!(all.iter().all(|r| item(r) == (7, 0)));
    assert_eq!((hub.readers(), started.load(Ordering::SeqCst)), (50, 1));
    drop(all);
    until(|| ended.load(Ordering::SeqCst) == 1);
    let again = hub.join().unwrap();
    tell.send(Some(8)).unwrap();
    assert_eq!((item(&again), started.load(Ordering::SeqCst)), ((8, 0), 2));
}

#[test]
fn a_slow_reader_loses_its_oldest_alone_and_one_that_never_reads_is_let_go() {
    let (hub, tell, _, _) = told(BOUNDS);
    let (quick, slow, stuck) = (hub.join().unwrap(), hub.join().unwrap(), hub.join().unwrap());
    // the quick one has it before the others do: the room is free once every one has it
    let send = |n: u8| { tell.send(Some(n)).unwrap(); assert_eq!(item(&quick), (n, 0)); hub.readers(); };
    (0..6).for_each(send);
    assert_eq!([item(&slow), item(&slow), item(&slow), item(&slow)], [(2, 2), (3, 0), (4, 0), (5, 0)]);
    assert_eq!(slow.next(NOW), Next::Quiet);
    (6..14).for_each(send);
    until(|| hub.readers() == 2);
    // what still waited is given, then it is over
    assert_eq!(item(&stuck).1, 9);
    (0..3).for_each(|_| { item(&stuck); });
    assert_eq!(stuck.next(SOON), Next::Over);
}

#[test]
fn a_source_that_ends_or_panics_ends_its_readers_and_the_next_one_starts_another() {
    let (hub, tell, started, _) = told(BOUNDS);
    let r = hub.join().unwrap();
    tell.send(None).unwrap();
    assert_eq!((r.next(SOON), hub.readers()), (Next::Over, 0));
    let next = hub.join().unwrap();
    tell.send(Some(1)).unwrap();
    assert_eq!((item(&next), started.load(Ordering::SeqCst)), ((1, 0), 2));
    drop(r); // the reader of the source before takes nobody's seat with it
    assert_eq!(hub.readers(), 1);

    let broken = Hub::new(BOUNDS, |_| panic!("the source of this test breaks"));
    assert_eq!(broken.join().unwrap().next(SOON), Next::Over);
    assert_eq!(broken.join().unwrap().next(SOON), Next::Over);
}

#[test]
fn who_takes_only_what_is_received_is_a_reader_and_holds_nothing() {
    let (hub, tell, _, _) = told(BOUNDS);
    let (one, passing) = (hub.join().unwrap(), hub.join_passing().unwrap());
    assert_eq!((hub.readers(), hub.holders()), (2, 1));
    tell.send(Some(7)).unwrap();
    assert_eq!((item(&one).0, item(&passing).0), (7, 7), "it hears what everybody hears");
    drop(one);
    assert_eq!((hub.readers(), hub.holders()), (1, 0));
}

#[test]
fn a_full_hub_takes_nobody_until_one_leaves() {
    let (hub, _tell, _, _) = told(Bounds { readers: 1, ..BOUNDS });
    let one = hub.join().unwrap();
    assert!(hub.join().is_none());
    drop(one);
    assert!(hub.join().is_some());
}

#[test]
fn a_reader_that_comes_as_the_last_one_leaves_is_never_left_without_a_source() {
    let made = Arc::new(AtomicUsize::new(0));
    let n = made.clone();
    let hub = Hub::new(BOUNDS, move |feed| while feed.put(vec![1]) { n.fetch_add(1, Ordering::SeqCst); });
    let all: Vec<_> = (0..8).map(|_| { let hub = hub.clone(); std::thread::spawn(move || for _ in 0..500 { assert_eq!(item(&hub.join().unwrap()).0, 1); }) }).collect();
    all.into_iter().for_each(|t| t.join().unwrap());
    assert!(made.load(Ordering::SeqCst) > 0);
    assert_eq!(hub.readers(), 0);
}

#[test]
fn a_source_that_goes_on_after_its_readers_left_feeds_nobody_elses() {
    let (tell, go) = std::sync::mpsc::channel::<()>();
    let (go, first) = (std::sync::Mutex::new(go), AtomicUsize::new(0));
    let (said, heard) = std::sync::mpsc::channel();
    let hub = Hub::new(BOUNDS, move |feed| {
        if first.fetch_add(1, Ordering::SeqCst) > 0 {
            feed.put(vec![2]);
            while feed.wanted() { std::thread::sleep(NOW); }
            return;
        }
        while feed.wanted() { std::thread::sleep(NOW); }
        go.lock().unwrap().recv().unwrap();
        said.send(feed.put(vec![1])).unwrap();
    });
    let next = loop {
        // the old source sees in its own time that nobody reads; the reader after that starts another
        let r = hub.join().unwrap();
        if let Next::Item { item, .. } = r.next(NOW * 50) { break (r, item[0]); }
        drop(r);
        std::thread::sleep(NOW * 20);
    };
    tell.send(()).unwrap();
    assert_eq!((next.1, heard.recv().unwrap(), next.0.next(NOW)), (2, false, Next::Quiet));
}
