//! No test opens a radio, whatever is plugged in or answers on the network (test/no-radio/env.json, which the
//! JavaScript suites read too). This runs before `main`, so every test, every thread and every program they start has
//! it, and none has to remember it: a file that can start a radio says `mod no_radio;` and nothing more
//! (test/no-radio.test.mjs refuses one that does not). A test that needs a library names its own, made of soapy.c.
use std::path::Path;

/// What the shell or the machine says of a radio is forgotten; then no library, no module of the real one (its
/// remote module looks for radios on the network), no vendor's program, no state and no server of this computer.
extern "C" fn lock() {
    for (name, _) in std::env::vars_os().filter(|(name, _)| name.to_string_lossy().starts_with("WAVEGLASS_")) {
        std::env::remove_var(name);
    }
    std::env::remove_var("STATE_DIRECTORY");
    let none: std::collections::HashMap<String, String> = serde_json::from_str(include_str!("../../../../test/no-radio/env.json")).unwrap_or_default();
    for (name, value) in none {
        std::env::set_var(name, value);
    }
    let own = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../test/no-radio/bin");
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::set_var("PATH", std::env::join_paths(std::iter::once(own).chain(std::env::split_paths(&path))).unwrap_or_default());
}
#[used]
#[cfg_attr(target_os = "macos", link_section = "__DATA,__mod_init_func")]
#[cfg_attr(not(target_os = "macos"), link_section = ".init_array")]
static LOCK: extern "C" fn() = lock;

#[test]
fn no_radio_is_in_reach_of_this_program() {
    assert_eq!(std::env::var("SOAPY_SDR_ROOT").as_deref(), Ok("/nowhere"), "the lock ran before the tests");
    let library = std::env::var("WAVEGLASS_SOAPYSDR").unwrap_or_default();
    assert!(library.starts_with("/nowhere/") || Path::new(&library).starts_with(std::env::temp_dir()), "{library} is no library of the tests");
    let said = std::process::Command::new("hackrf_info").output().unwrap();
    assert!(String::from_utf8_lossy(&said.stdout).contains("the tests have no radio"), "the vendor's program is not started");
}
