mod pgn;
mod workspace;

use workspace::{
    combine_pgn_files, create_directory, create_file, decouple_pgn_file, delete_path,
    get_workspace_root, list_directory, load_database, load_document, read_text_file, rename_path,
    save_document, write_text_file,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_workspace_root,
            list_directory,
            read_text_file,
            write_text_file,
            create_directory,
            create_file,
            delete_path,
            rename_path,
            load_document,
            load_database,
            save_document,
            combine_pgn_files,
            decouple_pgn_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
