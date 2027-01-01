//! Tauri command wrappers around the `node64_db` crate.
//!
//! Tauri's command macros must be expanded in the application crate, so the
//! SQLite-backed database commands live there and delegate to `node64_db`.

use node64_db::chess::analysis::{LegalMovesResponse, MoveDetermination, ScoreInput};
use node64_db::models::{
    BookMove, DatabaseInfo, ExplorerResult, GameAnalysisUpdate, GameRecord, GameStats, GameSummary,
    ImportSummary, PlayerListEntry, PlayerProfile, SearchFilters, SearchResult,
};
use node64_db::DbState;
use tauri::State;

#[tauri::command]
pub fn n64_list_databases(
    databases_dir: String,
    state: State<'_, DbState>,
) -> Result<Vec<DatabaseInfo>, String> {
    node64_db::commands::n64_list_databases(databases_dir, state)
}

#[tauri::command]
pub fn n64_create_database(databases_dir: String, name: String) -> Result<(), String> {
    node64_db::commands::n64_create_database(databases_dir, name)
}

#[tauri::command]
pub fn n64_open_database(
    databases_dir: String,
    name: String,
    state: State<'_, DbState>,
) -> Result<(), String> {
    node64_db::commands::n64_open_database(databases_dir, name, state)
}

#[tauri::command]
pub fn n64_close_database(state: State<'_, DbState>) -> Result<(), String> {
    node64_db::commands::n64_close_database(state)
}

#[tauri::command]
pub fn n64_delete_database(
    databases_dir: String,
    name: String,
    state: State<'_, DbState>,
) -> Result<(), String> {
    node64_db::commands::n64_delete_database(databases_dir, name, state)
}

#[tauri::command]
pub fn n64_rename_database(
    databases_dir: String,
    old_name: String,
    new_name: String,
    state: State<'_, DbState>,
) -> Result<(), String> {
    node64_db::commands::n64_rename_database(databases_dir, old_name, new_name, state)
}

#[tauri::command]
pub fn n64_current_database(state: State<'_, DbState>) -> Option<String> {
    node64_db::commands::n64_current_database(state)
}

#[tauri::command]
pub fn n64_import_pgn_text(
    pgn_text: String,
    source: Option<String>,
    state: State<'_, DbState>,
) -> Result<ImportSummary, String> {
    node64_db::commands::n64_import_pgn_text(pgn_text, source, state)
}

#[tauri::command]
pub fn n64_import_pgn_file(
    file_path: String,
    state: State<'_, DbState>,
) -> Result<ImportSummary, String> {
    node64_db::commands::n64_import_pgn_file(file_path, state)
}

#[tauri::command]
pub async fn n64_search_games(
    filters: SearchFilters,
    state: State<'_, DbState>,
) -> Result<SearchResult, String> {
    node64_db::commands::n64_search_games(filters, state)
}

#[tauri::command]
pub async fn n64_search_stats(
    filters: SearchFilters,
    state: State<'_, DbState>,
) -> Result<GameStats, String> {
    node64_db::commands::n64_search_stats(filters, state)
}

#[tauri::command]
pub async fn n64_field_suggestions(
    field: String,
    query: Option<String>,
    limit: Option<i64>,
    state: State<'_, DbState>,
) -> Result<Vec<String>, String> {
    node64_db::commands::n64_field_suggestions(field, query, limit, state)
}

#[tauri::command]
pub async fn n64_get_game(game_id: i64, state: State<'_, DbState>) -> Result<GameRecord, String> {
    node64_db::commands::n64_get_game(game_id, state)
}

#[tauri::command]
pub fn n64_save_game_analysis(
    update: GameAnalysisUpdate,
    state: State<'_, DbState>,
) -> Result<GameRecord, String> {
    node64_db::commands::n64_save_game_analysis(update, state)
}

#[tauri::command]
pub fn n64_delete_game(game_id: i64, state: State<'_, DbState>) -> Result<(), String> {
    node64_db::commands::n64_delete_game(game_id, state)
}

#[tauri::command]
pub async fn n64_explorer_by_fen(
    fen: Option<String>,
    state: State<'_, DbState>,
) -> Result<ExplorerResult, String> {
    node64_db::commands::n64_explorer_by_fen(fen, state)
}

#[tauri::command]
pub async fn n64_explorer_by_moves(
    move_sequence: String,
    state: State<'_, DbState>,
) -> Result<ExplorerResult, String> {
    node64_db::commands::n64_explorer_by_moves(move_sequence, state)
}

#[tauri::command]
pub async fn n64_book_move(
    fen: String,
    player: Option<String>,
    max_ply: Option<i64>,
    state: State<'_, DbState>,
) -> Result<Option<BookMove>, String> {
    node64_db::commands::n64_book_move(fen, player, max_ply, state)
}

#[tauri::command]
pub async fn n64_representative_games(
    fen: String,
    limit: Option<i64>,
    state: State<'_, DbState>,
) -> Result<Vec<GameSummary>, String> {
    node64_db::commands::n64_representative_games(fen, limit, state)
}

#[tauri::command]
pub async fn n64_list_players(
    query: Option<String>,
    limit: Option<i64>,
    state: State<'_, DbState>,
) -> Result<Vec<PlayerListEntry>, String> {
    node64_db::commands::n64_list_players(query, limit, state)
}

#[tauri::command]
pub async fn n64_player_profile(
    name: String,
    state: State<'_, DbState>,
) -> Result<PlayerProfile, String> {
    node64_db::commands::n64_player_profile(name, state)
}

#[tauri::command]
pub fn n64_legal_moves(
    fen: String,
    square: Option<String>,
) -> Result<LegalMovesResponse, String> {
    node64_db::commands::n64_legal_moves(fen, square)
}

#[tauri::command]
pub fn n64_classify_move(
    fen_before: String,
    played_uci: String,
    before: ScoreInput,
    after_mover: ScoreInput,
    best_uci: Option<String>,
) -> Result<MoveDetermination, String> {
    node64_db::commands::n64_classify_move(fen_before, played_uci, before, after_mover, best_uci)
}
