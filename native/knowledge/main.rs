//! `knowledge`: writes server/knowledge.json from knowledge/.
//!
//!   knowledge [<root>]             write it
//!   knowledge --check [<root>]     exit 1: the file is not what the records say
//! Exit 2: a record breaks its contract; each finding is one line.
use std::fs::{read_to_string, write};
use std::path::Path;
use waveglass_knowledge::{load, scripts, text};

fn run(args: &[String]) -> Result<bool, Vec<String>> {
    let check = args.first().is_some_and(|a| a == "--check");
    let root = Path::new(args.get(usize::from(check)).map_or(".", String::as_str));
    let one = |e: String| vec![e];
    let plan = read_to_string(root.join("server/allocations/cz.json")).map_err(|e| one(format!("the frequency plan: {e}")))?;
    let plan = serde_json::from_str(&plan).map_err(|e| one(format!("the frequency plan: {e}")))?;
    let base = load(&scripts(&root.join("knowledge")).map_err(one)?, &plan)?;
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
