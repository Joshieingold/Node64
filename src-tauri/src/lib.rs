mod database;
mod pgn;
mod speech;
mod workspace;

use database::{
    n64_book_move, n64_close_database, n64_create_database, n64_current_database, n64_delete_database,
    n64_delete_game, n64_explorer_by_fen, n64_explorer_by_moves, n64_field_suggestions,
    n64_get_game, n64_import_pgn_file,
    n64_classify_move, n64_import_pgn_text, n64_legal_moves, n64_list_databases, n64_list_players,
    n64_open_database, n64_player_profile, n64_rename_database, n64_representative_games,
    n64_save_game_analysis, n64_search_games, n64_search_stats,
};
use speech::{n64_speak_text, n64_stop_speech, SpeechState};
use workspace::{
    combine_pgn_files, create_directory, create_file, decouple_pgn_file, delete_path,
    get_databases_dir, get_workspace_root, list_directory, load_database, load_document,
    parse_pgn_text, read_text_file, rename_path, save_document, write_text_file,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(node64_db::DbState::default())
        .manage(SpeechState::default())
        .invoke_handler(tauri::generate_handler![
            n64_speak_text,
            n64_stop_speech,
            get_workspace_root,
            get_databases_dir,
            list_directory,
            read_text_file,
            write_text_file,
            create_directory,
            create_file,
            delete_path,
            rename_path,
            load_document,
            load_database,
            parse_pgn_text,
            save_document,
            combine_pgn_files,
            decouple_pgn_file,
            n64_list_databases,
            n64_create_database,
            n64_open_database,
            n64_close_database,
            n64_delete_database,
            n64_rename_database,
            n64_current_database,
            n64_import_pgn_text,
            n64_import_pgn_file,
            n64_search_games,
            n64_search_stats,
            n64_field_suggestions,
            n64_get_game,
            n64_save_game_analysis,
            n64_delete_game,
            n64_explorer_by_fen,
            n64_explorer_by_moves,
            n64_book_move,
            n64_representative_games,
            n64_list_players,
            n64_player_profile,
            n64_legal_moves,
            n64_classify_move
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
