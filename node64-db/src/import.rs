use crate::util::new_uuid_v4;
use rusqlite::{params, Connection, OptionalExtension};

use crate::chess::san::parse_san;
use crate::chess::{Board, START_FEN};
use crate::models::{GameAnalysisUpdate, ImportSummary};
use crate::pgn::{self, ParsedGame};
use crate::zobrist::{hash_board, hash_to_i64};

/// Import every game found in `pgn_text` into the currently open database.
/// `source` is a free-text label, e.g. "manual-import", "analysis-doc:foo.pgn".
pub fn import_pgn_text(
    conn: &Connection,
    pgn_text: &str,
    source: &str,
) -> Result<ImportSummary, String> {
    let mut summary = ImportSummary {
        imported: 0,
        skipped_duplicates: 0,
        failed: 0,
        errors: vec![],
    };

    for raw in pgn::split_games(pgn_text) {
        match pgn::parse_game(&raw) {
            Ok(parsed) => match import_one_game(conn, &parsed, source) {
                Ok(true) => summary.imported += 1,
                Ok(false) => summary.skipped_duplicates += 1,
                Err(e) => {
                    summary.failed += 1;
                    summary.errors.push(e);
                }
            },
            Err(e) => {
                summary.failed += 1;
                summary.errors.push(e);
            }
        }
    }

    Ok(summary)
}

/// Returns Ok(true) if imported, Ok(false) if skipped as a duplicate.
fn import_one_game(conn: &Connection, parsed: &ParsedGame, source: &str) -> Result<bool, String> {
    // 1. Determine UUID: reuse one carried in the PGN (e.g. a prior Node64
    //    export, tag "Node64UUID" or standard "GameId"), otherwise mint one.
    let uuid = parsed
        .tag("Node64UUID")
        .or_else(|| parsed.tag("GameId"))
        .map(|s| s.to_string())
        .unwrap_or_else(|| new_uuid_v4());

    let existing: Option<i64> = conn
        .query_row("SELECT id FROM games WHERE uuid = ?1", params![uuid], |r| {
            r.get(0)
        })
        .ok();
    if existing.is_some() {
        return Ok(false); // duplicate by UUID
    }

    // 2. Determine starting position.
    let start_fen = parsed.tag("FEN").unwrap_or(START_FEN).to_string();
    let is_chess960 = parsed
        .tag("Variant")
        .map(|v| v.to_lowercase().contains("960"))
        .unwrap_or(false);

    let mut board = Board::from_fen(&start_fen).map_err(|e| format!("bad start FEN: {e}"))?;

    // 3. Replay moves, collecting canonical SAN and every position hash.
    let mut boards: Vec<Board> = Vec::with_capacity(parsed.sans.len() + 1);
    boards.push(board.clone());
    let mut sans_played = Vec::with_capacity(parsed.sans.len());
    let mut position_hashes: Vec<u64> = Vec::with_capacity(parsed.sans.len() + 1);
    position_hashes.push(hash_board(&board));

    for san_token in &parsed.sans {
        let mv = parse_san(&board, san_token)
            .map_err(|e| format!("game {}: {e}", parsed.tag("Event").unwrap_or("?")))?;
        let legal = crate::chess::movegen::legal_moves(&board);
        let canonical_san = crate::chess::san::move_to_san(&board, &mv, &legal);
        sans_played.push(canonical_san);
        board = board.apply(&mv);
        boards.push(board.clone());
        position_hashes.push(hash_board(&board));
    }

    // 4. Secondary duplicate check: same players + date + exact move sequence.
    //    Catches games imported from a different source without a shared UUID.
    let dup: Option<i64> = conn
        .query_row(
            "SELECT id FROM games WHERE white = ?1 AND black = ?2 AND date = ?3 AND ply_count = ?4",
            params![
                parsed.tag("White"),
                parsed.tag("Black"),
                parsed.tag("Date"),
                parsed.sans.len() as i64
            ],
            |r| r.get(0),
        )
        .ok();
    if let Some(existing_id) = dup {
        if same_move_sequence(conn, existing_id, &sans_played)? {
            return Ok(false);
        }
    }

    // Index every position and pair each with the move played from it.
    let mut position_ids: Vec<(i64, i64, Option<String>)> = Vec::new();
    for (ply, position_board) in boards.iter().enumerate() {
        let position_id = ensure_position(conn, position_board)?;
        let move_san = sans_played.get(ply).cloned();
        position_ids.push((ply as i64, position_id, move_san));
    }

    // 4b. ECO / opening name: prefer whatever the PGN already declares,
    // otherwise classify from the positions we just replayed. This is why
    // classification happens after replay instead of before -- it reuses
    // the exact same hashes rather than replaying the game a second time.
    let (eco, opening_name) = match (parsed.tag("ECO"), parsed.tag("Opening")) {
        (Some(eco), Some(name)) => (Some(eco.to_string()), Some(name.to_string())),
        (eco_tag, name_tag) => {
            let classified = crate::eco::classify(&position_hashes);
            (
                eco_tag
                    .map(|s| s.to_string())
                    .or_else(|| classified.as_ref().map(|c| c.0.clone())),
                name_tag
                    .map(|s| s.to_string())
                    .or_else(|| classified.as_ref().map(|c| c.1.clone())),
            )
        }
    };

    // 5. Insert the game row.
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO games
            (uuid, white, black, event, site, date, round, result, eco, opening_name,
             white_elo, black_elo, start_fen, is_chess960, ply_count, pgn, source, imported_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
        params![
            uuid,
            parsed.tag("White"),
            parsed.tag("Black"),
            parsed.tag("Event"),
            parsed.tag("Site"),
            parsed.tag("Date"),
            parsed.tag("Round"),
            parsed.tag("Result"),
            eco,
            opening_name,
            parsed.tag("WhiteElo").and_then(|s| s.parse::<i64>().ok()),
            parsed.tag("BlackElo").and_then(|s| s.parse::<i64>().ok()),
            start_fen,
            is_chess960 as i64,
            parsed.sans.len() as i64,
            parsed.raw_pgn,
            source,
            now,
        ],
    )
    .map_err(|e| e.to_string())?;

    let game_id = conn.last_insert_rowid();

    // 6. Insert game_positions rows.
    let mut stmt = conn
        .prepare(
            "INSERT INTO game_positions (game_id, ply, position_id, move_san) VALUES (?1,?2,?3,?4)",
        )
        .map_err(|e| e.to_string())?;
    for (ply, position_id, move_san) in position_ids {
        stmt.execute(params![game_id, ply, position_id, move_san])
            .map_err(|e| e.to_string())?;
    }

    Ok(true)
}

/// Look up (or create) the position row for `board`'s current state.
fn ensure_position(conn: &Connection, board: &Board) -> Result<i64, String> {
    let hash = hash_to_i64(hash_board(board));
    if let Ok(id) = conn.query_row(
        "SELECT id FROM positions WHERE zobrist_hash = ?1",
        params![hash],
        |r| r.get::<_, i64>(0),
    ) {
        return Ok(id);
    }
    conn.execute(
        "INSERT INTO positions (zobrist_hash, fen) VALUES (?1, ?2)",
        params![hash, board.to_fen()],
    )
    .map_err(|e| e.to_string())?;
    Ok(conn.last_insert_rowid())
}

fn same_move_sequence(
    conn: &Connection,
    existing_game_id: i64,
    incoming_sans: &[String],
) -> Result<bool, String> {
    let mut stmt = conn
        .prepare(
            "SELECT move_san FROM game_positions
             WHERE game_id = ?1 AND move_san IS NOT NULL
             ORDER BY ply",
        )
        .map_err(|e| e.to_string())?;
    let existing: Vec<String> = stmt
        .query_map(params![existing_game_id], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(existing == incoming_sans)
}

/// Overwrite the stored analysis of an existing database game.
///
/// The overwrite policy is depth-based: a game that already has analysis at
/// `analysis_depth` may only be replaced by a strictly deeper analysis.
pub fn update_game_analysis(
    conn: &Connection,
    update: &GameAnalysisUpdate,
) -> Result<(), String> {
    let existing: Option<(Option<i64>, String, i64)> = conn
        .query_row(
            "SELECT analysis_depth, start_fen, is_chess960 FROM games WHERE id = ?1",
            params![update.game_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some((existing_depth, existing_start_fen, existing_chess960)) = existing else {
        return Err(format!("game {} not found", update.game_id));
    };
    if let Some(current_depth) = existing_depth {
        if update.depth <= current_depth {
            return Err(format!(
                "existing analysis depth {current_depth} is not lower than new depth {}; only deeper analysis can overwrite it",
                update.depth
            ));
        }
    }
    if update.depth < 0 {
        return Err("analysis depth cannot be negative".to_string());
    }

    let parsed = pgn::parse_game(&update.pgn)?;
    let start_fen = parsed
        .tag("FEN")
        .map(|s| s.to_string())
        .unwrap_or_else(|| existing_start_fen.clone());
    let is_chess960 = parsed
        .tag("Variant")
        .map(|v| v.to_lowercase().contains("960"))
        .unwrap_or(existing_chess960 != 0);

    let mut board = Board::from_fen(&start_fen).map_err(|e| format!("bad start FEN: {e}"))?;
    let mut boards = Vec::with_capacity(parsed.sans.len() + 1);
    boards.push(board.clone());
    let mut sans_played = Vec::with_capacity(parsed.sans.len());
    for san_token in &parsed.sans {
        let mv = parse_san(&board, san_token)
            .map_err(|e| format!("game move replay failed: {e}"))?;
        let legal = crate::chess::movegen::legal_moves(&board);
        sans_played.push(crate::chess::san::move_to_san(&board, &mv, &legal));
        board = board.apply(&mv);
        boards.push(board.clone());
    }

    let white_counts = &update.white_counts;
    let black_counts = &update.black_counts;

    conn.execute_batch("BEGIN IMMEDIATE")
        .map_err(|e| e.to_string())?;
    let result = (|| -> Result<(), String> {
        conn.execute(
            "UPDATE games SET
                white = ?2, black = ?3, event = ?4, site = ?5, date = ?6,
                round = ?7, result = ?8,
                eco = COALESCE(?9, eco), opening_name = COALESCE(?10, opening_name),
                white_elo = ?11, black_elo = ?12,
                start_fen = ?13, is_chess960 = ?14, ply_count = ?15, pgn = ?16,
                analysis_depth = ?17, white_accuracy = ?18, black_accuracy = ?19,
                white_brilliant = ?20, white_best = ?21, white_excellent = ?22,
                white_good = ?23, white_inaccuracy = ?24, white_miss = ?25,
                white_mistake = ?26, white_blunder = ?27,
                black_brilliant = ?28, black_best = ?29, black_excellent = ?30,
                black_good = ?31, black_inaccuracy = ?32, black_miss = ?33,
                black_mistake = ?34, black_blunder = ?35,
                analyzed_at = ?36
             WHERE id = ?1",
            params![
                update.game_id,
                parsed.tag("White"),
                parsed.tag("Black"),
                parsed.tag("Event"),
                parsed.tag("Site"),
                parsed.tag("Date"),
                parsed.tag("Round"),
                parsed.tag("Result"),
                parsed.tag("ECO"),
                parsed.tag("Opening"),
                parsed.tag("WhiteElo").and_then(|s| s.parse::<i64>().ok()),
                parsed.tag("BlackElo").and_then(|s| s.parse::<i64>().ok()),
                start_fen,
                is_chess960 as i64,
                sans_played.len() as i64,
                update.pgn,
                update.depth,
                update.white_accuracy,
                update.black_accuracy,
                white_counts.brilliant.max(0),
                white_counts.best.max(0),
                white_counts.excellent.max(0),
                white_counts.good.max(0),
                white_counts.inaccuracy.max(0),
                white_counts.miss.max(0),
                white_counts.mistake.max(0),
                white_counts.blunder.max(0),
                black_counts.brilliant.max(0),
                black_counts.best.max(0),
                black_counts.excellent.max(0),
                black_counts.good.max(0),
                black_counts.inaccuracy.max(0),
                black_counts.miss.max(0),
                black_counts.mistake.max(0),
                black_counts.blunder.max(0),
                chrono::Utc::now().to_rfc3339(),
            ],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "DELETE FROM game_positions WHERE game_id = ?1",
            params![update.game_id],
        )
        .map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "INSERT INTO game_positions (game_id, ply, position_id, move_san)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|e| e.to_string())?;
        for (ply, position_board) in boards.iter().enumerate() {
            let position_id = ensure_position(conn, position_board)?;
            let move_san = sans_played.get(ply);
            stmt.execute(params![
                update.game_id,
                ply as i64,
                position_id,
                move_san
            ])
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    })();
    match result {
        Ok(()) => conn.execute_batch("COMMIT").map_err(|e| e.to_string()),
        Err(error) => {
            let _ = conn.execute_batch("ROLLBACK");
            Err(error)
        }
    }
}
