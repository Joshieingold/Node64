use std::path::{Path, PathBuf};
use tauri::State;

use crate::chess::analysis::{
    classify_move_determination, legal_moves_response, LegalMovesResponse, MoveDetermination,
    ScoreInput,
};
use crate::db::{self, DbState, DB_EXTENSION};
use crate::explorer;
use crate::import;
use crate::models::{
    BookMove, DatabaseInfo, ExplorerResult, GameAnalysisUpdate, GameRecord, GameStats,
    ImportSummary, PlayerListEntry, PlayerProfile, SearchFilters, SearchResult,
};
use crate::players;
use crate::search;

fn db_path(databases_dir: &str, name: &str) -> PathBuf {
    Path::new(databases_dir).join(format!("{name}.{DB_EXTENSION}"))
}

fn validate_database_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Invalid database name".to_string());
    }
    if trimmed.starts_with('.') {
        return Err("Database names cannot start with a dot".to_string());
    }
    if trimmed.chars().any(|c| {
        c.is_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*')
    }) {
        return Err("Database name contains invalid characters".to_string());
    }
    Ok(trimmed.to_string())
}

fn get_game_record(conn: &rusqlite::Connection, game_id: i64) -> Result<GameRecord, String> {
    let mut game = conn
        .query_row(
            "SELECT id, uuid, white, black, event, site, date, round, result, eco, opening_name,
                    white_elo, black_elo, start_fen, is_chess960, ply_count, pgn, source, imported_at,
                    analysis_depth, white_accuracy, black_accuracy
             FROM games WHERE id = ?1",
            rusqlite::params![game_id],
            |row| {
                Ok(GameRecord {
                    id: row.get(0)?,
                    uuid: row.get(1)?,
                    white: row.get(2)?,
                    black: row.get(3)?,
                    event: row.get(4)?,
                    site: row.get(5)?,
                    date: row.get(6)?,
                    round: row.get(7)?,
                    result: row.get(8)?,
                    eco: row.get(9)?,
                    opening_name: row.get(10)?,
                    white_elo: row.get(11)?,
                    black_elo: row.get(12)?,
                    start_fen: row.get(13)?,
                    is_chess960: row.get::<_, i64>(14)? != 0,
                    ply_count: row.get(15)?,
                    pgn: row.get(16)?,
                    movetext: String::new(),
                    source: row.get(17)?,
                    imported_at: row.get(18)?,
                    analysis_depth: row.get(19)?,
                    white_accuracy: row.get(20)?,
                    black_accuracy: row.get(21)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;
    // Prefer the stored PGN's movetext so review comments, arrows, variations,
    // and annotations survive a database round-trip. Fall back to the indexed
    // SAN list only for legacy rows whose stored PGN has no movetext.
    let stored_movetext = crate::pgn::strip_movetext(&game.pgn);
    if !stored_movetext.is_empty() {
        game.movetext = stored_movetext;
        return Ok(game);
    }
    let mut stmt = conn
        .prepare(
            "SELECT move_san FROM game_positions
             WHERE game_id = ?1 AND move_san IS NOT NULL
             ORDER BY ply",
        )
        .map_err(|e| e.to_string())?;
    let sans = stmt
        .query_map(rusqlite::params![game_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    game.movetext = sans.join(" ");
    Ok(game)
}

// ---------------------------------------------------------------------
// Database lifecycle
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_list_databases(
    databases_dir: String,
    state: State<DbState>,
) -> Result<Vec<DatabaseInfo>, String> {
    let current = state.current_path();
    db::list_databases(Path::new(&databases_dir), current.as_deref())
}

#[tauri::command]
pub fn n64_create_database(databases_dir: String, name: String) -> Result<(), String> {
    let name = validate_database_name(&name)?;
    db::create_database(&db_path(&databases_dir, &name))
}

#[tauri::command]
pub fn n64_open_database(
    databases_dir: String,
    name: String,
    state: State<DbState>,
) -> Result<(), String> {
    let name = validate_database_name(&name)?;
    state.open(&db_path(&databases_dir, &name))
}

#[tauri::command]
pub fn n64_close_database(state: State<DbState>) -> Result<(), String> {
    state.close()
}

#[tauri::command]
pub fn n64_delete_database(
    databases_dir: String,
    name: String,
    state: State<DbState>,
) -> Result<(), String> {
    let name = validate_database_name(&name)?;
    let path = db_path(&databases_dir, &name);
    if state.current_path().as_deref() == Some(path.as_path()) {
        state.close()?;
    }
    db::delete_database(&path)
}

#[tauri::command]
pub fn n64_rename_database(
    databases_dir: String,
    old_name: String,
    new_name: String,
    state: State<DbState>,
) -> Result<(), String> {
    let old_name = validate_database_name(&old_name)?;
    let new_name = validate_database_name(&new_name)?;
    let old_path = db_path(&databases_dir, &old_name);
    let new_path = db_path(&databases_dir, &new_name);
    let was_open = state.current_path().as_deref() == Some(old_path.as_path());
    if was_open {
        state.close()?;
    }
    db::rename_database(&old_path, &new_path)?;
    if was_open {
        state.open(&new_path)?;
    }
    Ok(())
}

#[tauri::command]
pub fn n64_current_database(state: State<DbState>) -> Option<String> {
    state
        .current_path()
        .map(|p| p.to_string_lossy().to_string())
}

// ---------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_import_pgn_text(
    pgn_text: String,
    source: Option<String>,
    state: State<DbState>,
) -> Result<ImportSummary, String> {
    state.with_conn(|conn| {
        import::import_pgn_text(
            conn,
            &pgn_text,
            source.as_deref().unwrap_or("manual-import"),
        )
    })
}

#[tauri::command]
pub fn n64_import_pgn_file(
    file_path: String,
    state: State<DbState>,
) -> Result<ImportSummary, String> {
    let text = std::fs::read_to_string(&file_path).map_err(|e| e.to_string())?;
    let source = format!("file:{file_path}");
    state.with_conn(|conn| import::import_pgn_text(conn, &text, &source))
}

// ---------------------------------------------------------------------
// Search / browse
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_search_games(
    filters: SearchFilters,
    state: State<DbState>,
) -> Result<SearchResult, String> {
    state.with_conn(|conn| search::search_games(conn, &filters))
}

#[tauri::command]
pub fn n64_search_stats(
    filters: SearchFilters,
    state: State<DbState>,
) -> Result<GameStats, String> {
    state.with_conn(|conn| search::compute_stats(conn, &filters))
}

#[tauri::command]
pub fn n64_field_suggestions(
    field: String,
    query: Option<String>,
    limit: Option<i64>,
    state: State<DbState>,
) -> Result<Vec<String>, String> {
    state.with_conn(|conn| {
        search::field_suggestions(conn, &field, query.as_deref().unwrap_or(""), limit)
    })
}

#[tauri::command]
pub fn n64_get_game(game_id: i64, state: State<DbState>) -> Result<GameRecord, String> {
    state.with_conn(|conn| get_game_record(conn, game_id))
}

#[tauri::command]
pub fn n64_save_game_analysis(
    update: GameAnalysisUpdate,
    state: State<DbState>,
) -> Result<GameRecord, String> {
    state.with_conn(|conn| {
        import::update_game_analysis(conn, &update)?;
        get_game_record(conn, update.game_id)
    })
}

#[tauri::command]
pub fn n64_delete_game(game_id: i64, state: State<DbState>) -> Result<(), String> {
    state.with_conn(|conn| {
        conn.execute(
            "DELETE FROM games WHERE id = ?1",
            rusqlite::params![game_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    })
}

// ---------------------------------------------------------------------
// Opening explorer
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_explorer_by_fen(
    fen: Option<String>,
    state: State<DbState>,
) -> Result<ExplorerResult, String> {
    state.with_conn(|conn| explorer::explore(conn, fen.as_deref()))
}

#[tauri::command]
pub fn n64_explorer_by_moves(
    move_sequence: String,
    state: State<DbState>,
) -> Result<ExplorerResult, String> {
    state.with_conn(|conn| explorer::explore_after_sequence(conn, &move_sequence))
}

#[tauri::command]
pub fn n64_book_move(
    fen: String,
    player: Option<String>,
    max_ply: Option<i64>,
    state: State<DbState>,
) -> Result<Option<BookMove>, String> {
    state.with_conn(|conn| {
        explorer::book_move(
            conn,
            &fen,
            player.as_deref(),
            max_ply,
            crate::util::random_unit(),
        )
    })
}

#[tauri::command]
pub fn n64_representative_games(
    fen: String,
    limit: Option<i64>,
    state: State<DbState>,
) -> Result<Vec<crate::models::GameSummary>, String> {
    state.with_conn(|conn| explorer::representative_games(conn, &fen, limit.unwrap_or(20)))
}

// ---------------------------------------------------------------------
// Player search / stats
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_list_players(
    query: Option<String>,
    limit: Option<i64>,
    state: State<DbState>,
) -> Result<Vec<PlayerListEntry>, String> {
    state.with_conn(|conn| players::list_players(conn, query.as_deref(), limit))
}

#[tauri::command]
pub fn n64_player_profile(name: String, state: State<DbState>) -> Result<PlayerProfile, String> {
    state.with_conn(|conn| players::player_profile(conn, &name))
}

// ---------------------------------------------------------------------
// Chess calculations
// ---------------------------------------------------------------------

#[tauri::command]
pub fn n64_legal_moves(
    fen: String,
    square: Option<String>,
) -> Result<LegalMovesResponse, String> {
    legal_moves_response(&fen, square.as_deref())
}

#[tauri::command]
pub fn n64_classify_move(
    fen_before: String,
    played_uci: String,
    before: ScoreInput,
    after_mover: ScoreInput,
    best_uci: Option<String>,
) -> Result<MoveDetermination, String> {
    classify_move_determination(
        &fen_before,
        &played_uci,
        &before,
        &after_mover,
        best_uci.as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chess::START_FEN;

    #[test]
    fn validates_database_names() {
        assert_eq!(
            validate_database_name("  Master Games ").unwrap(),
            "Master Games"
        );
        assert!(validate_database_name("").is_err());
        assert!(validate_database_name(".hidden").is_err());
        assert!(validate_database_name("../escape").is_err());
        assert!(validate_database_name("a/b").is_err());
    }

    #[test]
    fn game_record_extracts_movetext() {
        let dir =
            std::env::temp_dir().join(format!("node64_cmd_test_{}", crate::util::new_uuid_v4()));
        let path = dir.join("test.n64db");
        db::create_database(&path).unwrap();
        let conn = rusqlite::Connection::open(&path).unwrap();
        let pgn = format!(
            "[Event \"Test\"]\n[White \"A\"]\n[Black \"B\"]\n[Result \"1-0\"]\n[FEN \"{}\"]\n\n1. e4 e5 1-0",
            START_FEN
        );
        let summary = import::import_pgn_text(&conn, &pgn, "test").unwrap();
        assert_eq!(summary.imported, 1);
        let game_id: i64 = conn
            .query_row("SELECT id FROM games LIMIT 1", [], |r| r.get(0))
            .unwrap();
        let record = get_game_record(&conn, game_id).unwrap();
        assert_eq!(record.white.as_deref(), Some("A"));
        assert_eq!(record.movetext, "1. e4 e5 1-0");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_analysis_with_depth_policy_and_filters_by_analysis() {
        use crate::models::{
            ClassificationCounts, GameAnalysisUpdate, SearchFilters,
        };

        let dir = std::env::temp_dir().join(format!(
            "node64_analysis_test_{}",
            crate::util::new_uuid_v4()
        ));
        let path = dir.join("analysis.n64db");
        db::create_database(&path).unwrap();
        let conn = rusqlite::Connection::open(&path).unwrap();
        let pgn = "[Event \"T\"]\n[White \"A\"]\n[Black \"B\"]\n[Result \"*\"]\n\n1. e4 e5 2. Nf3 Nc6 *";
        import::import_pgn_text(&conn, pgn, "test").unwrap();
        let game_id: i64 = conn
            .query_row("SELECT id FROM games LIMIT 1", [], |r| r.get(0))
            .unwrap();

        let mut white = ClassificationCounts::default();
        white.brilliant = 2;
        let mut black = ClassificationCounts::default();
        black.blunder = 1;
        let update = GameAnalysisUpdate {
            game_id,
            pgn: "[Event \"T\"]\n[White \"A\"]\n[Black \"B\"]\n[Result \"*\"]\n\n1. e4 {[%review best]} e5 2. Nf3 Nc6 *".to_string(),
            depth: 16,
            white_accuracy: Some(92.5),
            black_accuracy: Some(71.0),
            white_counts: white,
            black_counts: black,
        };
        import::update_game_analysis(&conn, &update).unwrap();
        let record = get_game_record(&conn, game_id).unwrap();
        assert_eq!(record.analysis_depth, Some(16));
        assert_eq!(record.white_accuracy, Some(92.5));
        assert!(record.movetext.contains("{[%review best]}"));
        assert!(record.movetext.contains("1. e4 {[%review best]} e5 2. Nf3 Nc6"));

        let shallow = GameAnalysisUpdate { depth: 12, ..update.clone() };
        assert!(import::update_game_analysis(&conn, &shallow).is_err());
        let equal = GameAnalysisUpdate { depth: 16, ..update.clone() };
        assert!(import::update_game_analysis(&conn, &equal).is_err());
        let deeper = GameAnalysisUpdate { depth: 20, ..update.clone() };
        import::update_game_analysis(&conn, &deeper).unwrap();
        assert_eq!(
            get_game_record(&conn, game_id).unwrap().analysis_depth,
            Some(20)
        );

        let mut filters = SearchFilters {
            white_accuracy_min: Some(90.0),
            determination: Some("brilliant".to_string()),
            determination_color: Some("white".to_string()),
            min_determination_count: Some(2),
            ..SearchFilters::default()
        };
        let found = search::search_games(&conn, &filters).unwrap();
        assert_eq!(found.total_count, 1);
        filters.determination = Some("blunder".to_string());
        filters.min_determination_count = Some(2);
        assert_eq!(search::search_games(&conn, &filters).unwrap().total_count, 0);
        filters.min_determination_count = Some(1);
        filters.determination_color = Some("black".to_string());
        assert_eq!(search::search_games(&conn, &filters).unwrap().total_count, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn book_move_filters_by_player_side_and_ply() {
        use crate::chess::san::parse_san;
        use crate::chess::Board;

        let dir =
            std::env::temp_dir().join(format!("node64_cmd_test_{}", crate::util::new_uuid_v4()));
        let path = dir.join("book_test.n64db");
        db::create_database(&path).unwrap();
        let conn = rusqlite::Connection::open(&path).unwrap();
        let pgn = "\
[White \"Alice\"]\n[Black \"Bob\"]\n[Result \"*\"]\n\n1. e4 e5 2. Nf3 Nc6 *\n\n\
[White \"Alice\"]\n[Black \"Carol\"]\n[Result \"*\"]\n\n1. e4 c5 *\n\n\
[White \"Dave\"]\n[Black \"Alice\"]\n[Result \"*\"]\n\n1. d4 d5 *\n\n\
[White \"Eve\"]\n[Black \"Alice\"]\n[Result \"*\"]\n\n1. e4 e5 2. Nf3 d6 *\n";
        let summary = import::import_pgn_text(&conn, pgn, "test").unwrap();
        assert_eq!(summary.imported, 4);

        let start = explorer::book_move(&conn, START_FEN, None, None, 0.0)
            .unwrap()
            .unwrap();
        assert_eq!(start.san, "e4");
        assert_eq!(start.games, 3);

        // d4 was played in 1 of 4 games (25%): it should be picked once the
        // random roll crosses the 75% cumulative threshold for e4.
        let start_low = explorer::book_move(&conn, START_FEN, None, None, 0.74)
            .unwrap()
            .unwrap();
        assert_eq!(start_low.san, "e4");
        let start_high = explorer::book_move(&conn, START_FEN, None, None, 0.75)
            .unwrap()
            .unwrap();
        assert_eq!(start_high.san, "d4");
        assert_eq!(start_high.games, 1);

        let alice_start = explorer::book_move(&conn, START_FEN, Some("alice"), None, 0.5)
            .unwrap()
            .unwrap();
        assert_eq!(alice_start.san, "e4");
        assert_eq!(alice_start.games, 2);

        let mut board = Board::from_fen(START_FEN).unwrap();
        let mv = parse_san(&board, "e4").unwrap();
        board = board.apply(&mv);
        let after_e4 = board.to_fen();

        // After 1.e4: e5 in 2 games (67%), c5 in 1 game (33%).
        let reply = explorer::book_move(&conn, &after_e4, None, None, 0.66)
            .unwrap()
            .unwrap();
        assert_eq!(reply.san, "e5");
        assert_eq!(reply.games, 2);
        let reply_rare = explorer::book_move(&conn, &after_e4, None, None, 0.67)
            .unwrap()
            .unwrap();
        assert_eq!(reply_rare.san, "c5");
        assert_eq!(reply_rare.games, 1);

        let alice_reply = explorer::book_move(&conn, &after_e4, Some("Alice"), None, 0.9)
            .unwrap()
            .unwrap();
        assert_eq!(alice_reply.san, "e5");
        assert_eq!(alice_reply.games, 1);

        assert!(explorer::book_move(&conn, &after_e4, None, Some(1), 0.5)
            .unwrap()
            .is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
