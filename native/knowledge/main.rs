//! `knowledge`: writes server/knowledge.json from knowledge/.
//!
//!   knowledge [<root>]             write it
//!   knowledge --check [<root>]     exit 1: the file is not what the records say
//! Exit 2: a record breaks its contract; each finding is one line.
use std::collections::BTreeSet;
use std::fs::{read_to_string, write};
use std::path::Path;
use std::process::Command;
use waveglass_knowledge::{load, scripts, text};

/// The files git has under `dir`, committed or staged: what is written is published, so a private file that lies in a
/// checkout and was never added stays out. None where `root` is no checkout: an archive, a test's folder.
fn listed(root: &Path, dir: &str) -> Result<Option<BTreeSet<String>>, String> {
    if !root.join(".git").exists() {
        return Ok(None);
    }
    let said = Command::new("git").args(["ls-files", "-z"]).current_dir(root.join(dir)).output().map_err(|e| format!("git: {e}"))?;
    if !said.status.success() {
        return Err(format!("git: {}", String::from_utf8_lossy(&said.stderr).trim()));
    }
    Ok(Some(String::from_utf8_lossy(&said.stdout).split('\0').map(str::to_owned).collect()))
}

fn run(args: &[String]) -> Result<bool, Vec<String>> {
    let check = args.first().is_some_and(|a| a == "--check");
    let root = Path::new(args.get(usize::from(check)).map_or(".", String::as_str));
    let one = |e: String| vec![e];
    let plan = read_to_string(root.join("server/allocations/cz.json")).map_err(|e| one(format!("the frequency plan: {e}")))?;
    let plan = serde_json::from_str(&plan).map_err(|e| one(format!("the frequency plan: {e}")))?;
    let mut all = scripts(&root.join("knowledge")).map_err(one)?;
    if let Some(ours) = listed(root, "knowledge").map_err(one)? {
        all.retain(|path, _| {
            let known = ours.contains(&format!("{path}.rhai"));
            if !known { eprintln!("knowledge: left out: {path}.rhai is not in git"); }
            known
        });
    }
    let base = load(&all, &plan)?;
    let file = root.join("server/knowledge.json");
    let current = read_to_string(&file).is_ok_and(|kept| kept == text(&base));
    if !check {
        write(&file, text(&base)).map_err(|e| one(format!("{}: {e}", file.display())))?;
    }
    println!("knowledge: {} records, {} sources", base["records"].as_array().map_or(0, Vec::len), base["sources"].as_object().map_or(0, |s| s.len()));
    Ok(current || !check)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (code, said) = match run(&args) {
        Ok(true) => (0, vec![]),
        Ok(false) => (1, vec!["server/knowledge.json is not what knowledge/ says".to_string()]),
        Err(e) => (2, e),
    };
    for line in said {
        eprintln!("knowledge: {line}");
    }
    std::process::exit(code);
}
