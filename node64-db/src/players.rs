//! Player search and per-player aggregate statistics for a database.
//!
//! Mirrors the PGN Player Stats view: records overall and split by color,
//! openings played, opponents, and the games themselves.

use std::collections::HashMap;

use rusqlite::{params, Connection};

use crate::models::{
    GameSummary, PlayerListEntry, PlayerOpeningStats, PlayerOpponentStats, PlayerProfile,
    PlayerRecord,
};

#[derive(Clone, Copy)]
enum Outcome {
    Win,
    Draw,
    Loss,
    Unfinished,
}

impl PlayerRecord {
    fn add(&mut self, outcome: Outcome) {
        self.games += 1;
        match outcome {
            Outcome::Win => {
                self.wins += 1;
                self.score += 1.0;
            }
            Outcome::Draw => {
                self.draws += 1;
                self.score += 0.5;
            }
            Outcome::Loss => self.losses += 1,
            Outcome::Unfinished => self.unfinished += 1,
        }
    }

    fn finalize(mut self) -> Self {
        let scored = self.wins + self.draws + self.losses;
        self.score_pct = if scored > 0 {
            self.score / scored as f64 * 100.0
        } else {
            0.0
        };
        self
    }
}

fn outcome_for(result: Option<&str>, is_white: bool) -> Outcome {
    match result {
        Some("1-0") => {
            if is_white {
                Outcome::Win
            } else {
                Outcome::Loss
            }
        }
        Some("0-1") => {
            if is_white {
                Outcome::Loss
            } else {
                Outcome::Win
            }
        }
        Some("1/2-1/2") => Outcome::Draw,
        _ => Outcome::Unfinished,
    }
}

fn clean_text(value: Option<&str>) -> String {
    value.map(|s| s.trim()).unwrap_or("").to_string()
}

fn normalize_name(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn clean_player_name(name: Option<&str>) -> String {
    let trimmed = clean_text(name);
    let lower = trimmed.to_lowercase();
    if matches!(lower.as_str(), "" | "?" | "unknown" | "n/a" | "-" | "none") {
        String::new()
    } else {
        trimmed
    }
}

fn parse_elo(value: Option<i64>) -> Option<i64> {
    value.filter(|elo| *elo > 0)
}

fn opening_info(eco: Option<&str>, opening: Option<&str>) -> (String, String, String, String) {
    let eco = clean_text(eco).to_uppercase();
    let opening = clean_text(opening);
    let label = match (eco.is_empty(), opening.is_empty()) {
        (false, false) => format!("{eco} {opening}"),
        (false, true) => eco.clone(),
        (true, false) => opening.clone(),
        (true, true) => "Unclassified".to_string(),
    };
    let key = match (eco.is_empty(), opening.is_empty()) {
        (false, false) => format!("{}|{}", eco.to_lowercase(), opening.to_lowercase()),
        (false, true) => eco.to_lowercase(),
        (true, false) => opening.to_lowercase(),
        (true, true) => "unclassified".to_string(),
    };
    (key, label, eco, opening)
}

/// Search distinct player names in the open database, ordered by games.
pub fn list_players(
    conn: &Connection,
    query: Option<&str>,
    limit: Option<i64>,
) -> Result<Vec<PlayerListEntry>, String> {
    let term = clean_text(query).to_lowercase();
    let limit = limit.unwrap_or(100).clamp(1, 500);

    let sql = r#"
        WITH appearances AS (
            SELECT TRIM(white) AS name,
                   white_elo AS elo,
                   CASE WHEN result = '1-0' THEN 1 ELSE 0 END AS win,
                   CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS draw,
                   CASE WHEN result = '0-1' THEN 1 ELSE 0 END AS loss,
                   CASE WHEN result IN ('1-0','0-1','1/2-1/2') THEN 0 ELSE 1 END AS unfinished
            FROM games
            WHERE white IS NOT NULL AND TRIM(white) <> ''
              AND (?1 = '' OR INSTR(LOWER(TRIM(white)), ?1) > 0)
            UNION ALL
            SELECT TRIM(black) AS name,
                   black_elo AS elo,
                   CASE WHEN result = '0-1' THEN 1 ELSE 0 END AS win,
                   CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END AS draw,
                   CASE WHEN result = '1-0' THEN 1 ELSE 0 END AS loss,
                   CASE WHEN result IN ('1-0','0-1','1/2-1/2') THEN 0 ELSE 1 END AS unfinished
            FROM games
            WHERE black IS NOT NULL AND TRIM(black) <> ''
              AND (?1 = '' OR INSTR(LOWER(TRIM(black)), ?1) > 0)
        )
        SELECT MIN(name) AS name,
               MAX(elo) AS max_elo,
               COUNT(*) AS games,
               SUM(win), SUM(draw), SUM(loss), SUM(unfinished)
        FROM appearances
        GROUP BY LOWER(name)
        ORDER BY games DESC, name ASC
        LIMIT ?2
    "#;

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![term, limit], |row| {
            let name: String = row.get(0)?;
            let max_elo: Option<i64> = row.get(1)?;
            let games: i64 = row.get(2)?;
            let wins: i64 = row.get(3)?;
            let draws: i64 = row.get(4)?;
            let losses: i64 = row.get(5)?;
            let unfinished: i64 = row.get(6)?;
            Ok((name, max_elo, games, wins, draws, losses, unfinished))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(rows
        .into_iter()
        .map(|(name, max_elo, games, wins, draws, losses, unfinished)| {
            let record = PlayerRecord {
                games,
                wins,
                draws,
                losses,
                unfinished,
                score: wins as f64 + 0.5 * draws as f64,
                score_pct: 0.0,
            }
            .finalize();
            PlayerListEntry {
                name,
                max_elo,
                record,
            }
        })
        .collect())
}

struct OpeningAccum {
    key: String,
    label: String,
    eco: String,
    opening: String,
    record: PlayerRecord,
}

struct OpponentAccum {
    id: String,
    name: String,
    record: PlayerRecord,
}

/// Aggregate all games featuring `name` into a profile for the player view.
pub fn player_profile(conn: &Connection, name: &str) -> Result<PlayerProfile, String> {
    let display_name = clean_text(Some(name));
    let target = display_name.to_lowercase();
    if target.is_empty() {
        return Err("Player name is required".to_string());
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, uuid, white, black, result, date, event, eco, opening_name,
                    white_elo, black_elo, ply_count,
                    analysis_depth, white_accuracy, black_accuracy
             FROM games
             WHERE LOWER(TRIM(COALESCE(white, ''))) = ?1
                OR LOWER(TRIM(COALESCE(black, ''))) = ?1
             ORDER BY COALESCE(date, '') DESC, id DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![target], |row| {
            Ok(GameSummary {
                id: row.get(0)?,
                uuid: row.get(1)?,
                white: row.get(2)?,
                black: row.get(3)?,
                result: row.get(4)?,
                date: row.get(5)?,
                event: row.get(6)?,
                eco: row.get(7)?,
                opening_name: row.get(8)?,
                white_elo: row.get(9)?,
                black_elo: row.get(10)?,
                ply_count: row.get(11)?,
                analysis_depth: row.get(12)?,
                white_accuracy: row.get(13)?,
                black_accuracy: row.get(14)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    if rows.is_empty() {
        return Err(format!("Player not found: {display_name}"));
    }

    let mut record = PlayerRecord::default();
    let mut white_record = PlayerRecord::default();
    let mut black_record = PlayerRecord::default();
    let mut max_elo: Option<i64> = None;
    let mut openings: HashMap<String, OpeningAccum> = HashMap::new();
    let mut opponents: HashMap<String, OpponentAccum> = HashMap::new();

    for game in &rows {
        let white_name = clean_player_name(game.white.as_deref());
        let black_name = clean_player_name(game.black.as_deref());
        let is_white = white_name.to_lowercase() == target;
        let is_black = black_name.to_lowercase() == target;
        if !is_white && !is_black {
            continue;
        }

        let outcome = outcome_for(game.result.as_deref(), is_white);
        record.add(outcome);
        if is_white {
            white_record.add(outcome);
        } else {
            black_record.add(outcome);
        }

        let elo = parse_elo(if is_white {
            game.white_elo
        } else {
            game.black_elo
        });
        if let Some(elo) = elo {
            max_elo = Some(max_elo.map_or(elo, |current| current.max(elo)));
        }

        let opponent_name = if is_white {
            black_name.clone()
        } else {
            white_name.clone()
        };
        let opponent_id = normalize_name(&opponent_name);
        if !opponent_id.is_empty() {
            let opponent = opponents
                .entry(opponent_id.clone())
                .or_insert_with(|| OpponentAccum {
                    id: opponent_id,
                    name: opponent_name,
                    record: PlayerRecord::default(),
                });
            opponent.record.add(outcome);
        }

        let (key, label, eco, opening) =
            opening_info(game.eco.as_deref(), game.opening_name.as_deref());
        let opening_entry = openings.entry(key.clone()).or_insert_with(|| OpeningAccum {
            key,
            label,
            eco,
            opening,
            record: PlayerRecord::default(),
        });
        opening_entry.record.add(outcome);
    }

    let mut opening_stats: Vec<PlayerOpeningStats> = openings
        .into_values()
        .map(|entry| PlayerOpeningStats {
            key: entry.key,
            label: entry.label,
            eco: entry.eco,
            opening: entry.opening,
            record: entry.record.finalize(),
        })
        .collect();
    opening_stats.sort_by(|a, b| {
        b.record
            .games
            .cmp(&a.record.games)
            .then_with(|| a.label.to_lowercase().cmp(&b.label.to_lowercase()))
    });

    let mut opponent_stats: Vec<PlayerOpponentStats> = opponents
        .into_values()
        .map(|entry| PlayerOpponentStats {
            id: entry.id,
            name: entry.name,
            record: entry.record.finalize(),
        })
        .collect();
    opponent_stats.sort_by(|a, b| {
        b.record
            .games
            .cmp(&a.record.games)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(PlayerProfile {
        name: display_name,
        max_elo,
        record: record.finalize(),
        white: white_record.finalize(),
        black: black_record.finalize(),
        openings: opening_stats,
        opponents: opponent_stats,
        game_list: rows,
    })
}
