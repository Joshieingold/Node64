import { invoke } from "@tauri-apps/api/core";

/**
 * Single entry point for all Rust backend commands. No UI component should
 * call `invoke` directly or construct workspace paths itself.
 */
export const backend = {
    getWorkspaceRoot: () => invoke("get_workspace_root"),
    getDatabasesDir: () => invoke("get_databases_dir"),
    listDirectory: (path) => invoke("list_directory", { path }),
    readTextFile: (path) => invoke("read_text_file", { path }),
    writeTextFile: (path, contents) =>
        invoke("write_text_file", { path, contents }),
    createDirectory: (destination, name) =>
        invoke("create_directory", { destination, name }),
    createFile: (destination, name, fileType, pgn = "") =>
        invoke("create_file", { destination, name, fileType, pgn }),
    deletePath: (path) => invoke("delete_path", { path }),
    renamePath: (oldPath, newPath) =>
        invoke("rename_path", { oldPath, newPath }),
    loadDocument: (path) => invoke("load_document", { path }),
    loadDatabase: (path) => invoke("load_database", { path }),
    parsePgnText: (text) => invoke("parse_pgn_text", { text }),
    saveDocument: (payload) => invoke("save_document", { payload }),
    combinePgnFiles: (paths, destination, name, deleteSources = false) =>
        invoke("combine_pgn_files", {
            paths,
            destination,
            name,
            deleteSources,
        }),
    decouplePgnFile: (path, destination = null, deleteSource = false) =>
        invoke("decouple_pgn_file", {
            path,
            destination,
            deleteSource,
        }),

    // Chess databases (SQLite-backed .n64db files)
    n64ListDatabases: (databasesDir) =>
        invoke("n64_list_databases", { databasesDir }),
    n64CreateDatabase: (databasesDir, name) =>
        invoke("n64_create_database", { databasesDir, name }),
    n64OpenDatabase: (databasesDir, name) =>
        invoke("n64_open_database", { databasesDir, name }),
    n64CloseDatabase: () => invoke("n64_close_database"),
    n64DeleteDatabase: (databasesDir, name) =>
        invoke("n64_delete_database", { databasesDir, name }),
    n64RenameDatabase: (databasesDir, oldName, newName) =>
        invoke("n64_rename_database", { databasesDir, oldName, newName }),
    n64ImportPgnFile: (filePath) =>
        invoke("n64_import_pgn_file", { filePath }),
    n64ImportPgnText: (pgnText, source = null) =>
        invoke("n64_import_pgn_text", { pgnText, source }),
    n64SearchGames: (filters) => invoke("n64_search_games", { filters }),
    n64SearchStats: (filters) => invoke("n64_search_stats", { filters }),
    n64FieldSuggestions: (field, query = "", limit = 20) =>
        invoke("n64_field_suggestions", { field, query, limit }),
    n64GetGame: (gameId) => invoke("n64_get_game", { gameId }),
    n64SaveGameAnalysis: (update) =>
        invoke("n64_save_game_analysis", { update }),
    n64DeleteGame: (gameId) => invoke("n64_delete_game", { gameId }),
    n64ExplorerByFen: (fen) => invoke("n64_explorer_by_fen", { fen }),
    n64ExplorerByMoves: (moveSequence) =>
        invoke("n64_explorer_by_moves", { moveSequence }),
    n64RepresentativeGames: (fen, limit = 20) =>
        invoke("n64_representative_games", { fen, limit }),
    n64BookMove: (fen, player = null, maxPly = null) =>
        invoke("n64_book_move", { fen, player, maxPly }),
    n64ListPlayers: (query = "", limit = 100) =>
        invoke("n64_list_players", { query, limit }),
    n64PlayerProfile: (name) => invoke("n64_player_profile", { name }),

    // Heavy chess calculations executed in Rust
    n64LegalMoves: (fen, square = null) =>
        invoke("n64_legal_moves", { fen, square }),
    n64ClassifyMove: (payload) => invoke("n64_classify_move", payload),

    // Native text-to-speech for announcing moves
    n64SpeakText: (text) => invoke("n64_speak_text", { text }),
    n64StopSpeech: () => invoke("n64_stop_speech"),
};

export function kindFromFileName(fileName) {
    const ext = (fileName.split(".").pop() || "").toLowerCase();
    if (ext === "rpgn" || ext === "dbpgn") return "repertoire";
    return "analysis";
}

export function baseName(path) {
    const normalized = path.replace(/\\/g, "/");
    const file = normalized.slice(normalized.lastIndexOf("/") + 1);
    return file.replace(/\.[^./]+$/, "");
}

export function parentDirectory(path) {
    const normalized = path.replace(/\\/g, "/");
    const idx = normalized.lastIndexOf("/");
    return idx === -1 ? "" : normalized.slice(0, idx);
}
