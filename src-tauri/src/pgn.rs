//! PGN text format handling. Chess rules and move-tree traversal stay in the
//! document layer; this module owns the on-disk PGN representation so both
//! saves and loads go through one place.

use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentKind {
    Analysis,
    Database,
    Repertoire,
}

impl DocumentKind {
    pub fn extension(self) -> &'static str {
        match self {
            DocumentKind::Analysis => "pgn",
            DocumentKind::Database => "dbpgn",
            DocumentKind::Repertoire => "rpgn",
        }
    }

    pub fn from_extension(ext: &str) -> Option<Self> {
        match ext.to_ascii_lowercase().as_str() {
            "pgn" => Some(DocumentKind::Analysis),
            "dbpgn" => Some(DocumentKind::Database),
            "rpgn" => Some(DocumentKind::Repertoire),
            _ => None,
        }
    }

    pub fn from_path(path: &Path) -> Self {
        path.extension()
            .and_then(|e| e.to_str())
            .and_then(DocumentKind::from_extension)
            .unwrap_or(DocumentKind::Analysis)
    }

    pub fn from_label(label: &str) -> Self {
        match label.to_ascii_lowercase().as_str() {
            "database" => DocumentKind::Database,
            "repertoire" => DocumentKind::Repertoire,
            _ => DocumentKind::Analysis,
        }
    }
}

/// Tag values mirror the fields of the frontend `PgnDocument` so headers can
/// round-trip between Rust and the UI without lossy conversions.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PgnHeaders {
    pub white_name: String,
    pub white_elo: String,
    pub white_fide_id: String,
    pub white_national_id: String,
    pub white_title: String,
    pub black_name: String,
    pub black_elo: String,
    pub black_fide_id: String,
    pub black_national_id: String,
    pub black_title: String,
    pub time_control: String,
    pub date: String,
    pub result: String,
    pub termination: String,
    pub site: String,
    pub event: String,
    pub round: String,
    pub board: String,
    pub annotator: String,
    pub game_id: String,
    pub eco: String,
    pub opening: String,
    pub variation: String,
}

const TAG_FIELDS: &[(&str, &str)] = &[
    ("White", "whiteName"),
    ("Black", "blackName"),
    ("WhiteElo", "whiteElo"),
    ("BlackElo", "blackElo"),
    ("WhiteTitle", "whiteTitle"),
    ("BlackTitle", "blackTitle"),
    ("WhiteFideId", "whiteFideId"),
    ("BlackFideId", "blackFideId"),
    ("WhiteNA", "whiteNationalId"),
    ("BlackNA", "blackNationalId"),
    ("TimeControl", "timeControl"),
    ("Date", "date"),
    ("Result", "result"),
    ("Termination", "termination"),
    ("Site", "site"),
    ("Event", "event"),
    ("Round", "round"),
    ("Board", "board"),
    ("Annotator", "annotator"),
    ("GameId", "gameId"),
    ("ECO", "eco"),
    ("Opening", "opening"),
    ("Variation", "variation"),
];

impl PgnHeaders {
    /// Serialize headers + movetext into a complete PGN document.
    pub fn to_pgn(&self, movetext: &str) -> String {
        let tag =
            |name: &str, value: &str| format!("[{} \"{}\"]", name, value.replace('"', "\\\""));
        let mut tags = vec![
            tag(
                "Event",
                if self.event.is_empty() {
                    "?"
                } else {
                    &self.event
                },
            ),
            tag(
                "Site",
                if self.site.is_empty() {
                    "?"
                } else {
                    &self.site
                },
            ),
            tag(
                "Date",
                if self.date.is_empty() {
                    "????.??.??"
                } else {
                    &self.date
                },
            ),
            tag(
                "Round",
                if self.round.is_empty() {
                    "?"
                } else {
                    &self.round
                },
            ),
            tag(
                "White",
                if self.white_name.is_empty() {
                    "?"
                } else {
                    &self.white_name
                },
            ),
            tag(
                "Black",
                if self.black_name.is_empty() {
                    "?"
                } else {
                    &self.black_name
                },
            ),
            tag(
                "Result",
                if self.result.is_empty() {
                    "*"
                } else {
                    &self.result
                },
            ),
        ];

        const REQUIRED: &[&str] = &["Event", "Site", "Date", "Round", "White", "Black", "Result"];
        for (tag_name, _) in TAG_FIELDS {
            if REQUIRED.contains(tag_name) {
                continue;
            }
            let value = self.field_by_tag(tag_name);
            if !value.is_empty() {
                tags.push(tag(tag_name, value));
            }
        }

        let body = movetext.trim();
        format!(
            "{}\n\n{}\n",
            tags.join("\n"),
            if body.is_empty() { "*" } else { body }
        )
    }

    fn field_by_tag(&self, tag: &str) -> &str {
        match tag {
            "White" => &self.white_name,
            "Black" => &self.black_name,
            "WhiteElo" => &self.white_elo,
            "BlackElo" => &self.black_elo,
            "WhiteTitle" => &self.white_title,
            "BlackTitle" => &self.black_title,
            "WhiteFideId" => &self.white_fide_id,
            "BlackFideId" => &self.black_fide_id,
            "WhiteNA" => &self.white_national_id,
            "BlackNA" => &self.black_national_id,
            "TimeControl" => &self.time_control,
            "Date" => &self.date,
            "Result" => &self.result,
            "Termination" => &self.termination,
            "Site" => &self.site,
            "Event" => &self.event,
            "Round" => &self.round,
            "Board" => &self.board,
            "Annotator" => &self.annotator,
            "GameId" => &self.game_id,
            "ECO" => &self.eco,
            "Opening" => &self.opening,
            "Variation" => &self.variation,
            _ => "",
        }
    }

    fn field_by_camel_case(&mut self, field: &str) -> Option<&mut String> {
        match field {
            "whiteName" => Some(&mut self.white_name),
            "blackName" => Some(&mut self.black_name),
            "whiteElo" => Some(&mut self.white_elo),
            "blackElo" => Some(&mut self.black_elo),
            "whiteTitle" => Some(&mut self.white_title),
            "blackTitle" => Some(&mut self.black_title),
            "whiteFideId" => Some(&mut self.white_fide_id),
            "blackFideId" => Some(&mut self.black_fide_id),
            "whiteNationalId" => Some(&mut self.white_national_id),
            "blackNationalId" => Some(&mut self.black_national_id),
            "timeControl" => Some(&mut self.time_control),
            "date" => Some(&mut self.date),
            "result" => Some(&mut self.result),
            "termination" => Some(&mut self.termination),
            "site" => Some(&mut self.site),
            "event" => Some(&mut self.event),
            "round" => Some(&mut self.round),
            "board" => Some(&mut self.board),
            "annotator" => Some(&mut self.annotator),
            "gameId" => Some(&mut self.game_id),
            "eco" => Some(&mut self.eco),
            "opening" => Some(&mut self.opening),
            "variation" => Some(&mut self.variation),
            _ => None,
        }
    }

    pub fn set_camel_case(&mut self, field: &str, value: String) {
        if let Some(target) = self.field_by_camel_case(field) {
            *target = value;
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentRecord {
    pub path: String,
    pub name: String,
    pub kind: DocumentKind,
    pub headers: PgnHeaders,
    pub movetext: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PgnGame {
    pub headers: PgnHeaders,
    pub movetext: String,
}

/// Parse `[Tag "value"]` pairs from a PGN string, handling escaped quotes.
pub fn parse_headers(text: &str) -> PgnHeaders {
    let mut headers = PgnHeaders::default();
    let mut chars = text.chars().peekable();
    let mut line = String::new();

    loop {
        line.clear();
        while let Some(&c) = chars.peek() {
            chars.next();
            if c == '\n' {
                break;
            }
            line.push(c);
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            if chars.peek().is_none() {
                break;
            }
            continue;
        }
        if let Some((tag, value)) = parse_tag_line(trimmed) {
            if let Some((_, field)) = TAG_FIELDS.iter().find(|(name, _)| *name == tag) {
                headers.set_camel_case(field, value);
            }
        }
        if chars.peek().is_none() {
            break;
        }
    }
    headers
}

fn parse_tag_line(line: &str) -> Option<(String, String)> {
    let line = line.strip_prefix('[')?.strip_suffix(']')?;
    let space = line.find(char::is_whitespace)?;
    let tag = line[..space].trim();
    if tag.is_empty() {
        return None;
    }
    let rest = line[space..].trim();
    let inner = rest.strip_prefix('"')?.strip_suffix('"')?;
    let mut value = String::with_capacity(inner.len());
    let mut escaped = false;
    for c in inner.chars() {
        if escaped {
            value.push(c);
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else {
            value.push(c);
        }
    }
    if escaped {
        value.push('\\');
    }
    Some((tag.to_string(), value))
}

/// Remove header lines, leaving only the movetext (including comments/arrows).
pub fn strip_movetext(text: &str) -> String {
    text.lines()
        .filter(|line| !line.trim_start().starts_with('['))
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

/// Split a multi-game PGN database into individual games. A new game starts at
/// an `[Event ...]` tag or at the first tag block after previous movetext.
pub fn split_database(text: &str) -> Vec<PgnGame> {
    let text = text.trim_start_matches('\u{feff}');
    let mut starts = Vec::new();
    let mut seen_movetext = false;
    let mut offset = 0;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim_start();
        let is_tag = trimmed.starts_with('[') && trimmed.contains('"');
        let is_event = trimmed.starts_with("[Event ") || trimmed.trim_end() == "[Event";
        if is_tag && (starts.is_empty() || is_event || seen_movetext) {
            starts.push(offset);
            seen_movetext = false;
        } else if !starts.is_empty()
            && !is_tag
            && !trimmed.trim().is_empty()
            && !trimmed.starts_with(';')
            && !trimmed.starts_with('%')
        {
            seen_movetext = true;
        }
        offset += line.len();
    }

    if starts.is_empty() {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Vec::new();
        }
        return vec![PgnGame {
            headers: parse_headers(trimmed),
            movetext: strip_movetext(trimmed),
        }];
    }

    starts
        .iter()
        .enumerate()
        .filter_map(|(i, &start)| {
            let end = starts.get(i + 1).copied().unwrap_or(text.len());
            let chunk = text[start..end].trim();
            if chunk.is_empty() {
                None
            } else {
                Some(PgnGame {
                    headers: parse_headers(chunk),
                    movetext: strip_movetext(chunk),
                })
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_headers_and_round_trips_pgn() {
        let pgn = "[Event \"Test Cup\"]\n[Site \"Online\"]\n[Date \"2026.01.02\"]\n[Round \"1\"]\n[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"1-0\"]\n[WhiteElo \"2400\"]\n[ECO \"C50\"]\n[Opening \"Italian Game\"]\n[Variation \"Giuoco Piano\"]\n\n1. e4 e5 2. Nf3 {[%cal Ge2e4]} *\n";
        let headers = parse_headers(pgn);
        assert_eq!(headers.white_name, "Alice");
        assert_eq!(headers.white_elo, "2400");
        assert_eq!(headers.event, "Test Cup");
        assert_eq!(headers.eco, "C50");
        assert_eq!(headers.opening, "Italian Game");
        assert_eq!(headers.variation, "Giuoco Piano");
        assert_eq!(strip_movetext(pgn), "1. e4 e5 2. Nf3 {[%cal Ge2e4]} *");

        let rebuilt = headers.to_pgn("1. e4 e5 2. Nf3 {[%cal Ge2e4]} *");
        assert!(rebuilt.contains("[White \"Alice\"]"));
        assert!(rebuilt.contains("[WhiteElo \"2400\"]"));
        assert!(rebuilt.contains("[Opening \"Italian Game\"]"));
        assert!(!rebuilt.contains("[BlackElo"));
        let reparsed = parse_headers(&rebuilt);
        assert_eq!(reparsed.white_name, headers.white_name);
        assert_eq!(reparsed.white_elo, headers.white_elo);
        assert_eq!(reparsed.event, headers.event);
        assert_eq!(reparsed.opening, headers.opening);
        assert_eq!(reparsed.variation, headers.variation);
    }

    #[test]
    fn splits_database_into_games() {
        let db = "[Event \"Game 1\"]\n[White \"A\"]\n\n1. e4 *\n\n[Event \"Game 2\"]\n[White \"B\"]\n\n1. d4 *\n";
        let games = split_database(db);
        assert_eq!(games.len(), 2);
        assert_eq!(games[0].headers.white_name, "A");
        assert_eq!(games[0].movetext, "1. e4 *");
        assert_eq!(games[1].headers.white_name, "B");
        assert_eq!(games[1].movetext, "1. d4 *");
    }

    #[test]
    fn preserves_headers_and_transposition_movetext() {
        let rpgn = "[Event \"My Repertoire: Morra\"]\n[Site \"?\"]\n[Date \"2026.06.18\"]\n[Round \"?\"]\n[White \"?\"]\n[Black \"?\"]\n[Result \"*\"]\n[Annotator \"https://lichess.org/@/JoshieInGold\"]\n\n1. e4 c5 2. d4 cxd4 3. c3 dxc3 4. Nxc3 Nc6 5. Nf3 e6 (5... Nf6 6. Bc4 e6) 6. Bc4 d6 (6... Nf6) 7. O-O *\n";
        let games = split_database(rpgn);
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].headers.event, "My Repertoire: Morra");
        assert_eq!(games[0].headers.date, "2026.06.18");
        assert_eq!(
            games[0].headers.annotator,
            "https://lichess.org/@/JoshieInGold"
        );
        assert!(games[0].movetext.contains("6. Bc4 d6 (6... Nf6) 7. O-O *"));
        let saved = games[0].headers.to_pgn(&games[0].movetext);
        let reparsed = split_database(&saved);
        assert_eq!(reparsed[0].headers, games[0].headers);
        assert_eq!(reparsed[0].movetext, games[0].movetext);
    }

    #[test]
    fn splits_database_without_event_tags() {
        let db = "[White \"A\"]\n\n1. e4 *\n\n[White \"B\"]\n\n1. d4 *\n";
        let games = split_database(db);
        assert_eq!(games.len(), 2);
        assert_eq!(games[0].headers.white_name, "A");
        assert_eq!(games[1].headers.white_name, "B");
    }

    #[test]
    fn kind_from_extension() {
        assert_eq!(
            DocumentKind::from_path(Path::new("a.pgn")),
            DocumentKind::Analysis
        );
        assert_eq!(
            DocumentKind::from_path(Path::new("a.rpgn")),
            DocumentKind::Repertoire
        );
        assert_eq!(
            DocumentKind::from_path(Path::new("a.dbpgn")),
            DocumentKind::Database
        );
        assert_eq!(DocumentKind::Database.extension(), "dbpgn");
    }
}
