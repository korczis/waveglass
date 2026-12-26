//! What the regulator writes beside a use in plain Czech: the channel a row is, and how far apart its
//! channels stand. Both are read only where the sentence says one thing; anything else is left alone.

/// The one channel or block a remark names: `T-DAB blok 5A`, `kanál 21`, `Kanál č. 80`. A remark about
/// several (`kanály 21-34`) names none.
pub fn channel(remark: &str) -> Option<String> {
    let mut words = remark.split_whitespace().peekable();
    let mut found = None;
    while let Some(word) = words.next() {
        if !matches!(word.to_lowercase().as_str(), "kanál" | "blok" | "channel" | "block") {
            continue;
        }
        words.next_if(|w| matches!(*w, "č." | "No."));
        let name: String = words.peek().map(|w| w.chars().take_while(|c| c.is_ascii_alphanumeric()).collect()).unwrap_or_default();
        let digits = name.trim_end_matches(|c: char| c.is_ascii_uppercase());
        if !digits.is_empty() && digits.len() <= 3 && name.len() <= digits.len() + 1 && digits.bytes().all(|b| b.is_ascii_digit()) {
            if found.as_ref().is_some_and(|f| *f != name) {
                return None;
            }
            found = Some(name);
        }
    }
    found
}

/// `12,5` and `kHz` as whole hertz.
fn hertz(number: f64, unit: &str) -> Option<u64> {
    let scale = match unit.to_lowercase().as_str() { "khz" => 1e3, "mhz" => 1e6, _ => return None };
    (number > 0.0).then(|| (number * scale).round() as u64)
}

/// How far apart the channels stand (`kanálová rozteč 12,5 kHz`), in hertz. Of several spacings it is the
/// smallest, if the others are whole multiples of it; `>200 kHz` is a limit and not a spacing.
pub fn spacing(remark: &str) -> Option<u64> {
    let bare = |w: &str| w.trim_end_matches(['.', ',', ';', '/']).to_string();
    let words: Vec<&str> = remark.split_whitespace().collect();
    let mut all = Vec::new();
    for (i, _) in words.iter().enumerate().filter(|(_, w)| w.to_lowercase().starts_with("rozte")) {
        let mut at = i + 1 + usize::from(words.get(i + 1) == Some(&"je"));
        while let (Some(n), Some(unit)) = (words.get(at), words.get(at + 1)) {
            let Ok(n) = n.replace(',', ".").parse::<f64>() else { break };
            all.push(hertz(n, &bare(unit))?); // a number without its unit: the sentence says more than is read here
            at += 2 + usize::from(matches!(words.get(at + 2), Some(&"a" | &"nebo")));
        }
    }
    let least = *all.iter().min()?;
    all.iter().all(|hz| hz % least == 0).then_some(least)
}
