//! A pragmatic PGN parser.
//!
//! Handles: multi-game files, tag pairs, comments `{ ... }`, NAGs `$n`,
//! nested variations `( ... )` (skipped, not indexed), result tokens, and
//! move numbers. It intentionally does not try to validate movetext syntax
//! beyond what's needed to pull out ordered SAN tokens -- semantic
//! validity (legality) is checked later by replaying moves on a Board.

use std::collections::HashMap;

#[derive(Debug, Clone, Default)]
pub struct ParsedGame {
    pub tags: HashMap<String, String>,
    pub sans: Vec<String>,
    pub raw_pgn: String,
}

impl ParsedGame {
    pub fn tag(&self, key: &str) -> Option<&str> {
        self.tags.get(key).map(|s| s.as_str())
    }
}

/// Split a multi-game PGN blob into individual game texts.
/// A new game starts at a line beginning with `[Event ` provided we've
/// already seen movetext for the current game (handles PGNs with blank
/// lines between the tag block and movetext, and back-to-back games).
pub fn split_games(pgn_text: &str) -> Vec<String> {
    let text = pgn_text.trim_start_matches('\u{feff}');
    let mut starts = Vec::new();
    let mut seen_movetext = false;
    let mut offset = 0;

    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        let is_tag = trimmed.starts_with('[') && trimmed.contains('"');
        if is_tag && (starts.is_empty() || seen_movetext) {
            starts.push(offset);
            seen_movetext = false;
        } else if !starts.is_empty()
            && !is_tag
            && !trimmed.is_empty()
            && !trimmed.starts_with(';')
            && !trimmed.starts_with('%')
        {
            seen_movetext = true;
        }
        offset += line.len();
    }

    if starts.is_empty() {
        let trimmed = text.trim();
        return if trimmed.is_empty() {
            Vec::new()
        } else {
            vec![trimmed.to_string()]
        };
    }

    starts
        .iter()
        .enumerate()
        .filter_map(|(index, &start)| {
            let end = starts.get(index + 1).copied().unwrap_or(text.len());
            let chunk = text[start..end].trim();
            if chunk.is_empty() {
                None
            } else {
                Some(chunk.to_string())
            }
        })
        .collect()
}

/// Remove tag-pair lines, leaving the movetext exactly as stored, including
/// move numbers, comments, arrows, and variations.
pub fn strip_movetext(text: &str) -> String {
    text.lines()
        .filter(|line| !line.trim_start().starts_with('['))
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

/// Parse a single game's PGN text (tags + movetext) into a ParsedGame.
pub fn parse_game(raw: &str) -> Result<ParsedGame, String> {
    let mut tags = HashMap::new();
    let mut movetext_lines = Vec::new();

    for line in raw.lines() {
        let t = line.trim();
        if t.starts_with('[') && t.ends_with(']') {
            if let Some((key, value)) = parse_tag_line(t) {
                tags.insert(key, value);
            }
        } else if !t.is_empty() {
            movetext_lines.push(t);
        }
    }

    let movetext = movetext_lines.join("\n");
    let sans = tokenize_movetext(&movetext);

    Ok(ParsedGame {
        tags,
        sans,
        raw_pgn: raw.trim().to_string(),
    })
}

fn parse_tag_line(line: &str) -> Option<(String, String)> {
    // [Key "Value"]
    let inner = &line[1..line.len() - 1]; // strip [ ]
    let space_idx = inner.find(' ')?;
    let key = inner[..space_idx].trim().to_string();
    let rest = inner[space_idx + 1..].trim();
    let value = rest.trim_matches('"').to_string();
    Some((key, value))
}

/// Extract ordered SAN move tokens from movetext, stripping comments,
/// variations, NAGs, move numbers, and the final result token.
pub(crate) fn tokenize_movetext(movetext: &str) -> Vec<String> {
    let mut sans = Vec::new();
    let chars: Vec<char> = movetext.chars().collect();
    let mut i = 0;
    let mut depth = 0i32; // variation nesting depth

    while i < chars.len() {
        let c = chars[i];

        if c == '{' {
            // skip comment
            while i < chars.len() && chars[i] != '}' {
                i += 1;
            }
            i += 1;
            continue;
        }
        if c == ';' {
            // rest-of-line comment
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if c == '(' {
            depth += 1;
            i += 1;
            continue;
        }
        if c == ')' {
            depth -= 1;
            i += 1;
            continue;
        }
        if depth > 0 {
            i += 1;
            continue;
        }
        if c.is_whitespace() {
            i += 1;
            continue;
        }

        // collect a token; stop before structural or comment delimiters so
        // tightly formatted PGNs like "(1.e4)" or "e4;comment" still parse.
        let start = i;
        while i < chars.len()
            && !chars[i].is_whitespace()
            && chars[i] != '{'
            && chars[i] != '('
            && chars[i] != ')'
            && chars[i] != ';'
        {
            i += 1;
        }
        let token: String = chars[start..i].iter().collect();
        if let Some(san) = clean_token(&token) {
            sans.push(san);
        }
    }

    sans
}

fn clean_token(token: &str) -> Option<String> {
    let mut t = token.trim();
    // result tokens
    if matches!(t, "1-0" | "0-1" | "1/2-1/2" | "*") {
        return None;
    }
    // NAG / annotation glyph tokens
    if t.starts_with('$') || t.starts_with('[') {
        return None;
    }
    // en-passant marker
    if t.eq_ignore_ascii_case("e.p.") || t.eq_ignore_ascii_case("ep") {
        return None;
    }
    // move-number prefix like "1." "1..." "12." or "..." on a continuation line
    t = t.trim_start_matches(|c: char| c.is_ascii_digit() || c == '.');
    if t.is_empty() {
        return None;
    }
    Some(t.to_string())
}
