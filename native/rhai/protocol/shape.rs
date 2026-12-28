//! What a burst looks like when nothing has read it: how many pulses it has, the lengths they and the gaps come in,
//! and how a bit is likely keyed. It says nothing of the bits, so a device's own number cannot come out of it.
//!
//! The keying is told from the two lengths that are met most. Pulses of one length and gaps of two are told apart by
//! the gap (`distance`), pulses of two by the pulse (`width`), also where the gap makes up for it. A line of cells
//! (`manchester`) has the same two lengths, one twice the other, in its pulses and its gaps, in any order.
use serde_json::{json, Value};

/// The fewest pulses a burst has that is worth telling: fewer are a click and no message.
const LEAST: u64 = 8;
/// More lengths of pulse than this are no code but the hiss and the skirts of a strong sender: a zero, a one and a
/// mark make three.
const CODE: usize = 4;
/// The most lengths told of the pulses, and of the gaps.
const MOST: usize = 6;

/// The lengths these runs come in, each with how many are of it, the shortest first. A length that fewer than one
/// run in twenty has is a mark, or an accident.
fn lengths(runs: &[f64]) -> Vec<(f64, usize)> {
    let mut sorted = runs.to_vec();
    sorted.sort_by(f64::total_cmp);
    let mut all: Vec<(f64, usize)> = Vec::new(); // the sum of a group, and how many it has
    for x in sorted {
        match all.last_mut() {
            Some((sum, n)) if x <= *sum / *n as f64 * 1.25 + 20.0 => {
                *sum += x;
                *n += 1;
            }
            _ => all.push((x, 1)),
        }
    }
    let least = (runs.len() as f64 * 0.05).max(2.0);
    all.into_iter().filter(|(_, n)| *n as f64 >= least).map(|(sum, n)| (sum / n as f64, n)).collect()
}

/// The two lengths met most, the shorter first; one where there is only one.
fn most(all: &[(f64, usize)]) -> Vec<f64> {
    let mut by = all.to_vec();
    by.sort_by(|a, b| b.1.cmp(&a.1));
    let mut two: Vec<f64> = by.iter().take(2).map(|x| x.0).collect();
    two.sort_by(f64::total_cmp);
    two
}

/// How a bit is likely keyed: `distance`, `width` or `manchester`; None where the lengths do not say.
fn keying(on: &[f64], off: &[f64]) -> Option<&'static str> {
    let (pulses, gaps) = (most(&lengths(on)), most(&lengths(off)));
    match (&pulses[..], &gaps[..]) {
        ([_], [_, _]) => Some("distance"),
        ([_, _], [_]) => Some("width"),
        ([short, long], [near, far]) if *long >= 1.6 * short && *far >= 1.6 * near => {
            let is_long = |x: f64, a: f64, b: f64| x * x > a * b;
            let alike = |a: f64, b: f64| (a - b).abs() <= 0.35 * a.max(b);
            // a bit of a fixed length: a long pulse has a short gap after it, and the other way about
            let same = on.iter().zip(off).filter(|(p, g)| is_long(**p, *short, *long) == is_long(**g, *near, *far)).count();
            if same as f64 <= 0.2 * off.len() as f64 {
                Some("width")
            } else if alike(*short, *near) && alike(*long, *far) && *long <= 2.6 * short && *far <= 2.6 * near {
                Some("manchester")
            } else {
                None
            }
        }
        _ => None,
    }
}

/// `{ pulses, on: [us], off: [us], keying }` of a burst's runs, which begin with the carrier on. How many runs are
/// of one length is not told: it would say how many ones the frame has.
pub fn shape(runs: &[f64]) -> Value {
    let part = |from: usize| -> Vec<f64> { runs.iter().skip(from).step_by(2).copied().collect() };
    let (on, off) = (part(0), part(1));
    let told = |runs: &[f64]| lengths(runs).into_iter().take(MOST).map(|(us, _)| json!(us.round())).collect::<Vec<_>>();
    json!({ "pulses": on.len(), "on": told(&on), "off": told(&off), "keying": keying(&on, &off) })
}

/// Whether a burst of this shape is worth telling: long enough, and of pulses that somebody meant.
#[allow(dead_code)] // as `alike`
pub fn tells(shape: &Value) -> bool {
    shape["pulses"].as_u64() >= Some(LEAST) && super::list(shape, "on").len() <= CODE
}

/// Whether two bursts are likely one message sent again: keyed alike, about as long, and of the same lengths.
#[allow(dead_code)] // of the table of devices, not of every program that has the decoder
pub fn alike(a: &Value, b: &Value) -> bool {
    let near = |x: f64, y: f64| (x - y).abs() <= 0.2 * x.max(y);
    let number = |v: &Value| v.as_f64().unwrap_or(0.0);
    let same = |k: &str| {
        let (x, y) = (super::list(a, k), super::list(b, k));
        x.len() == y.len() && x.iter().zip(y).all(|(p, q)| near(number(p), number(q)))
    };
    a["keying"] == b["keying"] && near(number(&a["pulses"]), number(&b["pulses"])) && same("on") && same("off")
}

#[cfg(test)]
mod tests {
    use super::super::samples::{remote, sent, thermometer};
    use super::*;

    fn of(record: &Value, values: Value) -> Value {
        shape(&sent(record, values))
    }

    #[test]
    fn the_keying_is_told_from_the_lengths() {
        let t = of(&thermometer(), json!({ "ok": true, "temperature": -1.2, "channel": 2 }));
        assert_eq!((&t["keying"], t["on"].as_array().unwrap().len()), (&json!("distance"), 1), "{t}");
        assert_eq!(of(&remote(), json!({ "id": 165 }))["keying"], "width");
        // one clock, and a pulse or a gap of one or two cells of it
        let cells: Vec<f64> = [1, 1, 2, 1, 1, 2, 2, 2, 1, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2].iter().map(|n| f64::from(*n) * 500.0).collect();
        assert_eq!(shape(&cells)["keying"], "manchester", "{}", shape(&cells));
        // the same lengths where a long gap stands for a short pulse are a width
        let even: Vec<f64> = [1, 2, 2, 1, 1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 2, 1, 1].iter().map(|n| f64::from(*n) * 500.0).collect();
        assert_eq!(shape(&even)["keying"], "width");
        // lengths that are no cells, and pulses of one length with gaps of one, say nothing
        let odd: Vec<f64> = [100.0, 900.0, 100.0, 4000.0, 300.0, 4000.0, 300.0, 900.0].repeat(3);
        assert_eq!((&shape(&odd)["keying"], &shape(&[500.0; 21])["keying"]), (&Value::Null, &Value::Null));
    }

    #[test]
    fn it_counts_pulses_and_lengths_and_gives_no_bit_away() {
        let s = shape(&[480.0, 1000.0, 520.0, 2000.0, 500.0, 1010.0, 500.0, 1990.0, 500.0]);
        assert_eq!(s, json!({ "pulses": 5, "on": [500.0], "off": [1005.0, 1995.0], "keying": "distance" }));
        assert_eq!(shape(&[]), json!({ "pulses": 0, "on": [], "off": [], "keying": null }));
        // two devices of one kind with other numbers look the same
        let r = remote();
        let two = [json!({ "id": 0b1010_0101 }), json!({ "id": 0b0111_0110 })].map(|v| of(&r, v));
        assert_eq!(two[0], two[1]);
    }

    #[test]
    fn a_click_and_a_hiss_are_not_told() {
        assert!(tells(&of(&remote(), json!({ "id": 165 }))) && tells(&shape(&[500.0; 15])));
        assert!(!tells(&shape(&[500.0; 13])) && !tells(&shape(&[])));
        // the skirt of a strong sender: pulses of every length
        let hiss: Vec<f64> = [60.0, 80.0, 140.0, 190.0, 260.0, 340.0, 430.0, 580.0, 630.0, 970.0].repeat(4);
        assert!(!tells(&shape(&hiss)), "{}", shape(&hiss));
    }

    #[test]
    fn a_message_sent_again_is_known() {
        let a = of(&remote(), json!({ "id": 165 }));
        let slower: Vec<f64> = sent(&remote(), json!({ "id": 165 })).iter().map(|r| r * 1.1).collect();
        assert!(alike(&a, &a) && alike(&a, &shape(&slower)));
        let much: Vec<f64> = slower.iter().map(|r| r * 1.5).collect();
        for other in [of(&thermometer(), json!({ "ok": true, "temperature": 1, "channel": 1 })), shape(&much), shape(&slower[..21])] {
            assert!(!alike(&a, &other), "{a} {other}");
        }
    }
}
