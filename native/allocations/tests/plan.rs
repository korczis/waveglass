//! The converter over the regulator's own archive and over small invented tables, one fault each.
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use waveglass_allocations::csv::{cells, rows};
use waveglass_allocations::remarks::{channel, spacing};
use waveglass_allocations::{merged, plan, tables, text, Span, Tables};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn archive() -> Vec<u8> {
    fs::read(root().join("allocations/cz/spektrum.zip")).expect("the archive")
}
fn rules() -> String {
    fs::read_to_string(root().join("allocations/uses.rhai")).expect("the kinds")
}

const SMALL: [(&str, &str); 14] = [
    ("frequency", "id,start,end\n1,0,100\n2,100,300\n"),
    ("frequency_translation", "translatable_id,url,locale\n1,0-100-hz,cs\n1,0-100-hz-en,en\n"),
    ("service", "id\n7\n"),
    ("service_translation", "translatable_id,name,locale\n7,Pevná,cs\n7,Fixed,en\n"),
    ("allocation", "id,frequency_id,service_id,category_id\n1,1,7,1\n2,1,7,1\n3,2,7,2\n4,2,7,\n5,2,,\n"),
    ("allocation_translation", "translatable_id,addition,locale\n3,mimo,cs\n3,except,en\n1,,cs\n"),
    ("application", "id\n5\n"),
    ("application_translation", "translatable_id,name,locale\n5,\" Věc, \"\"A\"\"\",cs\n5,Thing,en\n"),
    ("plan", "id,frequency_id,application_id,licence_id,section_start,section_end\n1,1,5,,,\n2,2,5,,,\n3,2,5,3,150,150\n4,2,,,,\n"),
    ("plan_translation", "translatable_id,additional_info,locale\n1,\"Simplex, kanálová rozteč 25 kHz\",cs\n2,,cs\n"),
    ("licence", "id\n3\n"),
    ("licence_translation", "translatable_id,name,document_url,locale\n3,VO-R/1,https://example.org/1,cs\n3,VO-R/1,https://example.org/1,en\n"),
    ("empty", "id\n"),
    ("other", "id\n1\n"),
];
const RULES: &str = r##"#{ things: #{ label: #{ en: "Things", cs: "Věci" }, uses: #{ "5": #{ mode: "am", heard: [0.0001, 0.0002] } } } }"##;

fn small(change: &[(&str, &str)]) -> Tables {
    SMALL.iter().map(|(name, text)| {
        let text = change.iter().find(|(n, _)| n == name).map_or(*text, |(_, t)| t);
        (name.to_string(), rows(name, text).expect("a table"))
    }).collect()
}
fn refused(change: &[(&str, &str)], rules: &str, why: &str) {
    let said = plan(&small(change), &json!({}), rules).expect_err(why);
    assert!(said.contains(why), "{said}, not {why}");
}

#[test]
fn the_official_plan_is_whole_and_every_name_it_uses_is_there() {
    let p = plan(&tables(&archive()).expect("tables"), &json!({}), &rules()).expect("a plan");
    let blocks = p["blocks"].as_array().expect("blocks");
    assert!(blocks.windows(2).all(|w| w[0]["to"] == w[1]["from"]) && blocks[0]["from"] == 1 && blocks[blocks.len() - 1]["to"] == 1_000_000_000_000u64);
    for b in blocks {
        for s in b["services"].as_array().expect("services") {
            assert!(p["services"][s["service"].as_str().expect("a number")]["cs"].is_string(), "{b}");
        }
    }
    for place in p["places"].as_array().expect("places") {
        let u = &p["uses"][place[2].as_str().expect("a number")];
        assert!(u["name"]["en"].is_string() && p["kinds"][u["kind"].as_str().expect("a kind")]["cs"].is_string(), "{place}");
        assert!(place.get(3).is_none_or(|l| p["licences"][l.as_str().expect("a number")]["url"].is_string()), "{place}");
    }
    // the channels the regulator numbers: every block of DAB and every one of television, none twice
    let named = |id: &str| p["channels"].as_array().expect("channels").iter().filter(|c| c[2] == *id).cloned().collect::<Vec<Value>>();
    let (dab, tv, ships) = (named("157"), named("34"), named("172"));
    assert_eq!((dab.len(), &dab[0], &dab[31]), (32, &json!([174160000, 175696000, "157", "5A"]), &json!([228304000, 229840000, "157", "12D"])));
    assert_eq!(tv.iter().map(|c| c[3].as_str().and_then(|n| n.parse::<u64>().ok())).collect::<Vec<_>>(), (21..=48).map(Some).collect::<Vec<_>>());
    for (i, c) in tv.iter().enumerate() {
        assert_eq!((&c[0], &c[1]), (&json!(470_000_000 + 8_000_000 * i), &json!(478_000_000 + 8_000_000 * i)), "{c}");
    }
    assert!(ships.contains(&json!([157025000, 157025000, "172", "80"])) && ships.contains(&json!([156500000, 156500000, "172", "10"])));
    assert!(p["steps"].as_array().expect("steps").contains(&json!([146000000, 156000000, "96", 12500])), "{}", p["steps"]);
    // the archive has channel 33 begin 2 MHz early, inside channel 32
    assert_eq!(p["corrected"].as_array().expect("corrections").iter().filter(|c| c["channel"].is_string()).collect::<Vec<_>>(), [&json!({ "from": 556000000, "to": 574000000, "channel": "33", "begins": 566000000 })]);
    // a correction is looked at by a person: another number of them is news
    let told = p["corrected"].as_array().expect("corrections");
    assert_eq!((told.len(), told.iter().filter(|c| c["empty"] == true).count()), (10, 8));
}

#[test]
fn a_small_plan_is_joined_as_it_stands() {
    let p = plan(&small(&[]), &json!({ "country": "xx" }), RULES).expect("a plan");
    assert_eq!(p["blocks"][0], json!({ "from": 0, "to": 100, "page": { "cs": "0-100-hz", "en": "0-100-hz-en" }, "services": [{ "service": "7", "primary": true }] }));
    assert_eq!(p["blocks"][1]["services"], json!([{ "service": "7", "primary": false, "but": { "cs": "mimo", "en": "except" } }, { "service": "7", "primary": null }]));
    assert_eq!(p["places"], json!([[0, 300, "5"], [150, 150, "5", "3"]]), "two blocks of one use are one place");
    assert_eq!(p["uses"]["5"], json!({ "name": { "cs": "Věc, \"A\"", "en": "Thing" }, "mode": "am", "heard": [100, 200], "kind": "things" }));
    assert_eq!(p["corrected"], json!([{ "from": 100, "to": 300, "row": "5", "empty": true }]));
    let written = text(&p);
    assert_eq!(serde_json::from_str::<Value>(&written).expect("JSON"), p);
    // the digest is of what is said, not of who is asked
    let other = plan(&small(&[]), &json!({ "country": "yy" }), RULES).expect("a plan");
    assert_eq!(p["source"]["digest"], other["source"]["digest"]);
    let moved = plan(&small(&[("frequency", "id,start,end\n1,0,90\n2,90,300\n")]), &json!({}), RULES).expect("a plan");
    assert_ne!(p["source"]["digest"], moved["source"]["digest"]);
}

#[test]
fn a_remark_names_one_channel_or_none() {
    for (remark, name) in [("T-DAB blok 5A MOS, ZLI Příděl, síť R10", Some("5A")), ("T-DAB blok 12C - BOHEMIA.", Some("12C")), ("IV. TV pásmo, kanál 21. Skupinová přidělení", Some("21")),
        ("Kanál č. 80, duplex 4,6 MHz, párový", Some("80")), ("Channel No. 80, duplex", Some("80")), ("kanál 8, dříve kanál 8.", Some("8")), ("kanály 21-34", None), ("Kanály 1 až 12 také", None),
        ("2x6 kanálů 29 MHz širokých", None), ("jeden kanál.", None), ("kanál 8 a kanál 9", None), ("kanál 1234", None), ("blok 5AB", None), ("", None)] {
        assert_eq!(channel(remark).as_deref(), name, "{remark}");
    }
}

#[test]
fn a_spacing_is_read_where_the_sentence_says_one() {
    for (remark, hz) in [("Simplex, kanálová rozteč 25 kHz, max. šířka zabraného pásma 16 kHz.", Some(25_000)), ("Kanálová rozteč je 25 kHz.", Some(25_000)), ("raster 25 kHz", None),
        ("základní kanálová rozteč 25 kHz a doplňková kanálová rozteč 12,5 KHz, výkon", Some(12_500)), ("Kanálové rozteče 3,5 MHz, 7 MHz, 28 MHz a 56 MHz.", Some(3_500_000)),
        ("kanálová rozteč >200 kHz", None), ("rozteč 20 kHz nebo 25 kHz", None), ("Kanálová rozteč 56 MHz nebo 7 nebo 3,5 MHz", None), ("rozteč 0 kHz", None), ("rozteč", None)] {
        assert_eq!(spacing(remark), hz, "{remark}");
    }
}

#[test]
fn channels_lie_beside_each_other_and_a_wrong_edge_is_told() {
    let row = "id,frequency_id,application_id,licence_id,section_start,section_end\n";
    let with = |plan_rows: &str, remarks: &str| {
        let (rows, said) = (format!("{row}{plan_rows}"), format!("translatable_id,additional_info,locale\n{remarks}"));
        plan(&small(&[("plan", rows.as_str()), ("plan_translation", said.as_str())]), &json!({}), RULES)
    };
    let p = with("1,2,5,,100,150\n2,2,5,,140,200\n3,2,5,3,140,200\n4,1,5,,,\n", "1,kanál 1,cs\n2,kanál 2,cs\n2,channel 2,en\n3,kanál 2,cs\n4,\"kanál 3, rozteč 25 kHz\",cs\n").expect("a plan");
    assert_eq!(p["channels"], json!([[100, 150, "5", "1"], [150, 200, "5", "2"]]), "a row without limits of its own is no channel");
    assert_eq!(p["corrected"].as_array().expect("corrections").last(), Some(&json!({ "from": 140, "to": 200, "channel": "2", "begins": 150 })));
    assert_eq!(p["steps"], json!([[0, 100, "5", 25000]]));
    assert!(with("1,2,5,,100,200\n2,2,5,,140,200\n", "1,kanál 1,cs\n2,kanál 2,cs\n").expect_err("one place").contains("the channels 1 and 2 of the use 5 are one place"));
    assert!(with("1,2,5,,100,200\n", "1,kanál 1,cs\n1,channel 2,en\n").expect_err("two names").contains("names the channel 1 in one language"));
}

#[test]
fn a_block_that_runs_into_the_next_is_cut_and_told() {
    let p = plan(&small(&[("frequency", "id,start,end\n1,0,120\n2,100,300\n")]), &json!({}), RULES).expect("a plan");
    assert_eq!(p["corrected"][0], json!({ "from": 0, "to": 120, "ends": 100 }));
    assert_eq!(p["blocks"][0]["to"], 100);
}

#[test]
fn each_fault_is_refused_by_its_name() {
    refused(&[("frequency", "id,start,end\n1,0,90\n2,100,300\n")], RULES, "says nothing from 90 to 100 Hz");
    refused(&[("frequency", "id,start,end\n1,0,100\n2,0,300\n")], RULES, "holds nothing");
    refused(&[("frequency", "id,start,end\n1,,100\n")], RULES, "block 1 has no limits");
    refused(&[("frequency", "id,start,end\n1,ten,100\n")], RULES, "start is whole hertz, not ten");
    refused(&[("frequency", "id,start\n1,0\n")], RULES, "the column end is missing");
    refused(&[("allocation", "id,frequency_id,service_id,category_id\n1,9,7,1\n")], RULES, "names the block 9");
    refused(&[("service_translation", "translatable_id,name,locale\n7,Pevná,cs\n")], RULES, "the service 7 has no name in both languages");
    refused(&[("plan", "id,frequency_id,application_id,licence_id,section_start,section_end\n1,1,5,,90,80\n")], RULES, "runs backwards from 90 Hz");
    refused(&[], "#{ a: #{ uses: #{} } }", "no kind lists the use 5");
    refused(&[], r##"#{ a: #{ uses: #{ "5": #{} } }, b: #{ uses: #{ "5": #{} } } }"##, "the use 5 is of two kinds");
    refused(&[], "#{ a: #{} }", "a lists no uses");
    refused(&[], "#{ a: ", "uses.rhai");
    for half in [r#"mode: "am""#, "heard: [1, 2]", r#"mode: "am", heard: [2, 1]"#, "mode: 7"] {
        refused(&[], &format!(r##"#{{ a: #{{ uses: #{{ "5": #{{ {half} }} }} }} }}"##), "or neither");
    }
    let mut t = small(&[]);
    t.remove("plan");
    assert_eq!(plan(&t, &json!({}), RULES), Err("the table plan is missing".into()));
}

#[test]
fn pieces_join_without_gaining_or_losing_a_hertz() {
    let spans = |l: &[(u64, u64)]| l.iter().map(|&(from, to)| Span { from, to }).collect::<Vec<_>>();
    assert_eq!(merged(spans(&[(20, 30), (0, 10), (10, 15), (12, 14)])), spans(&[(0, 15), (20, 30)]));
    assert_eq!(merged(spans(&[(5, 5), (5, 5), (5, 9), (9, 9), (7, 7)])), spans(&[(5, 5), (5, 9), (9, 9)]), "a frequency on an edge stays by itself");
    let mut seed = 7u64;
    for _ in 0..500 {
        let mut next = |n: u64| { seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (seed >> 33) % n };
        let list: Vec<Span> = (0..next(9)).map(|_| { let from = next(40); Span { from, to: from + next(8) } }).collect();
        let holds = |l: &[Span]| (0..60).filter(|x| l.iter().any(|s| s.from <= *x && *x < s.to)).collect::<BTreeSet<u64>>();
        assert_eq!(holds(&list), holds(&merged(list.clone())), "{list:?}");
    }
}

#[test]
fn quotes_commas_and_new_lines_belong_to_the_field() {
    assert_eq!(cells("a,\"b, \"\"c\"\"\nd\"\r\n,"), vec![vec!["a", "b, \"c\"\nd"], vec!["", ""]]);
    assert_eq!(rows("t", "a,b\n1\n"), Err("t, row 1: 1 fields, not 2".into()));
    assert_eq!(rows("t", ""), Err("t is empty".into()));
}

fn zipped(name: &str, bytes: &[u8]) -> Vec<u8> {
    let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    z.start_file(name, zip::write::SimpleFileOptions::default()).expect("a file");
    z.write_all(bytes).expect("bytes");
    z.finish().expect("an archive").into_inner()
}

#[test]
fn an_archive_that_cannot_be_read_says_why() {
    assert!(tables(b"no").expect_err("no archive").contains("no archive"));
    assert!(tables(&zipped("a.csv", &[0xff, 0xfe])).expect_err("no text").contains("a.csv"));
    assert_eq!(tables(&zipped("read.me", b"x")).expect("nothing").len(), 0);
    let mut hurt = zipped("a.csv", b"id\n1\n");
    hurt[0] ^= 0xff; // the file's own header; the list of files at the end still names it
    assert!(tables(&hurt).expect_err("damaged").contains("damaged"));
}

#[test]
fn the_program_writes_checks_and_tells_news() {
    let at = std::env::temp_dir().join(format!("allocations-{}", std::process::id()));
    let _ = fs::remove_dir_all(&at);
    for d in ["allocations/cz", "server/allocations"] {
        fs::create_dir_all(at.join(d)).expect("a folder");
    }
    for f in ["allocations/uses.rhai", "allocations/cz/source.json", "allocations/cz/spektrum.zip"] {
        fs::copy(root().join(f), at.join(f)).expect("a copy");
    }
    let run = |args: &[&str]| {
        let out = Command::new(env!("CARGO_BIN_EXE_allocations")).args(args).current_dir(&at).output().expect("it runs");
        (out.status.code(), String::from_utf8_lossy(&out.stdout).into_owned() + String::from_utf8_lossy(&out.stderr).as_ref())
    };
    let file = at.join("server/allocations/cz.json");
    assert_eq!(run(&["--check"]).0, Some(1), "nothing is written yet");
    assert_eq!(run(&[]).0, Some(0));
    assert_eq!(run(&["--check", "."]).0, Some(0));
    assert_eq!(fs::read(&file).ok(), fs::read(root().join("server/allocations/cz.json")).ok(), "the repository's own file is current");
    assert_eq!(run(&["--news", "allocations/cz/spektrum.zip"]).0, Some(0));
    // a plan git was never given stays out of what is published
    let git = |args: &[&str]| assert!(Command::new("git").args(args).current_dir(&at).env_remove("GIT_DIR").env_remove("GIT_INDEX_FILE").output().unwrap().status.success(), "{args:?}");
    git(&["init", "-q"]);
    git(&["add", "allocations"]);
    fs::create_dir(at.join("allocations/xx")).expect("a folder");
    let (code, said) = run(&["--check"]);
    assert!(code == Some(0) && said.contains("left out: xx/"), "{said}");
    fs::remove_dir(at.join("allocations/xx")).expect("gone");
    fs::write(at.join(".git/HEAD"), "x").expect("a fault");
    assert!(run(&["--check"]).1.contains("git: fatal"));
    fs::remove_dir_all(at.join(".git")).expect("gone");
    fs::write(&file, "{}").expect("another plan");
    let (code, said) = run(&["--news", "allocations/cz/spektrum.zip", "."]);
    assert!(code == Some(1) && said.contains("has published a change"), "{said}");
    for (args, why) in [(vec!["--news"], "takes the archive"), (vec!["nowhere"], "allocations/"), (vec!["--news", "none.zip"], "none.zip")] {
        let (code, said) = run(&args);
        assert!(code == Some(2) && said.contains(why), "{args:?}: {said}");
    }
    fs::write(at.join("allocations/cz/source.json"), "no").expect("a fault");
    assert!(run(&[]).1.contains("source.json"));
    fs::remove_file(at.join("allocations/cz/source.json")).expect("gone");
    assert!(run(&[]).1.contains("source.json"));
    fs::copy(root().join("allocations/cz/source.json"), at.join("allocations/cz/source.json")).expect("a copy");
    fs::remove_dir_all(at.join("server")).expect("gone");
    assert_eq!(run(&[]).0, Some(2), "nowhere to write");
    fs::remove_dir_all(&at).expect("cleaned");
}
