use rusqlite::{params_from_iter, types::Value as SqlValue, Connection};

use crate::chess::san::parse_san;
use crate::chess::{Board, START_FEN};
use crate::models::{GameStats, GameSummary, SearchFilters, SearchResult};
use crate::zobrist::{hash_board, hash_to_i64};

/// Build and run a search query against the currently open database.
pub fn search_games(conn: &Connection, filters: &SearchFilters) -> Result<SearchResult, String> {
    let (where_clause, args) = build_where(conn, filters)?;

    let sort_col = match filters.sort_by.as_deref() {
        Some("white") => "g.white",
        Some("black") => "g.black",
        Some("elo") => "COALESCE(g.white_elo,0) + COALESCE(g.black_elo,0)",
        _ => "g.date",
    };
    let sort_dir = if filters.sort_desc.unwrap_or(true) {
        "DESC"
    } else {
        "ASC"
    };

    let limit = filters.limit.unwrap_or(200).min(2000);
    let offset = filters.offset.unwrap_or(0).max(0);

    let count_sql = format!("SELECT COUNT(*) FROM games g {where_clause}");
    let total_count: i64 = conn
        .query_row(&count_sql, params_from_iter(args.iter()), |r| r.get(0))
        .map_err(|e| e.to_string())?;

    let sql = format!(
        "SELECT g.id, g.uuid, g.white, g.black, g.result, g.date, g.event, g.eco, g.opening_name,
                g.white_elo, g.black_elo, g.ply_count,
                g.analysis_depth, g.white_accuracy, g.black_accuracy
         FROM games g
         {where_clause}
         ORDER BY {sort_col} {sort_dir}
         LIMIT {limit} OFFSET {offset}"
    );

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let games = stmt
        .query_map(params_from_iter(args.iter()), |row| {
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

    Ok(SearchResult { games, total_count })
}

/// Build a WHERE clause + bound parameters from the filter set.
/// Position/move-sequence filters join through game_positions.
fn build_where(
    conn: &Connection,
    filters: &SearchFilters,
) -> Result<(String, Vec<SqlValue>), String> {
    let mut clauses: Vec<String> = Vec::new();
    let mut args: Vec<SqlValue> = Vec::new();

    if let Some(p) = &filters.player {
        clauses.push("(g.white LIKE ?  OR g.black LIKE ?)".to_string());
        let pat = format!("%{p}%");
        args.push(SqlValue::Text(pat.clone()));
        args.push(SqlValue::Text(pat));
    }
    if let Some(w) = &filters.white {
        clauses.push("g.white LIKE ?".to_string());
        args.push(SqlValue::Text(format!("%{w}%")));
    }
    if let Some(b) = &filters.black {
        clauses.push("g.black LIKE ?".to_string());
        args.push(SqlValue::Text(format!("%{b}%")));
    }
    if let Some(eco) = &filters.eco {
        clauses.push("g.eco = ?".to_string());
        args.push(SqlValue::Text(eco.clone()));
    }
    if let Some(result) = &filters.result {
        clauses.push("g.result = ?".to_string());
        args.push(SqlValue::Text(result.clone()));
    }
    if let Some(event) = &filters.event {
        clauses.push("g.event LIKE ?".to_string());
        args.push(SqlValue::Text(format!("%{event}%")));
    }
    if let Some(opening) = &filters.opening_name {
        clauses.push("g.opening_name LIKE ?".to_string());
        args.push(SqlValue::Text(format!("%{opening}%")));
    }
    if let Some(from) = &filters.date_from {
        clauses.push("g.date >= ?".to_string());
        args.push(SqlValue::Text(from.clone()));
    }
    if let Some(to) = &filters.date_to {
        clauses.push("g.date <= ?".to_string());
        args.push(SqlValue::Text(to.clone()));
    }
    if let Some(min_elo) = filters.min_elo {
        clauses.push("(COALESCE(g.white_elo,0) >= ? AND COALESCE(g.black_elo,0) >= ?)".to_string());
        args.push(SqlValue::Integer(min_elo));
        args.push(SqlValue::Integer(min_elo));
    }
    if let Some(min_accuracy) = filters.white_accuracy_min {
        clauses.push("COALESCE(g.white_accuracy, -1) >= ?".to_string());
        args.push(SqlValue::Real(min_accuracy));
    }
    if let Some(min_accuracy) = filters.black_accuracy_min {
        clauses.push("COALESCE(g.black_accuracy, -1) >= ?".to_string());
        args.push(SqlValue::Real(min_accuracy));
    }
    if let (Some(determination), Some(min_count)) = (
        filters.determination.as_deref(),
        filters.min_determination_count,
    ) {
        if let Some(column) = determination_column(determination) {
            if min_count > 0 {
                let color = filters.determination_color.as_deref().unwrap_or("either");
                match color {
                    "white" => {
                        clauses.push(format!("COALESCE(g.white_{column}, 0) >= ?"));
                        args.push(SqlValue::Integer(min_count));
                    }
                    "black" => {
                        clauses.push(format!("COALESCE(g.black_{column}, 0) >= ?"));
                        args.push(SqlValue::Integer(min_count));
                    }
                    _ => {
                        clauses.push(format!(
                            "(COALESCE(g.white_{column}, 0) >= ? OR COALESCE(g.black_{column}, 0) >= ?)"
                        ));
                        args.push(SqlValue::Integer(min_count));
                        args.push(SqlValue::Integer(min_count));
                    }
                }
            }
        } else {
            return Err(format!("Unknown move determination: {determination}"));
        }
    }

    // Exact position search: resolve FEN -> zobrist hash -> position_id,
    // then require the game to have reached that position at some ply.
    if let Some(fen) = &filters.fen {
        let board = Board::from_fen(fen).map_err(|e| format!("bad FEN: {e}"))?;
        let hash = hash_to_i64(hash_board(&board));
        clauses.push(
            "g.id IN (SELECT gp.game_id FROM game_positions gp JOIN positions p ON p.id = gp.position_id WHERE p.zobrist_hash = ?)"
                .to_string(),
        );
        args.push(SqlValue::Integer(hash));
    }

    // Piece-placement search: ignore side to move, castling rights and en
    // passant so a visually-built board matches any game that reached the
    // same arrangement of pieces.
    if let Some(piece_fen) = &filters.piece_fen {
        let fen = if piece_fen.split_whitespace().count() >= 4 {
            piece_fen.clone()
        } else {
            format!("{piece_fen} w - - 0 1")
        };
        let board = Board::from_fen(&fen).map_err(|e| format!("bad FEN: {e}"))?;
        let placement = board
            .to_fen()
            .split_whitespace()
            .next()
            .unwrap_or_default()
            .to_string();
        clauses.push(
            "g.id IN (SELECT gp.game_id FROM game_positions gp JOIN positions p ON p.id = gp.position_id WHERE p.fen LIKE ?)"
                .to_string(),
        );
        args.push(SqlValue::Text(format!("{placement} %")));
    }

    // Move sequence search: replay the given SAN sequence from the
    // standard start position, resolve the final position's hash, and
    // require games to have reached that exact position at that exact ply.
    if let Some(seq) = &filters.move_sequence {
        let sans = extract_sans_from_sequence(seq);
        if !sans.is_empty() {
            let mut board = Board::from_fen(START_FEN).map_err(|e| e.to_string())?;
            for san in &sans {
                let mv = parse_san(&board, san)?;
                board = board.apply(&mv);
            }
            let hash = hash_to_i64(hash_board(&board));
            let ply = sans.len() as i64;
            clauses.push(
                "g.id IN (SELECT gp.game_id FROM game_positions gp JOIN positions p ON p.id = gp.position_id WHERE p.zobrist_hash = ? AND gp.ply = ?)"
                    .to_string(),
            );
            args.push(SqlValue::Integer(hash));
            args.push(SqlValue::Integer(ply));
        }
    }

    let _ = conn; // reserved for future opening-name lookups
    let where_clause = if clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", clauses.join(" AND "))
    };
    Ok((where_clause, args))
}

fn determination_column(name: &str) -> Option<&'static str> {
    match name.trim().to_ascii_lowercase().as_str() {
        "brilliant" => Some("brilliant"),
        "best" => Some("best"),
        "excellent" => Some("excellent"),
        "good" => Some("good"),
        "inaccuracy" => Some("inaccuracy"),
        "miss" => Some("miss"),
        "mistake" => Some("mistake"),
        "blunder" => Some("blunder"),
        _ => None,
    }
}

/// Return distinct value suggestions for a PGN header field from the
/// currently open database, ranked by frequency.
pub fn field_suggestions(
    conn: &Connection,
    field: &str,
    query: &str,
    limit: Option<i64>,
) -> Result<Vec<String>, String> {
    let limit = limit.unwrap_or(20).clamp(1, 100);
    let pattern = format!("%{}%", query.trim());
    let column = match field {
        "white" => "white",
        "black" => "black",
        "event" => "event",
        "site" => "site",
        "eco" => "eco",
        "opening" => "opening_name",
        "player" => {
            let mut stmt = conn
                .prepare(
                    "SELECT name, COUNT(*) AS c FROM (
                        SELECT white AS name FROM games
                        UNION ALL
                        SELECT black AS name FROM games
                     )
                     WHERE name IS NOT NULL
                       AND TRIM(name) <> ''
                       AND TRIM(name) NOT IN ('?', '-')
                       AND name LIKE ?1 COLLATE NOCASE
                     GROUP BY name
                     ORDER BY c DESC, name COLLATE NOCASE ASC
                     LIMIT ?2",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(rusqlite::params![pattern, limit], |row| {
                    row.get::<_, String>(0)
                })
                .map_err(|e| e.to_string())?;
            return rows
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string());
        }
        _ => return Err(format!("Unknown suggestion field: {field}")),
    };

    let sql = format!(
        "SELECT {column}, COUNT(*) AS c FROM games
         WHERE {column} IS NOT NULL
           AND TRIM({column}) <> ''
           AND TRIM({column}) NOT IN ('?', '-')
           AND {column} LIKE ?1 COLLATE NOCASE
         GROUP BY {column}
         ORDER BY c DESC, {column} COLLATE NOCASE ASC
         LIMIT ?2"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params![pattern, limit], |row| {
            row.get::<_, String>(0)
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

/// Parse "1.e4 c6 2.d4 d5" / "e4 c6 d4 d5" into a flat SAN token list.
fn extract_sans_from_sequence(seq: &str) -> Vec<String> {
    seq.split_whitespace()
        .filter_map(|tok| {
            let stripped: String = tok
                .trim_start_matches(|c: char| c.is_ascii_digit() || c == '.')
                .to_string();
            if stripped.is_empty() {
                None
            } else {
                Some(stripped)
            }
        })
        .collect()
}

/// Aggregate statistics over a filtered result set.
pub fn compute_stats(conn: &Connection, filters: &SearchFilters) -> Result<GameStats, String> {
    let (where_clause, args) = build_where(conn, filters)?;

    let sql = format!(
        "SELECT
            COUNT(*),
            SUM(CASE WHEN g.result = '1-0' THEN 1 ELSE 0 END),
            SUM(CASE WHEN g.result = '0-1' THEN 1 ELSE 0 END),
            SUM(CASE WHEN g.result = '1/2-1/2' THEN 1 ELSE 0 END),
            AVG(g.white_elo),
            AVG(g.black_elo),
            AVG(CAST(SUBSTR(g.date,1,4) AS INTEGER))
         FROM games g {where_clause}"
    );

    conn.query_row(&sql, params_from_iter(args.iter()), |row| {
        let total: i64 = row.get(0)?;
        let white_wins: i64 = row.get::<_, Option<i64>>(1)?.unwrap_or(0);
        let black_wins: i64 = row.get::<_, Option<i64>>(2)?.unwrap_or(0);
        let draws: i64 = row.get::<_, Option<i64>>(3)?.unwrap_or(0);
        let other = total - white_wins - black_wins - draws;
        let pct = |n: i64| {
            if total > 0 {
                n as f64 / total as f64 * 100.0
            } else {
                0.0
            }
        };
        Ok(GameStats {
            total_games: total,
            white_wins,
            black_wins,
            draws,
            other,
            white_win_pct: pct(white_wins),
            black_win_pct: pct(black_wins),
            draw_pct: pct(draws),
            avg_white_elo: row.get(4)?,
            avg_black_elo: row.get(5)?,
            avg_year: row.get(6)?,
        })
    })
    .map_err(|e| e.to_string())
}
