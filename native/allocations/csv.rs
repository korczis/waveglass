//! A regulator's CSV: a header, fields in quotes where they hold a comma, a quote or a new line.
use std::collections::HashMap;

pub type Row = HashMap<String, String>;

/// The rows by the names in the header; a row of another width than the header is refused.
pub fn rows(name: &str, text: &str) -> Result<Vec<Row>, String> {
    let mut table = cells(text).into_iter();
    let head = table.next().ok_or_else(|| format!("{name} is empty"))?;
    table
        .enumerate()
        .map(|(i, row)| {
            if row.len() != head.len() {
                return Err(format!("{name}, row {}: {} fields, not {}", i + 1, row.len(), head.len()));
            }
            Ok(head.iter().cloned().zip(row).collect())
        })
        .collect()
}

/// Every field of the text, row by row. Joined again with commas and new lines it is the same table.
pub fn cells(text: &str) -> Vec<Vec<String>> {
    let (mut table, mut row, mut cell) = (Vec::new(), Vec::new(), String::new());
    let (mut quoted, mut chars) = (false, text.chars().peekable());
    while let Some(c) = chars.next() {
        match (quoted, c) {
            (true, '"') if chars.peek() == Some(&'"') => cell.extend(chars.next()),
            (_, '"') => quoted = !quoted,
            (false, ',') => row.push(std::mem::take(&mut cell)),
            (false, '\n') => {
                row.push(std::mem::take(&mut cell));
                table.push(std::mem::take(&mut row));
            }
            (false, '\r') => {}
            _ => cell.push(c),
        }
    }
    if !cell.is_empty() || !row.is_empty() {
        row.push(cell);
        table.push(row);
    }
    table
}
