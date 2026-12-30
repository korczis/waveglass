//! `allocations`: writes server/allocations/<country>.json from allocations/<country>/.
//!
//!   allocations [<root>]                  write every plan
//!   allocations --check [<root>]          exit 1: a file is not what its source says
//!   allocations --news <zip> [<root>]     exit 1: a newly published archive says something else
use serde_json::Value;
use std::collections::BTreeSet;
use std::fs::{read, read_dir, read_to_string, write};
use std::path::Path;
use std::process::Command;
use waveglass_allocations::{plan, tables, text};

fn made(root: &Path, country: &str, zip: &Path) -> Result<Value, String> {
    let open = |p: &Path| read_to_string(p).map_err(|e| format!("{}: {e}", p.display()));
    let source: Value = serde_json::from_str(&open(&root.join("allocations").join(country).join("source.json"))?).map_err(|e| format!("source.json: {e}"))?;
    let archive = read(zip).map_err(|e| format!("{}: {e}", zip.display()))?;
    plan(&tables(&archive)?, &source, &open(&root.join("allocations/uses.rhai"))?)
}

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

fn run(args: &[String]) -> Result<Vec<String>, String> {
    let (word, rest) = match args.first().map(String::as_str) {
        Some("--check") => ("check", &args[1..]),
        Some("--news") => ("news", args.get(2..).ok_or("--news takes the archive")?),
        _ => ("write", args),
    };
    let root = Path::new(rest.first().map_or(".", String::as_str));
    let mut wrong = Vec::new();
    let ours = listed(root, "allocations")?;
    let folders = read_dir(root.join("allocations")).map_err(|e| format!("allocations/: {e}"))?;
    for folder in folders.flatten().filter(|f| f.path().is_dir()) {
        let country = folder.file_name().to_string_lossy().into_owned();
        if ours.as_ref().is_some_and(|o| !o.contains(&format!("{country}/source.json"))) {
            eprintln!("allocations: left out: {country}/ is not in git");
            continue;
        }
        let own = folder.path().join("spektrum.zip");
        let zip = if word == "news" { Path::new(&args[1]) } else { own.as_path() };
        let (now, file) = (made(root, &country, zip)?, root.join(format!("server/allocations/{country}.json")));
        let digest = now["source"]["digest"].as_str().unwrap_or_default();
        let kept = read_to_string(&file).unwrap_or_default();
        match word {
            "write" => write(&file, text(&now)).map_err(|e| format!("{}: {e}", file.display()))?,
            "check" if kept != text(&now) => wrong.push(format!("{country}: the file is not what the source says")),
            "news" if !kept.contains(digest) => wrong.push(format!("{country}: the regulator has published a change")),
            _ => {}
        }
        println!("allocations: {country}, {} blocks, {} uses in {} places", now["blocks"].as_array().map_or(0, Vec::len),
            now["uses"].as_object().map_or(0, |u| u.len()), now["places"].as_array().map_or(0, Vec::len));
    }
    Ok(wrong)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (code, said) = match run(&args) {
        Ok(wrong) => (i32::from(!wrong.is_empty()), wrong),
        Err(e) => (2, vec![e]),
    };
    for line in said {
        eprintln!("allocations: {line}");
    }
    std::process::exit(code);
}
