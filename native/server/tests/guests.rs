//! The guests of a radio: their file, and the program that keeps it. tests/remote.rs has them call.
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::process::Command;

use waveglass::guests::{command, now, Guests, MOST};

/// A folder of the test's own, gone with it.
struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let at = std::env::temp_dir().join(format!("waveglass-guests-{}-{name}", std::process::id()));
        fs::create_dir_all(&at).unwrap();
        Self(at)
    }
    fn file(&self) -> String {
        self.0.join("guests.json").to_str().unwrap().into()
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_guest_has_a_key_of_its_own_until_it_is_revoked() {
    let folder = Folder::new("own");
    let guests = Guests::new(&folder.file());
    assert_eq!(guests.all(), Ok(vec![]), "no file yet: no guests");
    let (petr, eva) = (guests.add("petr", true, None).unwrap(), guests.add("eva", false, Some(now() + 60)).unwrap());
    assert!(petr.key.len() == 48 && petr.key != eva.key);
    assert_eq!(fs::metadata(folder.file()).unwrap().permissions().mode() & 0o777, 0o600, "its owner alone reads the keys");
    assert_eq!(guests.who(|k| k == eva.key), Some(eva.clone()));
    assert_eq!(guests.still(&petr.key), Some(petr.clone()));
    assert_eq!(guests.who(|_| false), None);
    guests.revoke("petr").unwrap();
    assert_eq!((guests.still(&petr.key), guests.who(|k| k == petr.key)), (None, None));
    assert_eq!(guests.all(), Ok(vec![eva]));
    assert_eq!(guests.revoke("petr"), Err("no guest is called petr".into()));
    assert_ne!(guests.add("petr", true, None).unwrap().key, petr.key, "the old key does not come back with the name");
}

#[test]
fn a_key_whose_time_is_over_opens_nothing() {
    let folder = Folder::new("over");
    let guests = Guests::new(&folder.file());
    // one reading of the clock: a second may pass between any two
    let end = now();
    let over = guests.add("old", true, Some(end)).unwrap();
    assert!(!over.good(end) && over.good(end - 1));
    assert_eq!((guests.who(|_| true), guests.still(&over.key)), (None, None));
    assert_eq!(command(&["list"], &guests, "", ""), Ok("old\ttunes\tover".into()));
}

#[test]
fn a_list_that_cannot_be_read_lets_nobody_in_and_is_not_written_over() {
    let folder = Folder::new("broken");
    let guests = Guests::new(&folder.file());
    let key = "k".repeat(48);
    let one = |guest: &str| format!(r#"{{"schema":"waveglass-guests/1","guests":[{guest}]}}"#);
    fs::write(folder.file(), one(&format!(r#"{{"name":"a","key":"{key}","tune":true,"until":null}}"#))).unwrap();
    assert!(guests.still(&key).is_some(), "the form these are broken from is good");
    for bad in ["{".into(), "[]".into(), r#"{"schema":"other/1","guests":[]}"#.into(), one(r#"{"name":"a"}"#), one(r#"{"name":"a","key":"","tune":true}"#),
        one(&format!(r#"{{"name":"a","key":"{key}","tune":"yes"}}"#)), one(&format!(r#"{{"name":"a","key":"{key}","tune":true,"until":"soon"}}"#))] {
        fs::write(folder.file(), &bad).unwrap();
        assert_eq!((guests.who(|_| true), guests.still(&key)), (None, None), "{bad}");
        assert!(guests.add("b", true, None).unwrap_err().contains("is not waveglass-guests/1"), "{bad}");
        assert_eq!(fs::read_to_string(folder.file()).unwrap(), bad);
    }
    let folder_for_a_file = Guests::new(folder.0.to_str().unwrap());
    assert!(folder_for_a_file.all().unwrap_err().contains("cannot be read"));
    let nowhere = Guests::new(folder.0.join("no/such/guests.json").to_str().unwrap());
    assert!(nowhere.add("b", true, None).unwrap_err().contains("cannot be written"));
    fs::create_dir(folder.0.join("other.new")).unwrap();
    assert!(Guests::new(folder.0.join("other.json").to_str().unwrap()).add("b", true, None).is_err());
}

#[test]
fn names_are_plain_and_guests_have_a_limit() {
    let folder = Folder::new("names");
    let guests = Guests::new(&folder.file());
    for bad in ["", "Petr", "-petr", "a b", "a\tb", &"x".repeat(33)] {
        assert!(guests.add(bad, true, None).unwrap_err().contains("small letters"), "{bad}");
    }
    for n in 0..MOST {
        guests.add(&format!("g{n}"), true, None).unwrap();
    }
    assert!(guests.add("g0", true, None).unwrap_err().contains("already"));
    assert!(guests.add("more", true, None).unwrap_err().contains("the most"));
    assert_eq!(Guests::new("").all(), Ok(vec![]));
    assert!(Guests::new("").add("petr", true, None).unwrap_err().contains("WAVEGLASS_REMOTE_GUESTS"));
    for (words, why) in [(&["add", "x", "--all"][..], "--all is not known"), (&["dance"], "guest add <name>")] {
        assert!(command(words, &guests, "", "home").unwrap_err().starts_with(why));
    }
}

#[test]
fn the_program_makes_the_link_lists_and_revokes() {
    let folder = Folder::new("program");
    let run = |args: &[&str], radio: &str| {
        let out = Command::new(env!("CARGO_BIN_EXE_waveglass")).arg("guest").args(args).env("WAVEGLASS_REMOTE_GUESTS", folder.file()).env("WAVEGLASS_REMOTE_ID", radio).output().unwrap();
        (out.status.success(), format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)))
    };
    let (made, link) = run(&["add", "petr"], "home");
    let key = Guests::new(&folder.file()).all().unwrap()[0].key.clone();
    assert_eq!((made, link), (true, format!("https://korczis.github.io/waveglass/app/?remote=home#key={key}\n")));
    assert!(run(&["add", "eva", "--listen", "--days", "2"], "home").0);
    assert_eq!(run(&["list"], ""), (true, "petr\ttunes\tuntil revoked\neva\tlistens\t48 h left\n".into()), "no key is shown again");
    assert_eq!(run(&["revoke", "petr"], ""), (true, "petr's key opens nothing any more\n".into()));
    assert!(run(&["revoke", "eva"], "").0);
    assert_eq!(run(&["list"], "").1, "no guests\n");
    for (args, radio, why) in [(&["add", "x"][..], "", "WAVEGLASS_REMOTE_ID"), (&["add", "x", "--days", "0"], "home", "--days is"), (&["add", "x", "--days"], "home", "a value is required for '--days"),
        (&["add", "x", "--all"], "home", "unexpected argument '--all'"), (&["dance"], "home", "unrecognized subcommand"), (&[], "home", "Usage: waveglass guest")] {
        let (ok, said) = run(args, radio);
        assert!(!ok && said.contains(why), "{args:?}: {said}");
    }
    assert_eq!(run(&["list"], "").1, "no guests\n", "what is refused makes no guest");
}

#[test]
fn property_whatever_is_added_and_revoked_the_list_opens_for_those_on_it_alone() {
    let folder = Folder::new("property");
    for seed in 1..=40_u64 {
        let _ = fs::remove_file(folder.file());
        let guests = Guests::new(&folder.file());
        let mut s = seed;
        let mut pick = |n: u64| { s = s.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407); (s >> 33) % n };
        let (mut on, mut out) = (Vec::new(), Vec::new()); // the model: who is on the list, and every key that was
        for _ in 0..30 {
            let name = format!("g{}", pick(6));
            let there = on.iter().position(|(n, ..): &(String, String, bool, bool)| *n == name);
            if pick(3) > 0 {
                let (tune, over) = (pick(2) == 1, pick(4) == 0);
                let made = guests.add(&name, tune, over.then_some(1));
                assert_eq!(made.is_ok(), there.is_none(), "seed {seed}");
                if let Ok(g) = made {
                    on.push((name, g.key, tune, over));
                }
            } else {
                assert_eq!(guests.revoke(&name).is_ok(), there.is_some(), "seed {seed}");
                out.extend(there.map(|i| on.remove(i).1));
            }
            for (name, key, tune, over) in &on {
                let found = guests.still(key).map(|g| (g.name, g.tune));
                assert_eq!(found, (!over).then(|| (name.clone(), *tune)), "seed {seed}");
                assert_eq!(guests.who(|k| k == key).map(|g| g.name), (!over).then(|| name.clone()), "seed {seed}");
            }
            assert!(out.iter().all(|key| guests.still(key).is_none()), "seed {seed}: a revoked key opens");
        }
    }
}

#[test]
fn what_is_printed_of_a_guest_or_a_worker_holds_no_secret() {
    let guest = waveglass::guests::Guest { name: "ann".into(), key: "the-key".into(), tune: true, until: None };
    let way = waveglass::supervisor::Way { base: "http://127.0.0.1:1".into(), secret: "the-secret".into() };
    let said = format!("{guest:?} {way:?}");
    assert!(said.contains("ann") && said.contains("127.0.0.1") && !said.contains("the-"), "{said}");
}
