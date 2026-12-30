//! The corrections of crystals this computer keeps: which device has which, and what a broken file comes to.
#[path = "../../radio/tests/no_radio/mod.rs"]
mod no_radio;

use std::path::PathBuf;

use serde_json::{json, Value};
use waveglass::crystals::Crystals;
use waveglass_radio::crystal::Kept;

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn dir(name: &str) -> Dir {
    Dir(std::env::temp_dir().join(format!("waveglass-crystals-{name}-{}", std::process::id())))
}
fn never() -> Value {
    panic!("nobody has to look for a device whose serial number is told")
}

#[test]
fn a_correction_goes_with_the_serial_number_to_any_radio() {
    let d = dir("serial");
    let told = Crystals::new(&d.0, "attic", "rtlsdr", "driver=rtlsdr, serial = 00000001 ");
    let which = told.which(&never);
    assert_eq!((which.as_str(), told.read(&which)), ("rtlsdr 00000001", Ok(0)));
    told.write(&which, -37_250).unwrap();
    // another radio of the server that finds the same device plugged in
    let found = Crystals::new(&d.0, "cellar", "rtlsdr", "driver=rtlsdr");
    assert_eq!(found.which(&|| json!([{ "serial": "00000001" }, { "serial": "2" }])), which);
    assert_eq!(found.read(&which), Ok(-37_250));
    // the same number of another kind of radio, and a radio without one, are others
    assert_eq!(Crystals::new(&d.0, "attic", "hackrf", "driver=hackrf,serial=00000001").which(&never), "hackrf 00000001");
    for none in [json!([]), json!([{ "driver": "rtlsdr" }]), json!([{ "serial": "" }]), Value::Null] {
        assert_eq!(found.which(&|| none.clone()), "rtlsdr of cellar", "{none}");
    }
    assert_eq!(found.read("rtlsdr of cellar"), Ok(0));
}

#[test]
fn no_name_leaves_the_folder_and_no_two_share_a_file() {
    let d = dir("names");
    let all = Crystals::new(&d.0, "a", "d", "");
    let names = ["../up", "__2e", ".", "a b", "a_b", "a/b", "\u{17e}"];
    for (n, name) in (1..).zip(names) { all.write(name, n).unwrap(); }
    assert_eq!(names.map(|name| all.read(name).unwrap()), [1, 2, 3, 4, 5, 6, 7]);
    assert_eq!(std::fs::read_dir(&d.0).unwrap().count(), names.len());
}

#[test]
fn a_file_that_is_no_correction_is_said_and_not_guessed() {
    let d = dir("broken");
    let all = Crystals::new(&d.0, "a", "d", "");
    all.write("x", 1_500).unwrap();
    let file = d.0.join("x.json");
    assert_eq!(serde_json::from_str::<Value>(&std::fs::read_to_string(&file).unwrap()).unwrap(), json!({ "schema": "waveglass-crystal/1", "device": "x", "ppm": 1.5 }));
    for (text, why) in [("{", "EOF"), ("{}", "ppm must be a number"), (r#"{ "ppm": 900 }"#, "ppm must be within -200..200")] {
        std::fs::write(&file, text).unwrap();
        let said = all.read("x").unwrap_err();
        assert!(said.contains("x.json: ") && said.contains(why), "{said}");
    }
    std::fs::remove_file(&file).unwrap();
    std::fs::create_dir(&file).unwrap();
    assert!(all.read("x").unwrap_err().contains("x.json: ") && all.write("x", 1).unwrap_err().contains("x.json: "));
}
