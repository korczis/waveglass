//! What a file of knowledge/ may say. These types are the contract: a field that is not here is
//! refused with its file, and so is one that is missing.
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// The same words in every language of the site.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Text {
    pub en: String,
    pub cs: String,
}

/// Where something is written, exactly enough to find it again.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cite {
    pub source: String,
    pub at: String,
    pub quote: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    pub title: String,
    pub publisher: String,
    pub kind: SourceKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub year: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edition: Option<String>,
    pub url: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceKind {
    Standard,
    Recommendation,
    Regulation,
    Book,
    Paper,
    Datasheet,
    Encyclopedia,
}

/// What a source says of the thing in a sentence: no program computes with it, a reader learns from it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Statement {
    pub text: Text,
    pub cite: Cite,
}

/// One measurable thing: a number, a range, a word, yes or no, of a key the vocabulary knows. It holds of the
/// thing always; what holds of one user of it is a statement, or a fact of that signal.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fact {
    pub key: String,
    pub value: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<Text>,
    pub cite: Cite,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Formula {
    pub text: String,
    pub meaning: Text,
    pub cite: Cite,
}

/// Where a signal is on the air, in hertz.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Place {
    pub from: f64,
    pub to: f64,
    pub what: Text,
    pub cite: Cite,
}

/// How many bits a part has: always the same, or from so many to so many.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Width {
    Fixed(serde_json::Number), // a guard time may be a part of a bit
    Between(u32, u32),
}

/// A part of a frame, in the order it is sent.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Field {
    pub name: Text,
    pub bits: Width,
    pub cite: Cite,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Look {
    #[serde(flatten)]
    pub text: Text,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// How the wave is made, for the picture that is computed of it. The name of a kind is one of native/waves;
/// a number here is chosen for the picture, and a fact of the record goes before it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Make {
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub states: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub index: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bt: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roll: Option<f64>,
}

/// A modulation or a signal. What it is a kind of is not written: the folder says it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Record {
    pub name: Text,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub short: Option<String>,
    pub summary: Text,
    /// how the records of this folder stand in order: "name", "frequency", or a fact's key
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sort: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub modulation: Vec<String>,
    /// a family's stands for all in it, and a modulation's for the signals sent with it
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wave: Option<Make>,
    /// the uses of the national frequency plan it belongs to (server/allocations/cz.json)
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub uses: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub frequencies: Vec<Place>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub facts: Vec<Fact>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub statements: Vec<Statement>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub formulas: Vec<Formula>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub frame: Vec<Field>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recognise: Option<Look>,
    /// what was looked for and not found: an honest hole is worth more than a guess
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub gaps: Vec<Text>,
}

/// What a key of a fact means, once for every record that uses it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Term {
    pub key: String,
    pub label: Text,
    /// "" where the value is a word or a bare number
    pub unit: String,
    /// a property of the whole family: a record that does not say it has it from what it is a kind of
    #[serde(default)]
    pub inherits: bool,
}

/// A law of knowledge/laws/: from `needs` it computes `gives`. Where a record says both, they must agree.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Law {
    pub name: Text,
    pub formula: String,
    pub needs: Vec<String>,
    pub gives: String,
    /// how far a stated value may lie from the computed one, as a part of it
    pub within: f64,
    pub why: Text,
}
