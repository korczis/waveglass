//! As much of tar as an archive of two files needs (POSIX.1-2001, ustar headers).
use std::io::{self, Write};

const BLOCK: usize = 512;
/// Where the header's own sum stands; it is counted as spaces.
const SUM: std::ops::Range<usize> = 148..156;

fn sum(head: &[u8]) -> u32 {
    head.iter().enumerate().map(|(i, b)| if SUM.contains(&i) { 32 } else { u32::from(*b) }).sum()
}

/// One file of `size` bytes, which `parts` give together.
pub fn file<'a>(out: &mut (impl Write + ?Sized), name: &str, unix: f64, size: u64, parts: impl IntoIterator<Item = &'a [u8]>) -> io::Result<()> {
    if name.len() > 100 || size >= 1 << 33 { return Err(io::ErrorKind::InvalidInput.into()); }
    let mut head = [0u8; BLOCK];
    let mut put = |at: usize, text: &str| head[at..at + text.len()].copy_from_slice(text.as_bytes());
    put(0, name);
    put(100, "0000644\x000000000\x000000000\0");
    put(124, &format!("{size:011o}\0{:011o}\0", (unix.max(0.0) as u64).min((1 << 33) - 1)));
    put(156, "0");
    put(257, "ustar\x0000");
    let sum = sum(&head);
    head[SUM].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    out.write_all(&head)?;
    for part in parts { out.write_all(part)?; }
    out.write_all(&[0; BLOCK][..(size as usize).next_multiple_of(BLOCK) - size as usize])
}
/// The end of an archive.
pub fn end(out: &mut (impl Write + ?Sized)) -> io::Result<()> {
    out.write_all(&[0; 2 * BLOCK])
}

/// The files of an archive, each by its name.
pub fn files(mut rest: &[u8]) -> Result<Vec<(String, &[u8])>, String> {
    let mut files = Vec::new();
    while let Some((head, after)) = rest.split_at_checked(BLOCK).filter(|(h, _)| h.iter().any(|b| *b != 0)) {
        let octal = |at: std::ops::Range<usize>| {
            let text = head[at].split(|b| *b == 0).next().unwrap_or_default();
            std::str::from_utf8(text).ok().and_then(|t| usize::from_str_radix(t.trim(), 8).ok())
        };
        if octal(SUM) != Some(sum(head) as usize) { return Err("this is not a tar archive".into()); }
        let size = octal(124..136).ok_or("a file of the archive has no size")?;
        let bytes = after.get(..size).ok_or("the archive ends in the middle of a file")?;
        if matches!(head[156], b'0' | 0) {
            let name = head[..100].split(|b| *b == 0).next().unwrap_or_default();
            files.push((String::from_utf8_lossy(name).into_owned(), bytes));
        }
        rest = after.get(size.next_multiple_of(BLOCK)..).unwrap_or_default();
    }
    if files.is_empty() { Err("this is not a tar archive".into()) } else { Ok(files) }
}
