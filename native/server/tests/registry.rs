//! The radios' file: what is refused, what survives, and that two operators never overwrite each other unseen.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use serde_json::json;
use waveglass::registry::{From, Radio, Radios, Refused, Registry, RADIOS_MAX, SCHEMA};

/// A folder of this test alone, gone with it.
struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let at = std::env::temp_dir().join(format!("waveglass-registry-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&at);
        fs::create_dir_all(&at).unwrap();
        Self(at)
    }
    fn file(&self) -> PathBuf {
        self.0.join("radios.json")
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn radio(id: &str) -> Radio {
    serde_json::from_value(json!({ "id": id, "name": "Attic", "driver": "rtlsdr" })).unwrap()
}
fn add(r: Radio) -> impl FnOnce(&mut Radios) -> Result<(), Refused> {
    move |all| {
        all.radios.push(r);
        Ok(())
    }
}

#[test]
fn a_change_is_there_after_a_restart_and_the_one_before_is_kept() {
    let dir = Folder::new("restart");
    let reg = Registry::open(dir.file());
    assert_eq!(reg.radios().unwrap(), Radios::default());
    let mut r = radio("attic");
    r.device.insert("serial".into(), "1".into());
    r.start = json!({ "freq": 99_600_000, "gains": { "tuner": 30 } }).as_object().unwrap().clone();
    assert_eq!(reg.change(From::Nothing, add(r.clone())).unwrap().revision, 1);
    let two = reg.change(From::One("attic", 1), |all| { all.find_mut("attic")?.enabled = true; Ok(()) }).unwrap();
    assert_eq!(Registry::open(dir.file()).radios().unwrap(), two);
    assert!(two.find("attic").unwrap().enabled);
    let before: Radios = serde_json::from_slice(&fs::read(dir.0.join("radios.json.before")).unwrap()).unwrap();
    r.revision = 1;
    assert_eq!((before.revision, &before.radios), (1, &vec![r]));
    assert!(!dir.0.join("radios.json.new").exists());
}

#[test]
fn of_many_changes_from_one_revision_exactly_one_is_made() {
    let dir = Folder::new("race");
    let reg = Arc::new(Registry::open(dir.file()));
    let all: Vec<_> = (0..16).map(|i| { let reg = reg.clone(); std::thread::spawn(move || reg.change(From::All(0), add(radio(&format!("r{i}"))))) }).collect();
    let answers: Vec<_> = all.into_iter().map(|t| t.join().unwrap()).collect();
    assert_eq!(answers.iter().filter(|a| a.is_ok()).count(), 1);
    assert_eq!(answers.iter().filter(|a| **a == Err(Refused::Stale(1))).count(), 15);
    assert_eq!(reg.radios().unwrap().radios.len(), 1);
}

#[test]
fn a_damaged_file_is_never_written_over() {
    for (name, text) in [("cut", "{\"schema\": \"waveglass-rad"), ("newer", r#"{"schema":"waveglass-radios/2","revision":4,"radios":[]}"#),
                         ("field", r#"{"schema":"waveglass-radios/1","revision":4,"radios":[],"more":1}"#)] {
        let dir = Folder::new(name);
        fs::write(dir.file(), text).unwrap();
        let reg = Registry::open(dir.file());
        for said in [reg.radios(), reg.change(From::Nothing, add(radio("attic"))), reg.change(From::All(4), add(radio("attic")))] {
            let Err(Refused::Storage(why)) = said else { panic!("{name}: {said:?}") };
            assert!(why.contains("damaged and was left as it is"), "{why}");
        }
        assert_eq!(fs::read_to_string(dir.file()).unwrap(), text);
    }
}

#[test]
fn a_job_nobody_here_understands_costs_its_radio_the_job_and_nothing_else() {
    let dir = Folder::new("later");
    let later = json!({ "kind": "later", "tuning": { "rate": 20_000_000 }, "from": 1, "to": 2 });
    let odd = json!({ "tuning": 7 });
    let known = json!({ "kind": "watch", "tuning": { "freq": 433_920_000 } });
    let one = |id: &str, job: &serde_json::Value| { let mut r = json!(radio(id)); r["job"] = job.clone(); r };
    fs::write(dir.file(), json!({ "schema": SCHEMA, "revision": 4, "radios": [one("later", &later), one("odd", &odd), one("known", &known), json!(radio("none"))] }).to_string()).unwrap();
    let reg = Registry::open(dir.file());
    let all = reg.radios().unwrap().radios;
    assert_eq!(all.iter().map(|r| (r.job.is_some(), r.lost.is_some())).collect::<Vec<_>>(), [(false, true), (false, true), (true, false), (false, false)]);
    assert!(all[0].lost.as_ref().unwrap().why.starts_with("there is no such kind of job"));
    assert!(all[1].lost.as_ref().unwrap().why.starts_with("its job is not readable"));
    // changed otherwise, the file still says what it said: a newer server finds it
    let now = reg.change(From::One("later", all[0].revision), |all| { all.radios[0].name = "Roof".into(); Ok(()) }).unwrap();
    let on_disk: serde_json::Value = serde_json::from_slice(&fs::read(dir.file()).unwrap()).unwrap();
    assert_eq!((&on_disk["radios"][0]["name"], &on_disk["radios"][0]["job"], &on_disk["radios"][1]["job"]), (&json!("Roof"), &later, &odd));
    assert_eq!(Registry::open(dir.file()).radios().unwrap(), now);
    // a job of its own takes its place
    let kept = reg.change(From::One("later", now.radios[0].revision), |all| { all.radios[0].job = serde_json::from_value(known.clone()).ok(); all.radios[0].lost = None; Ok(()) }).unwrap();
    assert_eq!(Registry::open(dir.file()).radios().unwrap(), kept);
}

#[test]
fn a_change_that_cannot_be_kept_is_not_in_force() {
    let dir = Folder::new("away");
    let reg = Registry::open(dir.0.join("gone/radios.json"));
    let said = reg.change(From::Nothing, add(radio("attic"))).unwrap_err();
    assert!(said.to_string().contains("cannot be written"), "{said}");
    assert_eq!(reg.radios().unwrap(), Radios::default());
    let folder = Registry::open(&dir.0); // a folder where the file should be
    assert!(folder.radios().unwrap_err().to_string().contains("cannot be read"));
}

#[test]
fn what_may_not_stand_is_said_and_nothing_changes() {
    let dir = Folder::new("refused");
    let reg = Registry::open(dir.file());
    reg.change(From::Nothing, add(radio("attic"))).unwrap();
    let with = |f: &dyn Fn(&mut Radio)| { let mut r = radio("roof"); f(&mut r); r };
    let device = |k: &str, v: &str| { let (k, v) = (k.to_string(), v.to_string()); with(&move |r| { r.device.insert(k.clone(), v.clone()); }) };
    for (r, why) in [
        (radio("attic"), "two radios are called attic"),
        (radio("../etc"), "small letters"), (radio(""), "small letters"), (radio("-a"), "small letters"), (radio("a-"), "small letters"),
        (radio(&"a".repeat(33)), "small letters"),
        (with(&|r| r.name = "  ".into()), "a name of 1 to"), (with(&|r| r.name = "x".repeat(65)), "a name of 1 to"),
        (with(&|r| r.name = "a\nb".into()), "a name of 1 to"),
        (with(&|r| r.driver = "../x".into()), "no driver's name"),
        (device("driver", "hackrf"), "named once"),
        (device("serial", "1,driver=hackrf"), "a comma"), (device("serial", ""), "an empty part"),
    ] {
        let said = reg.change(From::Nothing, add(r)).unwrap_err();
        assert!(matches!(&said, Refused::Invalid(s) if s.contains(why)), "{why}: {said}");
    }
    let many = reg.change(From::All(1), |all| { all.radios = (0..=RADIOS_MAX).map(|i| radio(&format!("r{i}"))).collect(); Ok(()) });
    assert!(many.unwrap_err().to_string().contains("more than 32"));
    assert_eq!(reg.change(From::All(1), |all| all.find_mut("cellar").map(|_| ())), Err(Refused::Unknown("cellar".into())));
    assert_eq!(Refused::Unknown("cellar".into()).to_string(), "no radio cellar is configured");
    assert!(reg.change(From::All(0), |_| Ok(())).unwrap_err().to_string().contains("revision 1 is in force"));
    let now = reg.radios().unwrap();
    assert_eq!((now.schema.as_str(), now.revision, now.radios.len()), (SCHEMA, 1, 1));
}

#[test]
fn a_job_is_kept_as_it_was_given_and_an_older_file_is_read_as_before() {
    let dir = Folder::new("job");
    let old = r#"{"schema":"waveglass-radios/1","revision":4,"radios":[{"id":"attic","name":"Attic","driver":"sim","enabled":true,"start":{"freq":98000000},"revision":4}]}"#;
    std::fs::write(dir.file(), old).unwrap();
    let reg = Registry::open(dir.file());
    let now = reg.radios().unwrap();
    assert_eq!((now.radios[0].job.is_none(), serde_json::to_string(&now).unwrap().as_str()), (true, old));
    let job = |tuning: &str| -> waveglass::jobs::Job { serde_json::from_str(&format!(r#"{{"kind":"watch","tuning":{tuning}}}"#)).unwrap() };
    let give = |job: waveglass::jobs::Job| move |all: &mut Radios| { all.find_mut("attic")?.job = Some(job); Ok(()) };
    let given = job(r#"{"freq":433920000,"gains":{"lna":16}}"#);
    reg.change(From::One("attic", 4), give(given.clone())).unwrap();
    assert_eq!(Registry::open(dir.file()).radios().unwrap().radios[0].job, Some(given));
    let no = reg.change(From::One("attic", 5), give(job(r#"{"freq":1,"volts":5}"#)));
    assert_eq!(no, Err(Refused::Invalid("radio attic: the tuning of a job of the kind watch takes no volts".into())));
}

#[test]
fn two_operators_meet_only_at_the_same_radio() {
    let dir = Folder::new("two");
    let reg = Registry::open(dir.file());
    reg.change(From::Nothing, add(radio("attic"))).unwrap();
    reg.change(From::Nothing, add(radio("roof"))).unwrap();
    let rename = |id: &'static str, to: &'static str| move |all: &mut Radios| { all.find_mut(id)?.name = to.into(); Ok(()) };
    let now = reg.change(From::One("attic", 1), rename("attic", "North")).unwrap();
    assert_eq!((now.revision, now.find("attic").unwrap().revision, now.find("roof").unwrap().revision), (3, 3, 2));
    // the other radio is where its operator saw it, this one is not
    assert_eq!(reg.change(From::One("roof", 2), rename("roof", "South")).unwrap().find("roof").unwrap().revision, 4);
    assert_eq!(reg.change(From::One("attic", 1), rename("attic", "East")), Err(Refused::Stale(3)));
    assert_eq!(reg.change(From::One("cellar", 1), |_| Ok(())), Err(Refused::Unknown("cellar".into())));
    // a radio's revision is not the caller's to set
    let forged = reg.change(From::One("attic", 3), |all| { all.find_mut("attic")?.revision = 99; Ok(()) }).unwrap();
    assert_eq!(forged.find("attic").unwrap().revision, 3);
}
